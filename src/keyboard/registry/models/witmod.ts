import type { HeroKeyDefinition, HeroKeyRow } from '../types';

/**
 * Physical key table for the AULA WIN 68 HE / WIN 68 HE KZ (witmod `0xFF1B:0x91`
 * vendor collection). `index` is the firmware Hall matrix address (`row * 22 + col`)
 * used by trigger, deadband and switch tables. `hid` is the factory HID usage.
 */
export type WitmodKey = {
  code: string;
  label: string;
  index: number;
  hid: number;
  width?: number;
};
const keys = {
  escape: { code: 'Escape', label: 'Esc', index: 22, hid: 41 },
  digit1: { code: 'Digit1', label: '1', index: 23, hid: 30 },
  digit2: { code: 'Digit2', label: '2', index: 24, hid: 31 },
  digit3: { code: 'Digit3', label: '3', index: 25, hid: 32 },
  digit4: { code: 'Digit4', label: '4', index: 26, hid: 33 },
  digit5: { code: 'Digit5', label: '5', index: 27, hid: 34 },
  digit6: { code: 'Digit6', label: '6', index: 28, hid: 35 },
  digit7: { code: 'Digit7', label: '7', index: 29, hid: 36 },
  digit8: { code: 'Digit8', label: '8', index: 30, hid: 37 },
  digit9: { code: 'Digit9', label: '9', index: 31, hid: 38 },
  digit0: { code: 'Digit0', label: '0', index: 32, hid: 39 },
  minus: { code: 'Minus', label: '-_', index: 33, hid: 45 },
  equal: { code: 'Equal', label: '=+', index: 34, hid: 46 },
  backspace: { code: 'Backspace', label: 'Back', index: 36, hid: 42, width: 2 },
  insert: { code: 'Insert', label: 'Ins', index: 38, hid: 73 },
  tab: { code: 'Tab', label: 'Tab', index: 44, hid: 43 },
  keyQ: { code: 'KeyQ', label: 'Q', index: 45, hid: 20 },
  keyW: { code: 'KeyW', label: 'W', index: 46, hid: 26 },
  keyE: { code: 'KeyE', label: 'E', index: 47, hid: 8 },
  keyR: { code: 'KeyR', label: 'R', index: 48, hid: 21 },
  keyT: { code: 'KeyT', label: 'T', index: 49, hid: 23 },
  keyY: { code: 'KeyY', label: 'Y', index: 50, hid: 28 },
  keyU: { code: 'KeyU', label: 'U', index: 51, hid: 24 },
  keyI: { code: 'KeyI', label: 'I', index: 52, hid: 12 },
  keyO: { code: 'KeyO', label: 'O', index: 53, hid: 18 },
  keyP: { code: 'KeyP', label: 'P', index: 54, hid: 19 },
  bracketLeft: { code: 'BracketLeft', label: '[{', index: 55, hid: 47 },
  bracketRight: { code: 'BracketRight', label: ']}', index: 56, hid: 48 },
  backslash: { code: 'Backslash', label: '\\|', index: 58, hid: 49, width: 2 },
  delete: { code: 'Delete', label: 'Del', index: 60, hid: 76 },
  capsLock: { code: 'CapsLock', label: 'Caps', index: 66, hid: 57, width: 2 },
  keyA: { code: 'KeyA', label: 'A', index: 68, hid: 4 },
  keyS: { code: 'KeyS', label: 'S', index: 69, hid: 22 },
  keyD: { code: 'KeyD', label: 'D', index: 70, hid: 7 },
  keyF: { code: 'KeyF', label: 'F', index: 71, hid: 9 },
  keyG: { code: 'KeyG', label: 'G', index: 72, hid: 10 },
  keyH: { code: 'KeyH', label: 'H', index: 73, hid: 11 },
  keyJ: { code: 'KeyJ', label: 'J', index: 74, hid: 13 },
  keyK: { code: 'KeyK', label: 'K', index: 75, hid: 14 },
  keyL: { code: 'KeyL', label: 'L', index: 76, hid: 15 },
  semicolon: { code: 'Semicolon', label: ';:', index: 77, hid: 51 },
  quote: { code: 'Quote', label: '" \'', index: 78, hid: 52 },
  enter: { code: 'Enter', label: 'Enter', index: 80, hid: 40, width: 2 },
  pageUp: { code: 'PageUp', label: 'PgUp', index: 82, hid: 75 },
  shiftLeft: { code: 'ShiftLeft', label: 'L-Shift', index: 88, hid: 225, width: 2 },
  keyZ: { code: 'KeyZ', label: 'Z', index: 90, hid: 29 },
  keyX: { code: 'KeyX', label: 'X', index: 91, hid: 27 },
  keyC: { code: 'KeyC', label: 'C', index: 92, hid: 6 },
  keyV: { code: 'KeyV', label: 'V', index: 93, hid: 25 },
  keyB: { code: 'KeyB', label: 'B', index: 94, hid: 5 },
  keyN: { code: 'KeyN', label: 'N', index: 95, hid: 17 },
  keyM: { code: 'KeyM', label: 'M', index: 96, hid: 16 },
  comma: { code: 'Comma', label: ',<', index: 97, hid: 54 },
  period: { code: 'Period', label: '.>', index: 98, hid: 55 },
  slash: { code: 'Slash', label: '/?', index: 99, hid: 56 },
  shiftRight: { code: 'ShiftRight', label: 'R-Shift', index: 101, hid: 229, width: 2 },
  arrowUp: { code: 'ArrowUp', label: 'Up', index: 103, hid: 82 },
  pageDown: { code: 'PageDown', label: 'PgDn', index: 104, hid: 78 },
  controlLeft: { code: 'ControlLeft', label: 'L-Ctrl', index: 110, hid: 224 },
  metaLeft: { code: 'MetaLeft', label: 'L-Win', index: 111, hid: 227 },
  altLeft: { code: 'AltLeft', label: 'L-Alt', index: 112, hid: 226 },
  space: { code: 'Space', label: 'Space', index: 116, hid: 44, width: 7 },
  altRight: { code: 'AltRight', label: 'R-Alt', index: 119, hid: 230 },
  keyFn: { code: 'KeyFn', label: 'Fn', index: 121, hid: 250 },
  controlRight: { code: 'ControlRight', label: 'R-Ctrl', index: 122, hid: 228 },
  arrowLeft: { code: 'ArrowLeft', label: 'Left', index: 124, hid: 80 },
  arrowDown: { code: 'ArrowDown', label: 'Down', index: 125, hid: 81 },
  arrowRight: { code: 'ArrowRight', label: 'Right', index: 126, hid: 79 }
} satisfies Record<string, WitmodKey>;

export const WITMOD_KEYS: readonly WitmodKey[] = Object.freeze(Object.values(keys));

const layout = (row: readonly WitmodKey[]): HeroKeyRow =>
  row.map((key): HeroKeyDefinition => ({
    id: key.code,
    label: key.label,
    matrixKey: key.index,
    ...(key.width ? { width: key.width } : {})
  }));

/** Five 16U rows; the matrix addresses follow the OEM editor key map. */
export const WITMOD_ROWS: readonly HeroKeyRow[] = Object.freeze([
  layout([
    keys.escape,
    keys.digit1,
    keys.digit2,
    keys.digit3,
    keys.digit4,
    keys.digit5,
    keys.digit6,
    keys.digit7,
    keys.digit8,
    keys.digit9,
    keys.digit0,
    keys.minus,
    keys.equal,
    keys.backspace,
    keys.insert
  ]),
  layout([
    keys.tab,
    keys.keyQ,
    keys.keyW,
    keys.keyE,
    keys.keyR,
    keys.keyT,
    keys.keyY,
    keys.keyU,
    keys.keyI,
    keys.keyO,
    keys.keyP,
    keys.bracketLeft,
    keys.bracketRight,
    keys.backslash,
    keys.delete
  ]),
  layout([
    keys.capsLock,
    keys.keyA,
    keys.keyS,
    keys.keyD,
    keys.keyF,
    keys.keyG,
    keys.keyH,
    keys.keyJ,
    keys.keyK,
    keys.keyL,
    keys.semicolon,
    keys.quote,
    keys.enter,
    keys.pageUp
  ]),
  layout([
    keys.shiftLeft,
    keys.keyZ,
    keys.keyX,
    keys.keyC,
    keys.keyV,
    keys.keyB,
    keys.keyN,
    keys.keyM,
    keys.comma,
    keys.period,
    keys.slash,
    keys.shiftRight,
    keys.arrowUp,
    keys.pageDown
  ]),
  layout([
    keys.controlLeft,
    keys.metaLeft,
    keys.altLeft,
    keys.space,
    keys.altRight,
    keys.keyFn,
    keys.controlRight,
    keys.arrowLeft,
    keys.arrowDown,
    keys.arrowRight
  ])
]);

export const WITMOD_USB = Object.freeze({
  vendorId: 0x2e3c,
  productId: 0xc365,
  usagePage: 0xff1b,
  usage: 0x91,
  reportId: 1
});

/** Editor limits from the OEM web app; not a hardware claim for KZ firmware. */
export const WITMOD_LIMITS = Object.freeze({
  unitMm: 0.01,
  minUnits: 8,
  maxUnits: 340,
  slots: 4,
  advanced: 40,
  macros: 10,
  pairs: 20
});

export type WitmodProductId = 'win68He' | 'win68HeKz';

/**
 * `product` is the USB product string reported by the identity handshake, so the
 * two models keep separate local stores even though they share the key matrix.
 */
export const WITMOD_PRODUCTS: readonly {
  id: WitmodProductId;
  label: string;
  product: string;
  firmware: string | null;
}[] = Object.freeze([
  { id: 'win68He', label: 'AULA WIN 68 HE', product: 'SI2828HEARGB', firmware: '3.14.30' },
  { id: 'win68HeKz', label: 'AULA WIN 68 HE KZ', product: 'SI2828KZHEARGB', firmware: null }
]);

export function getWitmodProduct(id: string) {
  return WITMOD_PRODUCTS.find(product => product.id === id);
}

/**
 * Protocol-level board view used by the offline codecs (`profile`, `hallStream`,
 * `liveHall`) and their fixtures. The UI reads `models/witmod.board` instead.
 */
export type OfflineBoard = {
  id: WitmodProductId;
  label: string;
  product: string;
  firmware: string | null;
  keys: readonly WitmodKey[];
  rows: readonly HeroKeyRow[];
  usb: typeof WITMOD_USB;
  preview: {
    unit: number;
    min: number;
    max: number;
    slots: number;
    advanced: number;
    macros: number;
    pairs: number;
  };
};

export const offlineBoards: readonly OfflineBoard[] = Object.freeze(
  WITMOD_PRODUCTS.map(product => ({
    id: product.id,
    label: product.label,
    product: product.product,
    firmware: product.firmware,
    keys: WITMOD_KEYS,
    rows: WITMOD_ROWS,
    usb: WITMOD_USB,
    preview: {
      unit: WITMOD_LIMITS.unitMm,
      min: WITMOD_LIMITS.minUnits,
      max: WITMOD_LIMITS.maxUnits,
      slots: WITMOD_LIMITS.slots,
      advanced: WITMOD_LIMITS.advanced,
      macros: WITMOD_LIMITS.macros,
      pairs: WITMOD_LIMITS.pairs
    }
  }))
);

export function getOfflineBoard(id: string | null) {
  return offlineBoards.find(board => board.id === id);
}
