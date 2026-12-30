import { readSwitchCapabilities } from './commands';
import { decodeSwitchCapabilities } from './codec';
import { switchFirmwareId } from './switchProfiles';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import type { Hero68DeviceSnapshot } from './webhid';

type Read = (packet: Uint8Array, zone: number) => Promise<{ data: Uint8Array }>;

export function matchesByteTechModel(device: Hero68DeviceSnapshot, model: HeroDeviceModelId) {
  if (device.state !== 'connected' || !device.detectedModelFromUuid) return false;
  const detected =
    device.detectedModel === 'hero68' && device.isXs ? 'hero68Xs' : device.detectedModel;
  return detected === model;
}

export async function readSupportedSwitchIds(read: Read): Promise<number[]> {
  const reply = await read(readSwitchCapabilities(), 3);
  // The protocol allocates 26 bytes for the bitmap. Ignore report padding.
  const ids = decodeSwitchCapabilities(reply.data.slice(0, 26)).supportedIds;
  if (!ids.length) throw Error('Firmware did not report any supported switch IDs.');
  return ids;
}

export async function validateSwitchProfiles(read: Read, profiles: readonly string[]) {
  const supported = new Set(await readSupportedSwitchIds(read));
  for (const profile of new Set(profiles)) {
    const id = switchFirmwareId(profile);
    if (!supported.has(id)) {
      throw Error(`Firmware did not confirm switch ID ${id}. No performance changes sent.`);
    }
  }
}
