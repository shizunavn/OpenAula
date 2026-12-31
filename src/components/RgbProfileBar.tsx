import { useState, type KeyboardEvent } from 'react';
import { Keyboard, Save, X, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  isRgbToggleHotkey,
  rgbProfileSlots,
  type RgbProfileLinksStatus,
  type RgbProfileSlot
} from '../protocol/hero68/rgbProfileLinks';
import type { HeroDeviceModelId } from '../keyboard/registry/types';
import type { RgbServiceStatus } from '../protocol/rgbService';
import { publishRgbServiceStatus } from '../protocol/rgbServiceState';
import { RgbToolbarSlot } from './RgbWorkspace';

type Props = {
  visible: boolean;
  model?: HeroDeviceModelId;
  mode: 'custom' | 'rhythm';
  links?: RgbProfileLinksStatus;
  disabled?: boolean;
  slot?: RgbProfileSlot;
  activeSlot?: RgbProfileSlot | null;
  linked?: boolean;
  canSave?: boolean;
  onSelect?: (slot: RgbProfileSlot) => void;
  onFollow?: (enabled: boolean) => Promise<RgbServiceStatus>;
  onSave?: () => Promise<RgbServiceStatus>;
  onRestoreDraft?: () => void;
  onHotkey: (hotkey: string | null) => Promise<RgbServiceStatus>;
};

export function RgbProfileBar({
  visible,
  model,
  mode,
  links,
  disabled,
  slot,
  activeSlot,
  linked,
  canSave,
  onSelect,
  onFollow,
  onSave,
  onRestoreDraft,
  onHotkey
}: Props) {
  const { tr } = useI18n();
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSlot, setSavedSlot] = useState<RgbProfileSlot | undefined>();
  const unavailable = disabled || saving || !links;
  const hotkeyLabel = tr(mode === 'custom' ? 'Custom RGB hotkey' : 'Rhythm Sync hotkey');
  const slots = model ? rgbProfileSlots(model) : [];
  const profileLabel = tr(mode === 'custom' ? 'Custom RGB profile' : 'Rhythm profile');

  async function save(write: () => Promise<RgbServiceStatus>, saved?: RgbProfileSlot) {
    setSaving(true);
    setError(null);
    setSavedSlot(undefined);
    try {
      publishRgbServiceStatus(await write());
      setSavedSlot(saved);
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
    void save(() => onHotkey(hotkey));
  }

  return (
    <RgbToolbarSlot visible={visible} profile>
      <div className="rgb-profile-bar" data-slots={slots.length}>
        {onSelect && (
          <div className="rgb-profile-picker" role="group" aria-label={profileLabel}>
            <span>{profileLabel}</span>
            <div className="rgb-profile-options">
              {slots.map(id => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={slot === id}
                  disabled={disabled || saving}
                  onClick={() => {
                    setSavedSlot(undefined);
                    onSelect(id);
                  }}
                >
                  <span>{tr('Profile {slot}', { slot: id + 1 })}</span>
                  <small>
                    {tr(
                      activeSlot === id
                        ? 'Active keyboard profile'
                        : linked
                          ? 'Linked to keyboard P{slot}'
                          : 'Keyboard profile {slot}',
                      {
                        slot: id + 1
                      }
                    )}
                  </small>
                  {activeSlot === id && <span className="rgb-profile-active" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="rgb-profile-tools">
          {onFollow && (
            <label className="rgb-profile-follow" title={tr('Follow keyboard profile')}>
              <input
                type="checkbox"
                aria-label={tr('Follow keyboard profile')}
                checked={linked ?? false}
                disabled={unavailable}
                onChange={event => {
                  const checked = event.target.checked;
                  void save(() => onFollow(checked));
                }}
              />
              {tr('Follow profile')}
            </label>
          )}
          <div
            className="rgb-profile-field rgb-profile-shortcut"
            role="group"
            aria-label={hotkeyLabel}
          >
            <Keyboard size={15} aria-hidden="true" />
            <span>{tr('Hotkey')}</span>
            <button
              type="button"
              className="secondary-button"
              disabled={unavailable}
              aria-label={hotkeyLabel + ': ' + (links?.hotkey || tr('Set hotkey'))}
              aria-pressed={recording}
              onClick={() => {
                setError(null);
                setRecording(!recording);
              }}
              onBlur={() => setRecording(false)}
              onKeyDown={record}
            >
              {recording ? (
                tr('Press shortcutÃ¢â‚¬Â¦')
              ) : links?.hotkey ? (
                <kbd>{links.hotkey}</kbd>
              ) : (
                tr('Set hotkey')
              )}
            </button>
            {links?.hotkey && (
              <button
                type="button"
                className="secondary-button rgb-profile-clear"
                disabled={unavailable}
                title={tr('Clear hotkey')}
                aria-label={tr('Clear hotkey')}
                onClick={() => void save(() => onHotkey(null))}
              >
                <X size={13} />
              </button>
            )}
          </div>
          {onFollow && onSave && (
            <button
              type="button"
              className="secondary-button"
              disabled={unavailable || !linked || !canSave}
              title={
                !linked
                  ? tr(
                      'Turn on Follow keyboard profile to use different lighting for each profile.'
                    )
                  : tr('Save profile lighting')
              }
              aria-label={
                slot === undefined
                  ? undefined
                  : tr('Save lighting for Profile {slot}', { slot: slot + 1 })
              }
              onClick={() => void save(onSave, slot)}
            >
              <Save size={14} />
              <span className="rgb-save-label">
                {' '}
                {savedSlot !== undefined && savedSlot === slot
                  ? tr('Saved')
                  : tr('Save profile lighting')}
              </span>
            </button>
          )}
          {onRestoreDraft && (
            <button
              type="button"
              className="secondary-button"
              disabled={disabled || saving}
              title={tr('Restore draft')}
              aria-label={tr('Restore draft')}
              onClick={onRestoreDraft}
            >
              <RotateCcw size={14} />
              <span className="rgb-restore-label">{tr('Restore draft')}</span>
            </button>
          )}
        </div>
      </div>
      {!links && (
        <p className="rgb-profile-message">
          {tr('Update the Windows background service to use profiles and hotkeys.')}
        </p>
      )}
      {(error || links?.hotkeyError) && (
        <p className="rgb-profile-message" role="alert">
          {tr(error ?? links?.hotkeyError ?? '')}
        </p>
      )}
    </RgbToolbarSlot>
  );
}
