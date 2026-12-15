import { assemble, frame, byte, pages } from './frame';

export type Macro = {
  index: number;
  type: number;
  count: number;
  steps: { hid: number; state: number; type: number; delay: number }[];
};

function requireBytes(value: unknown, length: number, label: string): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new TypeError(`${label} must be a Uint8Array`);
  }
  if (value.length !== length) {
    throw new RangeError(`${label} must contain exactly ${length} bytes`);
  }
  return value;
}

function requireUint16(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new RangeError('Expected an integer in range 0..65535');
  }
  return value;
}

function requireNibble(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 0x0f) {
    throw new RangeError('Expected an integer in range 0..15');
  }
  return value;
}

function writeUint16BE(target: Uint8Array, offset: number, value: number): void {
  const checked = requireUint16(value);
  target[offset] = byte(checked >>> 8);
  target[offset + 1] = byte(checked & 0xff);
}

function encodeMacroRecord(macro: Macro): Uint8Array {
  if (typeof macro !== 'object' || macro === null || Array.isArray(macro)) {
    throw new TypeError('Invalid macro');
  }
  if (!Array.isArray(macro.steps)) {
    throw new TypeError('Macro steps must be an array');
  }
  if (macro.steps.length > 62) {
    throw new RangeError('Macro cannot contain more than 62 steps');
  }

  const steps: { hid: number; state: number; type: number; delay: number }[] = [];
  for (let i = 0; i < macro.steps.length; i += 1) {
    const step = macro.steps[i];
    if (typeof step !== 'object' || step === null || Array.isArray(step)) {
      throw new TypeError('Invalid macro step');
    }
    steps.push({
      hid: byte(step.hid),
      state: requireNibble(step.state),
      type: requireNibble(step.type),
      delay: requireUint16(step.delay)
    });
  }

  const record = new Uint8Array(256);
  record[0] = byte(macro.index);
  record[1] = byte(macro.type);
  record[3] = byte(steps.length * 4);
  writeUint16BE(record, 4, macro.count);

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;
    // Each encoded step carries the next step's delay; the final step has none.
    const nextDelay = i + 1 < steps.length ? steps[i + 1]!.delay : 0;
    const offset = 8 + i * 4;
    record[offset] = step.hid;
    record[offset + 1] = byte((step.state << 4) | step.type);
    writeUint16BE(record, offset + 2, nextDelay);
  }

  return record;
}

export function encodeLayer(layer: 0 | 2, data: Uint8Array): Uint8Array[] {
  if (layer !== 0 && layer !== 2) {
    throw new RangeError('Layer must be 0 or 2');
  }
  return pages(24, layer, requireBytes(data, 528, 'Layer data'), 56);
}

export function encodeMacros(slots: (Macro | null)[]): Uint8Array[] {
  if (!Array.isArray(slots)) {
    throw new TypeError('Macro slots must be an array');
  }
  if (slots.length > 10) {
    throw new RangeError('At most 10 macro slots are supported');
  }

  const result: Uint8Array[] = [];
  for (let slot = 0; slot < 10; slot += 1) {
    let record: Uint8Array;
    if (slot >= slots.length) {
      record = new Uint8Array(256);
    } else {
      const entry = slots[slot] as Macro | null | undefined;
      if (entry === null) {
        record = new Uint8Array(256);
      } else if (entry === undefined) {
        throw new TypeError('Missing macro slot must be null');
      } else {
        record = encodeMacroRecord(entry);
      }
    }
    result.push(...pages(25, slot, record, 58));
  }
  return result;
}

export function encodeAdvanced(slots: Map<number, Uint8Array>): Uint8Array[] {
  if (!(slots instanceof Map)) {
    throw new TypeError('Advanced slots must be a Map');
  }
  for (const [index, record] of slots) {
    if (!Number.isInteger(index) || index < 0 || index >= 40) {
      throw new RangeError('Advanced slot index must be an integer in range 0..39');
    }
    requireBytes(record, 40, 'Advanced record');
  }

  const result: Uint8Array[] = [];
  for (let index = 0; index < 40; index += 1) {
    const page = frame(34);
    page[1] = byte(index);
    page[4] = byte(50);
    const record = slots.get(index);
    if (record !== undefined) {
      page.set(record, 5);
    }
    result.push(page);
  }
  return result;
}

export function encodePairs(pairs: number[][]): Uint8Array[] {
  if (!Array.isArray(pairs)) {
    throw new TypeError('Pairs must be an array');
  }
  if (pairs.length > 20) {
    throw new RangeError('At most 20 pairs are supported');
  }

  const data = new Uint8Array(80);
  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i];
    if (!Array.isArray(pair) || pair.length !== 3) {
      throw new TypeError('Each pair must contain model, hid1, and hid2');
    }
    const offset = i * 4;
    data[offset] = 1;
    data[offset + 1] = byte(pair[0]!);
    data[offset + 2] = byte(pair[1]!);
    data[offset + 3] = byte(pair[2]!);
  }
  return pages(36, 0, data, 40);
}

export function decodeMacro(frames: Uint8Array[], slot: number): Macro | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 10) throw new RangeError('Macro slot');
  const record = assemble(frames, 25, 128 + slot, 256, 58);
  const length = record[3];
  if (length === 0) return null;
  if (length > 248 || length % 4 || record[0] >= 10) throw new Error('Unsupported macro');
  return {
    index: record[0],
    type: record[1],
    count: record[4] * 256 + record[5],
    steps: Array.from({ length: length / 4 }, (_, i) => {
      const j = 8 + i * 4;
      return {
        hid: record[j],
        state: record[j + 1] >> 4,
        type: record[j + 1] & 15,
        delay: i === 0 ? 0 : record[j - 2] * 256 + record[j - 1]
      };
    })
  };
}
