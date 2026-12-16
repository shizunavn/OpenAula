import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { readHpCalibrationProgress, setHpCalibration } from '../protocol/hp/calibration';

export function HpCalibration({ writable }: { writable: boolean }) {
  const { tr } = useI18n();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ count: number; total: number }>();
  const [error, setError] = useState(false);
  const started = useRef(false);

  useEffect(
    () => () => {
      if (started.current) {
        started.current = false;
        void setHpCalibration(false).catch(() => {});
      }
    },
    []
  );

  useEffect(() => {
    if (!active || !writable) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const sample = await readHpCalibrationProgress();
        if (!stopped) {
          setProgress(sample);
          timer = setTimeout(() => void refresh(), 150);
        }
      } catch {
        if (!stopped) setError(true);
      }
    };
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, writable]);

  async function change(next: boolean) {
    setBusy(true);
    setError(false);
    try {
      // Mark the pending start so unmount queues a finish behind it.
      if (next) started.current = true;
      await setHpCalibration(next);
      if (!next) started.current = false;
      setActive(started.current);
      setProgress(undefined);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="device-setting-section toggle-setting-section">
      <div className="device-setting-copy">
        <h2>{tr('Switch calibration')}</h2>
        {active && <p>{tr('Press each key all the way down, then release it.')}</p>}
        {progress && <p role="status">{tr('{count} of {total} keys calibrated', progress)}</p>}
        {error && <p role="alert">{tr('Could not confirm calibration on the keyboard.')}</p>}
      </div>
      <button
        type="button"
        className="secondary-button"
        disabled={!writable || busy}
        onClick={() => void change(!active)}
      >
        {tr(active ? 'Finish calibration' : 'Start calibration')}
      </button>
    </div>
  );
}
