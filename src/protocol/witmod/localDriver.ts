import type { BoardDescriptor, HeroDeviceModelId } from '../../keyboard/registry/types';
import { getBoard } from '../../keyboard/registry';
import type { ProfileSlot } from '../hero68/types';
import type { HydratedKeySettings } from '../hero68/hero68Encoder';
import type { AdvancedBinding } from '../hero68/advanced';
import { defaultRgb, mergeRgb, type RgbColor, type RgbProfile } from '../hero68/rgb';
import type { RemapLayers } from '../hero68/remap';
import type { Hero68DeviceSnapshot } from '../hero68/webhid';
import type { DeviceConfigurationSnapshot } from '../deviceBridge';
import type { KeyboardProtocolDriver, SaveConfigurationOutcome } from '../driver';

/**
 * Local profile store for the WIN 68 HE / KZ. These boards speak a vendor protocol
 * (`0xFF1B:0x91`) that is only partially reverse engineered, so the standard UI edits
 * and saves a browser profile here. Hardware writes stay limited to the explicit
 * Live AP/RT action in `./liveWrite`.
 *
 * Records keep the UI data model, not firmware packets: a readback is a real read of
 * what Save persisted, and nothing here pretends a HID session exists.
 */

export type WitmodKeySettings = {
  actuationMm: number;
  rapidTriggerEnabled: boolean;
  splitSensitivity: boolean;
  rapidSensitivityMm: number;
  pressSensitivityMm: number;
  releaseSensitivityMm: number;
  deadzoneEnabled: boolean;
  topDeadzoneMm: number;
  bottomDeadzoneMm: number;
  switchProfile: string;
};

export type WitmodSlotProfile = {
  version: 1;
  product: string;
  slot: ProfileSlot;
  name: string;
  keys: Record<string, WitmodKeySettings>;
  remap: RemapLayers;
  advanced: AdvancedBinding[];
  rgb: RgbProfile;
  updatedAt: number;
};

const STORAGE_PREFIX = ['OpenAula', 'witmod', 'v1'] as const;
const ACTIVE_SLOT_PREFIX = [...STORAGE_PREFIX, 'activeSlot'] as const;

let activeModel: HeroDeviceModelId = 'win68He';
let currentSlot: ProfileSlot = 0;

/** The standard UI is single-board; the selected local model picks the storage product. */
export function setWitmodActiveModel(model: HeroDeviceModelId) {
  if (getBoard(model).protocol === 'witmod') {
    activeModel = model;
  }
}

function boardFor(model?: HeroDeviceModelId) {
  const candidate = model && getBoard(model).protocol === 'witmod' ? model : activeModel;
  const board = getBoard(candidate);
  if (board.protocol !== 'witmod') {
    throw new Error('WITMOD local profiles are only available for WIN 68 HE boards');
  }
  return board;
}

function productOf(model?: HeroDeviceModelId): string {
  const board = boardFor(model);
  const product = board.usb.productNames.find(name => /^SI[0-9A-Z]+$/i.test(name));
  if (!product) {
    throw new Error(`No WITMOD product string registered for ${board.id}`);
  }
  return product;
}

export function witmodStorageKey(slot: ProfileSlot, model?: HeroDeviceModelId): string {
  if (!Number.isInteger(slot) || slot < 0 || slot > 3) {
    throw new RangeError(`Unsupported WITMOD profile slot: ${slot}`);
  }
  return [...STORAGE_PREFIX, productOf(model), slot].join('.');
}

function isRgbColor(value: unknown): value is RgbColor {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255)
  );
}

function normalizeLocalRgb(board: BoardDescriptor, value?: RgbProfile): RgbProfile {
  const defaults = defaultRgb(board.keyIds);
  const keys = value?.keys;
  return {
    ...defaults,
    ...value,
    keys: {
      ...defaults.keys,
      mode:
        board.rgb.keyModes.find(mode => mode.id === keys?.mode)?.id ?? board.rgb.perKeyModeId ?? 0,
      mix: keys?.mix === true,
      rgb: isRgbColor(keys?.rgb) ? keys.rgb : defaults.keys.rgb,
      brightness: Math.round(
        pickNumber(keys?.brightness, board.rgb.maxBrightness, 0, board.rgb.maxBrightness)
      ),
      speed: Math.round(pickNumber(keys?.speed, defaults.keys.speed, 0, board.rgb.maxSpeed)),
      witmod: {
        background: isRgbColor(keys?.witmod?.background) ? keys.witmod.background : [0, 0, 0],
        direction: Math.round(pickNumber(keys?.witmod?.direction, 0, 0, 5))
      }
    },
    side: { ...defaults.side, mode: board.rgb.offModeId ?? defaults.side.mode },
    colors: Object.fromEntries(
      board.keyIds.map(id => {
        const rgb = value?.colors?.[id];
        return [id, isRgbColor(rgb) ? rgb : defaults.colors[id]];
      })
    )
  };
}

export function emptySlotProfile(slot: ProfileSlot, model?: HeroDeviceModelId): WitmodSlotProfile {
  const board = boardFor(model);
  const fallback: WitmodKeySettings = {
    actuationMm: 1.5,
    rapidTriggerEnabled: false,
    splitSensitivity: false,
    rapidSensitivityMm: 0.2,
    pressSensitivityMm: 0.2,
    releaseSensitivityMm: 0.3,
    deadzoneEnabled: true,
    topDeadzoneMm: 0,
    bottomDeadzoneMm: 0,
    switchProfile: board.switches.defaultSwitchId
  };
  return {
    version: 1,
    product: productOf(board.id),
    slot,
    name: `Onboard Profile ${slot}`,
    keys: Object.fromEntries(board.keyIds.map(keyId => [keyId, { ...fallback }])),
    remap: {
      0: { ...board.factoryRemapLayers[0] },
      1: { ...board.factoryRemapLayers[1] },
      2: { ...board.factoryRemapLayers[2] }
    },
    advanced: [],
    rgb: normalizeLocalRgb(board),
    updatedAt: 0
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function pickNumber(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return round2(Math.min(max, Math.max(min, numeric)));
}

function pickBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function pickSwitch(value: unknown, fallback: string, model?: HeroDeviceModelId): string {
  const switches = boardFor(model).switches.switches;
  return typeof value === 'string' && switches.some(option => option.id === value)
    ? value
    : fallback;
}

function sanitizeKeySettings(
  raw: Partial<WitmodKeySettings> | undefined,
  fallback: WitmodKeySettings,
  model?: HeroDeviceModelId
): WitmodKeySettings {
  const perf = boardFor(model).performance;
  const max = perf.defaultMaxTravelMm;
  return {
    actuationMm: pickNumber(raw?.actuationMm, fallback.actuationMm, perf.minActuationMm, max),
    rapidTriggerEnabled: pickBoolean(raw?.rapidTriggerEnabled, fallback.rapidTriggerEnabled),
    splitSensitivity: pickBoolean(raw?.splitSensitivity, fallback.splitSensitivity),
    rapidSensitivityMm: pickNumber(
      raw?.rapidSensitivityMm,
      fallback.rapidSensitivityMm,
      perf.minRapidTriggerMm,
      max
    ),
    pressSensitivityMm: pickNumber(
      raw?.pressSensitivityMm,
      fallback.pressSensitivityMm,
      perf.minRapidTriggerMm,
      max
    ),
    releaseSensitivityMm: pickNumber(
      raw?.releaseSensitivityMm,
      fallback.releaseSensitivityMm,
      perf.minRapidTriggerMm,
      max
    ),
    deadzoneEnabled: pickBoolean(raw?.deadzoneEnabled, fallback.deadzoneEnabled),
    topDeadzoneMm: pickNumber(raw?.topDeadzoneMm, fallback.topDeadzoneMm, 0, 1),
    bottomDeadzoneMm: pickNumber(raw?.bottomDeadzoneMm, fallback.bottomDeadzoneMm, 0, 1),
    switchProfile: pickSwitch(raw?.switchProfile, fallback.switchProfile, model)
  };
}

type LegacyKeyState = {
  colors?: unknown;
  hall?: {
    mode?: number;
    travel?: number;
    down?: number;
    up?: number;
    top?: number;
    bottom?: number;
    switchId?: number;
  };
};

type LegacyProfile = {
  version?: number;
  keys?: Record<string, LegacyKeyState>;
  advanced?: unknown;
};

/** WIN 68 HE beta records stored firmware Hall units (0.01 mm) under numeric matrix keys. */
function migrateLegacyProfile(
  raw: LegacyProfile,
  slot: ProfileSlot,
  model?: HeroDeviceModelId
): WitmodSlotProfile {
  const board = boardFor(model);
  const profile = emptySlotProfile(slot, board.id);
  const toMm = (units: number | undefined) =>
    typeof units === 'number' && Number.isFinite(units)
      ? round2(Math.min(board.performance.defaultMaxTravelMm, Math.max(0, units / 100)))
      : 0;
  for (const [rawIndex, state] of Object.entries(raw.keys ?? {})) {
    const keyId = board.posToKeyId.get(Number(rawIndex));
    if (!keyId) continue;
    const color = Array.isArray(state?.colors) ? state.colors[0] : undefined;
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) {
      profile.rgb.colors[keyId] = [
        parseInt(color.slice(1, 3), 16),
        parseInt(color.slice(3, 5), 16),
        parseInt(color.slice(5, 7), 16)
      ];
    }
    const hall = state?.hall;
    if (!hall) continue;
    const mode = hall.mode ?? 0;
    profile.keys[keyId] = sanitizeKeySettings(
      {
        actuationMm: toMm(hall.travel) || 1.5,
        rapidTriggerEnabled: mode === 12 || mode === 13,
        splitSensitivity: mode === 13,
        rapidSensitivityMm: toMm(hall.down) || profile.keys[keyId].rapidSensitivityMm,
        pressSensitivityMm: toMm(hall.down) || profile.keys[keyId].pressSensitivityMm,
        releaseSensitivityMm: toMm(hall.up) || profile.keys[keyId].releaseSensitivityMm,
        topDeadzoneMm: toMm(hall.top),
        bottomDeadzoneMm: toMm(hall.bottom),
        switchProfile: board.switches.switches.find(option => option.firmwareId === hall.switchId)
          ?.id
      },
      profile.keys[keyId],
      board.id
    );
  }
  return profile;
}

function readSlot(slot: ProfileSlot, model?: HeroDeviceModelId): WitmodSlotProfile {
  const board = boardFor(model);
  const fallback = emptySlotProfile(slot, board.id);
  let raw: string | null = null;
  try {
    raw = globalThis.localStorage?.getItem(witmodStorageKey(slot, board.id)) ?? null;
  } catch {
    return fallback;
  }
  if (!raw) {
    return fallback;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (typeof parsed !== 'object' || parsed === null || !('keys' in parsed)) {
    return fallback;
  }
  const record = parsed as Record<string, unknown> & LegacyProfile;
  if (
    record.version !== 1 ||
    typeof record.keys !== 'object' ||
    record.keys === null ||
    Array.isArray(record.keys)
  ) {
    return migrateLegacyProfile(record, slot, board.id);
  }
  const storedKeys = record.keys as Record<string, Partial<WitmodKeySettings>>;
  const remap = (record.remap ?? {}) as Partial<RemapLayers>;
  return {
    ...fallback,
    name: typeof record.name === 'string' ? record.name : fallback.name,
    keys: Object.fromEntries(
      board.keyIds.map(keyId => [
        keyId,
        sanitizeKeySettings(storedKeys[keyId], fallback.keys[keyId], board.id)
      ])
    ),
    remap: {
      0: { ...fallback.remap[0], ...(remap[0] ?? {}) },
      1: { ...fallback.remap[1], ...(remap[1] ?? {}) },
      2: { ...fallback.remap[2], ...(remap[2] ?? {}) }
    },
    advanced: Array.isArray(record.advanced)
      ? (record.advanced as AdvancedBinding[])
      : fallback.advanced,
    rgb: normalizeLocalRgb(board, record.rgb as RgbProfile | undefined),
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0
  };
}

function writeSlot(profile: WitmodSlotProfile, model?: HeroDeviceModelId): WitmodSlotProfile {
  const next: WitmodSlotProfile = {
    ...profile,
    product: productOf(model),
    updatedAt: Date.now()
  };
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      throw new Error('Local storage is unavailable');
    }
    storage.setItem(witmodStorageKey(next.slot, model), JSON.stringify(next));
  } catch (error) {
    throw new Error(
      `Could not store the WIN 68 HE profile locally: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  return next;
}

function toHydrated(settings: WitmodKeySettings): HydratedKeySettings {
  return { ...settings };
}

function fromSnapshotKey(
  key: DeviceConfigurationSnapshot['keys'][number],
  fallback: WitmodKeySettings
): WitmodKeySettings {
  return {
    actuationMm: key.actuationMm,
    rapidTriggerEnabled: key.rapidTriggerEnabled,
    splitSensitivity: key.splitSensitivity,
    rapidSensitivityMm: key.rapidSensitivityMm,
    pressSensitivityMm: key.pressSensitivityMm,
    releaseSensitivityMm: key.releaseSensitivityMm,
    deadzoneEnabled: key.deadzoneEnabled,
    topDeadzoneMm: key.topDeadzoneMm,
    bottomDeadzoneMm: key.bottomDeadzoneMm,
    switchProfile: key.switchProfile ?? fallback.switchProfile
  };
}

export const witmodLocalDriver: KeyboardProtocolDriver = {
  family: 'witmod',
  transport: {
    sendHex: async () => {
      throw new Error('WIN 68 HE has no verified bulk-write transport');
    }
  },
  connected: false,
  viaService: false,
  pausesHallStreamDuringProfileIo: false,
  requiresRgbHydrationBeforeSave: false,
  getSnapshot: (): Hero68DeviceSnapshot => ({
    state: 'disconnected',
    deviceName: '',
    detectedModel: null,
    error: null
  }),
  subscribe: () => () => {},
  hasAuthorizedDevice: async () => false,
  connect: async () => false,
  disconnect: async () => {},
  detectModel: async () => null,
  syncPrecision: async () => 0.01,
  resolveConnectedModel: (detectedModel, fallbackModel) => detectedModel ?? fallbackModel,
  sendLiveIdle: async () => {},
  hydrate: async (slot, keyIds, model) => {
    currentSlot = slot;
    const profile = readSlot(slot, model);
    const ids = keyIds ?? boardFor(model).keyIds;
    return new Map(
      ids
        .filter(keyId => profile.keys[keyId])
        .map(keyId => [keyId, toHydrated(profile.keys[keyId])])
    );
  },
  saveConfiguration: async (): Promise<SaveConfigurationOutcome> => {
    throw new Error('WIN 68 HE configuration is written per key, not as a bulk snapshot');
  },
  savePerformanceAndVerify: async snapshot => {
    currentSlot = snapshot.profileSlot;
    const profile = readSlot(snapshot.profileSlot, snapshot.model);
    const fresh = emptySlotProfile(snapshot.profileSlot, snapshot.model);
    for (const key of snapshot.keys) {
      const fallback = profile.keys[key.keyId] ?? fresh.keys[key.keyId];
      if (!fallback) {
        continue;
      }
      profile.keys[key.keyId] = sanitizeKeySettings(
        fromSnapshotKey(key, fallback),
        fallback,
        snapshot.model
      );
    }
    const stored = writeSlot(profile, snapshot.model);
    return new Map(
      snapshot.keys
        .filter(key => stored.keys[key.keyId])
        .map(key => [key.keyId, toHydrated(stored.keys[key.keyId])])
    );
  },
  selectProfile: async slot => {
    currentSlot = slot;
    try {
      globalThis.localStorage?.setItem(activeSlotKey(), String(slot));
    } catch {
      // A blocked storage backend must not break slot switching in memory.
    }
  },
  readProfileSlot: async () => currentSlot,
  readProfileName: async slot => readSlot(slot).name,
  saveProfileName: async (slot, name) => {
    writeSlot({ ...readSlot(slot), name });
  },
  readRemapLayers: async (keyIds, model) => {
    const profile = readSlot(currentSlot, model);
    const layers: RemapLayers = { 0: {}, 1: {}, 2: {} };
    for (const keyId of keyIds) {
      for (const layer of [0, 1, 2] as const) {
        const value = profile.remap[layer]?.[keyId];
        if (typeof value === 'number') {
          layers[layer][keyId] = value;
        }
      }
    }
    return layers;
  },
  saveRemapChanges: async (slot, layers, dirtyRemaps, keyIds, model) => {
    currentSlot = slot;
    const profile = readSlot(slot, model);
    const ids = keyIds ?? boardFor(model).keyIds;
    for (const keyId of ids) {
      for (const layer of [0, 1, 2] as const) {
        const value = layers[layer]?.[keyId];
        if (dirtyRemaps.has(`${layer}:${keyId}`) && typeof value === 'number') {
          profile.remap[layer][keyId] = value;
        }
      }
    }
    writeSlot(profile, model);
  },
  readAdvancedBindings: async model => readSlot(currentSlot, model).advanced,
  saveAdvancedBindings: async (slot, bindings, _baseline, model) => {
    currentSlot = slot;
    return writeSlot({ ...readSlot(slot, model), advanced: bindings }, model).advanced;
  },
  readRgbProfile: async (slot, _keyIds, model, draft) => {
    const board = boardFor(model);
    const baseline = readSlot(slot, board.id).rgb;
    return {
      baseline,
      current: draft?.rgb
        ? normalizeLocalRgb(board, mergeRgb(baseline, draft.rgb, draft.rgbDirty))
        : baseline
    };
  },
  saveRgb: async (draft, options) => {
    const slot = options?.slot ?? currentSlot;
    const board = boardFor(options?.model);
    const rgb = normalizeLocalRgb(board, draft);
    writeSlot({ ...readSlot(slot, board.id), rgb }, board.id);
    options?.onBaselineUpdate?.(rgb);
    return rgb;
  },
  cacheSlotRgb: () => {},
  setPollingRate: async () => {
    throw new Error('Polling rate is not writable for WIN 68 HE');
  },
  setWinLock: async () => {
    throw new Error('Win Lock is not supported by the WIN 68 HE protocol');
  },
  setOsMode: async () => {
    throw new Error('OS mode is not supported by the WIN 68 HE protocol');
  },
  defaultRgb: () => normalizeLocalRgb(boardFor())
};

function activeSlotKey(model?: HeroDeviceModelId): string {
  return [...ACTIVE_SLOT_PREFIX, productOf(model)].join('.');
}

export function readWitmodSlotForLive(
  slot: ProfileSlot,
  model?: HeroDeviceModelId
): WitmodSlotProfile {
  return readSlot(slot, model);
}
