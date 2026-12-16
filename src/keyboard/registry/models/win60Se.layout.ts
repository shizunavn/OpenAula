import type { HeroKeyRow } from '../types';

// AULA HUB Device_Pos_60 places keys in visual order. Its WIN default map
// in bNY0bB-R.js supplies the occupied columns in the 5 x 14 sensor matrix.
const layout = [
  [
    ['Escape', 'Esc', 0, 0x29],
    ['Digit1', '1', 1, 0x1e],
    ['Digit2', '2', 2, 0x1f],
    ['Digit3', '3', 3, 0x20],
    ['Digit4', '4', 4, 0x21],
    ['Digit5', '5', 5, 0x22],
    ['Digit6', '6', 6, 0x23],
    ['Digit7', '7', 7, 0x24],
    ['Digit8', '8', 8, 0x25],
    ['Digit9', '9', 9, 0x26],
    ['Digit0', '0', 10, 0x27],
    ['Minus', '-', 11, 0x2d],
    ['Equal', '=', 12, 0x2e],
    ['Backspace', 'Backspace', 13, 0x2a, 2]
  ],
  [
    ['Tab', 'Tab', 0, 0x2b, 1.5],
    ['KeyQ', 'Q', 1, 0x14],
    ['KeyW', 'W', 2, 0x1a],
    ['KeyE', 'E', 3, 0x08],
    ['KeyR', 'R', 4, 0x15],
    ['KeyT', 'T', 5, 0x17],
    ['KeyY', 'Y', 6, 0x1c],
    ['KeyU', 'U', 7, 0x18],
    ['KeyI', 'I', 8, 0x0c],
    ['KeyO', 'O', 9, 0x12],
    ['KeyP', 'P', 10, 0x13],
    ['BracketLeft', '[', 11, 0x2f],
    ['BracketRight', ']', 12, 0x30],
    ['Backslash', '\\', 13, 0x31, 1.5]
  ],
  [
    ['CapsLock', 'Caps', 0, 0x39, 1.75],
    ['KeyA', 'A', 1, 0x04],
    ['KeyS', 'S', 2, 0x16],
    ['KeyD', 'D', 3, 0x07],
    ['KeyF', 'F', 4, 0x09],
    ['KeyG', 'G', 5, 0x0a],
    ['KeyH', 'H', 6, 0x0b],
    ['KeyJ', 'J', 7, 0x0d],
    ['KeyK', 'K', 8, 0x0e],
    ['KeyL', 'L', 9, 0x0f],
    ['Semicolon', ';', 10, 0x33],
    ['Quote', "'", 11, 0x34],
    ['Enter', 'Enter', 13, 0x28, 2.25]
  ],
  [
    ['ShiftLeft', 'Shift', 0, 0xe1, 2.25],
    ['KeyZ', 'Z', 2, 0x1d],
    ['KeyX', 'X', 3, 0x1b],
    ['KeyC', 'C', 4, 0x06],
    ['KeyV', 'V', 5, 0x19],
    ['KeyB', 'B', 6, 0x05],
    ['KeyN', 'N', 7, 0x11],
    ['KeyM', 'M', 8, 0x10],
    ['Comma', ',', 9, 0x36],
    ['Period', '.', 10, 0x37],
    ['Slash', '/', 11, 0x38],
    ['ShiftRight', 'Shift', 13, 0xe5, 2.75]
  ],
  [
    ['ControlLeft', 'Ctrl', 0, 0xe0, 1.25],
    ['MetaLeft', 'Win', 1, 0xe3, 1.25],
    ['AltLeft', 'Alt', 2, 0xe2, 1.25],
    ['Space', '', 6, 0x2c, 6.25],
    ['AltRight', 'Alt', 10, 0xe6, 1.25],
    ['ContextMenu', 'Menu', 11, 0x65, 1.25],
    ['ControlRight', 'Ctrl', 12, 0xe4, 1.25],
    ['Fn', 'Fn', 13, 0xf101, 1.25]
  ]
] as const satisfies readonly (readonly (readonly [string, string, number, number, number?])[])[];

export const WIN60_SE_ROWS: HeroKeyRow[] = layout.map(row =>
  row.map(definition => {
    const [id, label, , , width] = definition;
    return { id, label, width, ...(id === 'Fn' ? { indicator: 'fn' } : {}) };
  })
);

export const WIN60_SE_MATRIX_BY_KEY: Readonly<Record<string, readonly [number, number]>> =
  Object.fromEntries(layout.flatMap((row, index) => row.map(([id, , col]) => [id, [index, col]])));

export const WIN60_SE_FACTORY_HID: Readonly<Record<string, number>> = Object.fromEntries(
  layout.flatMap(row => row.map(([id, , , hid]) => [id, hid]))
);
