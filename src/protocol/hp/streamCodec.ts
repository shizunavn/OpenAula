import { WIN60_SE_MATRIX_BY_KEY } from '../../keyboard/registry/models/win60Se.layout';
import type { LightingFrame } from '../../keyboard/lightingPreviewBus';
import type { RgbColor } from '../hero68/rgb';
import { HP_COLUMNS, HP_ROWS, hpPacket, hpReplyMatches } from './codec';
import type { HpExchange } from './session';

export const HP_LED_COUNT = 65;
export const HP_LED_CHUNK = 19;
export const HP_RGB_FALLBACK_TICKS = 3000;
export const HP_RGB_MIN_FRAME_MS = 33;
const HP_LED_PAGES = Math.ceil(HP_LED_COUNT / HP_LED_CHUNK);
const sensorByPosition = new Map(
  Object.entries(WIN60_SE_MATRIX_BY_KEY).map(([key, [row, col]]) => [row * HP_COLUMNS + col, key])
);
// The OEM GIF page adds four extra LED positions around the Space switch.
const spaceLeds = new Set([4, 5, 7, 8].map(col => 4 * HP_COLUMNS + col));

export type HpLed = { position: number; key: string };

export function decodeHpLedMap(rows: readonly Uint8Array[]): HpLed[] {
  if (rows.length !== HP_ROWS || rows.some(row => row.length !== HP_COLUMNS)) {
    throw new Error('Invalid WIN60 SE LED layout');
  }
  const leds: HpLed[] = [];
  for (const [row, values] of rows.entries()) {
    for (const [col, value] of values.entries()) {
      if (value === 0) continue;
      const position = row * HP_COLUMNS + col;
      const key = sensorByPosition.get(position) ?? (spaceLeds.has(position) ? 'Space' : undefined);
      if (value !== 2 || !key) throw new Error('Unrecognized WIN60 SE LED position');
      leds.push({ position, key });
    }
  }
  if (leds.length !== HP_LED_COUNT) throw new Error('Incomplete WIN60 SE LED layout');
  return leds;
}

export async function readHpLedMap(exchange: HpExchange) {
  const layout: Uint8Array[] = [];
  for (let row = 0; row < HP_ROWS; row++) {
    const report = await exchange(hpPacket(5, 2, 0, row), 5);
    layout.push(report.subarray(5, 5 + HP_COLUMNS));
  }
  return decodeHpLedMap(layout);
}

export function hpLedColors(leds: readonly HpLed[], frame: LightingFrame): RgbColor[] {
  return leds.map(({ key }) => {
    const color = frame[key] ?? '#000000';
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Invalid WIN60 SE RGB frame color');
    return [
      Number.parseInt(color.slice(1, 3), 16),
      Number.parseInt(color.slice(3, 5), 16),
      Number.parseInt(color.slice(5, 7), 16)
    ];
  });
}

export function hpTemporaryRgbPackets(colors: readonly RgbColor[]) {
  if (colors.length !== HP_LED_COUNT || colors.some(color => color.length !== 3)) {
    throw new RangeError('Invalid WIN60 SE frame length');
  }
  return Array.from({ length: HP_LED_PAGES }, (_, page) =>
    hpPacket(
      6,
      6,
      0,
      1,
      HP_LED_PAGES,
      page + 1,
      ...colors.slice(page * HP_LED_CHUNK, (page + 1) * HP_LED_CHUNK).flat()
    )
  );
}

export async function writeHpTemporaryRgb(
  exchange: HpExchange,
  colors: readonly RgbColor[],
  verify = false
) {
  const packets = hpTemporaryRgbPackets(colors);
  for (const packet of packets) {
    // The RV32 handler echoes area but clears the read/write and page bytes.
    await exchange(packet, 4);
  }
  if (!verify) return;
  for (const [page, packet] of packets.entries()) {
    const reply = await exchange(hpPacket(6, 6, 0, 0, HP_LED_PAGES, page + 1), 4);
    const colorCount = Math.min(HP_LED_CHUNK, HP_LED_COUNT - page * HP_LED_CHUNK);
    if (packet.subarray(7, 7 + colorCount * 3).some((byte, offset) => reply[7 + offset] !== byte)) {
      throw new Error('WIN60 SE temporary colors did not match readback');
    }
  }
}

export type HpHallData = Record<
  string,
  {
    position: number;
    travelUm: number;
    adc: number;
    pressed: boolean;
  }
>;

export function hpHallRowRequest(row: number, kind: 'travel' | 'adc' | 'pressed') {
  if (!Number.isInteger(row) || row < 0 || row >= HP_ROWS)
    throw new RangeError('Invalid WIN60 SE Hall row');
  return hpPacket(4, kind === 'travel' ? 8 : kind === 'adc' ? 4 : 10, row, 255, 0);
}

export function decodeHpHallRow(request: Uint8Array, reply: Uint8Array): number[] {
  if (!hpReplyMatches(request, reply, 6)) throw new Error('Invalid WIN60 SE Hall row reply');
  const data = new DataView(reply.buffer, reply.byteOffset, reply.byteLength);
  return Array.from({ length: HP_COLUMNS }, (_, col) =>
    request[2] === 10 ? reply[6 + col] : data.getUint16(6 + col * 2)
  );
}

export async function readHpHallSweep(
  exchange: HpExchange,
  readAdc = false,
  previous?: HpHallData
) {
  const rows: { travel: number[]; pressed: number[]; adc?: number[] }[] = [];
  for (let row = 0; row < HP_ROWS; row++) {
    const travelQuery = hpHallRowRequest(row, 'travel');
    const pressedQuery = hpHallRowRequest(row, 'pressed');
    const adcQuery = hpHallRowRequest(row, 'adc');
    const travel = decodeHpHallRow(travelQuery, await exchange(travelQuery, 6));
    const pressed = decodeHpHallRow(pressedQuery, await exchange(pressedQuery, 6));
    const adc = readAdc ? decodeHpHallRow(adcQuery, await exchange(adcQuery, 6)) : undefined;
    rows.push({ travel, pressed, adc });
  }
  const sweep: HpHallData = {};
  for (const [position, key] of sensorByPosition) {
    const row = rows[Math.floor(position / HP_COLUMNS)];
    const col = position % HP_COLUMNS;
    const state = row.pressed[col];
    sweep[key] = {
      position,
      travelUm: row.travel[col],
      adc: row.adc?.[col] ?? previous?.[key]?.adc ?? 0,
      pressed: state === 1 || state === 2
    };
  }
  return sweep;
}
