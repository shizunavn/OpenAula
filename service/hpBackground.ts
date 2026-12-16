import { CustomRgbEngine } from '../src/keyboard/customRgb';
import { WIN60_SE_BOARD } from '../src/keyboard/registry/models/win60Se.board';
import type { RgbProfile } from '../src/protocol/hero68/rgb';
import { decodeHpIdentity, hpReplyMatches, type HpIdentity } from '../src/protocol/hp/codec';
import { readHpLightingInfo, readHpLightGlobal } from '../src/protocol/hp/lighting';
import type { HpExchange } from '../src/protocol/hp/session';
import {
  hpLedColors,
  HP_RGB_MIN_FRAME_MS,
  readHpHallSweep,
  readHpLedMap,
  writeHpTemporaryRgb,
  type HpHallData,
  type HpLed,
} from '../src/protocol/hp/streamCodec';
import type { DeviceLock } from './bridge/deviceLock';
import type { NativeBridge } from './bridge/hidBridge';
import { normalizeProfile } from './rgb/profileNormalizer';

type BackgroundMode = 'hall' | 'custom';
type Run = {
  identity: HpIdentity;
  mode: BackgroundMode;
  leds: HpLed[];
  engine?: CustomRgbEngine;
  hall: HpHallData;
  frames: number;
  lastFrame: number;
  started: number;
};

function report(response: string): Uint8Array {
  if (response.startsWith('error:')) throw new Error(response.slice(6));
  if (!/^[0-9a-f]{128}$/i.test(response)) {
    throw new Error('WIN60 SE needs an updated native bridge');
  }
  return Uint8Array.from(Buffer.from(response, 'hex'));
}

export function createHpBackground(bridge: Pick<NativeBridge, 'line'>, { exclusive }: DeviceLock) {
  let run: Run | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let error: string | null = null;
  let transition = false;

  const exchange: HpExchange = async (packet, echoEnd = 3) => {
    const result = report(await bridge.line('hp-request:' + Buffer.from(packet).toString('hex')));
    if (!hpReplyMatches(packet, result, echoEnd)) throw new Error('Invalid WIN60 SE service report');
    return result;
  };

  function status() {
    const fresh = run && !transition && performance.now() - run.lastFrame < 400;
    return {
      owner: run ? 'service' : null,
      firmwareVersion: run?.identity.firmwareVersion ?? null,
      mode: run?.mode ?? null,
      frames: run?.frames ?? 0,
      hall: fresh ? (run?.hall ?? {}) : {},
      transition,
      error,
    };
  }

  async function close() {
    const response = await bridge.line('hp-close');
    if (response !== 'hp-closed') throw new Error('WIN60 SE service could not release the device');
  }

  function schedule(active: Run, token: number) {
    timer = setTimeout(() => void tick(active, token), active.engine ? HP_RGB_MIN_FRAME_MS : 16);
  }

  async function tick(active: Run, token: number) {
    if (token !== generation || active !== run) return;
    try {
      await exclusive(async () => {
        if (token !== generation) return;
        const hall = await readHpHallSweep(exchange, active.frames % 4 === 0, active.hall);
        if (token !== generation) return;
        active.hall = hall;
        if (active.engine) {
          const epoch = performance.now();
          active.engine.setTravel(
            Object.fromEntries(Object.entries(hall).map(([key, sample]) => [key, sample.travelUm / 1000])),
            Object.fromEntries(Object.keys(hall).map(key => [key, { sequence: active.frames, timestampMs: epoch }])),
          );
          active.engine.advance(Math.max(110, epoch - active.started));
          await writeHpTemporaryRgb(exchange, hpLedColors(active.leds, active.engine.frame().keys));
        }
        active.frames++;
        active.lastFrame = performance.now();
      });
      if (token === generation && active === run) schedule(active, token);
    } catch (failure) {
      if (token !== generation) return;
      generation++;
      transition = true;
      error = failure instanceof Error ? failure.message : String(failure);
      try {
        await exclusive(close);
        run = undefined;
      } catch (closeError) {
        error = closeError instanceof Error ? closeError.message : String(closeError);
      } finally {
        active.lastFrame = -Infinity;
        transition = false;
      }
    }
  }

  async function stop() {
    if (transition) throw new Error('WIN60 SE ownership is changing');
    if (!run) return status();
    transition = true;
    ++generation;
    clearTimeout(timer);
    try {
      await exclusive(close);
      run = undefined;
      error = null;
    } finally {
      transition = false;
    }
    return status();
  }

  async function start(mode: unknown, profile: unknown) {
    if (mode !== 'hall' && mode !== 'custom') throw new RangeError('Invalid WIN60 SE service mode');
    if (transition) throw new Error('WIN60 SE ownership is changing');
    const rgb: RgbProfile | null = mode === 'custom' ? normalizeProfile(profile, WIN60_SE_BOARD.keyIds) : null;
    transition = true;
    const token = ++generation;
    clearTimeout(timer);
    error = null;
    try {
      const active = await exclusive(async (): Promise<Run> => {
        if (run) await close();
        run = undefined;
        const identity = decodeHpIdentity(report(await bridge.line('hp-open')));
        if (identity.firmwareVersion !== '0.1.0.1') throw new Error('WIN60 SE live beta requires firmware 0.1.0.1');
        const hall = await readHpHallSweep(exchange, true);
        const leds = rgb ? await readHpLedMap(exchange) : [];
        const engine = rgb ? new CustomRgbEngine(rgb, 'win60Se') : undefined;
        if (engine) {
          await readHpLightingInfo(exchange);
          if (((await readHpLightGlobal(exchange)).flags & 2) === 0) {
            throw new Error('Turn on onboard lighting before starting WIN60 SE Custom RGB');
          }
          engine.advance(110);
          await writeHpTemporaryRgb(exchange, hpLedColors(leds, engine.frame().keys), true);
        }
        const now = performance.now();
        return { identity, mode, leds, engine, hall, frames: 1, lastFrame: now, started: now - 110 };
      });
      run = active;
      schedule(active, token);
    } catch (failure) {
      run = undefined;
      await exclusive(close).catch(() => {});
      error = failure instanceof Error ? failure.message : String(failure);
      throw failure;
    } finally {
      transition = false;
    }
    return status();
  }

  return { status, start, stop };
}
