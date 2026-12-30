import { useEffect, useState } from 'react';
import {
  hero75Rates,
  hero75Info,
  readHero75SideSync,
  setHero75SideSync
} from '../protocol/hero68/hero75';
import { hero68DeviceManager, useHero68Device } from '../protocol/hero68/webhid';
import { Toggle } from '../app/components/Toggle';
import { useT } from '../i18n';
import type { HeroDeviceModel } from '../keyboard/devices';
import { getBoard } from '../keyboard/registry';
import type { BoardDescriptor } from '../keyboard/registry/types';
import {
  POLLING_RATES,
  readAutoCalibration,
  readHallDebounce,
  readOsMode,
  readWinLock,
  writeAutoCalibration,
  writeHallDebounce,
  writeOsMode,
  writeWinLock
} from '../protocol/hero68/commands';
import type { PollingRate } from '../protocol/hero68/types';
import { HP_SLEEP_OPTIONS } from '../protocol/hp/driver';
import { HpCalibration } from '../components/HpCalibration';

export type GeneralSettingsPageProps = {
  model: HeroDeviceModel | BoardDescriptor;
  deviceConnected: boolean;
  deviceSettingsState: 'idle' | 'reading' | 'ready' | 'saving' | 'error';
  devicePollingRate: PollingRate | null;
  deviceOsModeMac: boolean;
  setDeviceOsModeMac: (next: boolean) => void;
  deviceWinLock: boolean;
  setDeviceWinLock: (next: boolean) => void;
  deviceHallDebounce: boolean;
  setDeviceHallDebounce: (next: boolean) => void;
  deviceAutoCalibration: boolean;
  setDeviceAutoCalibration: (next: boolean) => void;
  showAdvancedPages: boolean;
  readDeviceGeneralSettings: () => Promise<void>;
  handlePollingRateChange: (rate: PollingRate) => Promise<void>;
  hp?: {
    writable: boolean;
    sleep: number | undefined;
    onSleep: (minutes: number) => void;
  };
  applyBooleanDeviceSetting: (
    label: string,
    value: boolean,
    zone: 17 | 21 | 24 | 25,
    writeReport: Uint8Array,
    readReport: Uint8Array,
    setter: (next: boolean) => void
  ) => Promise<void>;
};

export function GeneralSettingsPage({
  model,
  deviceConnected,
  deviceSettingsState,
  devicePollingRate,
  deviceOsModeMac,
  setDeviceOsModeMac,
  deviceWinLock,
  setDeviceWinLock,
  deviceHallDebounce,
  setDeviceHallDebounce,
  deviceAutoCalibration,
  setDeviceAutoCalibration,
  showAdvancedPages,
  readDeviceGeneralSettings,
  handlePollingRateChange,
  hp,
  applyBooleanDeviceSetting
}: GeneralSettingsPageProps) {
  const tr = useT();
  const board = getBoard(model.id);
  const device = useHero68Device();
  const live75 =
    model.id === 'hero75' && device.detectedModel === 'hero75' && device.state === 'connected';
  const [limits, setLimits] = useState<{
    source: typeof device;
    rates: PollingRate[];
    side: number;
    sync: boolean | null;
  } | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const liveLimits = live75 && limits?.source === device ? limits : null;
  useEffect(() => {
    if (!live75 || deviceSettingsState === 'reading' || deviceSettingsState === 'saving') return;
    let cancelled = false;
    async function load() {
      const rates = await hero75Rates(hero68DeviceManager).catch(() => []);
      if (cancelled) return;
      const counts = await hero75Info(hero68DeviceManager, 10).catch(() => null);
      if (cancelled) return;
      const side = counts && counts[1] !== 255 ? counts[1] : 0;
      const sync = side ? await readHero75SideSync(hero68DeviceManager).catch(() => null) : null;
      if (!cancelled) setLimits({ source: device, rates, side, sync });
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [live75, device, deviceSettingsState]);
  async function toggleSide() {
    if (!liveLimits || liveLimits.sync === null || syncBusy) return;
    setSyncBusy(true);
    setSyncError(false);
    try {
      await setHero75SideSync(hero68DeviceManager, !liveLimits.sync);
      setLimits({ ...liveLimits, sync: !liveLimits.sync });
    } catch {
      setSyncError(true);
    } finally {
      setSyncBusy(false);
    }
  }
  const isWin68 = board.protocol === 'xsyd';
  const busyOrDisconnected =
    !deviceConnected || deviceSettingsState === 'reading' || deviceSettingsState === 'saving';
  const osAndWinLockDisabled = busyOrDisconnected || hp?.writable === false;
  const controlsDisabled = busyOrDisconnected || isWin68;
  const pollingDisabled = osAndWinLockDisabled || !board.deviceSettings.writablePollingRate;

  return (
    <div className="page settings-page general-device-settings page-enter">
      <div className="settings-hero general-settings-hero">
        <div>
          <h1>{tr('General Settings')}</h1>
          <p>
            {tr(
              'Device-wide HERO68 settings. Values are read from the keyboard and writes are verified with readback.'
            ).replace('HERO68', model.id === 'hero75' ? 'HERO75' : 'HERO68')}
          </p>
        </div>
        <button
          type="button"
          className="secondary-button"
          disabled={busyOrDisconnected}
          onClick={() => void readDeviceGeneralSettings()}
        >
          {deviceSettingsState === 'reading' ? tr('Reading…') : tr('Refresh device settings')}
        </button>
      </div>

      <section className="general-settings-stack">
        {liveLimits && liveLimits.side > 0 && (
          <article className="settings-card wooting-settings-card">
            <div className="device-setting-section first">
              <div className="device-setting-copy">
                <h2>
                  {tr('Side lighting')} · {liveLimits.side} LED
                </h2>
                <p>{tr('Sync side lights with the keys')}</p>
                {syncError && (
                  <p role="alert">
                    {tr('Side sync could not be verified. Refresh device settings.')}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="device-option-row"
                aria-pressed={liveLimits.sync === true}
                disabled={busyOrDisconnected || syncBusy || liveLimits.sync === null}
                onClick={() => void toggleSide()}
              >
                {liveLimits.sync === null
                  ? tr('Unavailable')
                  : liveLimits.sync
                    ? tr('On')
                    : tr('Off')}
              </button>
            </div>
          </article>
        )}
        <article className="settings-card wooting-settings-card">
          <div className="device-setting-section first">
            <div className="device-setting-copy">
              <h2>{tr('Polling Rate')}</h2>
              {model.id === 'hero75' && (
                <p>{tr('Only rates reported by HERO75 are enabled. USB may reconnect.')}</p>
              )}
              {model.id !== 'hero75' && (
                <p>
                  {hp
                    ? tr('The keyboard may reconnect after a polling rate change.')
                    : tr(
                        'A higher polling rate lets the keyboard report to the computer more often. Changing it makes firmware 0323 briefly reconnect over USB.'
                      )}
                </p>
              )}
              {!model.capabilities.writablePollingRate && (
                <p className="device-setting-hint">
                  {isWin68
                    ? tr('Unverified on WIN 68 HE MAX — blocked until USB capture is available.')
                    : tr(
                        'Polling rate is read-only for this model until write support is verified.'
                      )}
                </p>
              )}
            </div>
            <div
              className="device-option-list polling-options"
              role="radiogroup"
              aria-label={tr('Polling rate')}
            >
              {[...POLLING_RATES].reverse().map(rate => (
                <button
                  key={rate}
                  type="button"
                  role="radio"
                  aria-checked={devicePollingRate === rate}
                  className={`device-option-row ${devicePollingRate === rate ? 'is-selected' : ''}`}
                  disabled={
                    pollingDisabled ||
                    syncBusy ||
                    (model.id === 'hero75' && !liveLimits?.rates.includes(rate))
                  }
                  title={!model.capabilities.writablePollingRate ? tr('Unverified') : undefined}
                  onClick={() => void handlePollingRateChange(rate)}
                >
                  <span className="device-radio-dot" aria-hidden="true" />
                  <span>{rate} Hz</span>
                  {rate === 8000 && <small>{tr('Lowest latency')}</small>}
                </button>
              ))}
            </div>
          </div>

          <div className="device-setting-section">
            <div className="device-setting-copy">
              <h2>{tr('Operating System Mode')}</h2>
              <p>
                {tr(
                  hp
                    ? 'Select the keyboard OS mode.'
                    : 'Select the keyboard OS mode stored by the HERO68 firmware.'
                )}
              </p>
            </div>
            <div
              className="device-option-list"
              role="radiogroup"
              aria-label={tr('Operating system mode')}
            >
              <button
                type="button"
                role="radio"
                aria-checked={!deviceOsModeMac}
                className={`device-option-row ${!deviceOsModeMac ? 'is-selected' : ''}`}
                disabled={osAndWinLockDisabled}
                onClick={() =>
                  void applyBooleanDeviceSetting(
                    'OS mode',
                    false,
                    17,
                    writeOsMode(false),
                    readOsMode(),
                    setDeviceOsModeMac
                  )
                }
              >
                <span className="device-radio-dot" aria-hidden="true" />
                <span>{tr('Windows mode')}</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={deviceOsModeMac}
                className={`device-option-row ${deviceOsModeMac ? 'is-selected' : ''}`}
                disabled={osAndWinLockDisabled}
                onClick={() =>
                  void applyBooleanDeviceSetting(
                    'OS mode',
                    true,
                    17,
                    writeOsMode(true),
                    readOsMode(),
                    setDeviceOsModeMac
                  )
                }
              >
                <span className="device-radio-dot" aria-hidden="true" />
                <span>{tr('macOS mode')}</span>
              </button>
            </div>
          </div>

          <div className="device-setting-section toggle-setting-section">
            <div className="device-setting-copy">
              <h2>{tr('Windows Key Lock')}</h2>
              <p>{tr('Lock or unlock the Windows key using the keyboard firmware setting.')}</p>
            </div>
            <Toggle
              checked={deviceWinLock}
              onChange={enabled =>
                void applyBooleanDeviceSetting(
                  'Windows key lock',
                  enabled,
                  21,
                  writeWinLock(enabled),
                  readWinLock(),
                  setDeviceWinLock
                )
              }
              label={tr('Windows key lock')}
              disabled={osAndWinLockDisabled}
            />
          </div>

          {hp && (
            <div className="device-setting-section toggle-setting-section">
              <div className="device-setting-copy">
                <h2 id="win60-light-sleep">{tr('Lighting sleep timer')}</h2>
              </div>
              <select
                aria-labelledby="win60-light-sleep"
                value={HP_SLEEP_OPTIONS.some(minutes => minutes === hp.sleep) ? hp.sleep : ''}
                disabled={osAndWinLockDisabled || hp.sleep === undefined}
                onChange={event => hp.onSleep(Number(event.target.value))}
              >
                <option value="" disabled>
                  —
                </option>
                {HP_SLEEP_OPTIONS.map(minutes => (
                  <option key={minutes} value={minutes}>
                    {minutes ? tr('{minutes} min', { minutes }) : tr('Never')}
                  </option>
                ))}
              </select>
            </div>
          )}
          {hp && <HpCalibration writable={!osAndWinLockDisabled} />}
          {!hp && (
            <div className="device-setting-section toggle-setting-section">
              <div className="device-setting-copy">
                <h2>{tr('Hall Debounce')}</h2>
                <p>
                  {tr(
                    'Firmware Hall-switch debounce (feature zone 24). Leave it off for the most direct Hall response unless you specifically need filtering.'
                  )}
                </p>
              </div>
              <Toggle
                checked={deviceHallDebounce}
                onChange={enabled =>
                  void applyBooleanDeviceSetting(
                    'Hall debounce',
                    enabled,
                    24,
                    writeHallDebounce(enabled),
                    readHallDebounce(),
                    setDeviceHallDebounce
                  )
                }
                label={tr('Hall debounce')}
                disabled={controlsDisabled}
              />
            </div>
          )}

          {!hp && showAdvancedPages && (
            <div className="device-setting-section toggle-setting-section advanced-device-setting">
              <div className="device-setting-copy">
                <h2>
                  {tr('Auto Calibration')} <span className="advanced-badge">{tr('ADVANCED')}</span>
                </h2>
                <p>
                  {tr(
                    'Expose the firmware auto-calibration feature toggle recovered from the AULA driver. This is separate from the live Hall Stream page.'
                  )}
                </p>
              </div>
              <Toggle
                checked={deviceAutoCalibration}
                onChange={enabled =>
                  void applyBooleanDeviceSetting(
                    'Auto calibration',
                    enabled,
                    25,
                    writeAutoCalibration(enabled),
                    readAutoCalibration(),
                    setDeviceAutoCalibration
                  )
                }
                label={tr('Auto calibration')}
                disabled={controlsDisabled}
              />
            </div>
          )}
        </article>

        <div className={`device-settings-read-status is-${deviceSettingsState}`}>
          {!deviceConnected
            ? tr(
                hp
                  ? 'Connect WIN60 SE to read device settings.'
                  : 'Connect HERO68 to read device settings.'
              )
            : deviceSettingsState === 'reading'
              ? tr(hp ? 'Reading keyboard settings…' : 'Reading settings from HERO68…')
              : deviceSettingsState === 'saving'
                ? tr('Applying and verifying setting…')
                : deviceSettingsState === 'error'
                  ? tr('A device setting failed. See the device panel for details.')
                  : tr('Device settings are synchronized with the keyboard.')}
        </div>
      </section>
    </div>
  );
}

export default GeneralSettingsPage;
