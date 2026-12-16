const win68HeThumb = '/src/assets/win68He.webp';
import { makeDemoLighting } from '../../hero68Layout';
import { computeKeyCoordinates, keyIdsOf } from '../shared/bytetechCatalog';
import { STANDARD_POLLING_RATES, BYTETECH_SOCD_OPTIONS } from '../shared/presets';
import type { BoardDescriptor, BoardProfileSpec, BoardRemapLayers } from '../types';
import {
  WITMOD_KEYS,
  WITMOD_LIMITS,
  WITMOD_PRODUCTS,
  WITMOD_ROWS,
  WITMOD_USB,
  type WitmodProductId
} from './witmod';
import {
  WITMOD_RGB_CUSTOM,
  WITMOD_RGB_MAX_BRIGHTNESS,
  WITMOD_RGB_MAX_SPEED,
  WITMOD_RGB_MODES,
  WITMOD_RGB_OFF
} from './witmodRgb';

const keyIds = keyIdsOf(WITMOD_ROWS);

const KEY_ID_TO_POS: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(WITMOD_KEYS.map(key => [key.code, key.index]))
);

const POS_TO_KEY_ID: ReadonlyMap<number, string> = new Map(
  WITMOD_KEYS.map(key => [key.index, key.code])
);

const KEY_ID_TO_USAGE: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(WITMOD_KEYS.map(key => [key.code, key.hid]))
);

function factoryRemapLayers(): BoardRemapLayers {
  return {
    0: { ...KEY_ID_TO_USAGE },
    1: { ...KEY_ID_TO_USAGE },
    2: { ...KEY_ID_TO_USAGE }
  };
}

/** Firmware switch IDs accepted by the trigger/switch tables (`[1, 3, 5]` observed). */
const WITMOD_SWITCHES = [
  {
    id: 'switch-1' as const,
    firmwareId: 1,
    name: 'Jade Pro',
    color: '#07fd56',
    travelMm: 3.4
  },
  {
    id: 'switch-3' as const,
    firmwareId: 3,
    name: 'Uranus Gaming',
    color: '#6363ff',
    travelMm: 3.4
  },
  {
    id: 'switch-5' as const,
    firmwareId: 5,
    name: 'Magneto King',
    color: '#01c341',
    travelMm: 3.4
  }
];

const PROFILES: BoardProfileSpec = {
  slots: [0, 1, 2, 3],
  supportsRename: true,
  supportsAutoSwitch: false
};

function buildBoard(id: WitmodProductId): BoardDescriptor {
  const product = WITMOD_PRODUCTS.find(entry => entry.id === id);
  if (!product) {
    throw new RangeError(`Unknown witmod product: ${id}`);
  }
  return {
    id,
    protocol: 'witmod',
    localOnly: true,
    name: id === 'win68HeKz' ? 'Win68HeKz' : 'Win68He',
    label: product.label,
    layoutTag: '65%',
    sideTab: false,
    thumbnail: win68HeThumb,
    usb: {
      vendorId: WITMOD_USB.vendorId,
      productIds: [WITMOD_USB.productId],
      usagePage: WITMOD_USB.usagePage,
      usage: WITMOD_USB.usage,
      reportId: WITMOD_USB.reportId,
      productNames: [product.label, product.product],
      deviceUuids: [],
      modelByte: 0
    },
    capabilities: {
      keyCount: keyIds.length,
      rowCount: WITMOD_ROWS.length,
      widthUnits: 16,
      maxTravelMm: WITMOD_LIMITS.maxUnits * WITMOD_LIMITS.unitMm,
      writablePollingRate: false,
      hasSideRgb: false,
      sideLedCount: 0,
      maxGamepadBindings: 0,
      maxAdvancedBindings: WITMOD_LIMITS.advanced
    },
    switches: {
      defaultSwitchId: 'switch-1',
      allowPerKeySwitch: true,
      travelPolicy: 'switch-authoritative',
      switches: WITMOD_SWITCHES
    },
    performance: {
      distanceUnitMm: WITMOD_LIMITS.unitMm,
      hallUnitsPerMm: Math.round(1 / WITMOD_LIMITS.unitMm),
      defaultMaxTravelMm: WITMOD_LIMITS.maxUnits * WITMOD_LIMITS.unitMm,
      minActuationMm: WITMOD_LIMITS.minUnits * WITMOD_LIMITS.unitMm,
      minRapidTriggerMm: WITMOD_LIMITS.minUnits * WITMOD_LIMITS.unitMm,
      rapidTriggerStepMm: WITMOD_LIMITS.unitMm,
      deadzoneRangeMm: [0, 1],
      dksBottomMarginMm: 0.1
    },
    rgb: {
      previewEngine: 'witmod',
      colorModel: 'rgb24',
      maxBrightness: WITMOD_RGB_MAX_BRIGHTNESS,
      maxSpeed: WITMOD_RGB_MAX_SPEED,
      perKeyModeId: WITMOD_RGB_CUSTOM,
      offModeId: WITMOD_RGB_OFF,
      keyModes: WITMOD_RGB_MODES,
      hasSideRgb: false,
      sideLedCount: 0,
      sideModes: [],
      supportsCustomRgb: true,
      supportsRhythmSync: false
    },
    profiles: PROFILES,
    advancedKeys: {
      maxBindings: WITMOD_LIMITS.advanced,
      supportedModes: ['dks', 'mt', 'tgl', 'socd', 'mpt'],
      socdOptions: BYTETECH_SOCD_OPTIONS,
      dksSupported: true
    },
    deviceSettings: {
      writablePollingRate: false,
      pollingRates: STANDARD_POLLING_RATES,
      supportsWinLock: false,
      supportsOsMode: false
    },
    rows: WITMOD_ROWS.map(row => [...row]),
    keyIds,
    keyIdSet: new Set(keyIds),
    keyCoordinates: computeKeyCoordinates(WITMOD_ROWS),
    keyIdToPos: KEY_ID_TO_POS,
    posToKeyId: POS_TO_KEY_ID,
    validPositions: new Set(Object.values(KEY_ID_TO_POS)),
    factoryRemapLayers: factoryRemapLayers(),
    makeDemoLighting
  };
}

export const WIN68_HE_BOARD: BoardDescriptor = buildBoard('win68He');
export const WIN68_HE_KZ_BOARD: BoardDescriptor = buildBoard('win68HeKz');

export const WITMOD_KEY_POSITIONS = KEY_ID_TO_POS;
