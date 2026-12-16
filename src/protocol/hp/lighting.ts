import type { RgbColor } from '../hero68/rgb';
import { HP_COLUMNS, HP_ROWS, hpPacket } from './codec';
import { hpU16 } from './configuration';
import type { HpExchange } from './session';

export const HP_RGB_OFF = -1;
const HP_MAX_EFFECT_VALUE = 100;
const HP_MAX_PALETTE_COLORS = 9;

function inRange(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export async function readHpLightingInfo(exchange: HpExchange) {
  const info = await exchange(hpPacket(5, 1));
  const [areaCount, areaId, powerCount, rows, columns, modeCount] = info.subarray(3, 9);
  if (
    areaCount !== 1 ||
    areaId !== 0 ||
    powerCount !== 1 ||
    rows !== HP_ROWS ||
    columns !== HP_COLUMNS ||
    !inRange(modeCount, 1, 20)
  ) {
    throw new Error('Unsupported WIN60 SE lighting capabilities');
  }
  return { modeCount };
}

export async function readHpLightGlobal(exchange: HpExchange) {
  const reply = await exchange(hpPacket(6, 1, 0, 0), 5);
  return {
    flags: new DataView(reply.buffer, reply.byteOffset).getUint32(5),
    sleep: hpU16(reply, 9)
  };
}

type HpLightGlobal = Awaited<ReturnType<typeof readHpLightGlobal>>;

export async function writeHpLightGlobal(exchange: HpExchange, { flags, sleep }: HpLightGlobal) {
  const data = new Uint8Array(6);
  new DataView(data.buffer).setUint32(0, flags);
  new DataView(data.buffer).setUint16(4, sleep);
  await exchange(hpPacket(6, 1, 0, 1, ...data), 5);
  const readback = await readHpLightGlobal(exchange);
  if (readback.flags !== flags || readback.sleep !== sleep) {
    throw new Error('WIN60 SE lighting settings readback mismatch');
  }
}

export type HpEffect = {
  enabled: boolean;
  mode: number;
  direction: number;
  brightness: number;
  speed: number;
};

export async function readHpEffect(exchange: HpExchange): Promise<HpEffect> {
  const reply = await exchange(hpPacket(6, 2, 0, 0), 5);
  const [enabled, mode, direction, brightness, speed] = reply.subarray(5, 10);
  return { enabled: enabled === 1, mode, direction, brightness, speed };
}

export async function writeHpEffect(exchange: HpExchange, effect: HpEffect) {
  const { modeCount } = await readHpLightingInfo(exchange);
  const { enabled, mode, direction, brightness, speed } = effect;
  if (
    !inRange(mode, 0, modeCount - 1) ||
    !inRange(direction, 0, 1) ||
    !inRange(brightness, 0, HP_MAX_EFFECT_VALUE) ||
    !inRange(speed, 0, HP_MAX_EFFECT_VALUE)
  ) {
    throw new RangeError('Invalid WIN60 SE effect settings');
  }
  const global = await readHpLightGlobal(exchange);
  const base = await readHpEffect(exchange);
  const flags = enabled ? global.flags | 2 : global.flags & ~2;
  if (flags !== global.flags) {
    await writeHpLightGlobal(exchange, { flags, sleep: global.sleep });
  }
  if (
    enabled === base.enabled &&
    mode === base.mode &&
    direction === base.direction &&
    brightness === base.brightness &&
    speed === base.speed
  )
    return;
  const data = [Number(enabled), mode, direction, brightness, speed];
  await exchange(hpPacket(6, 2, 0, 1, ...data), 5);
  const readback = await readHpEffect(exchange);
  if (
    readback.enabled !== enabled ||
    readback.mode !== mode ||
    readback.direction !== direction ||
    readback.brightness !== brightness ||
    readback.speed !== speed
  ) {
    throw new Error('WIN60 SE effect readback mismatch');
  }
}

export async function readHpPalette(exchange: HpExchange) {
  const reply = await exchange(hpPacket(6, 3, 0, 0), 5);
  const [subMode, subModeCount, count] = reply.subarray(5, 8);
  if (!inRange(count, 1, HP_MAX_PALETTE_COLORS)) throw new Error('Invalid WIN60 SE RGB palette');
  const colors = Array.from({ length: count }, (_, index): RgbColor => {
    const offset = 8 + index * 3;
    return [reply[offset], reply[offset + 1], reply[offset + 2]];
  });
  return { subMode, subModeCount, colors };
}

export async function writeHpPrimaryColor(exchange: HpExchange, color: RgbColor) {
  if (color.length !== 3 || !color.every(channel => inRange(channel, 0, 255))) {
    throw new RangeError('Invalid WIN60 SE RGB color');
  }
  const { subMode, subModeCount, colors } = await readHpPalette(exchange);
  if (color.every((channel, index) => colors[0][index] === channel)) return;
  const updated = [color, ...colors.slice(1)];
  await exchange(hpPacket(6, 3, 0, 1, subMode, subModeCount, updated.length, ...updated.flat()), 5);
  const readback = await readHpPalette(exchange);
  if (
    updated.some((entry, slot) =>
      entry.some((channel, index) => readback.colors[slot]?.[index] !== channel)
    )
  ) {
    throw new Error('WIN60 SE color readback mismatch');
  }
}
