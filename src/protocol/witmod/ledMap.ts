import { offlineBoards } from '../../keyboard/registry/models/witmod';

// RGB byte offsets in the logical OEM bank. Physical LED chain order is unknown.
const offsets = new Map(offlineBoards[0].keys.map(k => [k.index, k.index * 3] as const));
export function ledOffset(index: number): number {
  const offset = offsets.get(index);
  if (offset === undefined) throw new RangeError('Unknown LED position');
  return offset;
}
