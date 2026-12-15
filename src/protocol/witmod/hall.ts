import { frame, byte, pages } from './frame';

export type Trigger = {
  mode: 0 | 12 | 13;
  travel: number;
  down: number;
  up: number;
};

const MAX_INDEX = 131;
const MASK_COLS = 22;
const MAX_VALUE = 340;
const PAYLOAD_BYTES = 63;

function isMode(value: number): value is Trigger['mode'] {
  return value === 0 || value === 12 || value === 13;
}

function isIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_INDEX;
}

function isTriggerValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_VALUE;
}

export function encodeTrigger(indices: number[], t: Trigger): Uint8Array {
  if (!Array.isArray(indices) || indices.length === 0) {
    throw new Error('indices must be a non-empty array');
  }
  if (t === null || typeof t !== 'object') {
    throw new Error('invalid trigger');
  }
  if (!isMode(t.mode)) {
    throw new Error('invalid trigger mode');
  }
  if (!isTriggerValue(t.travel) || !isTriggerValue(t.down) || !isTriggerValue(t.up)) {
    throw new Error('trigger values must be integers in 0..340');
  }

  const selected = new Set<number>();
  for (const index of indices) {
    if (!isIndex(index)) {
      throw new Error('index must be an integer in 0..131');
    }
    if (selected.has(index)) {
      throw new Error('indices must be unique');
    }
    selected.add(index);
  }

  const p = frame(33);
  p[4] = byte(24);
  p[5] = byte(t.mode);

  for (const index of indices) {
    const maskOffset = 6 + (index % MASK_COLS);
    const bit = Math.floor(index / MASK_COLS);
    p[maskOffset] = byte(p[maskOffset]! | (1 << bit));
  }

  const travelLow = t.travel & 0xff;
  const travelHigh = t.travel >>> 8;
  p[28] = byte(travelLow);
  p[29] = byte(travelLow);
  p[30] = byte(t.down & 0xff);
  p[31] = byte(t.up & 0xff);
  p[32] = byte(travelHigh);
  p[33] = byte(travelHigh);
  p[34] = byte(t.down >>> 8);
  p[35] = byte(t.up >>> 8);

  return p;
}

export function decodeTrigger(p: Uint8Array, index: number): Trigger {
  if (!(p instanceof Uint8Array) || p.length !== PAYLOAD_BYTES) {
    throw new Error('payload must be a 63-byte Uint8Array');
  }
  if (!isIndex(index)) {
    throw new Error('index must be an integer in 0..131');
  }
  if (p[0] !== 33 || p[4] !== 12 || p[5] !== 5) {
    throw new Error('unexpected trigger payload header');
  }

  const row = Math.floor(index / MASK_COLS);
  const col = index % MASK_COLS;
  if (p[15] !== row || p[16] !== col) {
    throw new Error('row/column does not match index');
  }

  const mode = p[6]!;
  if (!isMode(mode)) {
    throw new Error('invalid trigger mode');
  }

  const travel = p[7]! | (p[11]! << 8);
  const down = p[9]! | (p[13]! << 8);
  const up = p[10]! | (p[14]! << 8);
  if (!isTriggerValue(travel) || !isTriggerValue(down) || !isTriggerValue(up)) {
    throw new Error('trigger value out of range');
  }

  return { mode, travel, down, up };
}

export function encodeDeadband(data: Uint8Array): Uint8Array[] {
  if (!(data instanceof Uint8Array) || data.length !== 264) {
    throw new Error('deadband data must be 264 bytes');
  }
  return pages(38, 1, data, 58);
}

export function encodeSwitches(data: Uint8Array): Uint8Array[] {
  if (!(data instanceof Uint8Array) || data.length !== 132) {
    throw new Error('switch data must be 132 bytes');
  }
  return pages(37, 1, data, 58);
}
