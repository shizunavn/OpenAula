import { useContext, useMemo } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useI18n } from '../../i18n';
import { DeviceModelContext } from '../../app/DeviceModelContext';
import { heroLayout } from '../../keyboard/layout';
import { getBoard } from '../../keyboard/registry';
import { HP_RGB_OFF } from '../../protocol/hp/lighting';
import type { RgbColor, RgbProfile, RgbZone } from '../../protocol/hero68/rgb';
import Hero68Preview from '../Hero68Preview';
import RgbColorPicker from '../RgbColorPicker';
import { RgbPreviewPanel } from '../RgbWorkspace';
import { RgbEffectLibraryPanel, type RgbEffectOption } from './RgbEffectLibraryPanel';

type HpOnboardRgbProps = {
  value: RgbProfile;
  onChange: (next: RgbProfile) => void;
  busy: boolean;
};

// Serene Eternity (ID 0) is the only solid-color catalog effect; every other named mode animates.
const STATIC_MODE_ID = 0;
const MAX_PERCENT = 100;

const OFF_EFFECT: RgbEffectOption = { id: HP_RGB_OFF, name: 'Off' };
const EMPTY_SELECTED_KEYS = new Set<string>();
const ignoreKeyToggle = () => {};

const clampPercent = (input: number) =>
  Number.isFinite(input) ? Math.min(MAX_PERCENT, Math.max(0, Math.round(input))) : 0;

const clampChannel = (input: number) =>
  Number.isFinite(input) ? Math.min(255, Math.max(0, Math.round(input))) : 0;

const rgbToHex = (color: readonly number[]) =>
  '#' + color.map(channel => clampChannel(channel).toString(16).padStart(2, '0')).join('');

const hexToRgb = (hex: string): RgbColor =>
  [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)) as RgbColor;

export function HpOnboardRgb({ value, onChange, busy }: HpOnboardRgbProps) {
  const { tr } = useI18n();
  const model = useContext(DeviceModelContext);
  const modes = getBoard(model).rgb.keyModes;
  const keyIds = useMemo(() => heroLayout(model).keyIds, [model]);

  const brightness = clampPercent(value.keys.brightness);
  const speed = clampPercent(value.keys.speed);
  const modeId = value.keys.mode;
  const selectedMode = modes.find(mode => mode.id === modeId);
  const showReverse = selectedMode !== undefined && selectedMode.id !== STATIC_MODE_ID;

  // Color and brightness swatch only; online effects and timing are intentionally not simulated.
  const swatch =
    modeId === HP_RGB_OFF
      ? '#000000'
      : rgbToHex(value.keys.rgb.map(channel => (clampChannel(channel) * brightness) / MAX_PERCENT));
  const frame = useMemo(() => Object.fromEntries(keyIds.map(id => [id, swatch])), [keyIds, swatch]);

  function updateZone(patch: Partial<RgbZone>) {
    onChange({ ...value, keys: { ...value.keys, ...patch } });
  }

  return (
    <>
      <RgbPreviewPanel
        source={tr('Color preview')}
        hint={tr('Preview shows approximate color and brightness.')}
      >
        <Hero68Preview
          selectedKeys={EMPTY_SELECTED_KEYS}
          onToggleKey={ignoreKeyToggle}
          showAdvancedIcons={false}
          lightingFrame={frame}
          lightingSource="local"
          selectionEnabled={false}
        />
      </RgbPreviewPanel>
      <div className="rgb-editor-layout">
        <RgbEffectLibraryPanel
          isWin68={false}
          hasSideRgb={false}
          effects={[OFF_EFFECT, ...modes]}
          activeModeId={modeId}
          busy={busy}
          onSelectMode={mode => updateZone({ mode })}
        />
        <section className="settings-card">
          <div className="rgb-parameters">
            <label>
              {tr('Brightness')}
              <output>{brightness}%</output>
              <input
                type="range"
                min={0}
                max={MAX_PERCENT}
                value={brightness}
                disabled={busy || !selectedMode}
                onChange={event => updateZone({ brightness: Number(event.currentTarget.value) })}
              />
            </label>
            <label>
              {tr('Speed')}
              <output>{speed}%</output>
              <input
                type="range"
                min={0}
                max={MAX_PERCENT}
                value={speed}
                disabled={busy || !selectedMode?.speed}
                onChange={event => updateZone({ speed: Number(event.currentTarget.value) })}
              />
            </label>
            <label>
              {tr('Effect color')}
              <RgbColorPicker
                label={tr('Effect color')}
                value={rgbToHex(value.keys.rgb)}
                disabled={busy || !selectedMode?.color}
                onChange={hex => updateZone({ rgb: hexToRgb(hex) })}
              />
            </label>
            {showReverse && (
              <div className="rgb-reverse-row">
                <label className="rgb-reverse-toggle">
                  <span className="rgb-reverse-label">
                    <ArrowLeftRight size={15} />
                    <span>{tr('Reverse direction')}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(value.keys.reverse)}
                    disabled={busy}
                    onChange={event => updateZone({ reverse: event.currentTarget.checked })}
                  />
                </label>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
