import { useMemo } from 'react';
import { Activity, Keyboard } from 'lucide-react';
import hero68Thumb from '../../assets/hero68.png';
import hero68XsThumb from '../../assets/hero68xs.png';
import hero84Thumb from '../../assets/hero84.png';
import win68Thumb from '../../assets/win68HeMax.png';
import win68HeThumb from '../../assets/win68He.webp';

const BUILTIN_THUMBNAILS: Readonly<Record<string, string>> = {
  hero68: hero68Thumb,
  hero68Xs: hero68XsThumb,
  hero68xs: hero68XsThumb,
  hero84: hero84Thumb,
  hero75: hero84Thumb,
  win68HeMax: win68Thumb,
  win68: win68Thumb,
  win68He: win68HeThumb,
  win68HeKz: win68HeThumb
};
import { KeyboardModelSelect } from './KeyboardModelSelect';
import { useI18n } from '../../i18n';
import type { HeroDeviceModel, HeroDeviceModelId } from '../../keyboard/devices';
import { getBoard } from '../../keyboard/registry';
import type { Hero68ConnectionState } from '../../protocol/hero68/webhid';
import type { ProfileSlot } from '../../protocol/hero68/types';

export type DeviceLiveWriteState = {
  busy: boolean;
  disabled: boolean;
  message: string | null;
  error: string | null;
  onWrite: () => void;
};

export type DeviceConnectionPanelProps = {
  deviceConnectionState: Hero68ConnectionState;
  /** Local board: the profile lives in this browser and only Actuation/RT reach the keyboard. */
  localMode?: boolean;
  checkingConnection: boolean;
  deviceModel: HeroDeviceModelId;
  selectedModel: HeroDeviceModel;
  onSelectDeviceModel: (nextModel: HeroDeviceModelId) => void;
  onConnectOrDisconnect: () => void;
  profileSlot: ProfileSlot;
  onSelectProfileSlot: (slot: ProfileSlot) => void;
  onReadFromDevice: () => void;
  profileBusy: boolean;
  deviceReadState: 'idle' | 'reading' | 'success' | 'error';
  deviceActionError: string | null;
  deviceError: string | null;
  isXs?: boolean;
  /** WIN60 SE (HP) is still in beta and gets firmware/HUB update guidance. */
  win60Se?: boolean;
  firmwareVersion?: string | null;
  liveWrite?: DeviceLiveWriteState;
};

export function DeviceConnectionPanel({
  deviceConnectionState,
  localMode = false,
  checkingConnection,
  deviceModel,
  selectedModel,
  onSelectDeviceModel,
  onConnectOrDisconnect,
  profileSlot,
  onSelectProfileSlot,
  onReadFromDevice,
  profileBusy,
  deviceReadState,
  deviceActionError,
  deviceError,
  isXs,
  win60Se = false,
  firmwareVersion,
  liveWrite
}: DeviceConnectionPanelProps) {
  const { tr } = useI18n();
  const deviceConnected = localMode || deviceConnectionState === 'connected';
  const activeBoard = getBoard(deviceModel);
  const showHero68XsThumb =
    activeBoard.id === 'hero68Xs' ||
    (deviceConnectionState === 'connected' && Boolean(isXs) && activeBoard.id === 'hero68');
  const activeThumbnail = showHero68XsThumb
    ? hero68XsThumb
    : (BUILTIN_THUMBNAILS[activeBoard.id] ?? activeBoard.thumbnail ?? selectedModel.thumbnail);
  const hasThumbnail = Boolean(activeThumbnail?.trim());
  const thumbnailAlt = showHero68XsThumb ? 'AULA HERO 68 XS' : selectedModel.label;
  const deviceConnecting = deviceConnectionState === 'connecting';
  const deviceStatusLabel = localMode
    ? tr('Local profile')
    : deviceConnectionState === 'connected'
      ? tr('Connected')
      : deviceConnectionState === 'connecting'
        ? tr('Connecting…')
        : deviceConnectionState === 'unsupported'
          ? tr('WebHID unavailable')
          : deviceConnectionState === 'error'
            ? tr('Connection error')
            : tr('Not connected');
  const rawFeedback = deviceActionError ?? deviceError;
  const deviceFeedback =
    (rawFeedback ? tr(rawFeedback) : null) ??
    (deviceReadState === 'success'
      ? tr(
          localMode
            ? 'Profile {slot} loaded from this browser.'
            : 'Profile {slot} loaded from keyboard.',
          { slot: profileSlot + 1 }
        )
      : null);

  const onboardSlots = useMemo<readonly ProfileSlot[]>(
    () => activeBoard.profiles.slots,
    [activeBoard]
  );
  // A connected keyboard decides the model by its UUID or handshake. Letting the selector
  // switch it would write another model's key tables into this board.
  const modelLocked =
    checkingConnection || deviceConnectionState === 'connected' || deviceConnecting;

  return (
    <div className={`device-panel is-${localMode ? 'local' : deviceConnectionState}`}>
      <div className="device-card device-card-static">
        <span className="device-thumb">
          {hasThumbnail ? (
            <img
              key={`${deviceModel}-${showHero68XsThumb ? 'xs' : 'std'}`}
              src={activeThumbnail}
              alt={thumbnailAlt}
            />
          ) : (
            <Keyboard size={24} aria-hidden="true" />
          )}
        </span>
        <span className="device-copy">
          <small>
            <span className="device-status-dot" aria-hidden="true" />
            {deviceStatusLabel}
          </small>
          <KeyboardModelSelect
            model={deviceModel}
            onSelect={onSelectDeviceModel}
            disabled={modelLocked}
          />
        </span>
        <Activity size={17} className="device-state-icon" aria-hidden="true" />
      </div>

      {(localMode || win60Se) && (
        <div className="device-beta-note" role="note">
          <strong>{tr('Beta testing')}</strong>
          {localMode && (
            <span>
              {tr(
                'Save keeps this profile in this browser only. Actuation and Rapid Trigger can be written to the keyboard; remap, macros and lighting stay in the browser.'
              )}
            </span>
          )}
          {win60Se && (
            <>
              {deviceConnected && firmwareVersion && (
                <span>
                  {tr('Firmware')}: {firmwareVersion}
                </span>
              )}
              <span>
                <a href="https://hub.aulacn.com/" target="_blank" rel="noreferrer noopener">
                  {tr('Open AULA HUB')}
                </a>
              </span>
            </>
          )}
        </div>
      )}

      <div className="device-controls">
        {localMode ? (
          liveWrite ? (
            <button
              type="button"
              className="device-connect-button"
              onClick={liveWrite.onWrite}
              disabled={liveWrite.busy || liveWrite.disabled}
            >
              {liveWrite.busy ? tr('Writing…') : tr('Write Actuation/RT to keyboard')}
            </button>
          ) : null
        ) : (
          <button
            type="button"
            className={`device-connect-button ${deviceConnectionState === 'connected' ? 'is-connected' : ''}`}
            onClick={onConnectOrDisconnect}
            disabled={
              checkingConnection ||
              profileBusy ||
              deviceConnecting ||
              deviceConnectionState === 'unsupported'
            }
          >
            {deviceConnecting
              ? tr('Connecting…')
              : deviceConnectionState === 'connected'
                ? tr('Disconnect')
                : tr('Connect')}
          </button>
        )}

        <div className="profile-slot-row">
          <span>{tr('Keyboard profile')}</span>
          <div className="profile-slot-buttons" role="group" aria-label={tr('Keyboard profile')}>
            {onboardSlots.map(slot => (
              <button
                type="button"
                key={slot}
                className={profileSlot === slot ? 'is-active' : ''}
                aria-pressed={profileSlot === slot}
                disabled={profileBusy}
                onClick={() => onSelectProfileSlot(slot)}
              >
                {slot + 1}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="device-read-button"
          onClick={onReadFromDevice}
          disabled={!deviceConnected || profileBusy}
        >
          {tr(
            deviceReadState === 'reading'
              ? 'Reading…'
              : localMode
                ? 'Reload browser profile'
                : 'Read from device'
          )}
        </button>
      </div>

      {liveWrite?.error && (
        <div className="device-feedback is-error" role="alert">
          {tr(liveWrite.error)}
        </div>
      )}
      {liveWrite?.message && (
        <div className="device-feedback is-success">{tr(liveWrite.message)}</div>
      )}
      {localMode && liveWrite?.disabled && !liveWrite.error && (
        <div className="device-feedback">
          {tr('Select keys on the Actuation or Rapid Trigger page to write them.')}
        </div>
      )}
      {deviceFeedback && (
        <div
          className={`device-feedback ${deviceActionError || deviceError ? 'is-error' : 'is-success'}`}
        >
          {deviceFeedback}
        </div>
      )}
    </div>
  );
}

export default DeviceConnectionPanel;
