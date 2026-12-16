import { frame, byte, pages } from './frame';

export type Light = {
  mode: number;
  brightness: number;
  speed: number;
  foreground: string;
  background: string;
  direction: number;
  fullColor: boolean;
  power: boolean;
};

function parseColor(value: string, field: string): [number, number, number] {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new TypeError(`${field} must be a #rrggbb string`);
  }
  return [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16)
  ];
}

export function encodeLight(light: Light, side = false): Uint8Array {
  if (light === null || typeof light !== 'object') {
    throw new TypeError('light must be an object');
  }
  if (typeof side !== 'boolean') {
    throw new TypeError('side must be a boolean');
  }

  const mode = byte(light.mode);
  const brightness = byte(light.brightness);
  const speed = byte(light.speed);
  const direction = byte(light.direction);
  const foreground = parseColor(light.foreground, 'foreground');
  const background = parseColor(light.background, 'background');

  if (typeof light.fullColor !== 'boolean') {
    throw new TypeError('fullColor must be a boolean');
  }
  if (typeof light.power !== 'boolean') {
    throw new TypeError('power must be a boolean');
  }

  const out = frame(side ? 8 : 7);
  out[4] = 14;
  out[5] = mode;
  out[6] = brightness;
  out[7] = speed;
  out[8] = foreground[0];
  out[9] = foreground[1];
  out[10] = foreground[2];
  out[11] = background[0];
  out[12] = background[1];
  out[13] = background[2];
  out[14] = direction;
  out[15] = light.fullColor ? 1 : 0;
  out[16] = light.power ? 1 : 0;
  return out;
}

export function encodeColors(bank: 0 | 1, data: Uint8Array): Uint8Array[] {
  if (bank !== 0 && bank !== 1) {
    throw new RangeError('bank must be 0 or 1');
  }
  if (!(data instanceof Uint8Array)) {
    throw new TypeError('data must be a Uint8Array');
  }
  if (data.length !== 396) {
    throw new RangeError('data must be exactly 396 bytes');
  }
  return pages(9, bank, data, 54);
}

export function encodePerformance(mask: number, six: boolean): Uint8Array {
  if (!Number.isInteger(mask) || mask < 0 || mask > 15) {
    throw new RangeError('mask must be an integer from 0 to 15');
  }
  if (typeof six !== 'boolean') {
    throw new TypeError('six must be a boolean');
  }

  const out = frame(20);
  out[4] = 1;
  out[12] = mask & 1;
  out[13] = (mask >> 1) & 1;
  out[14] = (mask >> 2) & 1;
  out[15] = (mask >> 3) & 1;
  out[18] = six ? 1 : 0;
  return out;
}

export function encodePolling(rate: number): Uint8Array {
  if (rate !== 1 && rate !== 2 && rate !== 4 && rate !== 8) {
    throw new RangeError('rate must be 1, 2, 4, or 8');
  }

  const out = frame(33);
  out[5] = 9;
  out[6] = 1;
  out[7] = byte(rate);
  return out;
}

export function decodeLight(p: Uint8Array, side = false): Light {
  const maxDirection = !side && [4, 5, 15].includes(p[5]) ? 7 : 5;
  if (
    p.length !== 63 ||
    p[0] !== (side ? 8 : 7) ||
    p[4] !== 12 ||
    p[14] > maxDirection ||
    p[15] > 1 ||
    p[16] > 1
  )
    throw new Error('Invalid lighting response');
  const color = (at: number) =>
    '#' + Array.from(p.slice(at, at + 3), v => v.toString(16).padStart(2, '0')).join('');
  return {
    mode: p[5],
    brightness: p[6],
    speed: p[7],
    foreground: color(8),
    background: color(11),
    direction: p[14],
    fullColor: !!p[15],
    power: !!p[16]
  };
}
