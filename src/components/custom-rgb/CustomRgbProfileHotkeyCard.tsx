import { useId, useState, type KeyboardEvent } from 'react';
import { useI18n } from '../../i18n';
import { restoreCustomRgb } from '../../keyboard/customRgbModel';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import type { RgbProfile } from '../../protocol/hero68/rgb';
import {
  isRgbToggleHotkey,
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
  live: boolean;
  disabled: boolean;
};

export function CustomRgbProfileHotkeyCard({ model, slot, profile, links, live, disabled }: Props) {
  const { tr } = useI18n();
  const titleId = useId();
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const settings = links?.models[model];
  const matchingSlot = links?.model === model && links.activeSlot === slot;
  const unavailable = disabled || saving || !links;
  const currentLighting = {
    ...profile,
    custom: { ...restoreCustomRgb(profile.custom, profile), enabled: true }
  };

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
    <section className="settings-card rgb-profile-card" aria-labelledby={titleId}>
      <header className="rgb-profile-header">
        <h2 id={titleId}>{tr('Profile & Hotkey')}</h2>
        <label className="rgb-profile-toggle">
          <input
            type="checkbox"
            checked={settings?.enabled ?? false}
            disabled={unavailable}
            onChange={event =>
              void save(
                event.target.checked
                  ? { model, enabled: true, initialProfile: currentLighting }
                  : { model, enabled: false }
              )
            }
          />
          {tr('Follow keyboard profile')}
        </label>
      </header>
      {!links && (
        <p>{tr('Update the Windows background service to link RGB profiles or use the hotkey.')}</p>
      )}
      <div className="rgb-profile-controls">
        <div className="rgb-profile-slots-panel">
          <h3>{tr('Lighting for Profile {slot}', { slot: slot + 1 })}</h3>
          {settings?.enabled && (
            <div className="rgb-profile-actions">
              {live && matchingSlot ? (
                <p>{tr('Lighting changes save automatically to this profile.')}</p>
              ) : (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    unavailable ||
                    (links?.model === model && links.activeSlot !== null && !matchingSlot)
                  }
                  onClick={() =>
                    void save(
                      {
                        model,
                        slot,
                        profile: currentLighting
                      },
                      true
                    )
                  }
                >
                  {tr('Save lighting for Profile {slot}', { slot: slot + 1 })}
                </button>
              )}
              {notice && <span role="status">{tr('Saved')}</span>}
            </div>
          )}
          {!settings?.enabled && links && (
            <p>
              {tr('Turn on Follow keyboard profile to use different lighting for each profile.')}
            </p>
          )}
        </div>
        <div className="rgb-profile-hotkey-panel">
          <h3>{tr('Toggle Custom / Onboard hotkey')}</h3>
          <div className="rgb-profile-actions">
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
              {recording ? (
                tr('Press shortcut…')
              ) : links?.hotkey ? (
                <kbd>{links.hotkey}</kbd>
              ) : (
                tr('Click to set hotkey')
              )}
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
          </div>
        </div>
      </div>
      {(error || links?.hotkeyError) && <p role="alert">{tr(error ?? links?.hotkeyError ?? '')}</p>}
    </section>
  );
}
