import * as React from 'react';

import type { Light } from '../../protocol/witmod/lighting';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function parseBoundedInteger(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

export function LightEditor({
  side,
  value,
  onChange,
  tr
}: {
  side: boolean;
  value: Light;
  onChange: (v: Light) => void;
  tr: (s: string) => string;
}): React.ReactElement {
  const id = React.useId();
  const fieldId = (field: string): string => `${id}-${field}`;

  const updateNumber = (
    key: 'mode' | 'brightness' | 'speed' | 'direction',
    raw: string,
    min: number,
    max: number
  ): void => {
    const parsed = parseBoundedInteger(raw, min, max);
    if (parsed === null) return;
    const next = { ...value };
    next[key] = parsed;
    onChange(next);
  };

  const updateColor = (key: 'foreground' | 'background', raw: string): void => {
    if (!HEX_COLOR.test(raw)) return;
    const next = { ...value };
    next[key] = raw;
    onChange(next);
  };

  const updateBoolean = (key: 'fullColor' | 'power', checked: boolean): void => {
    const next = { ...value };
    next[key] = checked;
    onChange(next);
  };

  return (
    <form
      aria-label={tr('Lighting')}
      onSubmit={event => {
        event.preventDefault();
      }}
    >
      <div>
        <label htmlFor={fieldId('mode')}>{tr('Mode')}</label>
        <select
          id={fieldId('mode')}
          name="mode"
          value={value.mode}
          disabled={side}
          onChange={event => updateNumber('mode', event.target.value, 0, 255)}
        >
          {/* C18 returns fourteen modes. OEM app appends custom color mode 10. */}
          {[...new Set([2, 1, 3, 9, 4, 0, 14, 15, 6, 7, 11, 12, 16, 8, 10, value.mode])].map(
            mode => (
              <option key={mode} value={mode}>
                {mode === 10 ? tr('Custom colors') : tr('Effect') + ' ' + mode}
              </option>
            )
          )}
        </select>
      </div>

      <div>
        <label htmlFor={fieldId('brightness')}>{tr('Brightness')}</label>
        <input
          id={fieldId('brightness')}
          name="brightness"
          type="number"
          min={0}
          max={4}
          step={1}
          value={value.brightness}
          onChange={event => updateNumber('brightness', event.target.value, 0, 4)}
        />
      </div>

      <div>
        <label htmlFor={fieldId('speed')}>{tr('Speed')}</label>
        <input
          id={fieldId('speed')}
          name="speed"
          type="number"
          min={0}
          max={4}
          step={1}
          value={value.speed}
          onChange={event => updateNumber('speed', event.target.value, 0, 4)}
        />
      </div>

      <div>
        <label htmlFor={fieldId('foreground')}>{tr('Foreground')}</label>
        <input
          id={fieldId('foreground')}
          name="foreground"
          type="color"
          value={value.foreground}
          pattern="#[0-9a-fA-F]{6}"
          maxLength={7}
          spellCheck={false}
          autoComplete="off"

          onChange={event => updateColor('foreground', event.target.value)}
        />
      </div>

      <div>
        <label htmlFor={fieldId('background')}>{tr('Background')}</label>
        <input
          id={fieldId('background')}
          name="background"
          type="color"
          value={value.background}
          pattern="#[0-9a-fA-F]{6}"
          maxLength={7}
          spellCheck={false}
          autoComplete="off"

          onChange={event => updateColor('background', event.target.value)}
        />
      </div>

      <div>
        <label htmlFor={fieldId('direction')}>{tr('Direction')}</label>
        <input
          id={fieldId('direction')}
          name="direction"
          type="number"
          min={0}
          max={5}
          step={1}
          value={value.direction}
          onChange={event => updateNumber('direction', event.target.value, 0, 5)}
        />
      </div>

      <div>
        <input
          id={fieldId('fullColor')}
          name="fullColor"
          type="checkbox"
          checked={value.fullColor}
          onChange={event => updateBoolean('fullColor', event.target.checked)}
        />
        <label htmlFor={fieldId('fullColor')}>{tr('Full color')}</label>
      </div>

      <div>
        <input
          id={fieldId('power')}
          name="power"
          type="checkbox"
          checked={value.power}
          onChange={event => updateBoolean('power', event.target.checked)}
        />
        <label htmlFor={fieldId('power')}>{tr('Power')}</label>
      </div>
    </form>
  );
}
