import { useEffect, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { BRAND } from '../../brand';
import { WIN60_SE_BOARD } from '../../keyboard/registry/models/win60Se.board';
import { CustomRgbEngine } from '../../keyboard/customRgb';
import { restoreCustomRgb } from '../../keyboard/customRgbModel';
import { defaultRgb, restoreStoredRgb, type RgbProfile } from '../../protocol/hero68/rgb';
import { hpSession } from '../../protocol/hp/session';
import { supportsHpWrites } from '../../protocol/hp/driver';
import { hpLiveStreams } from '../../protocol/hp/live';
import { useHpBackground } from '../../protocol/hp/backgroundClient';
import CustomRgbEditor from '../CustomRgbEditor';
import { HpBackgroundControls } from '../HpBackgroundControls';
import { RgbToolbarSlot, RgbWorkspace } from '../RgbWorkspace';
import type { useCustomRgbPlayback } from '../useCustomRgbPlayback';
import { HpOnboardRgb } from './HpOnboardRgb';
import { HpGifPlayer } from './HpGifPlayer';
import type { RgbTab } from './rgbPresetStorage';

function loadDraft(key: string): RgbProfile {
  try {
    const stored = localStorage.getItem(key);
    if (stored) return restoreStoredRgb(JSON.parse(stored), 1);
  } catch {} /* Storage is optional for an in-memory preview. */
  return defaultRgb(WIN60_SE_BOARD.keyIds);
}

export function HpRgbWorkspace({
  value,
  busy,
  onChange,
  slot = 0,
  initialCustom = false,
  onEntered,
  onTabChange
}: {
  value: RgbProfile;
  busy: boolean;
  onChange: (value: RgbProfile) => void;
  slot?: number;
  initialCustom?: boolean;
  onEntered?: () => void;
  onTabChange?: (tab: RgbTab) => void;
}) {
  const { tr } = useI18n();
  const [tab, setTab] = useState<'onboard' | 'custom'>(initialCustom ? 'custom' : 'onboard');
  const [gif, setGif] = useState(false);
  const storageKey = `${BRAND.storagePrefix}:win60-se:custom:${slot}`;
  const [profile, setProfile] = useState(() => loadDraft(storageKey));
  const device = useSyncExternalStore(hpSession.subscribe, hpSession.getSnapshot);
  const writable = supportsHpWrites(device.identity);
  const background = useHpBackground(true);
  const active = useSyncExternalStore(
    hpLiveStreams.subscribe,
    () => hpLiveStreams.getSnapshot().rgbActive
  );
  const starting = useSyncExternalStore(
    hpLiveStreams.subscribe,
    () => hpLiveStreams.getSnapshot().rgbStarting
  );
  const error = useSyncExternalStore(
    hpLiveStreams.subscribe,
    () => hpLiveStreams.getSnapshot().rgbError
  );
  useEffect(() => {
    onEntered?.();
  }, [onEntered]);
  useEffect(() => () => hpLiveStreams.stopRgb(), []);
  useEffect(() => {
    onTabChange?.(tab);
  }, [tab, onTabChange]);

  function update(next: RgbProfile) {
    setProfile(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {} /* Keep the draft available while the tab is open. */
  }

  const playback: ReturnType<typeof useCustomRgbPlayback> = {
    status: null,
    checking: false,
    reconnecting: false,
    session: null,
    applied: active,
    busy: starting,
    error,
    conflict: false,
    syncing: false,
    backup: null,
    restoreDraft() {},
    updateRequired: false,
    unsupported: [],
    async start() {
      const engine = new CustomRgbEngine(profile, 'win60Se');
      engine.advance(110);
      const ok = await hpLiveStreams.startRgb(engine.frame().keys);
      if (ok) void hpLiveStreams.startHall('rgb');
      return ok;
    },
    async onboard() {
      hpLiveStreams.stopRgb();
    },
    demo(enabled) {
      if (enabled) hpLiveStreams.stopRgb();
    }
  };

  return (
    <RgbWorkspace
      tab={tab}
      disabled={busy || starting}
      output={active || background.status.mode === 'custom' ? 'custom' : 'onboard'}
      showRhythm={false}
      onTab={next => {
        if (next === 'rhythm') return;
        if (next === 'onboard') hpLiveStreams.stopRgb();
        setTab(next);
      }}
    >
      {tab === 'onboard' ? (
        <HpOnboardRgb value={value} onChange={onChange} busy={busy} />
      ) : (
        <>
          <RgbToolbarSlot notice>
            <p>{tr('WIN60 SE · Custom RGB beta')}</p>
            <p>{tr('Onboard lighting returns automatically when the stream stops.')}</p>
          </RgbToolbarSlot>
          <button
            type="button"
            disabled={starting}
            onClick={() => {
              hpLiveStreams.stopRgb();
              setGif(!gif);
            }}
          >
            {tr(gif ? 'Custom RGB' : 'GIF lighting')}
          </button>
          {gif ? (
            <HpGifPlayer
              writable={writable && !busy}
              active={active}
              starting={starting}
              error={error}
            />
          ) : (
            <>
              <CustomRgbEditor
                value={profile}
                onChange={update}
                busy={busy}
                advancedBindings={[]}
                visible
                onSetup={() => {}}
                playback={playback}
                slot={slot}
                hpDirect={{ writable }}
              />
              <HpBackgroundControls
                connection={background}
                mode="custom"
                profile={{
                  ...profile,
                  custom: { ...restoreCustomRgb(profile.custom, profile), enabled: true }
                }}
                canStart={writable}
              />
            </>
          )}
        </>
      )}
    </RgbWorkspace>
  );
}
