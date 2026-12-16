import { getWitmodRgbMode } from '../../keyboard/registry/models/witmodRgb';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import type { RgbColor, RgbZone } from '../hero68/rgb';
import { sample } from './driver';
import { decodeLight, encodeLight, type Light } from './lighting';

type RgbHardwareEvidence = {
  model: HeroDeviceModelId;
  version: string;
  modes: readonly number[];
};

// Entries require a successful hardware test for this exact model, firmware, and mode.
// Firmware emulation alone does not authorize a WebHID write.
const RGB_HARDWARE_EVIDENCE: readonly RgbHardwareEvidence[] = [];

export function hasVerifiedWitmodRgbMode(
  model: HeroDeviceModelId,
  mode: number,
  version?: string
): boolean {
  return RGB_HARDWARE_EVIDENCE.some(
    entry =>
      entry.model === model &&
      (version === undefined || entry.version === version) &&
      entry.modes.includes(mode)
  );
}

function decodeModeList(reply: Uint8Array) {
  const size = reply[4];
  if (
    reply.length !== 63 ||
    reply[0] !== 0x0a ||
    size < 5 ||
    size > 58 ||
    reply[size + 1] !== 0xa5 ||
    reply[size + 2] !== 0x5a
  ) {
    throw new Error('Invalid WIN 68 HE RGB mode list.');
  }
  return {
    modes: reply.slice(5, size + 1),
    maxSpeed: reply[size + 3],
    maxBrightness: reply[size + 4]
  };
}

function hex(color: RgbColor): string {
  return '#' + color.map(channel => channel.toString(16).padStart(2, '0')).join('');
}

function writeDirection(light: Light): number {
  // HE 3.14.30 reports the clockwise/left pair as 6/7 but the vendor UI sends 0/1.
  if ((light.mode === 4 || light.mode === 15) && light.direction >= 6) {
    return light.direction - 6;
  }
  return light.direction;
}

function equalLight(a: Light, b: Light): boolean {
  return (
    a.mode === b.mode &&
    a.brightness === b.brightness &&
    a.speed === b.speed &&
    a.foreground === b.foreground &&
    a.background === b.background &&
    writeDirection(a) === writeDirection(b) &&
    a.fullColor === b.fullColor &&
    a.power === b.power
  );
}

type RgbTransaction = {
  request: (payload: Uint8Array, match: (reply: Uint8Array) => boolean) => Promise<Uint8Array>;
  send: (payload: Uint8Array) => Promise<void>;
};

/** Used by the guarded device manager and offline fixtures. One write at most, with readback. */
export async function applyWitmodRgb(
  transaction: RgbTransaction,
  zone: RgbZone
): Promise<'unchanged' | 'verified'> {
  const mode = getWitmodRgbMode(zone.mode);
  if (!mode || mode.perKey) {
    throw new Error('Select an onboard lighting effect.');
  }
  const capabilities = decodeModeList(
    await transaction.request(sample('effects'), reply => reply[0] === 0x0a)
  );
  const readLight = async () =>
    decodeLight(
      await transaction.request(sample('light'), reply => reply[0] === 7 && reply[4] === 12)
    );

  const current = await readLight();
  const direction = zone.witmod?.direction ?? 0;
  const wanted: Light =
    mode.firmwareId === null
      ? { ...current, direction: writeDirection(current), power: false }
      : {
          mode: mode.firmwareId,
          brightness: zone.brightness,
          speed: mode.speed ? zone.speed : current.mode === mode.firmwareId ? current.speed : 0,
          foreground: hex(zone.rgb),
          background: mode.background ? hex(zone.witmod?.background ?? [0, 0, 0]) : '#000000',
          direction: mode.directions.includes(direction) ? direction : (mode.directions[0] ?? 0),
          fullColor: mode.fullColor && zone.mix,
          power: true
        };
  if (
    !capabilities.modes.includes(wanted.mode) ||
    wanted.brightness > capabilities.maxBrightness ||
    wanted.speed > capabilities.maxSpeed
  ) {
    throw new Error('The keyboard does not advertise this RGB configuration.');
  }
  if (equalLight(current, wanted)) {
    return 'unchanged';
  }
  await transaction.send(encodeLight(wanted));
  if (!equalLight(await readLight(), wanted)) {
    throw new Error('The keyboard did not confirm the RGB change.');
  }
  return 'verified';
}
