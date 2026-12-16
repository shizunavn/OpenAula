import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type { BoardDescriptor } from '../../keyboard/registry/types';
import { getWitmodRgbMode } from '../../keyboard/registry/models/witmodRgb';
import { acceptsRgbPreviewKey } from '../../keyboard/rgbPreviewInput';
import type { RgbColor, RgbProfile } from '../../protocol/hero68/rgb';
import {
  WITMOD_RGB_DIRECTIONS,
  WITMOD_RGB_PRESS_WINDOW_MS,
  witmodRgbAnimationKind,
  witmodRgbFrame,
  type WitmodRgbPress
} from '../../keyboard/witmodRgbPreview';
import { UndoRedoButtons } from '../../app/components/UndoRedoButtons';
import Hero68Preview from '../Hero68Preview';
import RgbColorPicker from '../RgbColorPicker';
import RgbKeyPaintTools from '../RgbKeyPaintTools';
import { RgbPreviewPanel, RgbToolbarSlot, RgbWorkspace } from '../RgbWorkspace';
import { RgbEffectLibraryPanel } from './RgbEffectLibraryPanel';

type Props = {
  board: BoardDescriptor;
  value: RgbProfile;
  onChange: (value: RgbProfile) => void;
  busy: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  /** Hardware dispatch is owned outside this view; both must be set to enable Apply. */
  applyEnabled?: boolean;
  onApply?: () => void;
  /** Already-translated result of the last hardware apply. */
  applyStatus?: string;
};

const BLACK: RgbColor = [0, 0, 0];

const now = () => (typeof performance === 'undefined' ? Date.now() : performance.now());

const rgbToHex = (color: RgbColor) =>
  '#' + color.map(channel => channel.toString(16).padStart(2, '0')).join('');

const hexToRgb = (hex: string): RgbColor =>
  [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)) as RgbColor;

function useDocumentVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return visible;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

export function WitmodRgbSettings({
  board,
  value,
  onChange,
  busy,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  applyEnabled = false,
  onApply,
  applyStatus
}: Props) {
  const { tr } = useI18n();
  const [selected, setSelected] = useState(new Set<string>());
  const [brush, setBrush] = useState('#ffd95a');
  const [presses, setPresses] = useState<readonly WitmodRgbPress[]>([]);
  const [clockMs, setClockMs] = useState(0);
  const startRef = useRef(0);
  const clockRef = useRef(0);
  clockRef.current = clockMs;
  const visible = useDocumentVisible();
  const reducedMotion = usePrefersReducedMotion();

  const mode = getWitmodRgbMode(value.keys.mode);
  const firmwareId = mode?.firmwareId ?? null;
  const animationKind = witmodRgbAnimationKind(firmwareId);
  const canPaint = board.rgb.supportsCustomRgb && mode?.perKey === true;
  const { maxBrightness, maxSpeed } = board.rgb;
  const brightness = Math.min(maxBrightness, Math.max(0, value.keys.brightness));
  const speed = Math.min(maxSpeed, Math.max(0, value.keys.speed));
  const witmod = value.keys.witmod ?? {
    background: BLACK,
    direction: mode?.directions[0] ?? 0
  };
  const direction = mode?.directions.includes(witmod.direction)
    ? witmod.direction
    : (mode?.directions[0] ?? 0);
  const directionLabels =
    firmwareId === 4 ? ['Clockwise', 'Counterclockwise'] : WITMOD_RGB_DIRECTIONS;
  // Animation only runs while a mode needs it, the tab is visible, and the user allows motion.
  const shouldAnimate =
    (animationKind === 'continuous' || (animationKind === 'event' && presses.length > 0)) &&
    brightness > 0 &&
    visible &&
    !reducedMotion;

  useEffect(() => {
    startRef.current = now();
    setClockMs(0);
    setPresses([]);
  }, [value.keys.mode]);

  useEffect(() => {
    if (!shouldAnimate) return;
    let handle = 0;
    const tick = () => {
      setClockMs(now() - startRef.current);
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [shouldAnimate]);

  useEffect(() => {
    if (!visible) return;
    // Resume from the same phase instead of jumping ahead while the tab was hidden.
    startRef.current = now() - clockRef.current;
  }, [visible]);

  useEffect(() => {
    if (animationKind !== 'event' || presses.length === 0) return;
    const timer = window.setTimeout(() => {
      setPresses([]);
      startRef.current = now();
      setClockMs(0);
    }, WITMOD_RGB_PRESS_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [animationKind, presses]);

  function replay() {
    startRef.current = now();
    setClockMs(0);
    setPresses([]);
  }

  function simulatePress(keyId: string) {
    if (!mode?.reactive || busy || brightness === 0) return;
    const at = now() - startRef.current;
    if (!shouldAnimate) {
      // Reduced motion keeps the press frozen at its brightest frame.
      startRef.current = now();
      setClockMs(0);
    }
    setPresses(previous => [
      ...previous.filter(press => at - press.atMs < WITMOD_RGB_PRESS_WINDOW_MS).slice(-23),
      { keyId, atMs: shouldAnimate ? at : 0 }
    ]);
  }

  function updateWitmod(patch: Partial<{ background: RgbColor; direction: number }>) {
    onChange({
      ...value,
      keys: { ...value.keys, witmod: { ...witmod, ...patch } }
    });
  }

  const frame = useMemo(() => {
    if (mode?.id === board.rgb.offModeId) {
      return Object.fromEntries(board.keyIds.map(id => [id, '#000000']));
    }
    if (canPaint) {
      return Object.fromEntries(
        board.keyIds.map(id => {
          const rgb = value.colors[id] ?? value.keys.rgb;
          const color = rgb.map(channel => Math.round((channel * brightness) / maxBrightness));
          return [id, rgbToHex(color as RgbColor)];
        })
      );
    }
    return witmodRgbFrame(
      {
        firmwareId,
        layout: board.keyCoordinates,
        foreground: value.keys.rgb,
        background: witmod.background,
        fullColor: value.keys.mix && mode?.fullColor === true,
        direction,
        brightness,
        speed
      },
      { timeMs: clockMs, presses }
    );
  }, [
    board,
    mode?.id,
    mode?.fullColor,
    canPaint,
    firmwareId,
    value.keys.rgb,
    value.keys.mix,
    value.colors,
    witmod.background,
    direction,
    brightness,
    speed,
    clockMs,
    presses,
    maxBrightness
  ]);

  function paintSelected() {
    const colors = { ...value.colors };
    for (const id of selected) {
      if (board.keyIdSet.has(id)) colors[id] = hexToRgb(brush);
    }
    onChange({ ...value, colors });
  }

  return (
    <RgbWorkspace localPreview>
      <RgbToolbarSlot>
        {onUndo && onRedo && (
          <UndoRedoButtons
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={onUndo}
            onRedo={onRedo}
            disabled={busy}
          />
        )}
        <button
          type="button"
          className="apply-button"
          disabled={busy || !applyEnabled || !onApply}
          onClick={onApply}
        >
          {tr('Apply to keyboard')}
        </button>
      </RgbToolbarSlot>
      <RgbToolbarSlot notice>
        <p role="status">
          {applyStatus ?? (!applyEnabled ? tr('Hardware verification pending') : '')}
        </p>
      </RgbToolbarSlot>
      <RgbPreviewPanel
        source={tr('Simulation preview')}
        onKeyDown={event => {
          if (acceptsRgbPreviewKey(event.nativeEvent, board.keyIds)) simulatePress(event.code);
        }}
        hint={tr(
          board.id === 'win68HeKz'
            ? 'KZ preview simulates the WIN68 HE effect catalog.'
            : 'Effect timing and patterns are simulated.'
        )}
        actions={
          animationKind !== 'off' && animationKind !== 'static' ? (
            <button type="button" className="secondary-button" disabled={busy} onClick={replay}>
              {tr('Replay preview')}
            </button>
          ) : undefined
        }
        footer={
          canPaint && (
            <RgbKeyPaintTools
              selected={selected}
              onSelect={setSelected}
              color={brush}
              onColor={setBrush}
              onPaint={paintSelected}
              disabled={busy}
            />
          )
        }
      >
        <Hero68Preview
          model={board.id}
          selectedKeys={canPaint ? selected : new Set()}
          onSelectKeys={setSelected}
          onToggleKey={keyId => {
            if (busy) return;
            if (canPaint) {
              setSelected(previous => {
                const next = new Set(previous);
                if (next.has(keyId)) next.delete(keyId);
                else next.add(keyId);
                return next;
              });
              return;
            }
            simulatePress(keyId);
          }}
          showAdvancedIcons={false}
          lightingFrame={frame}
          lightingSource="local"
          selectionEnabled={canPaint && !busy}
        />
      </RgbPreviewPanel>
      <div className="rgb-editor-layout">
        <RgbEffectLibraryPanel
          isWin68={false}
          hasSideRgb={board.rgb.hasSideRgb}
          effects={board.rgb.keyModes}
          activeModeId={mode?.id ?? board.rgb.offModeId ?? -1}
          busy={busy}
          onSelectMode={modeId => onChange({ ...value, keys: { ...value.keys, mode: modeId } })}
        />
        {mode && mode.id !== board.rgb.offModeId && (
          <section className="settings-card">
            <div className="rgb-parameters">
              <label>
                {tr('Brightness')}
                <output>{Math.round((brightness * 100) / maxBrightness)}%</output>
                <input
                  type="range"
                  min={0}
                  max={maxBrightness}
                  value={brightness}
                  disabled={busy}
                  onChange={event =>
                    onChange({
                      ...value,
                      keys: { ...value.keys, brightness: Number(event.currentTarget.value) }
                    })
                  }
                />
              </label>
              {mode?.speed && (
                <label>
                  {tr('Speed')} <strong>{speed + 1} / 5</strong>
                  <input
                    type="range"
                    min={0}
                    max={maxSpeed}
                    value={speed}
                    disabled={busy}
                    onChange={event =>
                      onChange({
                        ...value,
                        keys: { ...value.keys, speed: Number(event.currentTarget.value) }
                      })
                    }
                  />
                </label>
              )}
              {mode?.color && !canPaint && (
                <label>
                  {tr('Effect color')}
                  <RgbColorPicker
                    label={tr('Effect color')}
                    value={rgbToHex(value.keys.rgb)}
                    disabled={busy}
                    onChange={hex =>
                      onChange({ ...value, keys: { ...value.keys, rgb: hexToRgb(hex) } })
                    }
                  />
                </label>
              )}
              {mode?.fullColor && !canPaint && (
                <label>
                  <span>{tr('Full color')}</span>
                  <input
                    type="checkbox"
                    checked={value.keys.mix}
                    disabled={busy}
                    onChange={event =>
                      onChange({
                        ...value,
                        keys: { ...value.keys, mix: event.currentTarget.checked }
                      })
                    }
                  />
                </label>
              )}
              {mode && mode.directions.length > 0 && !canPaint && (
                <label>
                  {tr('Direction')}
                  <select
                    value={direction}
                    disabled={busy}
                    onChange={event =>
                      updateWitmod({ direction: Number(event.currentTarget.value) })
                    }
                  >
                    {mode.directions.map(code => (
                      <option key={code} value={code}>
                        {tr(directionLabels[code] ?? 'Right')}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {mode?.background && !canPaint && (
                <label>
                  {tr('Background color')}
                  <RgbColorPicker
                    label={tr('Background color')}
                    value={rgbToHex(witmod.background)}
                    disabled={busy}
                    onChange={hex => updateWitmod({ background: hexToRgb(hex) })}
                  />
                </label>
              )}
            </div>
            {mode?.reactive && (
              <p className="rgb-inline-note">{tr('Click a key or focus the preview and type.')}</p>
            )}
            {reducedMotion && animationKind !== 'static' && (
              <p className="rgb-inline-note">
                {tr('Animation is paused because your system prefers reduced motion.')}
              </p>
            )}
          </section>
        )}
      </div>
    </RgbWorkspace>
  );
}
