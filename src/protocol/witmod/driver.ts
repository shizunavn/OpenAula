import { offlineBoards, type OfflineBoard } from '../../keyboard/registry/models/witmod';
import { frame, assemble, byte } from './frame';
import { decodeTrigger } from './hall';

type Descriptor = {
  vendorId: number;
  productId: number;
  usagePage: number;
  usage: number;
  reportId: number;
};
export function identifyWitmod(input: Descriptor, p: Uint8Array) {
  if (p.length !== 63 || p[0] !== 13 || p[1] !== 0 || p[3] !== 0 || p[4] !== 50) return null;
  const parts = new TextDecoder().decode(p.slice(5, 55)).split('\0')[0].split(',');
  const board = offlineBoards.find(
    b =>
      b.product === parts[4] &&
      Object.entries(b.usb).every(([k, v]) => input[k as keyof Descriptor] === v)
  );
  if (!board || !/^V\d+\.\d+\.\d+$/.test(parts[5] ?? '')) return null;
  const version = parts[5].slice(1);
  return { board, version, known: board.firmware === version };
}

// Fixture operations only. No transport is accepted, even for identity or reads.
export const witmodDriver = Object.freeze({
  family: 'witmod',
  connected: false,
  permissions: Object.freeze({ read: false, temporary: false, persist: false }),
  connect: async () => false,
  hasAuthorizedDevice: async () => false,
  send(): never {
    throw new Error('Offline only');
  }
});

const samples = {
  identity: [13],
  info: [1],
  musicOn: [23, 0, 0, 0, 2, 1, 1],
  musicOff: [23, 0, 0, 0, 2],
  resetTravel: [33, 0, 0, 0, 24, 6],
  stopTest: [33, 0, 0, 0, 24, 3],
  limits: [33, 0, 0, 0, 24, 4],
  polling: [33, 0, 0, 0, 1, 9],
  base: [24, 128],
  fn: [24, 130],
  fnState: [14],
  effects: [10],
  sideEffects: [2],
  light: [7, 1],
  sideLight: [8, 1],
  banks: [9, 32],
  bank0: [9, 128],
  bank1: [9, 129],
  reset: [20, 0, 0, 0, 1, 1],
  calibrationStop: [33, 0, 0, 0, 24, 16],
  allStop: [33, 0, 0, 0, 24, 8, 1],
  calibrationStart: [33, 0, 0, 0, 24, 15],
  allStart: [33, 0, 0, 0, 24, 8],
  advanced: [34, 128],
  enablePairs: [36, 3, 0, 0, 1, 1],
  disablePairs: [36, 3, 0, 0, 1],
  pairState: [36, 2],
  pairs: [36, 1],
  switches: [37],
  switchMap: [37, 2],
  deadband: [38],
  preset: [33, 0, 0, 0, 0, 17]
} as const;
export function sample(name: keyof typeof samples) {
  const p = frame(samples[name][0]);
  p.set(samples[name]);
  return p;
}
export function utilitySample(kind: 'gamepad' | 'sleep' | 'preset', n: number, seconds = 0) {
  if (kind === 'gamepad' && ![0, 1, 2].includes(n)) throw new RangeError('gamepad');
  if (kind === 'preset' && n !== 1) throw new RangeError('preset');
  const p = frame(kind === 'preset' ? 33 : 20);
  if (kind === 'sleep') {
    if (![n, seconds].every(x => Number.isInteger(x) && x >= 0 && x <= 65535))
      throw new RangeError('sleep');
    p[1] = 1;
    p.set([n >>> 8, n & 255, seconds >>> 8, seconds & 255], 8);
  } else if (kind === 'preset') {
    p[5] = 18;
    p[6] = 1;
  } else {
    p[1] = 3;
    p[4] = 1;
    p[5] = byte(n);
  }
  return p;
}
export function macroRequests() {
  return Array.from({ length: 10 }, (_, i) => {
    const p = frame(25);
    p[1] = 128 + i;
    return p;
  });
}
export function hallRequests(
  board: OfflineBoard,
  kind: 'read' | 'test' | 'calibrate',
  index?: number
) {
  const p = frame(33);
  p[4] = 24;
  if (kind === 'test') {
    p[5] = 2;
    for (const k of board.keys) p[6 + (k.index % 22)] |= 1 << Math.floor(k.index / 22);
    return [p];
  }
  if (kind === 'calibrate' && index === undefined) throw new Error('Missing key');
  const keys = board.keys.filter(k => index === undefined || k.index === index);
  if (!keys.length) throw new Error('Unknown key');
  return keys.map(k => {
    const q = p.slice();
    q.set([kind === 'read' ? 5 : 7, Math.floor(k.index / 22), k.index % 22], 5);
    return q;
  });
}
export function decodeHallTable(board: OfflineBoard, frames: Uint8Array[]) {
  if (frames.length !== board.keys.length) throw new Error('Incomplete Hall table');
  return Object.fromEntries(
    board.keys.map(({ index }, i) => [index, decodeTrigger(frames[i], index)])
  );
}
export function decodeInfo(p: Uint8Array) {
  if (p.length !== 63 || p[0] !== 1 || p[4] !== 17) throw new Error('Invalid info');
  return {
    pairs: p[14] === 1,
    calibration: !!(p[17] & 1),
    custom: !!(p[17] & 2),
    switches: !!(p[17] & 4),
    polling: !!(p[17] & 8),
    deadband: !!(p[17] & 16),
    music: !!(p[17] & 32),
    rollover: !!(p[17] & 128),
    highPrecision: !!(p[18] & 1),
    gamepad: !!(p[18] & 4),
    rs: !!(p[18] & 8),
    rkrt: !!(p[18] & 16)
  };
}
export function decodeLimits(p: Uint8Array, highPrecision: boolean) {
  if (p.length !== 63 || p[0] !== 33 || p[5] !== 4 || p[4] !== 6) throw new Error('Invalid limits');
  const max = p[6] + 256 * p[9],
    min = p[10],
    unit = (p[7] || 10) / (highPrecision ? 1000 : 100);
  if (!min || min > max) throw new Error('Invalid travel range');
  return { max, min, unit };
}
const tables = {
  base: [24, 128, 528, 56],
  fn: [24, 130, 528, 56],
  advanced: [34, 128, 1600, 40],
  pairs: [36, 1, 80, 40],
  switches: [37, 2, 132, 58],
  deadband: [38, 0, 264, 58],
  bank0: [9, 128, 396, 54],
  bank1: [9, 129, 396, 54]
} as const;
export function decodeTable(name: keyof typeof tables, frames: Uint8Array[]) {
  const [op, selector, length, size] = tables[name];
  return assemble(frames, op, selector, length, size);
}
// Captured vendor C34 is exactly six payload bytes. Keep this fixture unpadded.
export function sleepRequest() {
  return Uint8Array.of(20, 2, 0, 0, 0, 0);
}

export function decodeSwitchList(p: Uint8Array) {
  const count = p[5] * 256 + p[6];
  if (p.length !== 63 || p[0] !== 37 || p[1] !== 0 || count > 56 || p[4] !== count + 2)
    throw new Error('Invalid switch list');
  return Array.from(p.subarray(7, 7 + count));
}
export function decodePolling(p: Uint8Array) {
  if (p.length !== 63 || p[0] !== 33 || p[4] !== 2 || p[5] !== 9 || ![1, 2, 4, 8].includes(p[6]))
    throw new Error('Unknown polling code');
  return p[6];
}
