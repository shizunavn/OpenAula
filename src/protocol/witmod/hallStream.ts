import { hallIndex } from './hallMap';

export function decodeHallSample(
  reportId: number,
  p: Uint8Array
): { index: number; raw: number; kind: 1 | 2 } | null {
  if (reportId !== 1 || p.length !== 63 || p[0] !== 0x21) {
    return null;
  }

  let kind: 1 | 2;
  if (p[4] === 3 && p[5] === 1) {
    kind = 1;
  } else if (p[4] === 5 && p[5] === 1) {
    kind = 2;
  } else {
    return null;
  }

  const index = hallIndex(p[6]!, p[7]!);
  if (index === null) {
    return null;
  }

  const raw = p[8]! | (p[9]! << 8);
  return { index, raw, kind };
}

export function hallMillimeters(raw: number, unit: number, max: number): number {
  if (!Number.isFinite(unit) || unit <= 0) {
    throw new RangeError('unit must be a positive finite number');
  }
  if (!Number.isInteger(max) || max < 1 || max > 65535) {
    throw new RangeError('max must be an integer between 1 and 65535');
  }
  if (!Number.isInteger(raw) || raw < 0 || raw > max) {
    throw new RangeError('raw must be an integer between 0 and max');
  }
  return raw * unit;
}
