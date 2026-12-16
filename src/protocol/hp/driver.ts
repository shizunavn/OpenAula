import { WIN60_SE_BOARD } from '../../keyboard/registry/models/win60Se.board';
import type { DeviceConfigurationSnapshot } from '../deviceBridge';
import type { KeyboardProtocolDriver } from '../driver';
import type { HydratedKeySettings } from '../hero68/hero68Encoder';
import {
  decodeMacroRemap,
  HP_REMAP_LAYERS,
  type RemapLayer,
  type RemapLayers
} from '../hero68/remap';
import { defaultRgb, mergeRgb, type RgbProfile, type RgbZone } from '../hero68/rgb';
import type { ProfileSlot } from '../hero68/types';
import { HP_ROWS, type HpIdentity } from './codec';
import {
  decodeHpKeyValue,
  getHpKeyCoordinates,
  isHpStandardUsage,
  projectHpKeyPerformance,
  readHpKeymapRow,
  readHpKeyPerformance,
  readHpProfileName,
  readHpSlot,
  readHpSwitch,
  remapHpKey,
  requireHpSlot,
  selectHpSlot,
  updateHpKeyPerformance,
  writeHpProfileName,
  writeHpSwitch,
  writeHpKeyValue
} from './configuration';
import {
  HP_RGB_OFF,
  readHpEffect,
  readHpLightGlobal,
  readHpPalette,
  writeHpEffect,
  writeHpLightGlobal,
  writeHpPrimaryColor
} from './lighting';
import { hpSession, type HpExchange } from './session';
import {
  decodeHpMacroRemap,
  HP_MACRO_BASE,
  isHpMacroValue,
  prepareHpMacro,
  writeHpMacro,
  type HpMacroUpload
} from './macros';

export const HP_BETA_FIRMWARE = '0.1.0.1';
const HP_POLLING_RATES = [8000, 4000, 2000, 1000, 500, 250, 125] as const;

export function supportsHpWrites(identity: HpIdentity | null): boolean {
  return identity?.firmwareVersion === HP_BETA_FIRMWARE;
}

function requireHpWrites(identity: HpIdentity) {
  if (!supportsHpWrites(identity)) throw new Error('WIN60 SE firmware is read-only');
}

function makeDefaultHpRgb(keyIds = WIN60_SE_BOARD.keyIds) {
  const profile = defaultRgb(keyIds);
  profile.keys = {
    ...profile.keys,
    mode: HP_RGB_OFF,
    brightness: 38,
    speed: 72,
    reverse: false
  };
  return profile;
}

async function readRgb(exchange: HpExchange, keyIds?: readonly string[]): Promise<RgbProfile> {
  const base = await readHpEffect(exchange);
  const global = await readHpLightGlobal(exchange);
  const palette = await readHpPalette(exchange);
  const profile = makeDefaultHpRgb(keyIds);
  profile.keys = {
    ...profile.keys,
    mode: base.enabled && (global.flags & 2) !== 0 ? base.mode : HP_RGB_OFF,
    rgb: palette.colors[0],
    brightness: base.brightness,
    speed: base.speed,
    reverse: base.direction === 1
  };
  return profile;
}

async function writeRgb(exchange: HpExchange, keys: RgbZone) {
  const old = await readHpEffect(exchange);
  const enabled = keys.mode !== HP_RGB_OFF;
  await writeHpEffect(exchange, {
    enabled,
    mode: enabled ? keys.mode : old.mode,
    direction: Number(Boolean(keys.reverse)),
    brightness: keys.brightness,
    speed: keys.speed
  });
  if (enabled) await writeHpPrimaryColor(exchange, keys.rgb);
}

async function readKeys(exchange: HpExchange, keyIds: readonly string[]) {
  const performance = new Map<string, HydratedKeySettings>();
  for (const keyId of keyIds) {
    performance.set(keyId, projectHpKeyPerformance(await readHpKeyPerformance(exchange, keyId)));
  }
  return performance;
}

async function readRemaps(exchange: HpExchange, keyIds: readonly string[]): Promise<RemapLayers> {
  const mappings: Record<RemapLayer, Record<string, number>> = { 0: {}, 1: {}, 2: {}, 3: {} };
  const locations = keyIds.map(key => ({ key, coords: getHpKeyCoordinates(key) }));
  const macroValues = new Map<number, number>();
  for (const layer of HP_REMAP_LAYERS) {
    const rows: number[][] = [];
    for (let row = 0; row < HP_ROWS; row++) rows.push(await readHpKeymapRow(exchange, layer, row));
    for (const {
      key,
      coords: [row, col]
    } of locations) {
      const wire = rows[row][col];
      if (isHpMacroValue(wire) && !macroValues.has(wire)) {
        macroValues.set(wire, await decodeHpMacroRemap(exchange, wire));
      }
      mappings[layer][key] = macroValues.get(wire) ?? decodeHpKeyValue(wire);
    }
  }
  return mappings;
}

function savePerformance(snapshot: DeviceConfigurationSnapshot) {
  return hpSession.run(async (exchange, identity) => {
    requireHpWrites(identity);
    if (snapshot.model !== WIN60_SE_BOARD.id) throw new Error('Wrong WIN60 SE profile model');
    const applied = new Map<string, HydratedKeySettings>();
    for (const key of snapshot.keys) {
      await requireHpSlot(exchange, identity, snapshot.profileSlot);
      applied.set(key.keyId, await updateHpKeyPerformance(exchange, key));
    }
    return applied;
  });
}

export function readHpGeneralSettings() {
  return hpSession.run(async exchange => ({
    polling: HP_POLLING_RATES[await readHpSwitch(exchange, 6)] ?? null,
    osModeMac: (await readHpSwitch(exchange, 8)) === 1,
    winLock: (await readHpSwitch(exchange, 2)) === 1,
    sleep: (await readHpLightGlobal(exchange)).sleep
  }));
}

export function setHpBooleanSetting(feature: 2 | 8, enabled: boolean) {
  return hpSession.run(async (exchange, identity) => {
    requireHpWrites(identity);
    await writeHpSwitch(exchange, feature, Number(enabled));
    return enabled;
  });
}

export const HP_SLEEP_OPTIONS = [0, 1, 2, 3, 5, 10, 15, 20, 25, 30, 45, 60, 120] as const;

export function setHpLightingSleep(minutes: number) {
  return hpSession.run(async (exchange, identity) => {
    requireHpWrites(identity);
    if (!HP_SLEEP_OPTIONS.some(option => option === minutes))
      throw new RangeError('Invalid WIN60 SE sleep interval');
    const current = await readHpLightGlobal(exchange);
    if (current.sleep !== minutes) {
      await writeHpLightGlobal(exchange, { flags: current.flags, sleep: minutes });
    }
    return minutes;
  });
}

async function setHpPollingRate(rate: (typeof HP_POLLING_RATES)[number]) {
  const wire = HP_POLLING_RATES.indexOf(rate);
  if (wire < 0) throw new RangeError('Invalid WIN60 SE polling rate');
  try {
    await hpSession.run(async (exchange, identity) => {
      requireHpWrites(identity);
      if ((await readHpSwitch(exchange, 6)) !== wire) await writeHpSwitch(exchange, 6, wire);
    });
  } catch (error) {
    if (hpSession.connected) throw error;
    // A polling change can re-enumerate the USB interface. Reconnect and read
    // the new value, without sending a second persistent write.
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 250));
      if (await hpSession.connect(false)) {
        if ((await hpSession.run(exchange => readHpSwitch(exchange, 6))) === wire) return;
        break;
      }
    }
    throw error;
  }
}

const unavailable = async (): Promise<never> => {
  throw new Error('This feature is unavailable on WIN60 SE beta');
};

export const hpDriver: KeyboardProtocolDriver = {
  family: 'hp',
  transport: { sendHex: unavailable },
  get connected() {
    return hpSession.connected;
  },
  viaService: false,
  pausesHallStreamDuringProfileIo: false,
  requiresRgbHydrationBeforeSave: true,
  getSnapshot: hpSession.getSnapshot,
  subscribe: hpSession.subscribe,
  hasAuthorizedDevice: () => hpSession.hasAuthorizedDevice(),
  connect: requestPermission => hpSession.connect(requestPermission),
  disconnect: () => hpSession.disconnect(),
  detectModel: async () => (hpSession.connected ? 'win60Se' : null),
  syncPrecision: async () => WIN60_SE_BOARD.performance.distanceUnitMm,
  resolveConnectedModel: (detectedModel, fallbackModel) => detectedModel ?? fallbackModel,
  sendLiveIdle: async () => {},
  hydrate: (slot, keyIds = WIN60_SE_BOARD.keyIds) =>
    hpSession.run(async (exchange, identity) => {
      await requireHpSlot(exchange, identity, slot);
      const performance = await readKeys(exchange, keyIds);
      await requireHpSlot(exchange, identity, slot);
      return performance;
    }),
  saveConfiguration: async snapshot => {
    await savePerformance(snapshot);
    return { mode: 'sent', packets: [] };
  },
  savePerformanceAndVerify: savePerformance,
  readProfileSlot: () => hpSession.run(readHpSlot),
  selectProfile: slot =>
    hpSession.run(async (exchange, identity) => {
      requireHpWrites(identity);
      await selectHpSlot(exchange, identity, slot);
    }),
  readProfileName: slot =>
    hpSession.run(async (exchange, identity) =>
      slot < identity.profileCount ? (await readHpProfileName(exchange, slot)) || null : null
    ),
  saveProfileName: (slot, name) =>
    hpSession.run(async (exchange, identity) => {
      requireHpWrites(identity);
      if (slot >= identity.profileCount) throw new RangeError('Unknown WIN60 SE profile');
      await writeHpProfileName(exchange, slot, name);
    }),
  readRemapLayers: keyIds => hpSession.run(exchange => readRemaps(exchange, keyIds)),
  saveRemapChanges: (slot, layers, dirty, _keys, _model, macros) =>
    hpSession.run(async (exchange, identity) => {
      requireHpWrites(identity);
      const verifySlot = () => requireHpSlot(exchange, identity, slot);
      await verifySlot();
      const targets = HP_REMAP_LAYERS.flatMap(layer =>
        WIN60_SE_BOARD.keyIds
          .filter(id => dirty.has(`${layer}:${id}`))
          .map(id => ({ layer, id, value: layers[layer]?.[id] }))
      );
      if (targets.length !== dirty.size) throw new Error('Unknown WIN60 SE remap target');
      const uploads = new Map<number, { upload: HpMacroUpload; bindingValue: number }>();
      const changes: { layer: RemapLayer; id: string; value: number; macro: boolean }[] = [];
      for (const target of targets) {
        const { layer, id, value } = target;
        if (value === undefined || !Number.isInteger(value))
          throw new Error('WIN60 SE remap value is missing');
        const binding = decodeMacroRemap(value);
        if (binding) {
          const macro = macros?.[binding.macroIndex];
          if (!macro) throw new Error('WIN60 SE macro is missing from the local library');
          const prior = uploads.get(binding.macroIndex);
          if (prior && prior.bindingValue !== value)
            throw new Error('A WIN60 SE macro slot has one playback mode');
          if (!prior)
            uploads.set(binding.macroIndex, {
              upload: await prepareHpMacro(exchange, binding, macro),
              bindingValue: value
            });
          changes.push({ layer, id, value: HP_MACRO_BASE + binding.macroIndex, macro: true });
        } else {
          if (value !== 0 && value !== 1 && !isHpStandardUsage(value)) {
            throw new Error('Unsupported WIN60 SE remap action');
          }
          changes.push({ layer, id, value, macro: false });
        }
      }
      for (const { upload } of uploads.values()) await writeHpMacro(exchange, upload, verifySlot);
      for (const { layer, id, value, macro } of changes) {
        await verifySlot();
        if (macro) await writeHpKeyValue(exchange, layer, id, value);
        else await remapHpKey(exchange, layer, id, value);
      }
    }),
  readRgbProfile: (slot, keyIds, _model, draft) =>
    hpSession.run(async (exchange, identity) => {
      await requireHpSlot(exchange, identity, slot);
      const baseline = await readRgb(exchange, keyIds);
      return { baseline, current: mergeRgb(baseline, draft?.rgb, draft?.rgbDirty) };
    }),
  saveRgb: (draft, options) =>
    hpSession.run(async (exchange, identity) => {
      requireHpWrites(identity);
      const slot: ProfileSlot = options?.slot ?? (await readHpSlot(exchange, identity));
      await requireHpSlot(exchange, identity, slot);
      await writeRgb(exchange, draft.keys);
      const readback = await readRgb(exchange, options?.keyIds);
      options?.onBaselineUpdate?.(readback);
      return readback;
    }),
  saveAdvancedBindings: unavailable,
  setPollingRate: setHpPollingRate,
  setWinLock: enabled => setHpBooleanSetting(2, enabled),
  setOsMode: enabled => setHpBooleanSetting(8, enabled),
  defaultRgb: makeDefaultHpRgb
};
