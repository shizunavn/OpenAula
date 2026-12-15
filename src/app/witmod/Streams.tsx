import { useState, useEffect, useMemo, useRef } from 'react';
import type { OfflineBoard } from '../../keyboard/registry/models/witmod';
import type { Profile } from '../../protocol/witmod/profile';
import { pixel, defaultFx, type Fx, type Pulse } from '../../protocol/witmod/effects';
import { hallMillimeters } from '../../protocol/witmod/hallStream';
import { demoSamples, parseCapture, timeline, layout } from '../../protocol/witmod/playback';
import { FxPanel } from './FxPanel';

const demo = demoSamples();
export function Streams({
  board,
  profile,
  hall,
  change,
  tr
}: {
  board: OfflineBoard;
  profile: Profile;
  hall: boolean;
  change: (fx: Fx) => void;
  tr: (s: string) => string;
}) {
  const fx = profile.fx ?? defaultFx;
  const [source, setSource] = useState<'demo' | 'manual' | 'file'>('demo');
  const [file, setFile] = useState<{ name: string; records: typeof demo }>();
  const [error, setError] = useState(false);
  const request = useRef(0);
  const [kind, setKind] = useState<0 | 1 | 2>(1);
  const [selected, select] = useState(46);
  const [depth, setDepth] = useState<number>(board.preview.max);
  const [running, run] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [manual, setManual] = useState(new Map<number, number>());
  const [rings, setRings] = useState<Pulse[]>([]);
  const positions = useMemo(() => layout(board), [board]);
  const records = source === 'file' && file ? file.records : demo;
  const [frame, setFrame] = useState({
    at: 0,
    depths: new Map<number, number>(),
    pulses: [] as Pulse[]
  });
  const clock = useRef(0);
  const channels = useMemo(
    () => ([1, 2] as const).filter(n => records.some(s => s.kind === n)),
    [records]
  );
  const read = useMemo(
    () => timeline(board, profile.keys, records, kind),
    [board, profile.keys, records, kind]
  );
  function reset() {
    request.current++;
    setError(false);
    clock.current = 0;
    read(0);
    setFrame({ at: 0, depths: new Map(), pulses: [] });
    setManual(new Map());
    setRings([]);
  }
  useEffect(() => {
    if (!running) return;
    let id = 0,
      last = performance.now();
    function tick(now: number) {
      if (now - last >= 1000 / 30) {
        clock.current += Math.min(now - last, 100);
        last = now;
        setFrame(
          source === 'manual'
            ? { at: clock.current, depths: new Map(), pulses: [] }
            : read(clock.current)
        );
      }
      id = requestAnimationFrame(tick);
    }
    function stop() {
      run(false);
    }
    id = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', stop);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [running, read, source]);
  const depths = source === 'manual' ? manual : frame.depths;
  const pulses = source === 'manual' ? rings : frame.pulses;
  function press(index: number, raw: number) {
    request.current++;
    const fromManual = source === 'manual';
    const next = new Map(fromManual ? manual : []);
    const threshold = profile.keys[index].hall.travel;
    if (raw >= threshold && (next.get(index) ?? 0) < threshold) {
      const { x, y } = positions.find(k => k.index === index)!;
      setRings([
        ...(fromManual ? rings : []).filter(p => frame.at - p.at < 1400).slice(-67),
        { x, y, at: frame.at }
      ]);
    }
    if (raw) next.set(index, raw);
    else next.delete(index);
    if (!fromManual) clock.current = frame.at;
    setSource('manual');
    select(index);
    setManual(next);
  }
  const mm = (raw: number) =>
    hallMillimeters(raw, board.preview.unit, board.preview.max).toFixed(2);
  const active = positions.find(k => k.index === selected)!;
  return (
    <div className="wm-stream">
      <div className="wm-line">
        <strong>{tr('Local preview')}</strong>
        <button
          aria-pressed={source === 'demo'}
          onClick={() => {
            reset();
            setSource('demo');
            setKind(1);
            run(true);
          }}
        >
          {tr('Play demo')}
        </button>
        <button
          aria-pressed={source === 'manual'}
          onClick={() => {
            reset();
            setSource('manual');
          }}
        >
          {tr('Manual input')}
        </button>
        <button onClick={() => run(!running)}>
          {tr(running ? 'Pause preview' : 'Resume preview')}
        </button>
        <button
          onClick={() => {
            reset();
            run(false);
          }}
        >
          {tr('Clear preview')}
        </button>
      </div>
      <div className="wm-monitor">
        <div className="wm-keys">
          {board.rows.map((_, y) => (
            <div key={y}>
              {positions
                .filter(k => k.y === y)
                .map(k => {
                  const raw = depths.get(k.index) ?? 0;
                  const color = pixel(fx, k.x, k.y, frame.at, raw / board.preview.max, pulses);
                  const pressed = raw >= profile.keys[k.index].hall.travel;
                  return (
                    <button
                      key={k.index}
                      data-index={k.index}
                      data-active={pressed}
                      title={k.label + ' · ' + mm(raw) + ' mm · ' + color}
                      style={{
                        flexGrow: k.width + 3,
                        borderBottomColor: color,
                        backgroundImage: 'linear-gradient(transparent 5%, ' + color + '66)'
                      }}
                      onClick={() => {
                        if (source === 'file') {
                          select(k.index);
                          return;
                        }
                        if (!depth) setDepth(board.preview.max);
                        press(k.index, source === 'manual' && raw ? 0 : depth || board.preview.max);
                      }}
                    >
                      {k.label}
                      <small>{hall ? mm(raw) : pressed ? '●' : '·'}</small>
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
      <div className="wm-line">
        <b>
          {source === 'file' && (
            <>
              {kind === 0 ? tr('Both Hall channels') : tr('Hall channel') + ' ' + kind} ·{' '}
              {depths.get(selected) ?? 0} ≈{' '}
            </>
          )}
          {active.label} · {mm(depths.get(selected) ?? 0)} mm
        </b>
        <meter
          min={0}
          max={board.preview.max}
          value={depths.get(selected) ?? 0}
          aria-label={active.label}
        />
        <span>
          {tr('Actuation')} · {mm(profile.keys[selected].hall.travel)} mm
        </span>
        <span>
          {tr('Active keys')} ·{' '}
          {
            positions.filter(k => (depths.get(k.index) ?? 0) >= profile.keys[k.index].hall.travel)
              .length
          }
        </span>
      </div>
      {source !== 'file' && (
        <label>
          {tr('Simulated depth')}
          <input
            type="range"
            min={0}
            max={board.preview.max}
            value={depth}
            onChange={e => {
              const n = Number(e.target.value);
              setDepth(n);
              press(selected, n);
            }}
          />
          <output>{mm(depth)} mm</output>
        </label>
      )}
      <small>
        {tr(
          source === 'file'
            ? 'Select a key to inspect replay data. Travel units are estimated.'
            : 'Click keys to hold or release them. Adjust the slider for the last key.'
        )}
      </small>
      {hall && (
        <div className="wm-line">
          <label>
            {tr('Replay Hall JSON')}
            <input
              type="file"
              accept=".json"
              onChange={async e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const id = ++request.current;
                try {
                  if (f.size > 4000000) throw new RangeError();
                  const parsed = parseCapture(await f.text(), board);
                  if (id !== request.current) return;
                  setFile({ name: f.name, records: parsed });
                  setError(false);
                  setSource('file');
                  setKind(0);
                  reset();
                  run(true);
                } catch {
                  if (id === request.current) setError(true);
                }
              }}
            />
          </label>
          {error && <span role="alert">{tr('Invalid Hall recording')}</span>}
          {file && (
            <>
              <button
                aria-pressed={source === 'file'}
                onClick={() => {
                  setSource('file');
                  setKind(0);
                  reset();
                  run(true);
                }}
              >
                {file.name}
              </button>
              {source === 'file' && (
                <select
                  aria-label={tr('Hall channel')}
                  value={kind}
                  onChange={e => {
                    setKind(e.target.value === '0' ? 0 : e.target.value === '1' ? 1 : 2);
                    reset();
                    run(true);
                  }}
                >
                  <option value={0}>{tr('Both Hall channels')}</option>
                  {channels.map(n => (
                    <option key={n} value={n}>
                      {tr('Hall channel')} {n}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      )}
      <FxPanel value={fx} onChange={change} tr={tr} />
      <small>{tr('Custom RGB and Sync Hall run locally. Gamepad is unavailable.')}</small>
    </div>
  );
}
