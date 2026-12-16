import { WIN60_SE_BOARD } from '../../keyboard/registry/models/win60Se.board';
import type { LightingFrame } from '../../keyboard/lightingPreviewBus';
import type { HallStreamSample, HallStreamState } from '../hero68/hallStream';
import type { RgbColor } from '../hero68/rgb';
import { supportsHpWrites } from './driver';
import { readHpLightGlobal, readHpLightingInfo } from './lighting';
import { hpSession, type HpSession } from './session';
import {
  hpLedColors,
  HP_RGB_MIN_FRAME_MS,
  readHpHallSweep,
  readHpLedMap,
  writeHpTemporaryRgb,
  type HpHallData,
  type HpLed
} from './streamCodec';

const idleHall: HallStreamState = {
  active: false,
  starting: false,
  recovering: false,
  source: 'direct-poll',
  error: null,
  sampleCount: 0,
  frameCount: 0,
  telemetryHz: null,
  samples: {},
  keyTelemetryHz: {}
};
type Snapshot = {
  hall: HallStreamState;
  rgbActive: boolean;
  rgbStarting: boolean;
  rgbError: string | null;
};
const idle: Snapshot = { hall: idleHall, rgbActive: false, rgbStarting: false, rgbError: null };
type HpRgbFrame = LightingFrame | ((leds: readonly HpLed[]) => RgbColor[]);

function frameColors(leds: readonly HpLed[], frame: HpRgbFrame) {
  return typeof frame === 'function' ? frame(leds) : hpLedColors(leds, frame);
}

export function hpHallSamples(
  frame: HpHallData,
  timestampMs: number
): Record<string, HallStreamSample> {
  return Object.fromEntries(
    Object.entries(frame).map(([keyId, cell]) => {
      const distanceMm = cell.travelUm / 1000;
      return [
        keyId,
        {
          keyId,
          pos: cell.position,
          distanceMm,
          visualDistanceMm: Math.min(WIN60_SE_BOARD.performance.defaultMaxTravelMm, distanceMm),
          distanceUnits: cell.travelUm,
          rawAdc: cell.adc,
          pressed: cell.pressed,
          releaseInferred: false,
          timestampMs
        }
      ];
    })
  );
}

export class HpLiveStreams {
  #state = idle;
  #listeners = new Set<() => void>();
  #hallUsers = new Set<'ui' | 'rgb'>();
  #hallTimer?: ReturnType<typeof setTimeout>;
  #hallGeneration = 0;
  #hallData?: HpHallData;
  #previousHallAt = 0;
  #rgbGeneration = 0;
  #rgbTimer?: ReturnType<typeof setTimeout>;
  #rgbPending?: HpRgbFrame;
  #rgbRunning = false;
  #rgbLastStart = 0;
  #ledMap: HpLed[] = [];

  constructor(private readonly session: HpSession) {
    session.subscribe(() => {
      if (session.connected) return;
      this.stopRgb();
      this.#hallUsers.clear();
      this.#stopHall();
    });
  }

  getSnapshot = () => this.#state;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  #publish(values: Partial<Snapshot>) {
    this.#state = { ...this.#state, ...values };
    for (const listener of this.#listeners) listener();
  }

  async startHall(owner: 'ui' | 'rgb' = 'ui') {
    if (!supportsHpWrites(this.session.getSnapshot().identity)) {
      this.#publish({
        hall: { ...idleHall, error: 'WIN60 SE live beta requires firmware 0.1.0.1' }
      });
      return;
    }
    this.#hallUsers.add(owner);
    if (this.#state.hall.active || this.#state.hall.starting) return;
    this.#publish({ hall: { ...idleHall, starting: true } });
    await this.#pollHall(++this.#hallGeneration);
  }

  async stopHall(owner: 'ui' | 'rgb' = 'ui') {
    this.#hallUsers.delete(owner);
    if (this.#hallUsers.size === 0) this.#stopHall();
  }

  #stopHall() {
    this.#hallGeneration++;
    clearTimeout(this.#hallTimer);
    this.#hallData = undefined;
    this.#previousHallAt = 0;
    this.#publish({ hall: idleHall });
  }

  async #pollHall(generation: number) {
    try {
      const frame = await this.session.run(exchange =>
        readHpHallSweep(exchange, this.#state.hall.frameCount % 4 === 0, this.#hallData)
      );
      if (generation !== this.#hallGeneration) return;
      this.#hallData = frame;
      const timestampMs = performance.now();
      const prior = this.#state.hall;
      const elapsed = timestampMs - this.#previousHallAt;
      const telemetryHz = prior.frameCount && elapsed > 0 ? 1000 / elapsed : null;
      const samples = hpHallSamples(frame, timestampMs);
      this.#previousHallAt = timestampMs;
      this.#publish({
        hall: {
          ...idleHall,
          active: true,
          frameCount: prior.frameCount + 1,
          sampleCount: prior.sampleCount + Object.keys(samples).length,
          telemetryHz,
          samples,
          keyTelemetryHz:
            telemetryHz === null
              ? {}
              : Object.fromEntries(Object.keys(samples).map(key => [key, telemetryHz]))
        }
      });
      this.#hallTimer = setTimeout(() => void this.#pollHall(generation), 16);
    } catch (error) {
      if (generation !== this.#hallGeneration && this.session.connected) return;
      this.#hallUsers.clear();
      this.#stopHall();
      this.#publish({
        hall: { ...idleHall, error: error instanceof Error ? error.message : String(error) }
      });
    }
  }

  async startRgb(firstFrame: HpRgbFrame) {
    if (this.#state.rgbStarting || this.#state.rgbActive) return false;
    const generation = ++this.#rgbGeneration;
    this.#publish({ rgbStarting: true, rgbError: null });
    try {
      const leds = await this.session.run(async (exchange, identity) => {
        if (!supportsHpWrites(identity))
          throw new Error('WIN60 SE live beta requires firmware 0.1.0.1');
        await readHpLightingInfo(exchange);
        const global = await readHpLightGlobal(exchange);
        if ((global.flags & 2) === 0)
          throw new Error('Turn on onboard lighting before starting WIN60 SE Custom RGB');
        const map = await readHpLedMap(exchange);
        if (generation !== this.#rgbGeneration) return [];
        await writeHpTemporaryRgb(exchange, frameColors(map, firstFrame), true);
        return map;
      });
      if (generation !== this.#rgbGeneration) return false;
      this.#ledMap = leds;
      this.#rgbLastStart = performance.now();
      this.#publish({ rgbActive: true, rgbStarting: false });
      return true;
    } catch (error) {
      if (generation === this.#rgbGeneration || !this.session.connected) {
        this.stopRgb();
        this.#publish({ rgbError: error instanceof Error ? error.message : String(error) });
      }
      return false;
    }
  }

  offerRgbFrame(frame: HpRgbFrame) {
    if (!this.#state.rgbActive) return;
    this.#rgbPending = frame;
    this.#scheduleRgb();
  }

  #scheduleRgb() {
    if (this.#rgbRunning || this.#rgbTimer !== undefined || !this.#rgbPending) return;
    const generation = this.#rgbGeneration;
    const wait = Math.max(0, HP_RGB_MIN_FRAME_MS - (performance.now() - this.#rgbLastStart));
    this.#rgbTimer = setTimeout(() => {
      this.#rgbTimer = undefined;
      void this.#flushRgb(generation);
    }, wait);
  }

  async #flushRgb(generation: number) {
    if (generation !== this.#rgbGeneration || !this.#state.rgbActive) return;
    this.#rgbRunning = true;
    try {
      await this.session.run(async exchange => {
        if (generation !== this.#rgbGeneration || !this.#rgbPending) return;
        const frame = this.#rgbPending;
        this.#rgbPending = undefined;
        this.#rgbLastStart = performance.now();
        await writeHpTemporaryRgb(exchange, frameColors(this.#ledMap, frame));
      });
    } catch (error) {
      if (generation === this.#rgbGeneration || !this.session.connected) {
        this.stopRgb();
        this.#publish({ rgbError: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      this.#rgbRunning = false;
      this.#scheduleRgb();
    }
  }

  stopRgb() {
    this.#rgbGeneration++;
    clearTimeout(this.#rgbTimer);
    this.#rgbTimer = undefined;
    this.#rgbPending = undefined;
    this.#ledMap = [];
    void this.stopHall('rgb');
    this.#publish({ rgbActive: false, rgbStarting: false, rgbError: null });
  }
}

export const hpLiveStreams = new HpLiveStreams(hpSession);
