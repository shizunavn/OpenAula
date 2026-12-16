import { WIN60_SE_BOARD } from '../../keyboard/registry/models/win60Se.board';
import { WIN60_SE_FACTORY_HID } from '../../keyboard/registry/models/win60Se.layout';
import { HP_COLUMNS, hpPacket } from './codec';
import {
  decodeHpKeyValue,
  getHpKeyCoordinates,
  hpU16,
  isHpStandardUsage,
  requireHpSlot
} from './configuration';
import { supportsHpWrites } from './driver';
import type { ProfileSlot } from '../hero68/types';
import { hpSession, type HpExchange } from './session';

export const HP_ADVANCED_MODES = {
  DKS: { id: 0xe3, actions: 4, depths: 2 },
  MPT: { id: 0xe4, actions: 3, depths: 3 },
  MT: { id: 0xe6, actions: 2, delay: true },
  SOCD: { id: 0xea, actions: 2, pair: true, mode: true, delay: true },
  TGL: { id: 0xe7, actions: 1, delay: true },
  END: { id: 0xe8, actions: 2, delay: true },
  RS: { id: 0xe2, actions: 2, pair: true, delay: true },
  SnapFlex: { id: 0xf0, actions: 2 },
  SnapTap: { id: 0xf1, actions: 2, pair: true },
  DKP: { id: 0xf3, actions: 2, pair: true },
  DKSH: { id: 0xf2, actions: 4, depths: 2 }
} as const;

export type HpAdvancedMode = keyof typeof HP_ADVANCED_MODES;
export type HpAdvancedDefinition = {
  kind: HpAdvancedMode;
  key: string;
  peer: string;
  actions: number[];
  depths: number[];
  masks: number[];
  delay: number;
  priority: number;
};

export type HpAdvancedSlot = { type: number; data: Uint8Array };
const modes = Object.keys(HP_ADVANCED_MODES) as HpAdvancedMode[];
const keyByPosition = WIN60_SE_BOARD.posToKeyId;

export function defaultHpAdvanced(kind: HpAdvancedMode, key: string): HpAdvancedDefinition {
  return {
    kind,
    key,
    peer: '',
    actions: [WIN60_SE_FACTORY_HID[key] ?? 4, 5, 6, 7].slice(0, HP_ADVANCED_MODES[kind].actions),
    depths: kind === 'MPT' ? [0.8, 1.6, 2.4] : [1, 2.5],
    masks: [8, 4, 2, 1],
    delay: kind === 'MT' || kind === 'TGL' ? 200 : 0,
    priority: 0
  };
}

export function decodeHpAdvancedDefinition(
  key: string,
  slot: HpAdvancedSlot
): HpAdvancedDefinition | null {
  const kind = modes.find(mode => HP_ADVANCED_MODES[mode].id === slot.type);
  if (!kind) return null;
  const d = defaultHpAdvanced(kind, key);
  const bytes = slot.data;
  const action = (offset: number) => decodeHpKeyValue(hpU16(bytes, offset));
  const depth = (offset: number) => hpU16(bytes, offset) / 1000;
  if (kind === 'DKS' || kind === 'DKSH') {
    d.depths = [depth(0), depth(2)];
    d.actions = [4, 8, 12, 16].map(action);
    d.masks = [7, 11, 15, 19].map(index => bytes[index]);
  } else if (kind === 'MPT') {
    d.depths = [0, 4, 8].map(depth);
    d.actions = [2, 6, 10].map(action);
  } else if ('pair' in HP_ADVANCED_MODES[kind]) {
    d.peer = keyByPosition.get(bytes[2] * HP_COLUMNS + bytes[3]) ?? '';
    d.actions = [4, 6].map(action);
    if (kind === 'RS') d.delay = hpU16(bytes, 8);
    else {
      d.priority = hpU16(bytes, 8);
      d.delay = hpU16(bytes, 10);
    }
  } else {
    d.actions = kind === 'TGL' ? [action(0)] : [action(0), action(2)];
    d.delay = hpU16(bytes, kind === 'TGL' ? 2 : 4);
  }
  return d;
}

const u16 = (n: number) => {
  if (!Number.isInteger(n) || n < 0 || n > 0xffff)
    throw new RangeError('Invalid WIN60 SE advanced setting');
  return [n >> 8, n & 255];
};

export function encodeHpAdvancedDefinition(d: HpAdvancedDefinition) {
  const { kind, key, peer, actions, depths, masks, delay, priority } = d;
  const mode = HP_ADVANCED_MODES[kind];
  const coords = getHpKeyCoordinates(key);
  if (key === 'Fn' || ('pair' in mode && (peer === key || peer === 'Fn'))) {
    throw new RangeError('Select distinct WIN60 SE action keys');
  }
  if (
    actions.length !== mode.actions ||
    actions.some(action => !isHpStandardUsage(action) && action !== 0)
  ) {
    throw new RangeError('WIN60 SE advanced keys accept standard key actions');
  }
  const codes = actions.map(action => u16(action ? 0x1000 + action : 0));
  let data: number[];
  if ('depths' in mode) {
    if (
      depths.length !== mode.depths ||
      depths.some(
        (depth, index) =>
          !Number.isFinite(depth) ||
          depth < 0.01 ||
          depth > 4 ||
          (index > 0 && depth <= depths[index - 1])
      )
    ) {
      throw new RangeError('WIN60 SE trigger depths must be increasing');
    }
    const distances = depths.map(depth => u16(Math.round(depth * 1000)));
    if (kind === 'MPT')
      data = distances.flatMap((distance, index) => [...distance, ...codes[index]]);
    else {
      if (
        masks.length !== 4 ||
        masks.some(mask => !Number.isInteger(mask) || mask < 0 || mask > 255)
      ) {
        throw new RangeError('Invalid WIN60 SE DKS action');
      }
      data = [
        ...distances.flat(),
        ...codes.flatMap((action, index) => [
          ...action,
          0,
          kind === 'DKSH' ? [8, 4, 2, 1][index] : masks[index]
        ])
      ];
    }
  } else if ('pair' in mode) {
    const peerCoords = getHpKeyCoordinates(peer);
    const pair = [...coords, ...peerCoords, ...codes.flat()];
    if (kind === 'RS') data = [...pair, ...u16(delay)];
    else {
      const wirePriority = kind === 'SnapTap' ? 0 : kind === 'DKP' ? 2 : priority;
      if (wirePriority > 3) throw new RangeError('Invalid WIN60 SE SOCD mode');
      data = [...pair, ...u16(wirePriority), ...u16(kind === 'SOCD' ? delay : 0)];
    }
  } else {
    data = [...codes.flat(), ...u16(kind === 'SnapFlex' ? 0 : delay)];
  }
  return { type: mode.id, coords, data };
}

async function readAdvanced(exchange: HpExchange, key: string): Promise<HpAdvancedSlot> {
  const [row, col] = getHpKeyCoordinates(key);
  const reply = await exchange(hpPacket(4, 1, 0, row, col, 0), 7);
  return { type: reply[7], data: reply.slice(8) };
}

export function readHpAdvancedKey(slot: ProfileSlot, key: string) {
  return hpSession.run(async (exchange, identity) => {
    await requireHpSlot(exchange, identity, slot);
    return readAdvanced(exchange, key);
  });
}

function sameSlot(a: HpAdvancedSlot, b: HpAdvancedSlot): boolean {
  return a.type === b.type && a.data.every((byte, index) => b.data[index] === byte);
}

export function saveHpAdvancedKey(
  profile: ProfileSlot,
  key: string,
  baseline: HpAdvancedSlot,
  next: HpAdvancedDefinition | null
) {
  return hpSession.run(async (exchange, identity) => {
    if (!supportsHpWrites(identity)) throw new Error('WIN60 SE firmware is read-only');
    const verifySlot = () => requireHpSlot(exchange, identity, profile);
    await verifySlot();
    const current = await readAdvanced(exchange, key);
    if (!sameSlot(baseline, current))
      throw new Error('WIN60 SE advanced key changed since it was read');
    const existing = decodeHpAdvancedDefinition(key, current);
    if (current.type > 0x40 && !existing)
      throw new Error('WIN60 SE key has an unsupported existing action');
    if (next && next.key !== key) throw new RangeError('WIN60 SE advanced key selection changed');
    const replacement = next ? encodeHpAdvancedDefinition(next) : null;
    const deleting =
      existing && (!next || existing.kind !== next.kind || existing.peer !== next.peer);
    if (next?.peer && next.peer !== existing?.peer) {
      const peer = await readAdvanced(exchange, next.peer);
      if (peer.type > 0x40) throw new Error('WIN60 SE second key already has an advanced action');
    }
    if (deleting) {
      for (const binding of [key, existing.peer].filter(Boolean)) {
        await verifySlot();
        const [row, col] = getHpKeyCoordinates(binding);
        if (binding !== key && (await readAdvanced(exchange, binding)).type !== current.type) {
          throw new Error('WIN60 SE paired action changed');
        }
        await exchange(hpPacket(4, 1, 0, row, col, 1, 0, 0), 7);
        if ((await readAdvanced(exchange, binding)).type > 0x40) {
          throw new Error('WIN60 SE advanced key removal failed');
        }
      }
    }
    if (replacement) {
      await verifySlot();
      await exchange(
        hpPacket(4, 1, 0, ...replacement.coords, 1, replacement.type, ...replacement.data),
        7
      );
    }
    const check = await readAdvanced(exchange, key);
    await verifySlot();
    if (
      replacement &&
      (check.type !== replacement.type ||
        replacement.data.some((byte, index) => byte !== check.data[index]) ||
        (next?.peer && (await readAdvanced(exchange, next.peer)).type !== replacement.type))
    ) {
      throw new Error('WIN60 SE advanced action readback mismatch');
    }
    return check;
  });
}
