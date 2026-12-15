import * as React from 'react';
import type { Hall } from '../../protocol/witmod/profile';

type HallEditorProps = {
  value: Hall;
  onChange: (v: Partial<Hall>) => void;
  tr: (s: string) => string;
};

const MODE_OPTIONS: ReadonlyArray<{ value: Hall['mode']; label: string }> = [
  { value: 0, label: 'Fixed actuation' },
  { value: 12, label: 'Linked' },
  { value: 13, label: 'Separate RT' }
];

const SWITCH_IDS = [1, 2, 3, 5] as const;
const RAW_MIN = 8;
const RAW_MAX = 340;
const ZONE_MIN = 0;
const ZONE_MAX = 100;
const RAW_UNITS_PER_MM = 100;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampRaw(value: number): number {
  return clamp(Math.round(value), RAW_MIN, RAW_MAX);
}

function clampZone(value: number): number {
  return clamp(Math.round(value), ZONE_MIN, ZONE_MAX);
}

function formatMm(raw: number): string {
  return (raw / RAW_UNITS_PER_MM).toFixed(2);
}

function parseMm(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '') return null;

  const mm = Number(normalized);
  if (!Number.isFinite(mm)) return null;

  return clampRaw(mm * RAW_UNITS_PER_MM);
}

type MmInputProps = {
  raw: number;
  label: string;
  onCommit: (raw: number) => void;
};

function MmInput({ raw, label, onCommit }: MmInputProps) {
  const [draft, setDraft] = React.useState(() => formatMm(raw));

  React.useEffect(() => {
    setDraft(formatMm(raw));
  }, [raw]);

  const commit = () => {
    const parsed = parseMm(draft);
    if (parsed === null) {
      setDraft(formatMm(raw));
      return;
    }

    setDraft(formatMm(parsed));
    if (parsed !== raw) {
      onCommit(parsed);
    }
  };

  return (
    <span className="wm-mm">
      <input
        type="number"
        inputMode="decimal"
        min={RAW_MIN / RAW_UNITS_PER_MM}
        max={RAW_MAX / RAW_UNITS_PER_MM}
        step={0.01}
        value={draft}
        aria-label={label}
        onChange={event => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
      />{' '}
      mm
    </span>
  );
}

export function HallEditor({ value, onChange, tr }: HallEditorProps) {
  const setMode = (mode: Hall['mode']) => {
    if (mode === 12) {
      onChange({ mode, down: value.down, up: value.down });
      return;
    }
    onChange({ mode });
  };

  const setTravel = (raw: number) => {
    onChange({ travel: clampRaw(raw) });
  };

  const setRt = (side: 'down' | 'up', raw: number) => {
    const next = clampRaw(raw);
    if (value.mode === 12) {
      onChange({ down: next, up: next });
      return;
    }
    if (side === 'down') {
      onChange({ down: next });
    } else {
      onChange({ up: next });
    }
  };

  const setTop = (raw: number) => {
    onChange({ top: clampZone(raw) });
  };

  const setBottom = (raw: number) => {
    onChange({ bottom: clampZone(raw) });
  };

  const showRt = value.mode !== 0;

  return (
    <fieldset className="wm-hall">
      <div role="group" aria-label={tr('Actuation')}>
        {MODE_OPTIONS.map(option => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value.mode === option.value}
            onClick={() => setMode(option.value)}
          >
            {tr(option.label)}
          </button>
        ))}
      </div>

      <div>
        <label>
          <span>{tr('Actuation')}</span>
          <input
            type="range"
            min={RAW_MIN}
            max={RAW_MAX}
            step={1}
            value={clampRaw(value.travel)}
            onChange={event => setTravel(Number(event.currentTarget.value))}
          />
        </label>
        <MmInput raw={value.travel} label={tr('Actuation')} onCommit={setTravel} />
      </div>

      {showRt && (
        <>
          <div>
            <label>
              <span>{tr('RT down')}</span>
              <input
                type="range"
                min={RAW_MIN}
                max={RAW_MAX}
                step={1}
                value={clampRaw(value.down)}
                onChange={event => setRt('down', Number(event.currentTarget.value))}
              />
            </label>
            <MmInput raw={value.down} label={tr('RT down')} onCommit={raw => setRt('down', raw)} />
          </div>

          <div>
            <label>
              <span>{tr('RT up')}</span>
              <input
                type="range"
                min={RAW_MIN}
                max={RAW_MAX}
                step={1}
                value={clampRaw(value.up)}
                onChange={event => setRt('up', Number(event.currentTarget.value))}
              />
            </label>
            <MmInput raw={value.up} label={tr('RT up')} onCommit={raw => setRt('up', raw)} />
          </div>
        </>
      )}

      <div>
        <label>
          <span>{tr('Top dead zone')}</span>
          <input
            type="range"
            min={ZONE_MIN}
            max={ZONE_MAX}
            step={1}
            value={clampZone(value.top)}
            onChange={event => setTop(Number(event.currentTarget.value))}
          />
        </label>
        <output>{formatMm(clampZone(value.top))} mm</output>
      </div>

      <div>
        <label>
          <span>{tr('Bottom dead zone')}</span>
          <input
            type="range"
            min={ZONE_MIN}
            max={ZONE_MAX}
            step={1}
            value={clampZone(value.bottom)}
            onChange={event => setBottom(Number(event.currentTarget.value))}
          />
        </label>
        <output>{formatMm(clampZone(value.bottom))} mm</output>
      </div>

      <label>
        <span>{tr('Switch ID')}</span>
        <select
          value={String(value.switchId)}
          onChange={event => onChange({ switchId: Number(event.currentTarget.value) })}
        >
          {SWITCH_IDS.map(id => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
