import { useI18n } from '../i18n';
import type { RgbProfile } from '../protocol/hero68/rgb';
import {
  startHpBackground,
  stopHpBackground,
  type HpBackgroundMode,
  type useHpBackground
} from '../protocol/hp/backgroundClient';

export function HpBackgroundControls({
  connection,
  mode,
  profile,
  canStart
}: {
  connection: ReturnType<typeof useHpBackground>;
  mode: HpBackgroundMode;
  profile?: RgbProfile;
  canStart: boolean;
}) {
  const { tr } = useI18n();
  if (!connection.available) return null;
  const status = connection.status;
  return (
    <section className="settings-card">
      <h2>{tr('Background Service')}</h2>
      <p>
        {tr(status.owner ? 'Windows service controls WIN60 SE' : 'Run WIN60 SE in the background')}
      </p>
      {status.owner && status.firmwareVersion && (
        <p>
          {tr('Firmware')} {status.firmwareVersion}
        </p>
      )}
      {status.owner ? (
        <button
          type="button"
          className="secondary-button"
          disabled={status.transition}
          onClick={() => void stopHpBackground()}
        >
          {tr('Release keyboard from Windows service')}
        </button>
      ) : (
        <button
          type="button"
          className="secondary-button"
          disabled={status.transition || !canStart}
          onClick={() => void startHpBackground(mode, profile)}
        >
          {tr(mode === 'custom' ? 'Run Custom RGB in background' : 'Run Hall Stream in background')}
        </button>
      )}
      {status.error && <p role="alert">{tr(status.error)}</p>}
    </section>
  );
}
