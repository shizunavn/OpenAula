import * as React from 'react';

import type { Hall } from '../../protocol/witmod/profile';
type NumberField = 'travel' | 'down' | 'up' | 'top' | 'bottom';

const MODES: readonly Hall['mode'][] = [0, 12, 13];
const MODE_LABELS: Record<Hall['mode'], string> = {
  0: 'Fixed actuation',
  12: 'Linked',
  13: 'Separate RT'
};
const SWITCH_IDS: readonly number[] = [1, 2, 3, 5];

function parseInteger(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || String(n) !== raw || n < min || n > max) {
    return null;
  }
  return n;
}

function parseMode(raw: string): Hall['mode'] | null {
  switch (raw) {
    case '0':
      return 0;
    case '12':
      return 12;
    case '13':
      return 13;
    default:
      return null;
  }
}

function formatMm(n: number): string {
  return `${(n / 100).toFixed(2)} mm`;
}

export function HallEditor({
  value,
  onChange,
  tr
}: {
  value: Hall;
  onChange: (v: Partial<Hall>) => void;
  tr: (s: string) => string;
}) {
  const baseId = React.useId();

  const handleNumber = (field: NumberField, raw: string, min: number, max: number) => {
    const n = parseInteger(raw, min, max);
    if (n === null) return;

    const next: Partial<Hall> = {};
    next[field] = n;
    if (value.mode === 12 && (field === 'down' || field === 'up')) {
      next.down = n;
      next.up = n;
    }
    onChange(next);
  };

  const handleMode = (raw: string) => {
    const mode = parseMode(raw);
    if (mode === null) return;

    if (mode === 12) {
      onChange({ mode, up: value.down, down: value.down });
    } else {
      onChange({ mode });
    }
  };

  const handleSwitchId = (raw: string) => {
    const n = parseInteger(raw, 1, 5);
    if (n === null || !SWITCH_IDS.includes(n)) return;
    onChange({ switchId: n });
  };

  const renderSlider = (field: NumberField, label: string, min: number, max: number) => {
    const id = `${baseId}-${field}`;
    const text = formatMm(value[field]);
    return (
      <div key={field}>
        <label htmlFor={id}>{tr(label)}</label>{' '}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={1}
          value={value[field]}
          aria-valuetext={text}
          onChange={event => handleNumber(field, event.currentTarget.value, min, max)}
        />{' '}
        <output htmlFor={id}>{text}</output>
      </div>
    );
  };

  return (
    <form onSubmit={event => event.preventDefault()}>
      <fieldset>
        <legend>{tr('Hall')}</legend>

        <div>
          <label htmlFor={`${baseId}-mode`}>{tr('Mode')}</label>{' '}
          <select
            id={`${baseId}-mode`}
            value={String(value.mode)}
            onChange={event => handleMode(event.currentTarget.value)}
          >
            {MODES.map(mode => (
              <option key={mode} value={String(mode)}>
                {tr(MODE_LABELS[mode])}
              </option>
            ))}
          </select>
        </div>

        {renderSlider('travel', 'Travel', 8, 340)}
        {value.mode !== 0 && renderSlider('down', 'Press threshold', 8, 340)}
        {value.mode === 13 && renderSlider('up', 'Release threshold', 8, 340)}
        {renderSlider('top', 'Upper deadband', 0, 100)}
        {renderSlider('bottom', 'Lower deadband', 0, 100)}

        <div>
          <label htmlFor={`${baseId}-switch`}>{tr('Switch ID')}</label>{' '}
          <select
            id={`${baseId}-switch`}
            value={String(value.switchId)}
            onChange={event => handleSwitchId(event.currentTarget.value)}
          >
            {SWITCH_IDS.map(id => (
              <option key={id} value={String(id)}>
                {id}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
    </form>
  );
}
