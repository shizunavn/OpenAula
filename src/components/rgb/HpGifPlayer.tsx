import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { HP_COLUMNS, HP_ROWS } from '../../protocol/hp/codec';
import { decodeHpGif, hpGifLedColors, type HpGifFrame } from '../../protocol/hp/gif';
import { hpLiveStreams } from '../../protocol/hp/live';

export function HpGifPlayer({
  writable,
  active,
  starting,
  error
}: {
  writable: boolean;
  active: boolean;
  starting: boolean;
  error: string | null;
}) {
  const { tr } = useI18n();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<{ file: File; frames?: HpGifFrame[] }>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const currentFrame = useRef<HpGifFrame | undefined>(undefined);
  const frames = result?.file === file ? result?.frames : undefined;
  const supported = typeof ImageDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

  useEffect(() => {
    if (!file || !supported) return;
    const controller = new AbortController();
    void decodeHpGif(file, controller.signal).then(
      decoded => {
        if (!controller.signal.aborted) setResult({ file, frames: decoded });
      },
      () => {
        if (!controller.signal.aborted) setResult({ file });
      }
    );
    return () => controller.abort();
  }, [file, supported]);

  useEffect(() => {
    if (!active) return;
    const stopWhenHidden = () => {
      if (document.hidden) hpLiveStreams.stopRgb();
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => document.removeEventListener('visibilitychange', stopWhenHidden);
  }, [active]);

  useEffect(() => {
    if (!frames) return;
    let index = 0;
    let at = performance.now();
    let timer: ReturnType<typeof setTimeout>;
    let displayed: HpGifFrame | undefined;
    const paint = () => {
      const now = performance.now();
      if (now >= at + frames[index].durationMs) {
        index = (index + 1) % frames.length;
        at = now;
      }
      const frame = frames[index];
      currentFrame.current = frame;
      if (displayed !== frame) {
        canvas.current?.getContext('2d')?.putImageData(frame.pixels, 0, 0);
        displayed = frame;
      }
      if (active) hpLiveStreams.offerRgbFrame(leds => hpGifLedColors(leds, frame.pixels.data));
      timer = setTimeout(paint, Math.min(250, Math.max(0, at + frame.durationMs - now)));
    };
    paint();
    return () => {
      clearTimeout(timer);
      currentFrame.current = undefined;
    };
  }, [active, frames]);

  return (
    <section className="settings-card">
      <h2>{tr('GIF lighting')}</h2>
      <label>
        {tr('Choose a GIF')}
        <input
          type="file"
          accept="image/gif,.gif"
          disabled={active || starting || !supported}
          onChange={event => setFile(event.currentTarget.files?.[0] ?? null)}
        />
      </label>
      {!supported && <p>{tr('GIF decoding is unavailable in this browser.')}</p>}
      {file && !frames && (
        <p role="status">
          {tr(result?.file === file ? 'Could not read this GIF.' : 'Reading GIF…')}
        </p>
      )}
      {frames && (
        <canvas
          ref={canvas}
          width={HP_COLUMNS}
          height={HP_ROWS}
          aria-label={tr('GIF keyboard preview')}
          style={{ width: 'min(100%, 280px)', height: 'auto', imageRendering: 'pixelated' }}
        />
      )}
      <button
        type="button"
        disabled={starting || (!active && (!frames || !writable))}
        onClick={() => {
          if (active) {
            hpLiveStreams.stopRgb();
          } else {
            const frame = currentFrame.current;
            if (frame) void hpLiveStreams.startRgb(leds => hpGifLedColors(leds, frame.pixels.data));
          }
        }}
      >
        {tr(active ? 'Stop GIF' : 'Play GIF on keyboard')}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
