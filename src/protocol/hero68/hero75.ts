import { readPrecisionDistance, readPrecisionRt, readSwitchCapabilities } from './commands';
import { buildReport, decodeSwitchCapabilities } from './codec';
import { switchFirmwareId } from './switchProfiles';

type Read = (packet: Uint8Array, zone: number) => Promise<{ data: Uint8Array }>;

function unit(data: Uint8Array, field: string) {
  if (![1, 5, 10].includes(data[0])) {
    throw Error(`HERO75: unknown ${field} precision. Reconnect using USB.`);
  }
  return data[0] / 1000;
}

export async function readHero75Units(read: Read) {
  const rt = await read(readPrecisionRt(), 6);
  const distance = await read(readPrecisionDistance(), 8);
  return {
    precisionMm: unit(distance.data, 'actuation'),
    rtPrecisionMm: unit(rt.data, 'Rapid Trigger')
  };
}

// Read the connected keyboard's bitmap before issuing any performance writes.
// A stored switch ID is a calibration preset, not a physical switch detector.
export async function checkHero75Performance(read: Read, profiles: readonly string[]) {
  const units = await readHero75Units(read);
  const bitmap = await read(readSwitchCapabilities(), 3);
  const supported = new Set(decodeSwitchCapabilities(bitmap.data).supportedIds);
  for (const profile of new Set(profiles)) {
    const id = switchFirmwareId(profile);
    if (!supported.has(id)) {
      throw Error(`HERO75: firmware did not confirm switch ID ${id}. No performance changes sent.`);
    }
  }
  return units;
}

// ByteTech Hub v3, docs/hub-aulacn-protocol.md §§3.1, 3.2 and 3.6.
import type { PollingRate } from './types';
import type { RgbTransport } from './rgb';

export const HERO75_RATES: readonly PollingRate[] = [8000, 4000, 2000, 1000, 500, 250, 125];
export async function hero75Info(device: RgbTransport, zone: 10 | 13 | 15) {
  const { data } = await device.request(buildReport({ command: 0x82, zone }), 0x82, zone, 1000);
  if (data.length < (zone === 15 ? 2 : zone === 13 ? 4 : 5))
    throw Error('HERO75: incomplete capability reply');
  return data;
}

export async function hero75Rates(device: RgbTransport) {
  const data = await hero75Info(device, 15);
  const mask = (data[0] << 8) | data[1];
  if (mask & 0x7f80 || !(mask & 0x7f)) throw Error('HERO75: invalid polling bitmap');
  return HERO75_RATES.filter((_, i) => !!(mask & (1 << i)));
}

export async function readHero75Rate(device: RgbTransport) {
  const { data } = await device.request(
    buildReport({ command: 0x84, zone: 23, data: [0] }),
    0x84,
    23,
    1000
  );
  if (data.length !== 1 || !HERO75_RATES[data[0]]) throw Error('HERO75: invalid polling level');
  return HERO75_RATES[data[0]];
}

export async function setHero75Rate(
  device: RgbTransport & {
    disconnect?(): Promise<void>;
    sendReenumerating(packet: Uint8Array, timeoutMs: number): Promise<void>;
  },
  rate: PollingRate
) {
  const available = await hero75Rates(device);
  const before = await readHero75Rate(device);
  if (!available.includes(rate) || !available.includes(before))
    throw Error('HERO75: unsupported polling rate');
  if (before === rate) return;
  await device.sendReenumerating(
    buildReport({ command: 4, zone: 23, data: [HERO75_RATES.indexOf(rate)] }),
    7000
  );
  const identity = await device.request(buildReport({ command: 0x82, zone: 1 }), 0x82, 1, 1000);
  const uuid =
    identity.data[0] >= 0x20
      ? (await device.request(buildReport({ command: 0x82, zone: 9 }), 0x82, 9, 1000)).data
      : identity.data;
  if (![0x12, 0, 0, 0, 0, 0x15].every((byte, i) => uuid[i] === byte)) {
    await device.disconnect?.();
    throw Error('HERO75: device changed after reconnect');
  }
  if ((await readHero75Rate(device)) !== rate)
    throw Error('HERO75: polling rate readback mismatch');
}

export async function readHero75SideSync(device: RgbTransport) {
  const { data } = await device.request(buildReport({ command: 0x84, zone: 34 }), 0x84, 34, 900);
  if (data.length !== 1 || data[0] > 1) throw Error('HERO75: invalid side sync reply');
  return data[0] === 1;
}

export async function setHero75SideSync(device: RgbTransport, enabled: boolean) {
  const counts = await hero75Info(device, 10);
  if (!counts[1] || counts[1] === 255) throw Error('HERO75: no side lights reported');
  if ((await readHero75SideSync(device)) === enabled) return;
  await device.request(buildReport({ command: 4, zone: 34, data: [Number(enabled)] }), 4, 34, 1000);
  if ((await readHero75SideSync(device)) !== enabled)
    throw Error('HERO75: side sync readback mismatch');
}
