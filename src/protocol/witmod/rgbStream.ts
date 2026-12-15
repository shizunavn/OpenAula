import { witmodCapabilities } from './capabilities';
import { assemble } from './frame';
import { encodeColors } from './lighting';

export const canStreamRgb = witmodCapabilities.rgb.stream;

// Preview only. Completing a static bank can schedule flash programming.
// This decodes the outbound preview, not device input (see driver.decodeTable).
export const encodeBankPreview = encodeColors;
export function decodeBankPreview(bank: 0 | 1, frames: readonly Uint8Array[]) {
  if (bank !== 0 && bank !== 1) throw new RangeError('Invalid bank');
  return assemble(frames, 9, bank, 396, 54);
}
