const positions: [string, string, number, number, number, number][] = [
  ['Escape', 'Esc', 22, 41, 15, 35],
  ['Digit1', '1!', 23, 30, 15, 35],
  ['Digit2', '2@', 24, 31, 15, 35],
  ['Digit3', '3#', 25, 32, 15, 35],
  ['Digit4', '4$', 26, 33, 15, 35],
  ['Digit5', '5%', 27, 34, 15, 35],
  ['Digit6', '6^', 28, 35, 15, 35],
  ['Digit7', '7&', 29, 36, 15, 35],
  ['Digit8', '8*', 30, 37, 15, 35],
  ['Digit9', '9(', 31, 38, 15, 35],
  ['Digit0', '0)', 32, 39, 15, 35],
  ['Minus', '-_', 33, 45, 15, 35],
  ['Equal', '=+', 34, 46, 15, 35],
  ['Backspace', 'Back', 36, 42, 15, 73],
  ['Insert', 'Ins', 38, 73, 15, 35],
  ['Tab', 'Tab', 44, 43, 53, 54],
  ['KeyQ', 'Q', 45, 20, 53, 35],
  ['KeyW', 'W', 46, 26, 53, 35],
  ['KeyE', 'E', 47, 8, 53, 35],
  ['KeyR', 'R', 48, 21, 53, 35],
  ['KeyT', 'T', 49, 23, 53, 35],
  ['KeyY', 'Y', 50, 28, 53, 35],
  ['KeyU', 'U', 51, 24, 53, 35],
  ['KeyI', 'I', 52, 12, 53, 35],
  ['KeyO', 'O', 53, 18, 53, 35],
  ['KeyP', 'P', 54, 19, 53, 35],
  ['BracketLeft', '[{', 55, 47, 53, 35],
  ['BracketRight', ']}', 56, 48, 53, 35],
  ['Backslash', '\\|', 58, 49, 53, 54],
  ['Delete', 'Del', 60, 76, 53, 35],
  ['CapsLock', 'Caps', 66, 57, 91, 63],
  ['KeyA', 'A', 68, 4, 91, 35],
  ['KeyS', 'S', 69, 22, 91, 35],
  ['KeyD', 'D', 70, 7, 91, 35],
  ['KeyF', 'F', 71, 9, 91, 35],
  ['KeyG', 'G', 72, 10, 91, 35],
  ['KeyH', 'H', 73, 11, 91, 35],
  ['KeyJ', 'J', 74, 13, 91, 35],
  ['KeyK', 'K', 75, 14, 91, 35],
  ['KeyL', 'L', 76, 15, 91, 35],
  ['Semicolon', ';:', 77, 51, 91, 35],
  ['Quote', '" \'', 78, 52, 91, 35],
  ['Enter', 'Enter', 80, 40, 91, 83],
  ['PageUp', 'PgUp', 82, 75, 91, 35],
  ['ShiftLeft', 'L-Shift', 88, 225, 129, 83],
  ['KeyZ', 'Z', 90, 29, 129, 35],
  ['KeyX', 'X', 91, 27, 129, 35],
  ['KeyC', 'C', 92, 6, 129, 35],
  ['KeyV', 'V', 93, 25, 129, 35],
  ['KeyB', 'B', 94, 5, 129, 35],
  ['KeyN', 'N', 95, 17, 129, 35],
  ['KeyM', 'M', 96, 16, 129, 35],
  ['Comma', ',<', 97, 54, 129, 35],
  ['Period', '.>', 98, 55, 129, 35],
  ['Slash', '/?', 99, 56, 129, 35],
  ['ShiftRight', 'R-Shift', 101, 229, 129, 63],
  ['ArrowUp', 'Up', 103, 82, 129, 35],
  ['PageDown', 'PgDn', 104, 78, 129, 35],
  ['ControlLeft', 'L-Ctrl', 110, 224, 167, 47],
  ['MetaLeft', 'L-Win', 111, 227, 167, 47],
  ['AltLeft', 'L-Alt', 112, 226, 167, 47],
  ['Space', 'Space', 116, 44, 167, 227],
  ['AltRight', 'R-Alt', 119, 230, 167, 35],
  ['KeyFn', 'Fn', 121, 250, 167, 35],
  ['ControlRight', 'R-Ctrl', 122, 228, 167, 35],
  ['ArrowLeft', 'Left', 124, 80, 167, 35],
  ['ArrowDown', 'Down', 125, 81, 167, 35],
  ['ArrowRight', 'Right', 126, 79, 167, 35]
];
const keys = positions.map(([code, label, index, hid, y, width]) => ({
  code,
  label,
  index,
  hid,
  y,
  width
}));
const common = {
  protocol: 'witmod',
  offline: true,
  keys,
  rows: [...new Set(keys.map(k => k.y))].map(y => keys.filter(k => k.y === y)),
  usb: { vendorId: 0x2e3c, productId: 0xc365, usagePage: 0xff1b, usage: 0x91, reportId: 1 },
  // These are editor limits for the simulated HE profile, not KZ hardware claims.
  preview: { unit: 0.01, min: 8, max: 340, slots: 4, advanced: 40, macros: 10, pairs: 20 }
} as const;

export const offlineBoards = [
  { ...common, id: 'win68He', label: 'WIN 68 HE', product: 'SI2828HEARGB', firmware: '3.14.30' },
  { ...common, id: 'win68HeKz', label: 'WIN 68 HE KZ', product: 'SI2828KZHEARGB', firmware: null }
] as const;

export type OfflineBoard = (typeof offlineBoards)[number];
export function getOfflineBoard(id: string | null) {
  return offlineBoards.find(b => b.id === id);
}
