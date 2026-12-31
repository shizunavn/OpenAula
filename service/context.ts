import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { HeroDeviceModelId } from '../src/keyboard/devices';
import {
  defaultGamepad,
  GamepadToggleTracker,
  validateGamepad,
  type GamepadConfiguration,
} from '../src/keyboard/gamepad';
import type { GamepadStatus, HallKeyMetric, SharedHallSample } from '../src/protocol/gamepadService';
import { HERO84_KEY_POSITIONS } from '../src/protocol/hero68/keyPositions';
import type { RgbProfile } from '../src/protocol/hero68/rgb';
import { isRgbToggleHotkey, type RgbProfileSlot } from '../src/protocol/hero68/rgbProfileLinks';
import { loadProfileBindings, loadRgbProfileBindings } from './rgb/profileLinks';
import { validateRhythm } from './rhythm';
import {
  TachyonLighting,
  validTachyonSnapshot,
  type TachyonLightingSnapshot,
} from '../src/protocol/hero68/tachyonLighting';
import type { StoredProfileRecord } from '../src/state/profileTypes';
import { CustomPlayback } from './customPlayback';
import { deferredSave } from './deferredSave';
import { RgbFrameEncoder } from './frame';
import { FrameDelivery } from './frameTelemetry';
import { HallBroker } from './hallBroker';
import type { latestSse } from './latestSse';
import { DEFAULT_AUTO_SWITCH_DEBOUNCE_MS, DEFAULT_AUTO_SWITCH_DWELL_MS, normalizeAutoSwitchDebounceMs, normalizeAutoSwitchDwellMs } from '../src/state/autoProfileTiming';
import { AutoProfileSwitcher } from './profile/autoProfileSwitcher';
import { ZeroWearHardwareExecutor } from './profile/hardwareExecutor';
import { normalizeProfile } from './rgb/profileNormalizer';
import { defaultRhythm, restoreRhythm, type RhythmConfiguration } from './rhythm';

export type HallRecord = SharedHallSample;

export type HallClient = {
  id: string;
  keys: Set<string>;
  pending: Map<string, HallRecord>;
  lastSent: number;
};

export type BridgeIpcStats = {
  customTicks: number;
  customTickMaxGapMs?: number;
  queuedReplies: number;
  queuedKeys: number;
  queuedTelemetry: number;
  coalescedTelemetry: number;
};

export type ServiceContextOptions = {
  port: number;
  stateDir: string;
  coreVersion: string;
  driverInstalled: boolean;
  updateOperation?: string;
  origins: Set<string>;
  log: (message: string) => void;
};

export function createServiceContext(options: ServiceContextOptions) {
  const { stateDir, log } = options;
  const tachyonFile = path.join(stateDir, 'tachyon.json');

  let initialTachyon = false;
  let initialTachyonSnapshot: TachyonLightingSnapshot | null = null;
  let initialTachyonPreviousMode: 'onboard' | 'custom' | 'rhythm' = 'onboard';

  try {
    const saved = JSON.parse(readFileSync(tachyonFile, 'utf8'));
    initialTachyon = saved.enabled === true;
    if (validTachyonSnapshot(saved.snapshot)) {
      initialTachyonSnapshot = saved.snapshot;
    }
    if (['onboard', 'custom', 'rhythm'].includes(saved.previousMode)) {
      initialTachyonPreviousMode = saved.previousMode;
    }
  } catch {
  }

  let initialRhythmConfig: RhythmConfiguration = defaultRhythm();
  try {
    initialRhythmConfig = restoreRhythm(
      JSON.parse(readFileSync(path.join(stateDir, 'rhythm-preset.json'), 'utf8')),
    );
  } catch {
  }

  let initialProfile: RgbProfile | null = null;
  let initialSavedMode: 'onboard' | 'custom' | 'rhythm' = 'onboard';
  let initialRhythmReturnMode: 'custom' | 'onboard' = 'onboard';
  let initialMode: 'onboard' | 'custom' | 'rhythm' = 'onboard';
  try {
    const saved = JSON.parse(readFileSync(path.join(stateDir, 'preset.json'), 'utf8'));
    if (saved.profile) {
      initialProfile = normalizeProfile(saved.profile);
    }
    if (saved.rhythmReturnMode === 'custom' && initialProfile) initialRhythmReturnMode = 'custom';
    initialSavedMode = saved.savedMode ?? saved.mode ?? (saved.enabled ? 'custom' : 'onboard');
    initialMode =
      saved.mode === 'rhythm'
        ? 'rhythm'
        : saved.mode === 'custom' || (saved.mode === undefined && saved.enabled === true)
          ? 'custom'
          : 'onboard';
  } catch {
  }

  if (initialTachyon) {
    if (initialTachyonPreviousMode === 'onboard' && ['custom', 'rhythm'].includes(initialSavedMode)) {
      initialTachyonPreviousMode = initialSavedMode;
    }
    initialMode = 'onboard';
  }

  const initialGamepadConfigs: Record<number, GamepadConfiguration> = {
    0: defaultGamepad(),
    1: defaultGamepad(),
    2: defaultGamepad(),
  };
  let initialGamepadSlot = 0;
  try {
    const v = JSON.parse(readFileSync(path.join(stateDir, 'gamepad.json'), 'utf8'));
    for (const slot of [0, 1, 2]) {
      if (v.profiles?.[slot]) {
        initialGamepadConfigs[slot] = validateGamepad(v.profiles[slot]);
      }
    }
    if ([0, 1, 2].includes(v.slot)) {
      initialGamepadSlot = v.slot;
    }
  } catch {
  }

  // Load persisted Linked + Auto-Profile rules from %LOCALAPPDATA%/OpenAula/profiles.json
  let initialStoredProfiles: StoredProfileRecord[] = [];
  let initialAutoProfileEnabled = true;
  let initialRevertToDefault = true;
  let initialNotifyOnSwitch = true;
  let initialAutoProfileDebounceMs = DEFAULT_AUTO_SWITCH_DEBOUNCE_MS;
  let initialAutoProfileDwellMs = DEFAULT_AUTO_SWITCH_DWELL_MS;
  let initialDefaultProfileUid: string | null = 'onboard-0';
  let initialRgbProfileBindings = loadRgbProfileBindings(undefined);
  let initialRgbToggleHotkey: string | null = null;
  let initialRhythmToggleHotkey: string | null = null;
  let initialRhythmProfileBindings = loadProfileBindings(undefined, validateRhythm);
  try {
    const savedProfiles = JSON.parse(readFileSync(path.join(stateDir, 'profiles.json'), 'utf8'));
    if (Array.isArray(savedProfiles.profiles)) {
      initialStoredProfiles = savedProfiles.profiles;
    }
    if (typeof savedProfiles.enabled === 'boolean') {
      initialAutoProfileEnabled = savedProfiles.enabled;
    }
    if (typeof savedProfiles.revertToDefault === 'boolean') {
      initialRevertToDefault = savedProfiles.revertToDefault;
    }
    if (typeof savedProfiles.notifyOnSwitch === 'boolean') {
      initialNotifyOnSwitch = savedProfiles.notifyOnSwitch;
    }
    if (savedProfiles.defaultProfileUid !== undefined) {
      initialDefaultProfileUid = savedProfiles.defaultProfileUid;
    }
    if (savedProfiles.debounceMs !== undefined) {
      initialAutoProfileDebounceMs = normalizeAutoSwitchDebounceMs(savedProfiles.debounceMs);
    }
    initialAutoProfileDwellMs = normalizeAutoSwitchDwellMs(savedProfiles.minDwellMs);
    initialRhythmProfileBindings = loadProfileBindings(savedProfiles.rhythmProfileBindings, validateRhythm);
    if (isRgbToggleHotkey(savedProfiles.rhythmToggleHotkey)) {
      initialRhythmToggleHotkey = savedProfiles.rhythmToggleHotkey;
    }
    initialRgbProfileBindings = loadRgbProfileBindings(savedProfiles.rgbProfileBindings);
    if (isRgbToggleHotkey(savedProfiles.rgbToggleHotkey)) {
      initialRgbToggleHotkey = savedProfiles.rgbToggleHotkey;
    }
  } catch {
  }

  const eventLoopDelay = monitorEventLoopDelay({
    resolution: 5,
  });
  eventLoopDelay.enable();

  const playback = new CustomPlayback(initialProfile);
  const hardwareExecutor = new ZeroWearHardwareExecutor();

  const ctx = {
    ...options,
    tachyon: initialTachyon,
    tachyonPreviousMode: initialTachyonPreviousMode,
    tachyonLighting: null as unknown as TachyonLighting,
    profile: initialProfile,
    globalCustomProfile: initialProfile,
    mode: initialMode,
    savedMode: initialSavedMode,
    rhythmConfig: initialRhythmConfig,
    globalRhythmConfig: initialRhythmConfig,
    rhythmReturnMode: initialRhythmReturnMode,
    rhythmProfileBindings: initialRhythmProfileBindings,
    rhythmToggleHotkey: initialRhythmToggleHotkey,
    rhythmHotkeyError: null as string | null,
    connected: false,
    closing: false,
    updating: false,
    customRevision: 0,
    configurationBusy: false,
    lastManualSaveAt: 0,
    frameEncoder: new RgbFrameEncoder(),
    deviceModel: null as HeroDeviceModelId | null,
    playback,
    engine: playback.engine,
    reconnectAt: 0,
    lastError: null as string | null,
    frames: 0,
    packets: 0,
    hallSnapshots: 0,
    timeouts: 0,
    lastFrameAt: 0,
    maxGapMs: 0,
    frameMs: 0,
    eventLoopDelay,
    cpuPrevious: process.cpuUsage(),
    cpuAt: performance.now(),
    cpuPercent: 0,
    frameGaps: [] as number[],
    gapsOver100: 0,
    lastLongGapAt: null as string | null,
    gapLogAt: -Infinity,
    gapSession: '',
    previousNativeLongGaps: 0,
    sessionId: randomUUID(),
    frameSequence: 0,
    rawInputReady: false,
    inputTransitions: 0,
    outputHeld: new Set<string>(),
    inputLatencies: [] as number[],
    pendingInputs: [] as number[],
    windowStart: performance.now(),
    windowFrames: 0,
    fps: 0,
    customSubmission: 0,
    lastCustomSubmission: 0,
    reusedFrames: 0,
    windowRendered: 0,
    renderFps: 0,
    customJob: false,
    customTickPending: false,
    customFrames: new Map<
      number,
      {
        keys: Record<string, string>;
        started: number;
        renderMs: number;
        encodeMs: number;
      }
    >(),
    customDelivery: new FrameDelivery(),
    rhythmDelivery: new FrameDelivery(),
    bridgeIpc: undefined as BridgeIpcStats | undefined,
    audioState: 'stopped',
    audioError: '',
    audioLevel: 0,
    audioEndpoint: '',
    sampleRate: 0,
    droppedFrames: 0,
    audioTimestampInvalid: 0,
    renderMs: 0,
    encodeMs: 0,
    writeMs: 0,
    audioLatencies: [] as number[],
    captureLatencies: [] as number[],
    frameClients: new Set<ServerResponse>(),
    frameWriters: new WeakMap<ServerResponse, ReturnType<typeof latestSse>>(),
    lastPublishedFrame: null as unknown,
    hallClients: new Map<ServerResponse, HallClient>(),
    hallSamples: new Map<string, HallRecord>(),
    hallReceivedAt: new Map<string, number>(),
    hallBroker: new HallBroker(),
    hallPolls: 0,
    hallMetrics: {
      requests: 0,
      timeouts: 0,
      keys: [] as HallKeyMetric[],
    } as {
      requests: number;
      timeouts: number;
      keys: HallKeyMetric[];
      nativeCpuPercent?: number;
      nativeRssMB?: number;
    },
    lastHallCommand: '',
    hallSyncScheduled: false,
    hallSyncAgain: false,
    keyByPosition: new Map(
      Object.entries(HERO84_KEY_POSITIONS).map(([id, pos]) => [pos, id]),
    ),
    gamepadClients: new Set<ServerResponse>(),
    gamepadInputClients: new Map<ServerResponse, ReturnType<typeof latestSse>>(),
    profileEventClients: new Set<ServerResponse>(),
    hardwareExecutor,
    autoProfileSwitcher: null as unknown as AutoProfileSwitcher,
    checkByteTechSwitches: undefined as ((model: HeroDeviceModelId, profiles: string[]) => Promise<{precisionMm: number; rtPrecisionMm: number} | undefined>) | undefined,
    autoSwitchSendPacket: null as ((packet: Uint8Array) => Promise<void>) | null,
    inputStreamScheduled: false,
    inputStreamApplied: false,
    gamepadState: {
      enabled: false,
      armed: false,
      stale: true,
      xinputVerified: false,
      userIndex: -1,
      neutralCount: 0,
      error: '',
      report: {
        buttons: 0,
        lx: 0,
        ly: 0,
        rx: 0,
        ry: 0,
        lt: 0,
        rt: 0,
      },
    } as Pick<
      GamepadStatus,
      | 'enabled'
      | 'armed'
      | 'stale'
      | 'xinputVerified'
      | 'userIndex'
      | 'neutralCount'
      | 'error'
      | 'report'
      | 'keyboardHookSupported'
      | 'fastInputSupported'
    >,
    gamepadSlot: initialGamepadSlot,
    gamepadConfigurations: initialGamepadConfigs,
    gamepadToggleTracker: new GamepadToggleTracker(),
    lastHotkeyToggleAt: -Infinity,
    hotkeyToggleInFlight: false,
    activeRgbSlot: null as RgbProfileSlot | null,
    rgbProfileBindings: initialRgbProfileBindings,
    rgbToggleHotkey: initialRgbToggleHotkey,
    rgbHotkeyError: null as string | null,
    firmwareRecoveryScheduled: false,
    firmwareRecoveryTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    firmwareRecoveryAttempt: 0,
    presetSave: null as unknown as ReturnType<typeof deferredSave>,
    profilesSave: null as unknown as ReturnType<typeof deferredSave>,
    persistTachyon() {
      writeFileSync(
        tachyonFile + '.tmp',
        JSON.stringify({
          enabled: ctx.tachyon,
          snapshot: ctx.tachyonLighting.snapshot,
          previousMode: ctx.tachyonPreviousMode,
        }),
      );
      renameSync(tachyonFile + '.tmp', tachyonFile);
    },
    persistRhythm() {
      const file = path.join(stateDir, 'rhythm-preset.json');
      writeFileSync(file + '.tmp', JSON.stringify(ctx.globalRhythmConfig));
      renameSync(file + '.tmp', file);
    },
    persist() {
      ctx.presetSave.cancel();
      const file = path.join(stateDir, 'preset.json');
      try {
        const old = JSON.parse(readFileSync(file, 'utf8'));
        const previous = old.profile?.custom?.layers
          ?.map((layer: { id: string; effect: string }) => `${layer.id}:${layer.effect}`)
          .join('|');
        const current = ctx.globalCustomProfile?.custom?.layers
          ?.map(layer => `${layer.id}:${layer.effect}`)
          .join('|');
        if (previous !== current) {
          writeFileSync(
            path.join(stateDir, `preset-layer-backup-${Date.now()}.json`),
            JSON.stringify(old),
          );
        }
      } catch {
        /* No previous valid preset. */
      }
      writeFileSync(
        file + '.tmp',
        JSON.stringify({
          version: 3,
          mode: ctx.mode,
          savedMode: ctx.savedMode,
          rhythmReturnMode: ctx.rhythmReturnMode,
          enabled: ctx.mode !== 'onboard',
          profile: ctx.globalCustomProfile,
        }),
      );
      renameSync(file + '.tmp', file);
    },
    persistGamepad() {
      const file = path.join(stateDir, 'gamepad.json');
      writeFileSync(
        file + '.tmp',
        JSON.stringify({
          version: 1,
          slot: ctx.gamepadSlot,
          profiles: ctx.gamepadConfigurations,
        }),
      );
      renameSync(file + '.tmp', file);
    },
    persistProfiles() {
      const file = path.join(stateDir, 'profiles.json');
      const telemetry = ctx.autoProfileSwitcher.getTelemetry();
      writeFileSync(
        file + '.tmp',
        JSON.stringify({
          version: 1,
          enabled: telemetry.enabled,
          revertToDefault: telemetry.revertToDefault,
          notifyOnSwitch: telemetry.notifyOnSwitch,
          debounceMs: telemetry.debounceMs,
          minDwellMs: telemetry.minDwellMs,
          defaultProfileUid: telemetry.revertToDefault ? 'onboard-0' : null,
          profiles: ctx.autoProfileSwitcher.getProfiles(),
          rgbProfileBindings: ctx.rgbProfileBindings,
          rgbToggleHotkey: ctx.rgbToggleHotkey,
          rhythmProfileBindings: ctx.rhythmProfileBindings,
          rhythmToggleHotkey: ctx.rhythmToggleHotkey,
        }),
      );
      renameSync(file + '.tmp', file);
      ctx.profilesSave.cancel();
    },
    publishProfileEvent(type: string) {
      const payload = JSON.stringify({
        type,
        autoProfile: ctx.autoProfileSwitcher.getTelemetry(),
      });
      for (const client of ctx.profileEventClients) {
        try {
          client.write(`data: ${payload}\n\n`);
        } catch {
          ctx.profileEventClients.delete(client);
        }
      }
    },
  };

  ctx.autoProfileSwitcher = new AutoProfileSwitcher(
    async targetProfile => {
      if (!ctx.autoSwitchSendPacket) {
        return { mode: 'slot-switch', packetsSent: 0 };
      }
      const res = await ctx.hardwareExecutor.executeAutoSwitch(targetProfile, {
        checkByteTechSwitches: ctx.checkByteTechSwitches,
        deviceModel: ctx.deviceModel ?? undefined,
        sendReport: ctx.autoSwitchSendPacket,
        lastManualSaveAt: ctx.lastManualSaveAt,
      });
      return {
        mode: res.mode,
        packetsSent: res.packetsSent,
        needsSlot3WarmupCommit: res.needsSlot3WarmupCommit,
      };
    },
    () => {
      ctx.publishProfileEvent('profile-switched');
    },
    () => performance.now(),
    async overflowProfile => {
      if (!ctx.autoSwitchSendPacket) {
        return { committed: false, packetsSent: 0 };
      }
      const transport = {
        deviceModel: ctx.deviceModel ?? undefined,
        sendReport: ctx.autoSwitchSendPacket,
        lastManualSaveAt: ctx.lastManualSaveAt,
      };
      const res = await ctx.hardwareExecutor.commitXsydSlot3Overflow(overflowProfile, transport);
      if (res.committed && typeof transport.lastManualSaveAt === 'number') {
        ctx.lastManualSaveAt = transport.lastManualSaveAt;
      }
      return { committed: res.committed, packetsSent: res.packetsSent };
    },
    () => ctx.hardwareExecutor.getXsydSlot3State(),
  );

  ctx.autoProfileSwitcher.updateConfiguration({
    profiles: initialStoredProfiles,
    defaultProfileUid: initialDefaultProfileUid,
    enabled: initialAutoProfileEnabled,
    revertToDefault: initialRevertToDefault,
    notifyOnSwitch: initialNotifyOnSwitch,
    debounceMs: initialAutoProfileDebounceMs,
    minDwellMs: initialAutoProfileDwellMs,
  });

  ctx.tachyonLighting = new TachyonLighting(initialTachyonSnapshot, snapshot => {
    ctx.tachyonLighting.snapshot = snapshot;
    ctx.persistTachyon();
  });

  ctx.presetSave = deferredSave(
    () => ctx.persist(),
    error => {
      ctx.lastError = String(error);
      log('Preset save failed: ' + String(error));
    },
  );

  ctx.profilesSave = deferredSave(
    () => ctx.persistProfiles(),
    error => {
      ctx.lastError = String(error);
      log('Profiles save failed: ' + String(error));
    },
  );

  return ctx;
}

export type ServiceContext = ReturnType<typeof createServiceContext>;
