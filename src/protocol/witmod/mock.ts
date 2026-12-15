import { ledOffset } from './ledMap';
import { hallIndex } from './hallMap';

const INPUT_BYTES = 63;
const BANK_BYTES = 396;
const HALL_COLUMNS = 22;

function assertPhysicalIndex(index: number): void {
  if (!Number.isInteger(index)) {
    throw new RangeError('Physical index must be an integer');
  }

  const row = Math.floor(index / HALL_COLUMNS);
  const column = index % HALL_COLUMNS;
  if (hallIndex(row, column) !== index) {
    throw new RangeError(`Invalid physical index: ${index}`);
  }
}

function assertByte(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new RangeError('Color components must be byte integers');
  }
}

export function syntheticHall(index: number, raw: number, kind: 1 | 2 = 1): Uint8Array {
  assertPhysicalIndex(index);

  if (!Number.isInteger(raw) || raw < 0 || raw > 0xffff) {
    throw new RangeError('raw must be a uint16 integer');
  }
  if (kind !== 1 && kind !== 2) {
    throw new RangeError('kind must be 1 or 2');
  }

  const input = new Uint8Array(INPUT_BYTES);
  input[0] = 0x21;
  input[4] = kind === 1 ? 3 : 5;
  // Firmware writes 1 at p[5] for both kinds; p[4] is the kind discriminator.
  input[5] = 1;
  input[6] = Math.floor(index / HALL_COLUMNS);
  input[7] = index % HALL_COLUMNS;
  input[8] = raw & 0xff;
  input[9] = raw >>> 8;

  if (kind === 1) {
    input[10] = 255;
    input[11] = 255;
  }

  return input;
}

export function syntheticBank(
  keys: readonly number[],
  color: readonly [number, number, number]
): Uint8Array {
  assertByte(color[0]);
  assertByte(color[1]);
  assertByte(color[2]);

  const bank = new Uint8Array(BANK_BYTES);
  const seen = new Set<number>();

  for (const index of keys) {
    assertPhysicalIndex(index);

    const offset = ledOffset(index);
    if (offset < 0 || offset + 2 >= BANK_BYTES) {
      throw new RangeError(`Index outside bank range: ${index}`);
    }
    if (seen.has(index)) {
      throw new RangeError(`Duplicate index: ${index}`);
    }
    seen.add(index);

    bank[offset] = color[0];
    bank[offset + 1] = color[1];
    bank[offset + 2] = color[2];
  }

  return bank;
}
