import { useState } from 'react';
import { useI18n } from '../../i18n';
import type { BoardDescriptor } from '../../keyboard/registry/types';
import type { RgbColor, RgbProfile } from '../../protocol/hero68/rgb';
import { UndoRedoButtons } from '../../app/components/UndoRedoButtons';
import Hero68Preview from '../Hero68Preview';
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
};

export function WitmodRgbSettings({
  board,
  value,
  onChange,
  busy,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo
}: Props) {
  const { tr } = useI18n();
  const [selected, setSelected] = useState(new Set<string>());
  const [brush, setBrush] = useState('#ffd95a');
  const mode = board.rgb.keyModes.find(item => item.id === value.keys.mode);
  const canPaint = board.rgb.supportsCustomRgb && mode?.perKey === true;
  const { maxBrightness } = board.rgb;
  const brightness = Math.min(maxBrightness, Math.max(0, value.keys.brightness));
  const frame = Object.fromEntries(
    board.keyIds.map(id => {
      const rgb = value.colors[id] ?? value.keys.rgb;
      const color = canPaint
        ? rgb.map(channel => Math.round((channel * brightness) / maxBrightness))
        : [0, 0, 0];
      return [id, '#' + color.map(channel => channel.toString(16).padStart(2, '0')).join('')];
    })
  );

  function paintSelected() {
    const color: RgbColor = [
      parseInt(brush.slice(1, 3), 16),
      parseInt(brush.slice(3, 5), 16),
      parseInt(brush.slice(5, 7), 16)
    ];
    const colors = { ...value.colors };
    for (const id of selected) {
      if (board.keyIdSet.has(id)) colors[id] = color;
    }
    onChange({ ...value, colors });
  }

  return (
    <RgbWorkspace localPreview>
      {onUndo && onRedo && (
        <RgbToolbarSlot>
          <UndoRedoButtons
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={onUndo}
            onRedo={onRedo}
            disabled={busy}
          />
        </RgbToolbarSlot>
      )}
      <RgbPreviewPanel
        source={tr('Local preview')}
        hint={tr('Lighting changes are saved in this browser.')}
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
          onToggleKey={id =>
            setSelected(previous => {
              const next = new Set(previous);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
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
          onSelectMode={mode => onChange({ ...value, keys: { ...value.keys, mode } })}
        />
        {canPaint && (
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
            </div>
          </section>
        )}
      </div>
    </RgbWorkspace>
  );
}
