import { getBoard } from '../../keyboard/registry';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import type { ProfileSlot } from './types';

export type RgbProfileSlot = ProfileSlot;

export function rgbProfileSlots(model: HeroDeviceModelId) {
  const board = getBoard(model);
  return board.protocol === 'bytetech' || board.id === 'win68HeMax' ? board.profiles.slots : [];
}

export function isRgbProfileSlot(slot: unknown, model: HeroDeviceModelId): slot is RgbProfileSlot {
  return rgbProfileSlots(model).some(id => id === slot);
}

export type RgbProfileLinksStatus = {
  supportsProfileRead?: boolean;
  supportsWin68Profiles?: boolean;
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
