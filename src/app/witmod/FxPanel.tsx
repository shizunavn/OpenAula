import type { Fx } from '../../protocol/witmod/effects';

const EFFECTS: readonly Fx['effect'][] = ['solid', 'wave', 'breathing', 'pressure', 'ripple'];

const EFFECT_LABELS: Record<Fx['effect'], string> = {
  solid: 'Solid',
  wave: 'Wave',
  breathing: 'Breathing',
  pressure: 'Pressure',
  ripple: 'Ripple'
};

type FxPanelProps = {
  value: Fx;
  onChange: (value: Fx) => void;
  tr: (key: string) => string;
};

export function FxPanel({ value, onChange, tr }: FxPanelProps) {
  const syncDisabled = value.effect === 'pressure' || value.effect === 'ripple';

  return (
    <div className="wm-fx">
      <div role="group">
        {EFFECTS.map(effect => (
          <button
            key={effect}
            type="button"
            aria-pressed={value.effect === effect}
            onClick={() => onChange({ ...value, effect })}
          >
            {tr(EFFECT_LABELS[effect])}
          </button>
        ))}
      </div>

      <label>
        {tr('Primary color')}
        <input
          type="color"
          value={value.primary}
          onChange={event => onChange({ ...value, primary: event.currentTarget.value })}
        />
      </label>

      <label>
        {tr('Secondary color')}
        <input
          type="color"
          disabled={!value.sync && (value.effect === 'solid' || value.effect === 'breathing')}
          value={value.secondary}
          onChange={event => onChange({ ...value, secondary: event.currentTarget.value })}
        />
      </label>

      <div>
        <label>
          {tr('Brightness')}
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={value.brightness}
            onChange={event =>
              onChange({
                ...value,
                brightness: Number(event.currentTarget.value)
              })
            }
          />
        </label>
        <output>{value.brightness}</output>
      </div>

      <div>
        <label>
          {tr('Speed')}
          <input
            type="range"
            disabled={value.effect === 'solid' || value.effect === 'pressure'}
            min={1}
            max={10}
            step={1}
            value={value.speed}
            onChange={event => onChange({ ...value, speed: Number(event.currentTarget.value) })}
          />
        </label>
        <output>{value.speed}</output>
      </div>

      <label>
        <input
          type="checkbox"
          checked={syncDisabled || value.sync}
          disabled={syncDisabled}
          onChange={() => onChange({ ...value, sync: !value.sync })}
        />
        {tr(syncDisabled ? 'Reacts to Hall input' : 'Sync Hall')}
      </label>
    </div>
  );
}
