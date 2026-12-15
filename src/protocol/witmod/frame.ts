/** Offline payloads only. WebHID ID 1 is never part of these bytes. */
export function byte(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 255) throw new RangeError('uint8');
  return n;
}
export function frame(op: number) {
  const p = new Uint8Array(63);
  p[0] = byte(op);
  return p;
}
export function pages(op: number, selector: number, data: Uint8Array, size: number) {
  if (
    !Number.isInteger(size) ||
    size < 1 ||
    size > 58 ||
    !data.length ||
    data.length > 65536 * size
  )
    throw new RangeError('page');
  return Array.from({ length: Math.ceil(data.length / size) }, (_, i) => {
    const p = frame(op),
      slice = data.subarray(i * size, (i + 1) * size);
    p.set([byte(selector), i >>> 8, i & 255, slice.length], 1);
    p.set(slice, 5);
    return p;
  });
}
export function assemble(
  frames: readonly Uint8Array[],
  op: number,
  selector: number,
  length: number,
  size: number
) {
  if (
    !Number.isInteger(length) ||
    length <= 0 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 58 ||
    frames.length !== Math.ceil(length / size)
  )
    throw new Error('Incomplete response');
  const data = new Uint8Array(length);
  for (const [i, p] of frames.entries()) {
    if (
      p.length !== 63 ||
      p[0] !== op ||
      p[1] !== selector ||
      p[2] * 256 + p[3] !== i ||
      p[4] !== Math.min(size, length - i * size)
    )
      throw new Error('Invalid response');
    data.set(p.subarray(5, 5 + p[4]), i * size);
  }
  return data;
}
