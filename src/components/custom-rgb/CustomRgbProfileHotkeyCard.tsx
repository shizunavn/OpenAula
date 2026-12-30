import { useState, type KeyboardEvent } from 'react';
import { useI18n } from '../../i18n';
import { restoreCustomRgb } from '../../keyboard/customRgbModel';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import type { RgbProfile } from '../../protocol/hero68/rgb';
import {
  isRgbProfileSlot,
  isRgbToggleHotkey,
  RGB_PROFILE_SLOTS,
  type RgbProfileLinksStatus,
  type RgbProfileSlot
} from '../../protocol/hero68/rgbProfileLinks';
import { rgbService } from '../../protocol/rgbService';
import { publishRgbServiceStatus } from '../../protocol/rgbServiceState';

type Props = {
  model: HeroDeviceModelId;
  slot: RgbProfileSlot;
  profile: RgbProfile;
  links?: RgbProfileLinksStatus;
  disabled: boolean;
};

export function CustomRgbProfileHotkeyCard({ model, slot, profile, links, disabled }: Props) {
  const { tr } = useI18n();
  const [target, setTarget] = useState(slot);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const settings = links?.models[model];
  const active = links?.model === model ? links.activeSlot : null;
  const unavailable = disabled || saving || !links;

  async function save(
    input: Parameters<typeof rgbService.configureProfileLinks>[0],
    showNotice = false
  ) {
    setSaving(true);
    setError(null);
    setNotice(false);
    try {
      publishRgbServiceStatus(await rgbService.configureProfileLinks(input));
      setNotice(showNotice);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  function record(event: KeyboardEvent<HTMLButtonElement>) {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.key === 'Escape') {
      setRecording(false);
      setError(null);
      return;
    }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
    const key =
      event.code === 'Space'
        ? 'Space'
        : event.key.length === 1
          ? event.key.toUpperCase()
          : event.key;
    const hotkey = [
      event.ctrlKey && 'Ctrl',
      event.altKey && 'Alt',
      event.shiftKey && 'Shift',
      event.metaKey && 'Win',
      key
    ]
      .filter(Boolean)
      .join('+');
    if (!isRgbToggleHotkey(hotkey)) {
      setError('Choose a supported key with Ctrl, Alt, Shift or Win.');
      return;
    }
    setRecording(false);
    void save({ hotkey });
  }

  return (
    <details className="service-details">
      <summary>{tr('Profile & Hotkey')}</summary>
      {!links && (
        <p>{tr('Update the Windows background service to link RGB profiles or use the hotkey.')}</p>
      )}
      <label>
        <input
          type="checkbox"
          checked={settings?.enabled ?? false}
          disabled={unavailable}
          onChange={event => void save({ model, enabled: event.target.checked })}
        />
        {tr('Follow keyboard profile')}
      </label>
      {settings?.enabled && (
        <>
          {active !== null && (
            <p>
              {tr('Active keyboard profile')} {active + 1}
            </p>
          )}
          <label>
            {tr('Save Custom RGB to profile')}
            <select
              value={target}
              disabled={unavailable}
              onChange={event => {
                const next = Number(event.target.value);
                if (isRgbProfileSlot(next)) {
                  setTarget(next);
                  setNotice(false);
                }
              }}
            >
              {RGB_PROFILE_SLOTS.map(id => (
                <option key={id} value={id}>
                  {tr('Profile')} {id + 1}
                  {settings.savedSlots.includes(id) ? ` (${tr('Saved')})` : ''}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="secondary-button"
            disabled={unavailable}
            onClick={() =>
              void save(
                {
                  model,
                  slot: target,
                  profile: {
                    ...profile,
                    custom: { ...restoreCustomRgb(profile.custom, profile), enabled: true }
                  }
                },
                true
              )
            }
          >
            {tr('Save')}
          </button>
          {notice && <span role="status">{tr('Saved')}</span>}
        </>
      )}
      <p>{tr('Toggle Custom / Onboard hotkey')}</p>
      <button
        type="button"
        className="secondary-button"
        disabled={unavailable}
        aria-pressed={recording}
        onClick={() => {
          setError(null);
          setRecording(!recording);
        }}
        onBlur={() => setRecording(false)}
        onKeyDown={record}
      >
        {recording ? tr('Press shortcut…') : (links?.hotkey ?? tr('Click to set hotkey'))}
      </button>
      {links?.hotkey && (
        <button
          type="button"
          className="secondary-button"
          disabled={unavailable}
          onClick={() => void save({ hotkey: null })}
        >
          {tr('Clear hotkey')}
        </button>
      )}
      {(error || links?.hotkeyError) && <p role="alert">{tr(error ?? links?.hotkeyError ?? '')}</p>}
    </details>
  );
}
