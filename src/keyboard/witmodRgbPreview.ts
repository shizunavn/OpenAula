import type { RgbColor } from '../protocol/hero68/rgb';
import { WITMOD_RGB_MAX_BRIGHTNESS, WITMOD_RGB_MAX_SPEED } from './registry/models/witmodRgb';

/**
 * Deterministic simulation of the witmod (WIN 68 HE / KZ) built-in LED effects.
 * Timing and pattern shapes are approximations of the OEM editor, not a
 * bit-exact firmware preview, and no KZ effect has been confirmed on hardware.
 */

/** Key centers in keycap units; `BoardDescriptor.keyCoordinates` is the source. */
export type WitmodRgbKeyLayout = Readonly<Record<string, readonly [number, number]>>;

/** A simulated key press. Reactive effects only need the key and the press time. */
export type WitmodRgbPress = { keyId: string; atMs: number };

export type WitmodRgbPreviewInput = {
  /** Firmware effect ID from `WitmodRgbMode.firmwareId`; null means Off. */
  firmwareId: number | null;
  layout: WitmodRgbKeyLayout;
  /** `keys.rgb`: the single-color foreground. */
  foreground: RgbColor;
  /** `keys.witmod.background`; defaults to black. */
  background?: RgbColor;
  /** `keys.mix`: multi-color firmware palette instead of one foreground color. */
  fullColor?: boolean;
  /** `keys.witmod.direction`: 0 right, 1 left, 2 up, 3 down, 4 outward, 5 inward. */
  direction?: number;
  /** Brightness code 0..4. */
  brightness: number;
  /** Speed code 0..4. */
  speed: number;
};

export type WitmodRgbPreviewState = {
  /** Animation clock; the same input and state always render the same frame. */
  timeMs: number;
  presses?: readonly WitmodRgbPress[];
};

export type WitmodRgbAnimationKind = 'off' | 'static' | 'continuous' | 'event';

/** Direction labels indexed by the firmware direction code. */
export const WITMOD_RGB_DIRECTIONS = [
  'Right',
  'Left',
  'Upward',
  'Downward',
  'Outward',
  'Inward'
] as const;
/** A simulated press fades out over this long. */
export const WITMOD_RGB_PRESS_DECAY_MS = 900;
/** The UI may stop its animation loop once no press is younger than this. */
export const WITMOD_RGB_PRESS_WINDOW_MS = 2400;

const EVENT_MODES = new Set([6, 8, 11, 12]);
const CONTINUOUS_MODES = new Set([1, 2, 3, 4, 7, 9, 14, 15, 16]);
const SPEED_PERIOD_MS = [7200, 5400, 4000, 2800, 1800];
const TAU = Math.PI * 2;

type Point = { x: number; y: number; nx: number; ny: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const fract = (value: number) => value - Math.floor(value);
/** Smooth 0..1 travelling pulse. */
const band = (phase: number) => 0.5 + 0.5 * Math.cos(TAU * fract(phase));

function normalizeDirection(direction: number | undefined) {
  return direction !== undefined && Number.isInteger(direction) && direction >= 0 && direction <= 5
    ? direction
    : 0;
}

/** Stable per-key seed so twinkle/fireworks do not depend on Math.random. */
function keySeed(keyId: string) {
  let seed = 0;
  for (let index = 0; index < keyId.length; index += 1) {
    seed = (seed * 31 + keyId.charCodeAt(index)) % 100003;
  }
  return seed;
}

function hash01(value: number) {
  return fract(Math.sin(value * 12.9898) * 43758.5453);
}

function radial(point: Point) {
  return Math.min(1, Math.hypot((point.nx - 0.5) * 2, (point.ny - 0.5) * 2) / 1.2);
}

function angleOf(point: Point) {
  return Math.atan2((point.ny - 0.5) * 2, (point.nx - 0.5) * 2);
}

/** 0 at the trailing edge of the motion, 1 at the leading edge. */
function directional(point: Point, direction: number) {
  switch (normalizeDirection(direction)) {
    case 1:
      return 1 - point.nx;
    case 2:
      return 1 - point.ny;
    case 3:
      return point.ny;
    case 4:
      return radial(point);
    case 5:
      return 1 - radial(point);
    default:
      return point.nx;
  }
}

function pointsOf(layout: WitmodRgbKeyLayout) {
  const ids = Object.keys(layout);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const id of ids) {
    const [x, y] = layout[id]!;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const points = new Map<string, Point>();
  for (const id of ids) {
    const [x, y] = layout[id]!;
    points.set(id, {
      x,
      y,
      nx: (x - minX) / spanX,
      ny: (y - minY) / spanY
    });
  }
  return { ids, points };
}

function hsvToRgb(hue: number, saturation: number, value: number): RgbColor {
  const h = ((hue % 360) + 360) % 360;
  const s = clamp(saturation, 0, 1);
  const v = clamp(value, 0, 1);
  const chroma = v * s;
  const second = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const offset = v - chroma;
  const [r, g, b] =
    h < 60
      ? [chroma, second, 0]
      : h < 120
        ? [second, chroma, 0]
        : h < 180
          ? [0, chroma, second]
          : h < 240
            ? [0, second, chroma]
            : h < 300
              ? [second, 0, chroma]
              : [chroma, 0, second];
  return [
    Math.round((r + offset) * 255),
    Math.round((g + offset) * 255),
    Math.round((b + offset) * 255)
  ];
}

function pressFade(
  keyId: string,
  presses: readonly WitmodRgbPress[],
  timeMs: number,
  fadeMs: number
) {
  let fade = 0;
  for (const press of presses) {
    if (press.keyId !== keyId) continue;
    const age = timeMs - press.atMs;
    if (age < 0 || age > fadeMs) continue;
    fade = Math.max(fade, Math.pow(1 - age / fadeMs, 1.6));
  }
  return fade;
}

function pressRing(
  point: Point,
  points: ReadonlyMap<string, Point>,
  presses: readonly WitmodRgbPress[],
  timeMs: number,
  durationMs: number,
  inward = false
) {
  let intensity = 0;
  for (const press of presses) {
    const origin = points.get(press.keyId);
    const progress = (timeMs - press.atMs) / durationMs;
    if (!origin || progress < 0 || progress >= 1) continue;
    const radius = (inward ? 1 - progress : progress) * 0.9;
    const distance = Math.hypot(point.nx - origin.nx, point.ny - origin.ny);
    const hit = Math.max(0, 1 - Math.abs(distance - radius) / 0.12);
    intensity = Math.max(intensity, hit * (1 - progress));
  }
  return intensity;
}

/** Which animation loop the UI needs for this firmware effect. */
export function witmodRgbAnimationKind(firmwareId: number | null): WitmodRgbAnimationKind {
  if (firmwareId === null) return 'off';
  if (EVENT_MODES.has(firmwareId)) return 'event';
  if (CONTINUOUS_MODES.has(firmwareId)) return 'continuous';
  return 'static';
}

/** True while a simulated press can still be visible; lets the UI stop its loop. */
export function witmodRgbPressActive(
  presses: readonly WitmodRgbPress[],
  timeMs: number,
  windowMs = WITMOD_RGB_PRESS_WINDOW_MS
) {
  return presses.some(press => timeMs - press.atMs >= 0 && timeMs - press.atMs <= windowMs);
}

export function witmodRgbFrame(
  input: WitmodRgbPreviewInput,
  state: WitmodRgbPreviewState
): Record<string, string> {
  const frame: Record<string, string> = {};
  const { ids, points } = pointsOf(input.layout);
  const brightness =
    clamp(Math.round(input.brightness), 0, WITMOD_RGB_MAX_BRIGHTNESS) / WITMOD_RGB_MAX_BRIGHTNESS;
  const toHex = (color: RgbColor) =>
    '#' +
    color.map(channel => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0')).join('');

  if (brightness <= 0 || input.firmwareId === null) {
    for (const id of ids) frame[id] = '#000000';
    return frame;
  }

  const background = input.background ?? ([0, 0, 0] as RgbColor);
  const fullColor = input.fullColor === true;
  const presses = state.presses ?? [];
  const timeMs = Math.max(0, state.timeMs);
  const speed = clamp(Math.round(input.speed), 0, WITMOD_RGB_MAX_SPEED);
  const periodMs = SPEED_PERIOD_MS[speed] ?? 4000;
  const cycle = timeMs / periodMs;
  const fadeMs = (WITMOD_RGB_PRESS_DECAY_MS * periodMs) / 4000;
  const ringMs = Math.min(WITMOD_RGB_PRESS_WINDOW_MS, fadeMs * 2);
  const direction = normalizeDirection(input.direction);

  const shade = (intensity: number, hue: number): RgbColor => {
    const level = clamp(intensity, 0, 1);
    const color = fullColor ? hsvToRgb(hue, 0.85, 1) : input.foreground;
    return color.map(
      (channel, index) => (channel * level + background[index] * (1 - level)) * brightness
    ) as RgbColor;
  };

  for (const id of ids) {
    const point = points.get(id)!;
    let intensity = 0;
    let hue = 0;

    switch (input.firmwareId) {
      case 0: // Static
        intensity = 1;
        break;
      case 1: {
        // Breath: the whole board pulses, the palette drifts while full color is on.
        const pulse = 0.5 - 0.5 * Math.cos(TAU * cycle);
        intensity = 0.12 + 0.88 * pulse;
        hue = cycle * 180;
        break;
      }
      case 2: {
        // Wave: one travelling band along the selected direction.
        const axis = directional(point, direction);
        intensity = 0.22 + 0.78 * band(axis - cycle);
        hue = axis * 300 + cycle * 360;
        break;
      }
      case 3: {
        // Neon: fixed color columns with a slow breathing sheen.
        intensity = 0.4 + 0.6 * band(point.nx * 3 - cycle);
        hue = point.nx * 140 + cycle * 120;
        break;
      }
      case 4: {
        // Radar: a rotating beam from the board center.
        const sweep = TAU * cycle * (direction === 1 ? -1 : 1);
        const delta = Math.abs(
          Math.atan2(Math.sin(angleOf(point) - sweep), Math.cos(angleOf(point) - sweep))
        );
        intensity = 0.05 + 0.95 * Math.pow(Math.max(0, 1 - delta / 1.15), 2);
        hue = delta * 110;
        break;
      }
      case 6: {
        // Reactive: pressed keys light up and fade out.
        intensity = pressFade(id, presses, timeMs, fadeMs);
        hue = keySeed(id) % 360;
        break;
      }
      case 7: {
        const axis = directional(point, direction === 5 ? 5 : 4);
        intensity = Math.max(
          0.24 + 0.76 * band(axis * 1.5 - cycle),
          pressRing(point, points, presses, timeMs, ringMs, direction === 5)
        );
        hue = axis * 180 + cycle * 90;
        break;
      }
      case 8: {
        intensity = pressRing(point, points, presses, timeMs, ringMs);
        hue = radial(point) * 240 + cycle * 180;
        break;
      }
      case 9: {
        // Twinkle: sparse per-key sparkles over the background.
        const seed = hash01(keySeed(id));
        intensity = 0.03 + 0.97 * Math.pow(Math.max(0, Math.sin(TAU * (cycle + seed))), 10);
        hue = seed * 360;
        break;
      }
      case 11: {
        // Cross: the pressed key and its orthogonal neighbors flash, then fade.
        for (const press of presses) {
          const origin = points.get(press.keyId);
          const age = timeMs - press.atMs;
          if (!origin || age < 0 || age > fadeMs) continue;
          const dx = Math.abs(point.x - origin.x);
          const dy = Math.abs(point.y - origin.y);
          if (dx > 1.1 || dy > 1.1 || (dy > 0 && dx > 0.65)) continue;
          const fade = Math.pow(1 - age / fadeMs, 1.5);
          intensity = Math.max(intensity, fade * (dx + dy === 0 ? 1 : 0.55));
        }
        hue = keySeed(id) % 360;
        break;
      }
      case 12: {
        // Speed Respond: recent press rate raises a directional gradient.
        const recent = presses.filter(press => {
          const age = timeMs - press.atMs;
          return age >= 0 && age <= 1200;
        });
        const rate = Math.min(1, recent.length / 6);
        const axis = directional(point, direction === 3 ? 3 : 2);
        intensity = (0.18 + 0.82 * rate) * (0.4 + 0.6 * axis);
        hue = rate * 160 + axis * 120;
        break;
      }
      case 14: {
        // Auto Ripple: one ring per cycle from a deterministic origin key.
        const index = Math.floor(cycle);
        const progress = fract(cycle);
        const originId = ids[Math.floor(hash01(index + 0.5) * ids.length)];
        const origin = originId ? points.get(originId) : undefined;
        intensity = 0.03;
        if (origin) {
          const distance = Math.hypot(point.nx - origin.nx, point.ny - origin.ny);
          const hit = Math.max(0, 1 - Math.abs(distance - progress * 1.1) / 0.18);
          intensity = Math.max(intensity, hit * (1 - progress));
        }
        hue = hash01(index) * 360;
        break;
      }
      case 15: {
        // Striation: diagonal stripes moving along the selected direction.
        const axis = directional(point, direction);
        intensity = 0.25 + 0.75 * band(axis * 4 - cycle);
        hue = axis * 180 + cycle * 180;
        break;
      }
      case 16: {
        // Fireworks: three overlapping bursts on a fixed schedule.
        let burstHue = 0;
        for (let slot = 0; slot < 3; slot += 1) {
          const shifted = cycle - slot / 3;
          const burst = Math.floor(shifted);
          const progress = fract(shifted);
          if (progress > 0.6) continue;
          const originId = ids[Math.floor(hash01(burst * 3 + slot) * ids.length)];
          const origin = originId ? points.get(originId) : undefined;
          if (!origin) continue;
          const distance = Math.hypot(point.nx - origin.nx, point.ny - origin.ny);
          const radius = (progress / 0.6) * 0.8;
          const spark = Math.max(0, 1 - Math.abs(distance - radius) / 0.14) * (1 - progress / 0.6);
          if (spark > intensity) {
            intensity = spark;
            burstHue = hash01(burst * 7 + slot) * 360;
          }
        }
        intensity = Math.max(intensity, pressRing(point, points, presses, timeMs, ringMs));
        hue = burstHue;
        break;
      }
      default:
        // Unknown firmware effect: hold the foreground so the preview stays visible.
        intensity = 1;
        break;
    }

    frame[id] = toHex(shade(intensity, hue));
  }

  return frame;
}
