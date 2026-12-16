import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { WIN60_SE_BOARD } from '../keyboard/registry/models/win60Se.board';
import {
  decodeHpAdvancedDefinition,
  defaultHpAdvanced,
  HP_ADVANCED_MODES,
  readHpAdvancedKey,
  saveHpAdvancedKey,
  type HpAdvancedDefinition,
  type HpAdvancedMode,
  type HpAdvancedSlot
} from '../protocol/hp/advanced';
import type { ProfileSlot } from '../protocol/hero68/types';
import { ActionPicker } from './advanced-keys/ActionPicker';
import Hero68Preview from './Hero68Preview';

const modes = Object.keys(HP_ADVANCED_MODES) as HpAdvancedMode[];
const positionOptions = WIN60_SE_BOARD.rows.flat().filter(key => key.id !== 'Fn');

export function HpAdvancedKeysPage({
  slot,
  connected,
  writable
}: {
  slot: ProfileSlot;
  connected: boolean;
  writable: boolean;
}) {
  const { tr } = useI18n();
  const [key, setKey] = useState('KeyA');
  const [baseline, setBaseline] = useState<HpAdvancedSlot>();
  const [draft, setDraft] = useState(() => defaultHpAdvanced('DKS', key));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!connected) return;
    let current = true;
    void readHpAdvancedKey(slot, key)
      .then(result => {
        if (!current) return;
        setBaseline(result);
        setDraft(decodeHpAdvancedDefinition(key, result) ?? defaultHpAdvanced('DKS', key));
      })
      .catch(failure => {
        if (current) setError(failure instanceof Error ? failure.message : String(failure));
      });
    return () => {
      current = false;
    };
  }, [connected, key, slot]);

  const mode = HP_ADVANCED_MODES[draft.kind];
  const existing = baseline ? decodeHpAdvancedDefinition(key, baseline) : null;
  const disabled = busy || !writable || !baseline || (baseline.type > 0x40 && !existing);
  const patch = (values: Partial<HpAdvancedDefinition>) => {
    setNotice('');
    setDraft(previous => ({ ...previous, ...values }));
  };
  const selectKey = (next: string) => {
    if (key === next || next === 'Fn') return;
    setBaseline(undefined);
    setDraft(defaultHpAdvanced(draft.kind, next));
    setNotice('');
    setError('');
    setKey(next);
  };

  async function apply(value: HpAdvancedDefinition | null) {
    if (disabled || !baseline) return;
    setNotice('');
    setError('');
    setBusy(true);
    try {
      const next = await saveHpAdvancedKey(slot, key, baseline, value);
      setBaseline(next);
      if (value) setDraft(decodeHpAdvancedDefinition(key, next) ?? value);
      setNotice(tr('Advanced key verified on keyboard'));
    } catch (failure) {
      setBaseline(undefined);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page settings-page page-enter">
      <h1>{tr('Advanced Keys')}</h1>
      <Hero68Preview
        model="win60Se"
        selectedKeys={new Set([key])}
        onToggleKey={selectKey}
        selectionEnabled={!busy}
      />
      <section className="settings-card">
        <div className="rgb-parameters">
          <label>
            {tr('Key')}
            <select
              value={key}
              disabled={busy}
              onChange={event => selectKey(event.currentTarget.value)}
            >
              {positionOptions.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label || option.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('Mode')}
            <select
              value={draft.kind}
              disabled={busy}
              onChange={event => {
                setNotice('');
                setDraft(defaultHpAdvanced(event.currentTarget.value as HpAdvancedMode, key));
              }}
            >
              {modes.map(id => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          {'pair' in mode && (
            <label>
              {tr('Second key')}
              <select
                value={draft.peer}
                disabled={busy}
                onChange={event => patch({ peer: event.currentTarget.value })}
              >
                <option value="">—</option>
                {positionOptions
                  .filter(option => option.id !== key)
                  .map(option => (
                    <option key={option.id} value={option.id}>
                      {option.label || option.id}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {'depths' in mode &&
            draft.depths.map((depth, index) => (
              <label key={index}>
                {tr('Point {count}', { count: index + 1 })}
                <input
                  type="number"
                  min="0.01"
                  max="4"
                  step="0.01"
                  value={depth}
                  disabled={busy}
                  onChange={event => {
                    const value = Number(event.currentTarget.value);
                    patch({ depths: draft.depths.map((item, i) => (index === i ? value : item)) });
                  }}
                />
              </label>
            ))}
          {'delay' in mode && (
            <label>
              {tr('Delay (ms)')}
              <input
                type="number"
                min="0"
                max="65535"
                value={draft.delay}
                disabled={busy}
                onChange={event => patch({ delay: Number(event.currentTarget.value) })}
              />
            </label>
          )}
          {'mode' in mode && (
            <label>
              {tr('SOCD mode')}
              <select
                value={draft.priority}
                disabled={busy}
                onChange={event => patch({ priority: Number(event.currentTarget.value) })}
              >
                {[0, 1, 2, 3].map(id => (
                  <option key={id} value={id}>
                    {tr('Mode {id}', { id })}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <fieldset disabled={busy}>
          {draft.actions.map((value, index) => {
            const label = tr('Action {count}', { count: index + 1 });
            return (
              <div key={index}>
                <ActionPicker
                  title={label}
                  value={value}
                  onChange={value =>
                    patch({
                      actions: draft.actions.map((action, i) => (index === i ? value : action))
                    })
                  }
                />
                {draft.kind === 'DKS' && (
                  <div role="group" aria-label={label}>
                    {[8, 4, 2, 1, 128, 64, 32].map((bit, point) => (
                      <label key={bit}>
                        <input
                          type="checkbox"
                          checked={(draft.masks[index] & bit) !== 0}
                          onChange={() =>
                            patch({
                              masks: draft.masks.map((mask, i) => (i === index ? mask ^ bit : mask))
                            })
                          }
                        />
                        {point < 4
                          ? tr('Tap at point {count}', { count: point + 1 })
                          : tr('Hold through segment {count}', { count: point - 3 })}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
        <div className="profile-actions">
          <button
            type="button"
            className="apply-button"
            disabled={disabled || ('pair' in mode && !draft.peer)}
            onClick={() => void apply(draft)}
          >
            {tr('Apply to keyboard')}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || !existing}
            onClick={() => void apply(null)}
          >
            {tr('Clear')}
          </button>
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
