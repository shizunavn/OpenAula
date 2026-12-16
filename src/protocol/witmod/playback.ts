import type { OfflineBoard } from '../../keyboard/registry/models/witmod';
import { decodeHallSample } from './hallStream';
import { CYCLE_MS, PATTERN, demoReport } from './demo';
import type { Pulse } from './effects';
import type { Profile } from './profile';

type Sample = NonNullable<ReturnType<typeof decodeHallSample>> & { at: number };
export function parseCapture(text: string, board: OfflineBoard): Sample[] {
  if (text.length > 4000000) throw new RangeError();
  const records = JSON.parse(text);
  if (!Array.isArray(records) || !records.length || records.length > 20000) throw new RangeError();
  let last = 0;
  const indices = new Set(board.keys.map(key => key.index));
  return records.map((row: unknown, i) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new RangeError();
    const { queue, at, kind } = row as { queue?: unknown; at?: unknown; kind?: unknown };
    if (typeof queue !== 'string' || !/^0201[0-9a-f]{126}$/i.test(queue)) throw new RangeError();
    const t = at === undefined ? i * 120 : at;
    if (typeof t !== 'number' || !Number.isFinite(t) || t < last || t > 600000)
      throw new RangeError();
    last = t;
    const sample = decodeHallSample(
      board.usb.reportId,
      Uint8Array.from(queue.slice(4).match(/../g)!, s => parseInt(s, 16))
    );
    if (
      !sample ||
      !indices.has(sample.index) ||
      sample.raw > board.preview.max ||
      (kind !== undefined && sample.kind !== kind)
    )
      throw new RangeError();
    return { ...sample, at: t };
  });
}

export function layout(board: OfflineBoard) {
  return board.rows.flatMap((row, y) => {
    let left = 0;
    return row.map(k => {
      const width = k.width ?? 1;
      const x = left + width / 2;
      left += width;
      return { ...k, index: k.matrixKey ?? -1, x, y };
    });
  });
}
export function demoSamples() {
  const samples: Sample[] = [];
  for (let at = 0; at < CYCLE_MS; at += 15) {
    for (const index of PATTERN) {
      const s = decodeHallSample(1, demoReport(index, at))!;
      samples.push({ ...s, at });
    }
  }
  return samples;
}

export function timeline(
  board: OfflineBoard,
  keys: Profile['keys'],
  records: Sample[],
  kind: 0 | 1 | 2
) {
  const positions = new Map(layout(board).map(k => [k.index, k]));
  const end = records.at(-1)?.at ?? 0;
  const duration = end + 1500;
  // Both producers update 0x2000D870. A release may come from the other producer.
  // Isolated diagnostic channels can miss releases, so only those expire per key.
  const samples = kind === 0 ? records : records.filter(s => s.kind === kind);
  let cursor = 0,
    last = -1;
  const held = new Map<number, Sample>();
  let pulses: Pulse[] = [];
  return (ms: number) => {
    const at = ms % duration;
    const origin = ms - at;
    if (at < last || ms === 0) {
      cursor = 0;
      held.clear();
      pulses = [];
    }
    last = at;
    while (cursor < samples.length && samples[cursor].at <= at) {
      const s = samples[cursor++];
      const previous = held.get(s.index);
      const threshold = keys[s.index]?.hall?.travel;
      const position = positions.get(s.index);
      if (!position || threshold === undefined) continue;
      if (
        s.raw >= threshold &&
        (!previous || (kind !== 0 && s.at - previous.at >= 300) || previous.raw < threshold)
      ) {
        const { x, y } = position;
        pulses.push({ x, y, at: s.at });
      }
      held.set(s.index, s);
    }
    pulses = pulses.slice(-68).filter(p => at - p.at < 1400);
    const depths = new Map<number, number>();
    for (const [index, s] of held)
      if (at - (kind === 0 ? end : s.at) < 300 && s.raw) depths.set(index, s.raw);
    return { depths, pulses: pulses.map(p => ({ ...p, at: p.at + origin })), at: ms };
  };
}
