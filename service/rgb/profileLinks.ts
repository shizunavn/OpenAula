import { getBoards } from '../../src/keyboard/registry';
import type { HeroDeviceModelId } from '../../src/keyboard/registry/types';
import type { RgbProfile } from '../../src/protocol/hero68/rgb';
import { RGB_PROFILE_SLOTS, type RgbProfileSlot } from '../../src/protocol/hero68/rgbProfileLinks';
import { normalizeProfile } from './profileNormalizer';

export type RgbProfileBindings<Preset = RgbProfile> = {
  enabled: boolean;
  profiles: Partial<Record<RgbProfileSlot, Preset>>;
};

export function loadProfileBindings<Preset>(saved: unknown, normalize: (value: unknown) => Preset) {
  const models: Partial<Record<HeroDeviceModelId, RgbProfileBindings<Preset>>> = {};
  if (!saved || typeof saved !== 'object') return models;
  const values = saved as Record<string, unknown>;
  for (const { id, protocol } of getBoards()) {
    const value = values[id] as Partial<RgbProfileBindings<unknown>> | undefined;
    if (protocol !== 'bytetech' || !value || typeof value.enabled !== 'boolean') continue;
    const profiles: RgbProfileBindings<Preset>['profiles'] = {};
    for (const slot of RGB_PROFILE_SLOTS) {
      try {
        if (value.profiles?.[slot]) profiles[slot] = normalize(value.profiles[slot]);
      } catch {
        // A corrupt slot cannot prevent the service from loading other slots.
      }
    }
    models[id] = { enabled: value.enabled, profiles };
  }
  return models;
}

export function loadRgbProfileBindings(saved: unknown) {
  return loadProfileBindings(saved, normalizeProfile);
}

export function linkedRgbProfile<Preset>(
  bindings: RgbProfileBindings<Preset> | undefined,
  slot: RgbProfileSlot | null,
  fallback: Preset,
) {
  return (bindings?.enabled && slot !== null ? bindings.profiles[slot] : undefined) ?? fallback;
}
