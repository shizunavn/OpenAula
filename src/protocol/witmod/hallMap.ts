import { offlineBoards } from '../../keyboard/registry/models/witmod';

const positions = new Set(offlineBoards[0].keys.map(k => k.index));

export function hallIndex(row: number, column: number): number | null {
  if (
    !Number.isInteger(row) ||
    !Number.isInteger(column) ||
    row < 0 ||
    row >= 6 ||
    column < 0 ||
    column >= 22
  )
    return null;
  const index = row * 22 + column;
  return positions.has(index) ? index : null;
}
