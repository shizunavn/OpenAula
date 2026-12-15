import {
  Rainbow,
  Radio,
  Activity,
  ArrowRightLeft,
  BookOpen,
  Layers,
  ListOrdered,
  Palette,
  Settings,
  Zap
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { KeyboardModelSelect } from '../components/KeyboardModelSelect';
import type { HeroDeviceModelId } from '../../keyboard/devices';
import type { ProfileSlot } from '../../protocol/hero68/types';
import { loadOpenHeroState } from '../../state/persistence';
import { MacroSteps } from './MacroSteps';
import { Warning } from './Warning';
import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import {
  getOfflineBoard,
  offlineBoards,
  type OfflineBoard
} from '../../keyboard/registry/models/witmod';
import {
  defaults,
  restore,
  storageKey,
  preview,
  type Profile,
  type KeyState,
  type Advanced
} from '../../protocol/witmod/profile';
import { HallEditor } from './HallEditor';
import { LightEditor } from './LightEditor';
import { Streams } from './Streams';
import './workspace.css';

const bindingLabels = { 1: 'DKS', 2: 'MT', 3: 'TGL', 4: 'RS', 5: 'RKRT' } as const;
const tabs = [
  'Hall',
  'Remap',
  'Macros',
  'Advanced keys',
  'PRCS',
  'Lighting',
  'Custom RGB',
  'Sync Hall',
  'Device settings',
  'Help'
] as const;
const icons = [
  Activity,
  ArrowRightLeft,
  ListOrdered,
  Zap,
  Layers,
  Palette,
  Rainbow,
  Radio,
  Settings,
  BookOpen
];
type Tab = (typeof tabs)[number];
function loadSlot(board: OfflineBoard, slot: number) {
  try {
    return { draft: restore(board, localStorage.getItem(storageKey(board, slot))), error: false };
  } catch {
    return { draft: defaults(board), error: true };
  }
}
type WorkspaceProps = {
  board: OfflineBoard;
  requireConfirmation: boolean;
  onSwitchWitmod: (board: OfflineBoard) => void;
  onSwitchStandard: (model?: HeroDeviceModelId) => void;
};

export function Workspace(props: WorkspaceProps) {
  const [confirmed, setConfirmed] = useState(!props.requireConfirmation);
  if (!confirmed)
    return (
      <Warning
        board={props.board}
        onCancel={() => props.onSwitchStandard()}
        onContinue={() => setConfirmed(true)}
      />
    );
  return <Editor {...props} />;
}

function Editor({ board, onSwitchStandard, onSwitchWitmod }: WorkspaceProps) {
  const { tr } = useI18n();
  const [compactSidebar, setCompactSidebar] = useState(
    () => loadOpenHeroState()?.compactSidebar ?? false
  );
  const legacy = board.id === 'win68HeKz';
  const legacyBoard = getOfflineBoard('win68HeKz');
  const [hasLegacy] = useState(() => {
    try {
      return [1, 2, 3, 4].some(
        slot => legacyBoard && localStorage.getItem(storageKey(legacyBoard, slot)) !== null
      );
    } catch {
      return false;
    }
  });
  const [slot, setSlot] = useState(1);
  const [initial] = useState(() => loadSlot(board, 1));
  const [p, setProfile] = useState(initial.draft);
  const [status, setStatus] = useState(initial.error ? 'Cannot load profile' : '');
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<Tab>('Hall');
  const [selection, select] = useState([46]);
  const [multi, setMulti] = useState(false);
  const [macro, setMacro] = useState(0),
    [binding, setBinding] = useState(0);
  const [side, setSide] = useState(false);
  const [bank, setBank] = useState<0 | 1>(0);
  const [stepKey, setStepKey] = useState(26);
  const [delay, setDelay] = useState(40);
  const [pair, setPair] = useState([1, 4, 7]);
  const index = selection[0],
    key = p.keys[index];
  const selected = board.keys.find(k => k.index === index);
  const macroSlot = p.macros[macro] ?? { index: macro, type: 1, count: 1, steps: [] };
  const advanced: Advanced = p.advanced[binding] ?? {
    type: 1,
    keys: [46, 22, 23, 24],
    duration: 20,
    routes: [1, 2, 3, 4],
    steps: Array(16).fill(0)
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function edit(diff: Partial<Profile>) {
    setProfile({ ...p, ...diff });
    setDirty(true);
    setStatus('');
  }
  function changeKeys(fn: (v: KeyState, i: number) => KeyState) {
    const keys = { ...p.keys };
    for (const i of selection) keys[i] = fn(keys[i], i);
    edit({ keys });
  }
  function save() {
    try {
      preview(board, p);
      localStorage.setItem(storageKey(board, slot), JSON.stringify(p));
      setStatus('Saved in this browser');
      setDirty(false);
    } catch {
      setStatus('Cannot save profile');
    }
  }
  function switchSlot(n: number) {
    if (dirty && !window.confirm(tr('Discard unsaved edits?'))) return;
    const next = loadSlot(board, n);
    if (next.error) {
      setStatus('Cannot load profile');
      return;
    }
    setProfile(next.draft);
    setSlot(n);
    setDirty(false);
    setStatus('');
  }
  function setAdvanced(diff: Partial<Advanced>) {
    edit({ advanced: { ...p.advanced, [binding]: { ...advanced, ...diff } } });
  }
  function updateMacro(diff: Partial<typeof macroSlot>) {
    const macros = p.macros.slice();
    macros[macro] = { ...macroSlot, ...diff };
    if (diff.steps?.length === 0) {
      const keys = { ...p.keys };
      for (const k of board.keys)
        if (keys[k.index].macro === macro) keys[k.index] = { ...keys[k.index], macro: null };
      macros[macro] = null;
      edit({ keys, macros });
      return;
    }
    edit({ macros });
  }
  function pick(
    label: string,
    value: number,
    change: (v: number) => void,
    byIndex = false,
    empty = false
  ) {
    return (
      <label>
        {tr(label)}
        <select value={value} onChange={e => change(Number(e.target.value))}>
          {empty && <option value={0}>{tr('Unassigned')}</option>}
          {board.keys.map(k => (
            <option key={k.index} value={byIndex ? k.index : k.hid}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function numeric(
    label: string,
    value: number,
    max: number,
    change: (v: number) => void,
    min = 0
  ) {
    return (
      <label>
        {tr(label)}
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={e => {
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= min && n <= max) change(n);
          }}
        />
      </label>
    );
  }
  function options(label: string, value: number, values: number[], change: (v: number) => void) {
    return (
      <label>
        {tr(label)}
        <select value={value} onChange={e => change(Number(e.target.value))}>
          {values.map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const keyboardPages = tabs.slice(0, -2).map((id, index) => {
    const Icon = icons[index];
    return { id, label: tr(id), icon: <Icon size={18} /> };
  });
  const activeRail = tab === 'Device settings' ? 'settings' : tab === 'Help' ? 'help' : 'keyboard';
  function canLeaveDraft() {
    return !dirty || window.confirm(tr('Discard unsaved edits?'));
  }
  const modelPicker = (
    <KeyboardModelSelect
      model="win68He"
      onSelect={model => {
        if (model !== 'win68He' && canLeaveDraft()) onSwitchStandard(model);
      }}
    />
  );
  return (
    <AppShell
      localKeyboard={{
        name: board.label,
        profileLabel: tr('Local profile') + ' ' + slot,
        pages: keyboardPages,
        settingsLabel: tr('Device settings')
      }}
      activeRail={activeRail}
      onSelectRail={rail => {
        if (rail !== activeRail)
          setTab(rail === 'keyboard' ? 'Hall' : rail === 'settings' ? 'Device settings' : 'Help');
      }}
      activePage={tab}
      onSelectPage={page => {
        const next = tabs.find(name => name === page);
        if (next) setTab(next);
      }}
      activeSettingsPage="general"
      onSelectSettingsPage={() => setTab('Device settings')}
      compactSidebar={compactSidebar}
      onToggleCompactSidebar={() => setCompactSidebar(value => !value)}
      showAdvancedPages
      devicePanel={
        <div className="device-panel">
          <div className="device-copy">
            <small>{tr('Beta testing')}</small>
            {modelPicker}
          </div>
        </div>
      }
      mobileModelPicker={modelPicker}
      profileSlot={(slot - 1) as ProfileSlot}
      profileNames={{ 0: '', 1: '', 2: '', 3: '' }}
      onSelectProfileSlot={index => switchSlot(index + 1)}
      activeRgbTab="onboard"
      deviceConnected={false}
      profileBusy={false}
      canSaveAll={dirty}
      saveState={status === 'Saved in this browser' ? 'sent' : 'idle'}
      onSaveAll={save}
    >
      <div className="page wm">
        <div className="wm-wrap">
          {(legacy || hasLegacy) && (
            <div className="wm-line wm-profile-switch">
              <button
                type="button"
                onClick={() => {
                  const next = legacy ? offlineBoards[0] : legacyBoard;
                  if (next && canLeaveDraft()) onSwitchWitmod(next);
                }}
              >
                {tr(legacy ? 'Main profiles' : 'Previous KZ profiles')}
              </button>
            </div>
          )}
          <div className="wm-line">
            <div>
              <h1>{tr(tab)}</h1>
              <small>WIN 68 HE · {tr(legacy ? 'Previous KZ profiles' : 'Main profiles')}</small>
            </div>
            {options('Local profile', slot, [1, 2, 3, 4], switchSlot)}
            <button
              onClick={() => {
                if (window.confirm(tr('Reset this draft?'))) edit(defaults(board));
              }}
            >
              {tr('Reset draft')}
            </button>
            <button className="wm-primary wm-mobile-save" onClick={save} disabled={!dirty}>
              {tr('Save locally')}
            </button>
          </div>
          <p role="status">
            {status
              ? tr(status)
              : dirty
                ? tr('Unsaved changes')
                : tr('Profile changes are saved in this browser.')}
          </p>
          {tab !== 'Custom RGB' &&
            tab !== 'Sync Hall' &&
            tab !== 'Device settings' &&
            tab !== 'Help' && (
              <section className="wm-board">
                <div className="wm-line">
                  <b>
                    {selected?.label ?? index} ·{' '}
                    {tr('{count} selected', { count: selection.length })}
                  </b>
                  <label>
                    <input
                      type="checkbox"
                      checked={multi}
                      onChange={e => {
                        setMulti(e.target.checked);
                        select([index]);
                      }}
                    />
                    {tr('Select multiple')}
                  </label>
                  <button
                    onClick={() => {
                      setMulti(true);
                      select(board.keys.map(k => k.index));
                    }}
                  >
                    {tr('Select all')}
                  </button>
                </div>
                <div className="wm-keys">
                  {board.rows.map(row => (
                    <div key={row[0].y}>
                      {row.map(k => {
                        const v = p.keys[k.index];
                        return (
                          <button
                            key={k.index}
                            style={{
                              flexGrow: k.width + 3,
                              borderBottomColor: tab === 'Lighting' ? v.colors[bank] : undefined
                            }}
                            aria-pressed={selection.includes(k.index)}
                            onClick={() =>
                              select(
                                !multi
                                  ? [k.index]
                                  : selection.includes(k.index)
                                    ? selection.length === 1
                                      ? selection
                                      : selection.filter(i => i !== k.index)
                                    : [k.index, ...selection]
                              )
                            }
                          >
                            {k.label}
                            <small>
                              {tab === 'Hall'
                                ? (v.hall.travel / 100).toFixed(2)
                                : tab === 'Lighting'
                                  ? '#' + (bank + 1)
                                  : tab === 'PRCS'
                                    ? (p.pairs.find(pair => pair.slice(1).includes(k.hid))?.[0] ??
                                      '–')
                                    : v.binding != null
                                      ? (bindingLabels[p.advanced[v.binding]?.type] ??
                                          tr('Binding slot')) +
                                        ' ' +
                                        (v.binding + 1)
                                      : v.macro != null
                                        ? 'M' + (v.macro + 1)
                                        : (board.keys.find(x => x.hid === v.base)?.label ?? '–')}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </section>
            )}
          <nav className="wm-mobile">
            {tabs.map(t => (
              <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {tr(t)}
              </button>
            ))}
          </nav>
          <section className="wm-tools">
            {(tab === 'Custom RGB' || tab === 'Sync Hall') && (
              <Streams
                key={board.id + slot + tab}
                board={board}
                profile={p}
                hall={tab === 'Sync Hall'}
                change={fx => edit({ fx })}
                tr={tr}
              />
            )}
            {tab === 'Hall' && (
              <HallEditor
                value={key.hall}
                onChange={hall =>
                  changeKeys(v => ({
                    ...v,
                    hall: {
                      ...v.hall,
                      ...hall,
                      ...(v.hall.mode === 12 && (hall.down !== undefined || hall.up !== undefined)
                        ? { up: hall.down ?? hall.up!, down: hall.down ?? hall.up! }
                        : {})
                    }
                  }))
                }
                tr={tr}
              />
            )}
            {tab === 'Remap' && (
              <>
                <p>
                  {tr('Assigned keys')} · {selected?.label ?? index} →{' '}
                  {key.binding != null
                    ? tr('Binding slot') + ' ' + (key.binding + 1)
                    : key.macro != null
                      ? tr('Macro slot') + ' ' + (key.macro + 1)
                      : board.keys.find(k => k.hid === key.base)?.label}
                </p>
                {pick('Base layer', key.base, base =>
                  changeKeys(v => ({ ...v, base, binding: null, macro: null }))
                )}
                {pick('Fn layer', key.fn, fn => changeKeys(v => ({ ...v, fn })), false, true)}
                <button
                  onClick={() => {
                    const df = defaults(board);
                    changeKeys((v, i) => ({
                      ...v,
                      base: df.keys[i].base,
                      fn: 0,
                      binding: null,
                      macro: null
                    }));
                  }}
                >
                  {tr('Restore mapping')}
                </button>
              </>
            )}
            {tab === 'Macros' && (
              <>
                {options(
                  'Macro slot',
                  macro + 1,
                  Array.from({ length: 10 }, (_, i) => i + 1),
                  n => setMacro(n - 1)
                )}
                {numeric(
                  'Repeat count',
                  macroSlot.count,
                  65535,
                  count => updateMacro({ count }),
                  1
                )}
                {pick('Key', stepKey, setStepKey)}
                {numeric('Delay (ms)', delay, 65535, setDelay)}
                {[1, 0].map(state => (
                  <button
                    key={state}
                    disabled={macroSlot.steps.length >= 62}
                    onClick={() =>
                      updateMacro({
                        steps: [...macroSlot.steps, { state, hid: stepKey, type: 0, delay }]
                      })
                    }
                  >
                    {tr(state ? 'Add press' : 'Add release')}
                  </button>
                ))}
                <button
                  disabled={!macroSlot.steps.length}
                  onClick={() => changeKeys(v => ({ ...v, binding: null, macro }))}
                >
                  {tr('Assign to selection')}
                </button>
                <button onClick={() => updateMacro({ steps: [] })}>{tr('Clear macro')}</button>
                <p>
                  {tr('Assigned keys')} ·{' '}
                  {board.keys
                    .filter(k => p.keys[k.index].macro === macro)
                    .map(k => k.label)
                    .join(', ') || '—'}
                </p>
                <button onClick={() => changeKeys(v => ({ ...v, macro: null }))}>
                  {tr('Unbind macro')}
                </button>
                <MacroSteps
                  steps={macroSlot.steps}
                  keys={board.keys}
                  tr={tr}
                  onChange={steps => updateMacro({ steps })}
                />
              </>
            )}
            {tab === 'Advanced keys' && (
              <>
                {options(
                  'Binding slot',
                  binding + 1,
                  Array.from({ length: 40 }, (_, i) => i + 1),
                  n => setBinding(n - 1)
                )}
                <label>
                  {tr('Mode')}
                  <select
                    value={p.advanced[binding]?.type ?? 0}
                    onChange={e => {
                      const type = Number(e.target.value) as Advanced['type'];
                      if (type) setAdvanced({ type });
                      else {
                        const copy = { ...p.advanced };
                        delete copy[binding];
                        const keys = { ...p.keys };
                        for (const k of board.keys) {
                          if (keys[k.index].binding === binding)
                            keys[k.index] = { ...keys[k.index], binding: null };
                        }
                        edit({ advanced: copy, keys });
                      }
                    }}
                  >
                    <option value={0}>{tr('Unassigned')}</option>
                    {['DKS', 'MT', 'TGL'].map((v, i) => (
                      <option key={v} value={i + 1}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={!p.advanced[binding] || advanced.type > 3}
                  onClick={() => changeKeys(v => ({ ...v, macro: null, binding }))}
                >
                  {tr('Assign to selection')}
                </button>
                <button onClick={() => changeKeys(v => ({ ...v, binding: null }))}>
                  {tr('Unbind advanced key')}
                </button>
                <p>
                  {tr('Assigned keys')} ·{' '}
                  {board.keys
                    .filter(k => p.keys[k.index].binding === binding)
                    .map(k => k.label)
                    .join(', ') || '—'}
                </p>
                {p.advanced[binding] &&
                  advanced.keys
                    .slice(0, advanced.type === 1 ? 4 : advanced.type === 2 ? 2 : 1)
                    .map((v, i) => (
                      <div key={i}>
                        {pick(
                          'Key',
                          v,
                          n =>
                            setAdvanced({ keys: advanced.keys.map((x, j) => (i === j ? n : x)) }),
                          true
                        )}
                        {advanced.type === 1 && (
                          <>
                            {numeric('Route', advanced.routes[i], 255, n =>
                              setAdvanced({
                                routes: advanced.routes.map((x, j) => (i === j ? n : x))
                              })
                            )}
                            {advanced.steps.slice(i * 4, i * 4 + 4).map((s, j) => (
                              <label key={j}>
                                <input
                                  type="checkbox"
                                  checked={!!s}
                                  onChange={() =>
                                    setAdvanced({
                                      steps: advanced.steps.map((x, n) =>
                                        n === 4 * i + j ? 1 - x : x
                                      )
                                    })
                                  }
                                />
                                {j + 1}
                              </label>
                            ))}
                          </>
                        )}
                      </div>
                    ))}
                {advanced.type === 2 &&
                  numeric('Duration', advanced.duration, 255, duration =>
                    setAdvanced({ duration })
                  )}
              </>
            )}
            {tab === 'PRCS' && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={p.enabled}
                    onChange={() => edit({ enabled: !p.enabled })}
                  />
                  {tr('Enable PRCS')}
                </label>
                {options('Mode', pair[0], [1, 2, 3, 4], n => setPair([n, pair[1], pair[2]]))}
                {pick('First key', pair[1], n => setPair([pair[0], n, pair[2]]))}
                {pick('Second key', pair[2], n => setPair([pair[0], pair[1], n]))}
                <button
                  disabled={
                    p.pairs.length >= 20 ||
                    pair[1] === pair[2] ||
                    p.pairs.some(v => v.slice(1).some(hid => pair.slice(1).includes(hid)))
                  }
                  onClick={() => edit({ pairs: [...p.pairs, pair] })}
                >
                  {tr('Add pair')}
                </button>
                {p.pairs.map(([mode, a, b], i) => (
                  <button
                    key={i}
                    onClick={() => edit({ pairs: p.pairs.filter((_, j) => i !== j) })}
                  >
                    {mode} · {board.keys.find(k => k.hid === a)?.label} +{' '}
                    {board.keys.find(k => k.hid === b)?.label} ×
                  </button>
                ))}
              </>
            )}
            {tab === 'Lighting' && (
              <>
                <label>
                  <input type="checkbox" checked={side} onChange={() => setSide(!side)} />
                  {tr('Side lighting preview')}
                </label>
                {side && <p>{tr('Side lighting effects are unavailable. Preview only.')}</p>}
                <LightEditor
                  side={side}
                  value={side ? p.side : p.light}
                  onChange={v => edit(side ? { side: v } : { light: v })}
                  tr={tr}
                />
                {!side && (
                  <>
                    {options('Color bank', bank + 1, [1, 2], n => setBank(n === 1 ? 0 : 1))}
                    <label>
                      {tr('Key color')}
                      <input
                        type="color"
                        value={key.colors[bank]}
                        onChange={e =>
                          changeKeys(v => ({
                            ...v,
                            colors: bank
                              ? [v.colors[0], e.target.value]
                              : [e.target.value, v.colors[1]]
                          }))
                        }
                      />
                    </label>
                  </>
                )}
              </>
            )}
            {tab === 'Help' && (
              <>
                <p>{tr('Profile changes are saved in this browser.')}</p>
                <p>{tr('Calibration, factory reset and device writes are locked.')}</p>
                <p>{tr('Live Custom RGB is in development. Colors are shown in the preview.')}</p>
              </>
            )}
            {tab === 'Device settings' && (
              <>
                <label>
                  {tr('Polling rate')}
                  <select value={p.rate} onChange={e => edit({ rate: Number(e.target.value) })}>
                    {[1, 2, 4, 8].map(n => (
                      <option key={n} value={n}>
                        {n} kHz
                      </option>
                    ))}
                  </select>
                </label>
                {['Win', 'Shift + Tab', 'Alt + F4', 'Alt + Tab'].map((name, i) => (
                  <label key={name}>
                    <input
                      type="checkbox"
                      checked={!!(p.locks & (1 << i))}
                      onChange={() => edit({ locks: p.locks ^ (1 << i) })}
                    />
                    {tr('Block shortcut')} · {name}
                  </label>
                ))}
                <p>{tr('Calibration, factory reset and device writes are locked.')}</p>
              </>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
