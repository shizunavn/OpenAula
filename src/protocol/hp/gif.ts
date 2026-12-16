import type { RgbColor } from '../hero68/rgb';
import { HP_COLUMNS, HP_ROWS } from './codec';
import { HP_RGB_MIN_FRAME_MS, type HpLed } from './streamCodec';

export type HpGifFrame = { pixels: ImageData; durationMs: number };

export function hpGifLedColors(leds: readonly HpLed[], pixels: Uint8ClampedArray): RgbColor[] {
  return leds.map(({ position }) => {
    const offset = position * 4;
    const alpha = pixels[offset + 3] / 255;
    return [0, 1, 2].map(channel => Math.round(pixels[offset + channel] * alpha)) as RgbColor;
  });
}

export async function decodeHpGif(file: File, signal: AbortSignal): Promise<HpGifFrame[]> {
  if (file.size > 8 * 1024 * 1024 || file.size < 10) throw new Error('Invalid WIN60 SE GIF size');
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  const header = new DataView(data);
  const signature = new TextDecoder().decode(data.slice(0, 6));
  const width = header.getUint16(6, true);
  const height = header.getUint16(8, true);
  if (!/^GIF8[79]a$/.test(signature) || !width || !height || width * height > 2_000_000) {
    throw new Error('Invalid WIN60 SE GIF dimensions or format');
  }
  const decoder = new ImageDecoder({ data, type: 'image/gif' });
  const abort = () => decoder.close();
  signal.addEventListener('abort', abort, { once: true });
  try {
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount;
    if (!count || count > 300 || count * width * height > 120_000_000) {
      throw new Error('WIN60 SE GIF has too many frames');
    }
    const context = new OffscreenCanvas(HP_COLUMNS, HP_ROWS).getContext('2d');
    if (!context) throw new Error('WIN60 SE GIF preview is unavailable');
    const frames: HpGifFrame[] = [];
    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      try {
        context.clearRect(0, 0, HP_COLUMNS, HP_ROWS);
        context.drawImage(image, 0, 0, HP_COLUMNS, HP_ROWS);
        frames.push({
          pixels: context.getImageData(0, 0, HP_COLUMNS, HP_ROWS),
          durationMs: Math.max(HP_RGB_MIN_FRAME_MS, (image.duration ?? 100_000) / 1000)
        });
      } finally {
        image.close();
      }
    }
    return frames;
  } finally {
    signal.removeEventListener('abort', abort);
    if (!signal.aborted) decoder.close();
  }
}
