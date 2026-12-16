import type { BoardDescriptor } from '../../keyboard/registry/types';
import { encodeTrigger, decodeTrigger, type Trigger } from './hall';
import { frame } from './frame';
import { WITMOD_LIMITS } from '../../keyboard/registry/models/witmod';
import { witmodDeviceManager } from './manager';

/**
 * Live Actuation / Rapid Trigger write for the WIN 68 HE.
 *
 * Firmware `SI2828HEARGB 3.14.30` is the only build with capture evidence for the
 * trigger command (`0x21`, sub-command 24). Every other model or build stays read-only.
 *
 * The command has no trustworthy ACK, so a write only counts when a per-key readback
 * of the same C08 address matches. Any mismatch stops the batch and restores the
 * pre-write trigger table from the in-memory backup.
 */

export type LiveActuationTarget = {
  keyId: string;
  actuationMm: number;
  rapidTriggerEnabled: boolean;
  splitSensitivity: boolean;
  rapidSensitivityMm: number;
  pressSensitivityMm: number;
  releaseSensitivityMm: number;
};

export type LiveWriteResult = {
  writtenKeyIds: string[];
  unchangedKeys: number;
  verifiedKeys: number;
};

export class WitmodLiveWriteError extends Error {
  readonly rolledBack: boolean;
  constructor(message: string, rolledBack: boolean) {
    super(message);
    this.name = 'WitmodLiveWriteError';
    this.rolledBack = rolledBack;
  }
}

const MIN_UNITS = WITMOD_LIMITS.minUnits;
const MAX_UNITS = WITMOD_LIMITS.maxUnits;
const MASK_COLUMNS = 22;

function toUnits(mm: number): number {
  const raw = Math.round(mm * 100);
  return Math.min(MAX_UNITS, Math.max(MIN_UNITS, raw));
}

export function triggerForTarget(target: LiveActuationTarget): Trigger {
  const rapid = toUnits(target.rapidSensitivityMm);
  const press = toUnits(target.pressSensitivityMm);
  const release = toUnits(target.releaseSensitivityMm);
  if (!target.rapidTriggerEnabled) {
    return { mode: 0, travel: toUnits(target.actuationMm), down: rapid, up: rapid };
  }
  return target.splitSensitivity
    ? { mode: 13, travel: toUnits(target.actuationMm), down: press, up: release }
    : { mode: 12, travel: toUnits(target.actuationMm), down: rapid, up: rapid };
}

function readTriggerCommand(index: number): Uint8Array {
  const command = frame(33);
  command[4] = 24;
  command[5] = 5;
  command[6] = Math.floor(index / MASK_COLUMNS);
  command[7] = index % MASK_COLUMNS;
  return command;
}

function readTriggerMatcher(index: number) {
  const row = Math.floor(index / MASK_COLUMNS);
  const column = index % MASK_COLUMNS;
  return (payload: Uint8Array) =>
    payload[0] === 33 &&
    payload[4] === 12 &&
    payload[5] === 5 &&
    payload[15] === row &&
    payload[16] === column;
}

async function readTrigger(index: number): Promise<Trigger> {
  const reply = await witmodDeviceManager.request(
    readTriggerCommand(index),
    readTriggerMatcher(index)
  );
  return decodeTrigger(reply, index);
}

function sameTrigger(a: Trigger, b: Trigger): boolean {
  return a.mode === b.mode && a.travel === b.travel && a.down === b.down && a.up === b.up;
}

function groupByTrigger(entries: { index: number; trigger: Trigger }[]) {
  const groups = new Map<string, { trigger: Trigger; indices: number[] }>();
  for (const entry of entries) {
    const key = [
      entry.trigger.mode,
      entry.trigger.travel,
      entry.trigger.down,
      entry.trigger.up
    ].join(',');
    const group = groups.get(key) ?? { trigger: entry.trigger, indices: [] };
    group.indices.push(entry.index);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}

async function writeGroups(entries: { index: number; trigger: Trigger }[]) {
  for (const group of groupByTrigger(entries)) {
    await witmodDeviceManager.send(encodeTrigger(group.indices, group.trigger));
  }
}

async function requireLiveWriteSupport(board: BoardDescriptor) {
  // The write action is a user gesture, so it may open the session itself when the
  // user never started the Hall test. `connect` reuses an authorized device first.
  if (!(await witmodDeviceManager.connect())) {
    throw new WitmodLiveWriteError('Connect the WIN 68 HE before writing to it.', false);
  }
  const identity = witmodDeviceManager.identity;
  if (!identity) {
    throw new WitmodLiveWriteError('Connect the WIN 68 HE before writing to it.', false);
  }
  if (board.id === 'win68HeKz') {
    throw new WitmodLiveWriteError(
      'WIN 68 HE KZ firmware has no verified Actuation write path. Nothing was sent.',
      false
    );
  }
  if (identity.board.id !== board.id) {
    throw new WitmodLiveWriteError(
      `The connected keyboard reports ${identity.board.label}. Select that model before writing.`,
      false
    );
  }
  if (!identity.known) {
    throw new WitmodLiveWriteError(
      `Firmware ${identity.version} has no verified Actuation write path. Nothing was sent.`,
      false
    );
  }
}

/**
 * Writes only keys whose trigger differs from the keyboard's current trigger table.
 * Resolves once every changed key reads back with the requested values.
 */
export async function writeLiveActuation(
  board: BoardDescriptor,
  targets: readonly LiveActuationTarget[]
): Promise<LiveWriteResult> {
  await requireLiveWriteSupport(board);
  const entries = targets
    .map(target => {
      const index = board.keyIdToPos[target.keyId];
      return typeof index === 'number'
        ? { keyId: target.keyId, index, trigger: triggerForTarget(target) }
        : null;
    })
    .filter((entry): entry is { keyId: string; index: number; trigger: Trigger } => entry !== null);
  if (!entries.length) {
    throw new WitmodLiveWriteError('No keys were selected for the keyboard write.', false);
  }

  const backup = new Map<number, Trigger>();
  for (const entry of entries) {
    backup.set(entry.index, await readTrigger(entry.index));
  }

  const changed = entries.filter(entry => {
    const current = backup.get(entry.index);
    return !current || !sameTrigger(current, entry.trigger);
  });
  const unchangedKeys = entries.length - changed.length;
  if (!changed.length) {
    return { writtenKeyIds: [], unchangedKeys, verifiedKeys: 0 };
  }

  const rollback = async () => {
    const restore = [...backup.entries()].map(([index, trigger]) => ({ index, trigger }));
    await writeGroups(restore);
    await new Promise(resolve => setTimeout(resolve, 30));
    for (const [index, trigger] of backup) {
      const actual = await readTrigger(index);
      if (!sameTrigger(actual, trigger)) {
        return false;
      }
    }
    return true;
  };

  try {
    await writeGroups(changed);
    // The trigger command has no ACK; give the firmware a moment before reading back.
    await new Promise(resolve => setTimeout(resolve, 30));
    for (const entry of changed) {
      const actual = await readTrigger(entry.index);
      if (!sameTrigger(actual, entry.trigger)) {
        const restored = await rollback().catch(() => false);
        throw new WitmodLiveWriteError(
          `${entry.keyId} did not read back the new Actuation/RT values.${
            restored
              ? ' The previous trigger table was restored.'
              : ' Restoring the previous trigger table also failed — reopen the keyboard page and verify the keys by typing.'
          }`,
          restored
        );
      }
    }
    return {
      writtenKeyIds: changed.map(entry => entry.keyId),
      unchangedKeys,
      verifiedKeys: changed.length
    };
  } catch (error) {
    if (error instanceof WitmodLiveWriteError) {
      throw error;
    }
    const restored = await rollback().catch(() => false);
    throw new WitmodLiveWriteError(
      `${error instanceof Error ? error.message : String(error)}${
        restored ? ' The previous trigger table was restored.' : ''
      }`,
      restored
    );
  }
}
