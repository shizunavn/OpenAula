import type { HeroDeviceModelId } from '../../keyboard/registry/types';

export const RGB_PROFILE_SLOTS = [0, 1, 2] as const;
export type RgbProfileSlot = (typeof RGB_PROFILE_SLOTS)[number];

export function isRgbProfileSlot(slot: unknown): slot is RgbProfileSlot {
  return slot === 0 || slot === 1 || slot === 2;
}

export type RgbProfileLinksStatus = {
  supportsProfileRead?: boolean;
  model: HeroDeviceModelId | null;
  models: Partial<Record<HeroDeviceModelId, { enabled: boolean; savedSlots: RgbProfileSlot[] }>>;
  activeSlot: RgbProfileSlot | null;
  hotkey: string | null;
  hotkeyError: string | null;
};

export function isRgbToggleHotkey(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 35) return false;
  const keys = value.split('+');
  const key = keys.pop() ?? '';
  return (
    keys.length > 0 &&
    keys.every(modifier => ['Ctrl', 'Alt', 'Shift', 'Win'].includes(modifier)) &&
    new Set(keys).size === keys.length &&
    /^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space|Tab|Insert|Delete|Home|End|PageUp|PageDown|Pause)$/.test(
      key
    )
  );
}
