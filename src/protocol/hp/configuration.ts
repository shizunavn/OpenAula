import { WIN60_SE_MATRIX_BY_KEY } from '../../keyboard/registry/models/win60Se.layout';
import type { KeyDeviceSettings } from '../deviceBridge';
import type { HydratedKeySettings } from '../hero68/hero68Encoder';
import type { ProfileSlot } from '../hero68/types';
import { HP_COLUMNS, HP_ROWS, hpPacket, type HpIdentity } from './codec';
import type { HpExchange } from './session';

export function hpU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] * 256 + bytes[offset + 1];
}

export async function readHpSwitch(exchange: HpExchange, feature: number): Promise<number> {
  return (await exchange(hpPacket(7, 1, 0, feature), 5))[5];
}

export async function writeHpSwitch(exchange: HpExchange, feature: number, value: number) {
  await exchange(hpPacket(7, 1, 1, feature, value), 5);
  if ((await readHpSwitch(exchange, feature)) !== value) {
    throw new Error('WIN60 SE setting readback mismatch');
  }
}

export async function readHpSlot(exchange: HpExchange, identity: HpIdentity): Promise<ProfileSlot> {
  const slot = await readHpSwitch(exchange, 7);
  if (slot >= identity.profileCount) throw new Error('Unsupported WIN60 SE profile');
  return slot as ProfileSlot;
}

export async function selectHpSlot(exchange: HpExchange, identity: HpIdentity, slot: ProfileSlot) {
  if (slot < 0 || slot >= identity.profileCount) throw new RangeError('Unknown WIN60 SE profile');
  if ((await readHpSlot(exchange, identity)) !== slot) await writeHpSwitch(exchange, 7, slot);
}

export async function requireHpSlot(exchange: HpExchange, identity: HpIdentity, slot: ProfileSlot) {
  if ((await readHpSlot(exchange, identity)) !== slot) throw new Error('WIN60 SE profile changed');
}

export async function readHpProfileName(exchange: HpExchange, slot: ProfileSlot) {
  const reply = await exchange(hpPacket(1, 5, 0, slot));
  if (reply[5] !== slot) throw new Error('WIN60 SE profile name came from another slot');
  const bytes = reply.subarray(6, 38);
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
}

export async function writeHpProfileName(exchange: HpExchange, slot: ProfileSlot, name: string) {
  const bytes = new TextEncoder().encode(name);
  if (bytes.length > 32 || name.includes('\0'))
    throw new RangeError('Invalid WIN60 SE profile name');
  await exchange(hpPacket(1, 5, 1, slot, ...bytes));
  if ((await readHpProfileName(exchange, slot)) !== name) {
    throw new Error('WIN60 SE profile name readback mismatch');
  }
}

export const isHpStandardUsage = (value: number) =>
  (value >= 4 && value <= 0x73) || (value >= 0xe0 && value <= 0xe7);

export function decodeHpKeyValue(value: number) {
  const usage = value - 0x1000;
  return isHpStandardUsage(usage) ? usage : value;
}

export async function readHpKeymapRow(exchange: HpExchange, layer: number, row: number) {
  const reply = await exchange(hpPacket(3, 1, layer, row), 5);
  return Array.from({ length: HP_COLUMNS }, (_, col) => hpU16(reply, 5 + col * 2));
}

export async function remapHpKey(
  exchange: HpExchange,
  layer: number,
  keyId: string,
  usage: number
) {
  if (!Number.isInteger(usage) || !(isHpStandardUsage(usage) || usage === 0 || usage === 1)) {
    throw new RangeError('WIN60 SE beta accepts standard keyboard keys');
  }
  await writeHpKeyValue(exchange, layer, keyId, usage < 4 ? usage : 0x1000 + usage);
}

export async function writeHpKeyValue(
  exchange: HpExchange,
  layer: number,
  keyId: string,
  keyValue: number
) {
  const [row, col] = getHpKeyCoordinates(keyId);
  const previous = (await readHpKeymapRow(exchange, layer, row))[col];
  if (previous === keyValue) return;
  const definition = await exchange(hpPacket(4, 1, layer, row, col, 0), 7);
  if (definition[7] > 0x40) throw new Error('WIN60 SE key uses an existing special binding');
  if (
    previous > 1 &&
    !isHpStandardUsage(previous - 0x1000) &&
    (previous < 0xf500 || previous > 0xf50f)
  ) {
    throw new Error('WIN60 SE key uses an existing special binding');
  }
  const reply = await exchange(
    hpPacket(4, 1, layer, row, col, 1, 0x40, keyValue >> 8, keyValue & 255),
    7
  );
  if (
    hpU16(reply, 8) !== keyValue ||
    (await readHpKeymapRow(exchange, layer, row))[col] !== keyValue
  ) {
    throw new Error('WIN60 SE remap readback mismatch');
  }
}

export function getHpKeyCoordinates(keyId: string): readonly [number, number] {
  const coords = Object.hasOwn(WIN60_SE_MATRIX_BY_KEY, keyId)
    ? WIN60_SE_MATRIX_BY_KEY[keyId]
    : null;
  if (!coords || coords[0] >= HP_ROWS || coords[1] >= HP_COLUMNS) {
    throw new RangeError('Unknown WIN60 SE key');
  }
  return coords;
}

export async function readHpKeyPerformance(exchange: HpExchange, keyId: string) {
  const [row, col] = getHpKeyCoordinates(keyId);
  const reply = await exchange(hpPacket(4, 3, row, col, 0), 5);
  if (reply[5] || reply[6] > 1) throw new Error('Invalid WIN60 SE key performance report');
  return reply;
}

export function projectHpKeyPerformance(report: Uint8Array): HydratedKeySettings {
  const mm = (offset: number) => hpU16(report, offset) / 1000;
  const rapidTriggerEnabled = report[6] === 1;
  return {
    actuationMm: mm(rapidTriggerEnabled ? 19 : 9),
    rapidTriggerEnabled,
    splitSensitivity: mm(21) !== mm(23),
    rapidSensitivityMm: mm(21),
    pressSensitivityMm: mm(21),
    releaseSensitivityMm: mm(23),
    deadzoneEnabled: mm(11) !== 0 || mm(13) !== 0,
    topDeadzoneMm: mm(11),
    bottomDeadzoneMm: mm(13)
  };
}

export function buildHpKeyPerformanceUpdate(report: Uint8Array, key: KeyDeviceSettings) {
  const updated = report.slice(6, 30);
  const view = new DataView(updated.buffer, updated.byteOffset, updated.byteLength);
  const setMm = (offset: number, mm: number) => {
    if (!Number.isFinite(mm) || mm < 0 || mm > 4) throw new RangeError('Invalid WIN60 SE travel');
    view.setUint16(offset - 6, Math.round(mm * 1000));
  };
  updated[0] = Number(key.rapidTriggerEnabled);
  setMm(key.rapidTriggerEnabled ? 19 : 9, key.actuationMm);
  setMm(11, key.deadzoneEnabled ? key.topDeadzoneMm : 0);
  setMm(13, key.deadzoneEnabled ? key.bottomDeadzoneMm : 0);
  if (key.rapidTriggerEnabled) {
    setMm(21, key.splitSensitivity ? key.pressSensitivityMm : key.rapidSensitivityMm);
    setMm(23, key.splitSensitivity ? key.releaseSensitivityMm : key.rapidSensitivityMm);
  }
  return updated;
}

export async function updateHpKeyPerformance(exchange: HpExchange, key: KeyDeviceSettings) {
  const before = await readHpKeyPerformance(exchange, key.keyId);
  const update = buildHpKeyPerformanceUpdate(before, key);
  if (update.every((byte, index) => byte === before[6 + index])) {
    return projectHpKeyPerformance(before);
  }
  const reply = await exchange(hpPacket(4, 3, before[3], before[4], 1, ...update), 5);
  if (reply[5] !== 1) throw new Error('WIN60 SE rejected key performance settings');
  const readback = await readHpKeyPerformance(exchange, key.keyId);
  if (!update.every((byte, index) => byte === readback[6 + index])) {
    throw new Error('WIN60 SE key performance readback mismatch');
  }
  return projectHpKeyPerformance(readback);
}
