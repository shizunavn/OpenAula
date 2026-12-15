export type Fx = {
  effect: 'solid' | 'wave' | 'breathing' | 'pressure' | 'ripple';
  primary: string;
  secondary: string;
  brightness: number;
  speed: number;
  sync: boolean;
};

type Rgb = [number, number, number];
export type Pulse = { x: number; y: number; at: number };

const TAU = Math.PI * 2;

const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

function parse(hex: string): Rgb {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return [0, 0, 0];
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const u = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
};

const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

function byte(v: number): string {
  const n = Math.round(v);
  const safe = Number.isFinite(n) ? Math.max(0, Math.min(255, n)) : 0;
  return safe.toString(16).padStart(2, '0');
}

export function pixel(
  fx: Fx,
  x: number,
  y: number,
  ms: number,
  depth: number,
  pulses: readonly Pulse[]
): string {
  const a = parse(fx.primary);
  const b = parse(fx.secondary);
  const speed = clamp(fx.speed, 1, 10);
  const d = clamp(depth, 0, 1);
  let color: Rgb;

  if (fx.effect === 'ripple') {
    let intensity = 0;
    for (const pulse of pulses) {
      const age = ms - pulse.at;
      if (age < 0 || age >= 1400) continue;
      const reach = age * (0.006 + speed * 0.0012);
      const dist = Math.hypot(x - pulse.x, y - pulse.y);
      let ring = 0;
      for (let k = 0; k < 3; k++) {
        const radius = reach - k * 1.9;
        if (radius < 0) break;
        const edge = Math.abs(dist - radius) / (1.15 + k * 0.25);
        if (edge < 1) {
          const band = 1 - edge;
          ring += band * band * (3 - 2 * band) * Math.pow(0.55, k);
        }
      }
      intensity = Math.max(intensity, ring * (1 - age / 1400));
    }
    color = mix(b, a, intensity);
  } else {
    if (fx.effect === 'solid') {
      color = a;
    } else if (fx.effect === 'wave') {
      const phase = (x / 16) * TAU - (ms / 1000) * (0.9 + speed * 0.45);
      color = mix(a, b, 0.5 + 0.5 * Math.sin(phase));
    } else if (fx.effect === 'breathing') {
      const pulse = 0.5 + 0.5 * Math.sin((ms / 1000) * (0.7 + speed * 0.38));
      color = scale(a, 0.35 + 0.65 * pulse);
    } else {
      color = mix(b, a, d);
    }

    if (fx.sync && fx.effect !== 'pressure') {
      const soft = d * d * (3 - 2 * d);
      color = scale(color, 1 - 0.3 * d);
      color = mix(color, b, 0.62 * soft);
    }
  }

  const level = clamp(fx.brightness, 0, 100) / 100;
  return `#${byte(color[0] * level)}${byte(color[1] * level)}${byte(color[2] * level)}`;
}

export const defaultFx: Fx = {
  effect: 'wave',
  primary: '#29e7cc',
  secondary: '#713afa',
  brightness: 85,
  speed: 5,
  sync: true
};
export function validateFx(f: Fx) {
  if (
    !f ||
    !['solid', 'wave', 'breathing', 'pressure', 'ripple'].includes(f.effect) ||
    ![f.primary, f.secondary].every(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ||
    !Number.isInteger(f.brightness) ||
    f.brightness < 0 ||
    f.brightness > 100 ||
    !Number.isInteger(f.speed) ||
    f.speed < 1 ||
    f.speed > 10 ||
    typeof f.sync !== 'boolean'
  )
    throw new RangeError('Invalid RGB preview');
}
