import {
  HP_COLUMNS,
  HP_PRODUCT_ID,
  HP_REPORT_ID,
  HP_ROWS,
  HP_USAGE,
  HP_USAGE_PAGE,
  HP_VENDOR_ID
} from '../../../protocol/hp/codec';
import { computeKeyCoordinates, keyIdsOf } from '../shared/bytetechCatalog';
import { STANDARD_POLLING_RATES } from '../shared/presets';
import type { BoardDescriptor } from '../types';
import { WIN60_SE_FACTORY_HID, WIN60_SE_MATRIX_BY_KEY, WIN60_SE_ROWS } from './win60Se.layout';
import { WIN60_SE_RGB_MODES } from './win60SeRgb';

const keyIds = keyIdsOf(WIN60_SE_ROWS);
const keyIdToPos = Object.fromEntries(
  Object.entries(WIN60_SE_MATRIX_BY_KEY).map(([key, [row, col]]) => [key, row * HP_COLUMNS + col])
);
const posToKeyId = new Map(Object.entries(keyIdToPos).map(([key, pos]) => [pos, key]));
const maxTravelMm = 4;

export const WIN60_SE_BOARD: BoardDescriptor = {
  id: 'win60Se',
  protocol: 'hp',
  name: 'Win60Se',
  label: 'AULA WIN 60 SE',
  layoutTag: '60%',
  sideTab: false,
  thumbnail: '',
  usb: {
    vendorId: HP_VENDOR_ID,
    productIds: [HP_PRODUCT_ID],
    usagePage: HP_USAGE_PAGE,
    usage: HP_USAGE,
    reportId: HP_REPORT_ID,
    productNames: ['WIN 60 SE', 'AULA WIN 60 SE'],
    deviceUuids: [],
    modelByte: 0
  },
  capabilities: {
    keyCount: keyIds.length,
    rowCount: HP_ROWS,
    widthUnits: 15,
    maxTravelMm,
    writablePollingRate: true,
    hasSideRgb: false,
    sideLedCount: 0,
    maxGamepadBindings: 0,
    maxAdvancedBindings: 0
  },
  switches: {
    defaultSwitchId: 'white',
    allowPerKeySwitch: false,
    travelPolicy: 'switch-with-firmware-cap',
    switches: [
      {
        id: 'white',
        firmwareId: 0,
        name: 'Current switch',
        color: '#e2e8f0',
        travelMm: maxTravelMm
      }
    ]
  },
  performance: {
    distanceUnitMm: 0.001,
    hallUnitsPerMm: 1000,
    defaultMaxTravelMm: maxTravelMm,
    minActuationMm: 0.01,
    minRapidTriggerMm: 0.01,
    rapidTriggerStepMm: 0.01,
    deadzoneRangeMm: [0, 1],
    dksBottomMarginMm: 0.1
  },
  rgb: {
    previewEngine: 'hp',
    colorModel: 'rgb24',
    maxBrightness: 100,
    maxSpeed: 100,
    perKeyModeId: null,
    offModeId: -1,
    keyModes: WIN60_SE_RGB_MODES,
    hasSideRgb: false,
    sideLedCount: 0,
    sideModes: [],
    supportsCustomRgb: true,
    supportsRhythmSync: false
  },
  profiles: { slots: [0, 1, 2, 3], supportsRename: true, supportsAutoSwitch: false },
  advancedKeys: { maxBindings: 0, supportedModes: [], socdOptions: [], dksSupported: false },
  deviceSettings: {
    writablePollingRate: true,
    pollingRates: STANDARD_POLLING_RATES,
    supportsWinLock: true,
    supportsOsMode: true
  },
  rows: WIN60_SE_ROWS,
  keyIds,
  keyIdSet: new Set(keyIds),
  keyCoordinates: computeKeyCoordinates(WIN60_SE_ROWS),
  keyIdToPos,
  posToKeyId,
  validPositions: new Set(posToKeyId.keys()),
  factoryRemapLayers: { 0: { ...WIN60_SE_FACTORY_HID }, 1: {}, 2: {}, 3: {} },
  makeDemoLighting: () => ({})
};
