import * as React from 'react';

type MacroStep = {
  hid: number;
  state: number;
  type: number;
  delay: number;
};

type MacroKey = {
  label: string;
  hid: number;
};

type MacroStepsProps = {
  steps: MacroStep[];
  keys: readonly MacroKey[];
  onChange: (steps: MacroStep[]) => void;
  tr: (s: string) => string;
};

const MAX_STEPS = 62;
const MIN_DELAY = 0;
const MAX_DELAY = 65535;

export function MacroSteps({ steps, keys, onChange, tr }: MacroStepsProps): React.ReactElement {
  const keyLabel = tr('Key');
  const pressLabel = tr('Press');
  const releaseLabel = tr('Release');
  const delayLabel = tr('Delay (ms)');
  const moveUpLabel = tr('Move up');
  const moveDownLabel = tr('Move down');
  const removeLabel = tr('Remove');
  const duplicateLabel = tr('Duplicate');
  const stateLabel = `${pressLabel} / ${releaseLabel}`;

  const patchStep = (index: number, patch: Partial<MacroStep>) => {
    onChange(steps.map((step, i) => (i === index ? { ...step, ...patch } : step)));
  };

  const moveStep = (from: number, to: number) => {
    if (from === to || to < 0 || to >= steps.length) return;
    const moved = steps[from];
    if (moved === undefined) return;
    const next = steps.slice();
    next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  const removeStep = (index: number) => {
    onChange(steps.filter((_, i) => i !== index));
  };

  const duplicateStep = (index: number) => {
    if (steps.length >= MAX_STEPS) return;
    const source = steps[index];
    if (source === undefined) return;
    const next = steps.slice();
    next.splice(index + 1, 0, { ...source });
    onChange(next);
  };

  return (
    <ol className="wm-steps">
      {steps.map((step, index) => {
        const isFirst = index === 0;
        const isLast = index === steps.length - 1;

        return (
          <li key={index}>
            <select
              aria-label={keyLabel}
              value={step.hid}
              onChange={event => {
                const hid = Number(event.currentTarget.value);
                if (!Number.isFinite(hid) || hid === step.hid) return;
                patchStep(index, { hid });
              }}
            >
              {keys.map((key, keyIndex) => (
                <option key={`${key.hid}:${keyIndex}`} value={key.hid}>
                  {key.label}
                </option>
              ))}
            </select>

            <select
              aria-label={stateLabel}
              value={step.state}
              onChange={event => {
                const state = Number(event.currentTarget.value);
                if (state !== 0 && state !== 1) return;
                if (state === step.state) return;
                patchStep(index, { state });
              }}
            >
              <option value={1}>{pressLabel}</option>
              <option value={0}>{releaseLabel}</option>
            </select>

            <input
              type="number"
              aria-label={delayLabel}
              min={MIN_DELAY}
              max={MAX_DELAY}
              step={1}
              value={isFirst ? 0 : step.delay}
              disabled={isFirst}
              onChange={event => {
                const raw = event.currentTarget.value;
                if (raw.trim() === '') return;
                const delay = Number(raw);
                if (!Number.isInteger(delay) || delay < MIN_DELAY || delay > MAX_DELAY) return;
                if (delay === step.delay) return;
                patchStep(index, { delay });
              }}
            />

            <button type="button" disabled={isFirst} onClick={() => moveStep(index, index - 1)}>
              {moveUpLabel}
            </button>
            <button type="button" disabled={isLast} onClick={() => moveStep(index, index + 1)}>
              {moveDownLabel}
            </button>
            <button type="button" onClick={() => removeStep(index)}>
              {removeLabel}
            </button>
            <button
              type="button"
              disabled={steps.length >= MAX_STEPS}
              onClick={() => duplicateStep(index)}
            >
              {duplicateLabel}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
