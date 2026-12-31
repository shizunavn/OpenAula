import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import AdvancedKeysPage from './components/AdvancedKeysPage';
import { HpAdvancedKeysPage } from './components/HpAdvancedKeysPage';
import KeyRemapPage from './components/KeyRemapPage';
import MacroPage from './components/MacroPage';
import MyProfilePage from './components/MyProfilePage';
import { heroDeviceModel, isWin68HeMaxModel, type HeroDeviceModelId } from './keyboard/devices';
import { GamepadToggleTracker } from './keyboard/gamepad';
import { heroLayout } from './keyboard/layout';
import { getBoard, isBoardModelId } from './keyboard/registry';
import { gamepadService } from './protocol/gamepadService';
import { useRgbServiceState } from './protocol/rgbServiceState';
import { defaultRemapLayers, remapLayersForModel } from './protocol/hero68/remap';
import { hero68HallStream, useHero68HallStream } from './protocol/hero68/hallStream';
import { useHero68Device, type Hero68ConnectionState } from './protocol/hero68/webhid';
import { useXsydDevice } from './protocol/xsyd/device';
import { hpSession } from './protocol/hp/session';
import { supportsHpWrites } from './protocol/hp/driver';
import { hpHallSamples, hpLiveStreams } from './protocol/hp/live';
import { stopHpBackground, useHpBackground } from './protocol/hp/backgroundClient';
import { HpBackgroundControls } from './components/HpBackgroundControls';
import type { PollingRate } from './protocol/hero68/types';
import { loadOpenHeroState } from './state/persistence';
import { I18nProvider } from './i18n';
import { writeLiveActuation } from './protocol/witmod/liveWrite';
import { setWitmodActiveModel } from './protocol/witmod/localDriver';
import { AppShell } from './app/components/AppShell';
import { DeviceConnectionPanel } from './app/components/DeviceConnectionPanel';
import { KeyboardModelSelect } from './app/components/KeyboardModelSelect';
import { DeviceFamilyContext, DeviceModelContext } from './app/DeviceModelContext';
import { TachyonContext } from './app/TachyonContext';
import { useDeviceSettings } from './app/hooks/useDeviceSettings';
import { useDeviceSyncController } from './app/hooks/useDeviceSyncController';
import { useHallStreamViewModel } from './app/hooks/useHallStreamViewModel';
import { useKeySelection } from './app/hooks/useKeySelection';
import { usePerKeyPerformance } from './app/hooks/usePerKeyPerformance';
import { useProfileWorkspace } from './app/hooks/useProfileWorkspace';
import { useUiPreferences } from './app/hooks/useUiPreferences';
import { useWitmodHallStream } from './app/hooks/useWitmodHallStream';
import { ActuationPage } from './pages/ActuationPage';
import BackgroundServicePage from './pages/BackgroundServicePage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import GamepadPage, { loadGamepadDraft } from './pages/GamepadPage';
import { GeneralSettingsPage } from './pages/GeneralSettingsPage';
import { HelpPage } from './pages/HelpPage';
import { InterfaceSettingsPage } from './pages/InterfaceSettingsPage';
import { QuickSettingsPage } from './pages/QuickSettingsPage';
import { RapidPage } from './pages/RapidPage';
import { RgbPage } from './pages/RgbPage';
import { StreamPage } from './pages/StreamPage';
import { SwitchSelectorPage } from './pages/SwitchSelectorPage';
const RgbSettingsPage = lazy(() => import('./components/RgbSettingsPage'));
function resolveInitialModel(savedModel: string | undefined): HeroDeviceModelId {
  if (savedModel && isBoardModelId(savedModel)) {
    return savedModel === 'win68' ? 'win68HeMax' : savedModel;
  }
  return 'hero68';
}
function App() {
  const persistedState = useMemo(() => loadOpenHeroState(), []);
  const hero68Device = useHero68Device();
  const xsydDevice = useXsydDevice();
  const hpDevice = useSyncExternalStore(hpSession.subscribe, hpSession.getSnapshot);
  const [deviceModel, setDeviceModel] = useState<HeroDeviceModelId>(() =>
    resolveInitialModel(persistedState?.deviceModel)
  );
  const activeBoard = getBoard(deviceModel);
  const localMode = activeBoard.localOnly === true;
  const supportsGamepad = activeBoard.capabilities.maxGamepadBindings > 0;
  const isHp = activeBoard.protocol === 'hp';
  const hpBackground = useHpBackground(isHp);
  const activeDevice =
    hpDevice.state === 'connected' ||
    hpDevice.state === 'connecting' ||
    (isHp && xsydDevice.state !== 'connected' && hero68Device.state !== 'connected')
      ? hpDevice
      : xsydDevice.state === 'connected' ||
          xsydDevice.state === 'connecting' ||
          (isWin68HeMaxModel(deviceModel) && hero68Device.state !== 'connected')
        ? xsydDevice
        : hero68Device;
  const deviceConnectionState: Hero68ConnectionState = localMode
    ? 'disconnected'
    : activeDevice.state;

  const selectedModel = useMemo(() => heroDeviceModel(deviceModel), [deviceModel]);
  const selectedLayout = useMemo(() => heroLayout(deviceModel), [deviceModel]);
  const modelKeyIds = selectedLayout.keyIds;
  const factoryRemapLayers = useMemo(() => defaultRemapLayers(deviceModel), [deviceModel]);
  const [tachyon, setTachyon] = useState(() => persistedState?.tachyon ?? false);
  const [tachyonPreviousPollingRate, setTachyonPreviousPollingRate] = useState<PollingRate | null>(
    () => persistedState?.tachyonPreviousPollingRate ?? null
  );
  const [rgbStreamActive, setRgbStreamActive] = useState(false);
  const ui = useUiPreferences(persistedState);
  const tr = ui.tr;
  const activePage = !supportsGamepad && ui.activePage === 'gamepad' ? 'quick' : ui.activePage;
  const activeRgbTab = localMode ? 'onboard' : ui.activeRgbTab;
  const localHall = useWitmodHallStream(localMode ? deviceModel : null);
  const hero68HallState = useHero68HallStream();
  const hpDirectHall = useSyncExternalStore(
    hpLiveStreams.subscribe,
    () => hpLiveStreams.getSnapshot().hall
  );
  const hpServiceOwnsDevice = hpBackground.status.owner === 'service';
  const hpHall = useMemo(() => {
    if (!hpServiceOwnsDevice) return hpDirectHall;
    const samples = hpHallSamples(hpBackground.status.hall, performance.now());
    return {
      ...hpDirectHall,
      active: true,
      starting: false,
      recovering: Object.keys(samples).length === 0,
      error: hpBackground.status.error,
      samples,
      frameCount: hpBackground.status.frames,
      sampleCount: hpBackground.status.frames * Object.keys(samples).length,
      telemetryHz: null,
      keyTelemetryHz: {}
    };
  }, [hpBackground.status, hpDirectHall, hpServiceOwnsDevice]);
  const hallStream = isHp ? hpHall : localMode ? localHall.state : hero68HallState;
  const hallStreamController = useMemo(
    () =>
      isHp
        ? {
            start: () => hpLiveStreams.startHall(),
            stop: () => hpLiveStreams.stopHall(),
            filtersRequestedKeys: false
          }
        : localMode
          ? { start: localHall.start, stop: localHall.stop, filtersRequestedKeys: false }
          : undefined,
    [isHp, localMode, localHall.start, localHall.stop]
  );
  const [liveWrite, setLiveWrite] = useState<{
    busy: boolean;
    message: string | null;
    error: string | null;
  }>({ busy: false, message: null, error: null });
  const selection = useKeySelection({
    initialSelectedKeys: persistedState?.selectedKeys,
    initialKeyIds: modelKeyIds,
    modelKeyIds,
    keyIdSet: selectedLayout.keyIdSet,
    onBeforeDiscardSelection: () => {
      if (
        ui.activeRail === 'keyboard' &&
        activePage === 'actuation' &&
        (hallStream.active || hallStream.starting)
      ) {
        void (hallStreamController?.stop() ?? hero68HallStream.stop());
      }
    }
  });
  const perf = usePerKeyPerformance({
    persistedState,
    modelKeyIds,
    selectedKeys: selection.selectedKeys,
    model: deviceModel
  });
  const workspace = useProfileWorkspace({
    persistedState,
    modelKeyIds
  });
  const deviceSettings = useDeviceSettings({
    persistedState,
    hallStream,
    rgbStreamActive,
    setRgbStreamActive,
    tachyon,
    setTachyon,
    tachyonPreviousPollingRate,
    setTachyonPreviousPollingRate
  });
  const hallVm = useHallStreamViewModel({
    hallStream,
    hallStreamController,
    modelKeyIds,
    selectedKeys: selection.selectedKeys,
    actuation: perf.actuation,
    actuationByKey: perf.actuationByKey,
    showAdvancedPages: ui.showAdvancedPages,
    activeRail: ui.activeRail,
    activePage: activePage,
    setActivePage: ui.setActivePage,
    setDeviceActionError: deviceSettings.setDeviceActionError
  });
  function selectDeviceModel(nextModel: HeroDeviceModelId) {
    if (nextModel === deviceModel) {
      return;
    }
    const nextKeyIds = heroLayout(nextModel).keyIds;
    setDeviceModel(nextModel);
    selection.normalizeForModel(nextKeyIds);
    hallVm.setHallStreamPinnedKeyId(previous =>
      previous && nextKeyIds.includes(previous) ? previous : null
    );
    perf.expandForModel(nextKeyIds);
    workspace.expandWorkspaceForModel(nextKeyIds);
  }
  const sync = useDeviceSyncController({
    deviceConnectionState,
    deviceModel,
    modelKeyIds,
    selectDeviceModel,
    hallStream,
    rgbStreamActive,
    setRgbStreamActive,
    activeRail: ui.activeRail,
    activePage: activePage,
    activeSettingsPage: ui.activeSettingsPage,
    activeRgbTab,
    selectedKeys: selection.selectedKeys,
    setSelectedKeys: selection.setSelectedKeys,
    actuation: perf.actuation,
    rapidTrigger: perf.rapidTrigger,
    splitSensitivity: perf.splitSensitivity,
    rapidSensitivity: perf.rapidSensitivity,
    pressSensitivity: perf.pressSensitivity,
    releaseSensitivity: perf.releaseSensitivity,
    deadzoneEnabled: perf.deadzoneEnabled,
    topDeadzone: perf.topDeadzone,
    bottomDeadzone: perf.bottomDeadzone,
    selectedSwitchId: perf.selectedSwitchId,
    assignedSwitchesByKey: perf.assignedSwitchesByKey,
    actuationByKey: perf.actuationByKey,
    rapidTriggerByKey: perf.rapidTriggerByKey,
    splitSensitivityByKey: perf.splitSensitivityByKey,
    rapidSensitivityByKey: perf.rapidSensitivityByKey,
    pressSensitivityByKey: perf.pressSensitivityByKey,
    releaseSensitivityByKey: perf.releaseSensitivityByKey,
    deadzoneEnabledByKey: perf.deadzoneEnabledByKey,
    topDeadzoneByKey: perf.topDeadzoneByKey,
    bottomDeadzoneByKey: perf.bottomDeadzoneByKey,
    dirtyKeys: perf.dirtyKeys,
    setDirtyKeys: perf.setDirtyKeys,
    restorePerformanceFromDraft: perf.restoreFromDraft,
    applyHydratedPerformance: perf.applyHydratedPerformance,
    tachyon,
    tachyonPreviousPollingRate,
    compactSidebar: ui.compactSidebar,
    showAdvancedPages: ui.showAdvancedPages,
    rememberSelection: ui.rememberSelection,
    languagePreference: ui.languagePreference,
    languageManuallySet: ui.languageManuallySet,
    languageRegionDetected: ui.languageRegionDetected,
    devicePollingRate: deviceSettings.devicePollingRate,
    deviceOsModeMac: deviceSettings.deviceOsModeMac,
    deviceWinLock: deviceSettings.deviceWinLock,
    deviceHallDebounce: deviceSettings.deviceHallDebounce,
    deviceAutoCalibration: deviceSettings.deviceAutoCalibration,
    switchSearch: ui.switchSearch,
    switchBrandFilter: ui.switchBrandFilter,
    profileSlot: workspace.profileSlot,
    setProfileSlot: workspace.setProfileSlot,
    loadedProfileSlot: workspace.loadedProfileSlot,
    setLoadedProfileSlot: workspace.setLoadedProfileSlot,
    profileNames: workspace.profileNames,
    setProfileNames: workspace.setProfileNames,
    profileDrafts: workspace.profileDrafts,
    setProfileDrafts: workspace.setProfileDrafts,
    onboardMetadata: workspace.onboardMetadata,
    linkedProfiles: workspace.linkedProfiles,
    inactiveProfiles: workspace.inactiveProfiles,
    autoProfileEnabled: workspace.autoProfileEnabled,
    revertToDefaultOnFocusLoss: workspace.revertToDefaultOnFocusLoss,
    notifyOnProfileSwitch: workspace.notifyOnProfileSwitch,
    profileBusyRef: workspace.profileBusyRef,
    setProfileBusy: workspace.setProfileBusy,
    saveState: workspace.saveState,
    setSaveState: workspace.setSaveState,
    remapLayers: workspace.remapLayers,
    setRemapLayers: workspace.setRemapLayers,
    dirtyRemaps: workspace.dirtyRemaps,
    setDirtyRemaps: workspace.setDirtyRemaps,
    remapBaselineRef: workspace.remapBaselineRef,
    rgb: workspace.rgb,
    setRgb: workspace.setRgb,
    rgbBaseline: workspace.rgbBaseline,
    setRgbBaseline: workspace.setRgbBaseline,
    rgbHydratedSlot: workspace.rgbHydratedSlot,
    setRgbHydratedSlot: workspace.setRgbHydratedSlot,
    rgbDirty: workspace.rgbDirty,
    rgbPending: workspace.rgbPending,
    advancedBindings: workspace.advancedBindings,
    setAdvancedBindings: workspace.setAdvancedBindings,
    advancedBaseline: workspace.advancedBaseline,
    setAdvancedBaseline: workspace.setAdvancedBaseline,
    advancedHydratedSlot: workspace.advancedHydratedSlot,
    setAdvancedHydratedSlot: workspace.setAdvancedHydratedSlot,
    advancedReadError: workspace.advancedReadError,
    setAdvancedReadError: workspace.setAdvancedReadError,
    advancedPending: workspace.advancedPending,
    restoreWorkspaceDraft: workspace.restoreWorkspaceDraft,
    setDeviceSettingsState: deviceSettings.setDeviceSettingsState,
    setDeviceReadState: deviceSettings.setDeviceReadState,
    setDeviceActionError: deviceSettings.setDeviceActionError,
    readDeviceGeneralSettings: deviceSettings.readDeviceGeneralSettings
  });
  // Local boards keep their profile in this browser; load it whenever the model changes.
  const hydratedLocalModelRef = useRef<HeroDeviceModelId | null>(localMode ? deviceModel : null);
  useEffect(() => {
    if (!localMode) {
      return;
    }
    setWitmodActiveModel(deviceModel);
    if (hydratedLocalModelRef.current === deviceModel) {
      return;
    }
    hydratedLocalModelRef.current = deviceModel;
    setLiveWrite({ busy: false, message: null, error: null });
    void sync.handleReadFromDevice();
  }, [deviceModel, localMode]);
  useEffect(() => {
    if (!localMode) {
      hydratedLocalModelRef.current = null;
    }
  }, [localMode]);
  useEffect(() => {
    if (!supportsGamepad || (ui.activeRail === 'keyboard' && activePage === 'gamepad')) {
      return;
    }
    if (workspace.profileBusy || tachyon) {
      return;
    }
    const tracker = new GamepadToggleTracker();
    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        Boolean(target.closest('.ak-physical-input, .ak-tester, .macro-record-controls')));
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target) || document.querySelector('.is-recording')) {
        return;
      }
      const draft = loadGamepadDraft(workspace.profileSlot);
      if (!draft.toggleKeybind?.length) {
        return;
      }
      if (tracker.event(e.code, true, draft.toggleKeybind)) {
        e.preventDefault();
        void gamepadService
          .toggle(workspace.profileSlot, draft, {
            source: 'hotkey'
          })
          .catch(error => {
            deviceSettings.setDeviceActionError(
              error instanceof Error ? error.message : String(error)
            );
          });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const draft = loadGamepadDraft(workspace.profileSlot);
      tracker.event(e.code, false, draft.toggleKeybind);
    };
    const onBlur = () => tracker.reset();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    ui.activeRail,
    supportsGamepad,
    activePage,
    workspace.profileSlot,
    workspace.profileBusy,
    tachyon,
    deviceSettings.setDeviceActionError
  ]);
  const deviceConnected = localMode || deviceConnectionState === 'connected';
  const { status: rgbServiceStatus } = useRgbServiceState();
  const rgbProfileLinks =
    activeRgbTab === 'rhythm'
      ? rgbServiceStatus?.rhythmProfileLinks
      : rgbServiceStatus?.rgbProfileLinks;
  const observedRgbSlot =
    activePage === 'rgb' &&
    activeRgbTab !== 'onboard' &&
    deviceConnected &&
    rgbServiceStatus?.connected &&
    rgbProfileLinks?.model === deviceModel &&
    rgbProfileLinks.models[deviceModel]?.enabled
      ? rgbProfileLinks.activeSlot
      : null;
  const followProfileRef = useRef(sync.followActiveProfile);
  followProfileRef.current = sync.followActiveProfile;
  const setWorkspaceProfileRef = useRef({
    setNamespace: workspace.setActiveProfileNamespace,
    setUid: workspace.setActiveProfileUid
  });
  setWorkspaceProfileRef.current = {
    setNamespace: workspace.setActiveProfileNamespace,
    setUid: workspace.setActiveProfileUid
  };
  const lastObservedRgbSlot = useRef<string | null>(null);
  useEffect(() => {
    if (observedRgbSlot === null || observedRgbSlot === workspace.profileSlot) {
      lastObservedRgbSlot.current = null;
      return;
    }
    const key = `${deviceModel}:${observedRgbSlot}:${rgbServiceStatus?.sessionId ?? ''}`;
    if (workspace.profileBusy || lastObservedRgbSlot.current === key) return;
    lastObservedRgbSlot.current = key;
    void followProfileRef.current(observedRgbSlot).then(loaded => {
      if (loaded) {
        setWorkspaceProfileRef.current.setNamespace('onboard');
        setWorkspaceProfileRef.current.setUid(`onboard-${observedRgbSlot}`);
      }
    });
  }, [
    deviceModel,
    observedRgbSlot,
    rgbServiceStatus?.sessionId,
    workspace.profileSlot,
    workspace.profileBusy
  ]);
  const customRgbPending =
    isWin68HeMaxModel(deviceModel) &&
    JSON.stringify(workspace.rgb.custom ?? null) !==
      JSON.stringify(workspace.rgbBaseline.custom ?? null);
  const canSaveAll =
    deviceConnected &&
    (!isHp || supportsHpWrites(hpDevice.identity)) &&
    workspace.loadedProfileSlot === workspace.profileSlot &&
    (observedRgbSlot === null || observedRgbSlot === workspace.profileSlot) &&
    (perf.dirtyKeys.size > 0 ||
      workspace.dirtyRemaps.size > 0 ||
      workspace.rgbPending > 0 ||
      customRgbPending ||
      workspace.advancedPending);
  // A connected keyboard decides its own model, but a local board is always switchable.
  const canChangeModel =
    localMode ||
    (!sync.checkingConnection &&
      deviceConnectionState !== 'connected' &&
      deviceConnectionState !== 'connecting');
  async function handleWriteLiveActuation() {
    if (!localMode || liveWrite.busy) {
      return;
    }
    const board = getBoard(deviceModel);
    const targets = Array.from(selection.selectedKeys).map(keyId => ({
      keyId,
      actuationMm: perf.actuationByKey[keyId] ?? perf.actuation,
      rapidTriggerEnabled: perf.rapidTriggerByKey[keyId] ?? perf.rapidTrigger,
      splitSensitivity: perf.splitSensitivityByKey[keyId] ?? perf.splitSensitivity,
      rapidSensitivityMm: perf.rapidSensitivityByKey[keyId] ?? perf.rapidSensitivity,
      pressSensitivityMm: perf.pressSensitivityByKey[keyId] ?? perf.pressSensitivity,
      releaseSensitivityMm: perf.releaseSensitivityByKey[keyId] ?? perf.releaseSensitivity
    }));
    if (!targets.length) {
      setLiveWrite({
        busy: false,
        message: null,
        error: tr('Select keys on the Actuation or Rapid Trigger page to write them.')
      });
      return;
    }
    setLiveWrite({ busy: true, message: null, error: null });
    try {
      await localHall.stop();
      const result = await writeLiveActuation(board, targets);
      setLiveWrite({
        busy: false,
        message: result.verifiedKeys
          ? tr('Wrote {count} keys and read them back from the keyboard.', {
              count: result.verifiedKeys
            })
          : tr('Nothing to write: the keyboard already has these values.'),
        error: null
      });
    } catch (error) {
      setLiveWrite({
        busy: false,
        message: null,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  const devicePanel = (
    <DeviceConnectionPanel
      deviceConnectionState={deviceConnectionState}
      localMode={localMode}
      deviceModel={deviceModel}
      selectedModel={selectedModel}
      onSelectDeviceModel={selectDeviceModel}
      checkingConnection={sync.checkingConnection}
      onConnectOrDisconnect={() => void sync.handleDeviceConnection()}
      profileSlot={workspace.profileSlot}
      onSelectProfileSlot={slot => {
        workspace.setActiveProfileNamespace('onboard');
        workspace.setActiveProfileUid(`onboard-${slot}`);
        void sync.selectOnboardProfile(slot);
      }}
      onReadFromDevice={() => void sync.handleReadFromDevice()}
      profileBusy={workspace.profileBusy}
      deviceReadState={deviceSettings.deviceReadState}
      deviceActionError={deviceSettings.deviceActionError}
      deviceError={activeDevice.error}
      win60Se={isHp}
      firmwareVersion={hpDevice.identity?.firmwareVersion}
      isXs={Boolean(
        activeDevice.isXs || (activeDevice.deviceName && /xs/i.test(activeDevice.deviceName))
      )}
      liveWrite={{
        busy: liveWrite.busy,
        disabled: selection.selectedKeys.size === 0,
        message: liveWrite.message,
        error: liveWrite.error,
        onWrite: () => void handleWriteLiveActuation()
      }}
    />
  );
  return (
    <I18nProvider language={ui.resolvedLanguage}>
      <DeviceFamilyContext.Provider value={isWin68HeMaxModel(deviceModel) ? 'win68HeMax' : 'hero'}>
        <DeviceModelContext.Provider value={deviceModel}>
          <TachyonContext.Provider value={!localMode && tachyon}>
            <AppShell
              activeRail={ui.activeRail}
              onSelectRail={ui.setActiveRail}
              activePage={activePage}
              onSelectPage={ui.setActivePage}
              activeSettingsPage={ui.activeSettingsPage}
              onSelectSettingsPage={ui.setActiveSettingsPage}
              compactSidebar={ui.compactSidebar}
              onToggleCompactSidebar={() => ui.setCompactSidebar(prev => !prev)}
              showAdvancedPages={ui.showAdvancedPages}
              devicePanel={devicePanel}
              mobileModelPicker={
                <KeyboardModelSelect
                  model={deviceModel}
                  disabled={!canChangeModel}
                  onSelect={next => selectDeviceModel(next)}
                />
              }
              deviceModel={deviceModel}
              profileSlot={workspace.profileSlot}
              profileNames={workspace.profileNames}
              onSelectProfileSlot={slot => {
                workspace.setActiveProfileNamespace('onboard');
                workspace.setActiveProfileUid(`onboard-${slot}`);
                void sync.selectOnboardProfile(slot);
              }}
              activeRgbTab={activeRgbTab}
              deviceConnected={deviceConnected}
              localMode={localMode}
              profileBusy={workspace.profileBusy}
              canSaveAll={canSaveAll}
              saveState={workspace.saveState}
              onSaveAll={() => void sync.handleSaveAll()}
              canUndo={sync.canUndo}
              canRedo={sync.canRedo}
              onUndo={sync.undoProfileChange}
              onRedo={sync.redoProfileChange}
              onboardMetadata={workspace.onboardMetadata}
              linkedProfiles={workspace.linkedProfiles}
              inactiveProfiles={workspace.inactiveProfiles}
              activeProfileNamespace={workspace.activeProfileNamespace}
              activeProfileUid={workspace.activeProfileUid}
              onSelectStoredProfile={(rec, ns) => {
                workspace.setActiveProfileNamespace(ns);
                workspace.setActiveProfileUid(rec.metadata.uid);
                workspace.restoreWorkspaceDraft(rec.draft);
                perf.restoreFromDraft(rec.draft, modelKeyIds);
              }}
              onUpdateProfileMetadata={workspace.updateProfileMetadata}
              onCreateNewProfile={(ns, meta, preset) => {
                workspace.createNewProfile(ns, meta, preset);
              }}
              onDuplicateProfile={workspace.duplicateProfile}
              onExportAnyProfile={workspace.exportAnyProfile}
              onMoveToInactive={workspace.moveProfileToInactive}
              onMoveToOnboard={workspace.moveProfileToOnboard}
              onSwapDefaultSlot={workspace.swapDefaultSlot}
              onDeleteStoredProfile={workspace.deleteStoredProfile}
              onImportProfileRecord={workspace.importProfileRecord}
            >
              {ui.activeRail === 'keyboard' ? (
                activePage === 'profile' ? (
                  <MyProfilePage
                    model={deviceModel}
                    slot={workspace.profileSlot}
                    names={workspace.profileNames}
                    connected={deviceConnected}
                    loaded={workspace.loadedProfileSlot === workspace.profileSlot}
                    busy={workspace.profileBusy}
                    pending={
                      perf.dirtyKeys.size +
                      workspace.dirtyRemaps.size +
                      workspace.rgbPending +
                      Number(workspace.advancedPending)
                    }
                    rapidKeys={modelKeyIds.filter(keyId => perf.rapidTriggerByKey[keyId]).length}
                    remappedKeys={remapLayersForModel(deviceModel).reduce<number>(
                      (count, layer) =>
                        count +
                        modelKeyIds.filter(
                          keyId =>
                            workspace.remapLayers[layer]?.[keyId] !==
                            factoryRemapLayers[layer]?.[keyId]
                        ).length,
                      0
                    )}
                    advancedKeys={workspace.advancedBindings.length}
                    onSelect={slot => {
                      workspace.setActiveProfileNamespace('onboard');
                      workspace.setActiveProfileUid(`onboard-${slot}`);
                      void sync.selectOnboardProfile(slot);
                    }}
                    onRename={sync.renameProfile}
                    onExport={sync.exportProfile}
                    onRemap={() => ui.setActivePage('remap')}
                    onAdvanced={() => ui.setActivePage('advanced')}
                    onRefresh={() => void sync.handleReadFromDevice()}
                    onResetProfile={sync.resetProfileToDefaults}
                    onDiscardDraft={sync.discardProfileDraftChanges}
                    onboardMetadata={workspace.onboardMetadata}
                    linkedProfiles={workspace.linkedProfiles}
                    inactiveProfiles={workspace.inactiveProfiles}
                    activeProfileUid={workspace.activeProfileUid}
                    autoProfileEnabled={workspace.autoProfileEnabled}
                    onToggleAutoProfile={workspace.setAutoProfileEnabled}
                    onSelectStoredProfile={(rec, ns) => {
                      workspace.setActiveProfileNamespace(ns);
                      workspace.setActiveProfileUid(rec.metadata.uid);
                      workspace.restoreWorkspaceDraft(rec.draft);
                      perf.restoreFromDraft(rec.draft, modelKeyIds);
                    }}
                    onUpdateProfileMetadata={workspace.updateProfileMetadata}
                    onCreateNewProfile={workspace.createNewProfile}
                    onDuplicateProfile={workspace.duplicateProfile}
                    onExportAnyProfile={workspace.exportAnyProfile}
                    onMoveToInactive={workspace.moveProfileToInactive}
                    onMoveToOnboard={workspace.moveProfileToOnboard}
                    onSwapDefaultSlot={workspace.swapDefaultSlot}
                    onDeleteStoredProfile={workspace.deleteStoredProfile}
                    onImportProfileRecord={workspace.importProfileRecord}
                    onOpenBgServiceSettings={() => {
                      ui.setActiveRail('settings');
                      ui.setActiveSettingsPage('background-service');
                    }}
                  />
                ) : activePage === 'macros' ? (
                  <MacroPage />
                ) : activePage === 'remap' ? (
                  <KeyRemapPage
                    advancedBindings={workspace.advancedBindings}
                    key={`${deviceModel}:${workspace.profileSlot}`}
                    layers={workspace.remapLayers}
                    factoryLayers={factoryRemapLayers}
                    busy={workspace.profileBusy}
                    dirtyCount={workspace.dirtyRemaps.size}
                    canSave={
                      deviceConnected && workspace.loadedProfileSlot === workspace.profileSlot
                    }
                    onSave={() => void sync.handleSaveAll()}
                    onAssign={workspace.assignRemap}
                    onCopyLayer={workspace.copyRemapLayer}
                  />
                ) : activePage === 'advanced' ? (
                  isHp ? (
                    <HpAdvancedKeysPage
                      key={`${workspace.profileSlot}:${hpDevice.identity?.firmwareVersion ?? 'offline'}`}
                      slot={workspace.profileSlot}
                      connected={
                        deviceConnected && workspace.loadedProfileSlot === workspace.profileSlot
                      }
                      writable={
                        deviceConnected &&
                        workspace.loadedProfileSlot === workspace.profileSlot &&
                        supportsHpWrites(hpDevice.identity)
                      }
                    />
                  ) : (
                    <>
                      {workspace.advancedReadError && (
                        <p className="ak-error" role="alert">
                          {tr(
                            'Advanced Keys could not be read: {error}. Read the profile again before saving these bindings.',
                            {
                              error: workspace.advancedReadError
                            }
                          )}
                        </p>
                      )}
                      <AdvancedKeysPage
                        key={workspace.profileSlot}
                        bindings={workspace.advancedBindings}
                        busy={workspace.profileBusy}
                        pending={workspace.advancedPending}
                        connected={
                          deviceConnected && workspace.loadedProfileSlot === workspace.profileSlot
                        }
                        onSave={() => void sync.handleSaveAll()}
                        onChange={next => {
                          if (!workspace.profileBusyRef.current) {
                            workspace.setAdvancedBindings(next);
                            workspace.setSaveState('idle');
                          }
                        }}
                      />
                    </>
                  )
                ) : activePage === 'actuation' ? (
                  <ActuationPage
                    model={deviceModel}
                    actuationPreviewWidth={ui.actuationPreviewWidth}
                    advancedBindings={workspace.advancedBindings}
                    selectedKeys={selection.selectedKeys}
                    toggleKey={selection.toggleKey}
                    onSelectKeys={selection.setSelectedKeys}
                    actuationByKey={perf.actuationByKey}
                    hallStreamPreviewByKey={hallVm.hallStreamPreviewByKey}
                    setActuationPreviewWidth={ui.setActuationPreviewWidth}
                    hasSelection={selection.hasSelection}
                    allSelected={selection.allSelected}
                    selectAll={selection.selectAll}
                    discardSelection={selection.discardSelection}
                    switchProfileMixed={perf.switchProfileMixed}
                    selectedSwitch={perf.selectedSwitch}
                    actuation={perf.actuation}
                    actuationMixed={perf.actuationMixed}
                    setActuationForSelection={perf.setActuationForSelection}
                    hallStream={hallStream}
                    deviceConnected={deviceConnected}
                    handleActuationHallStreamToggle={hallVm.handleActuationHallStreamToggle}
                    actuationHallTriggered={hallVm.actuationHallTriggered}
                    actuationHallFocusKeyId={hallVm.actuationHallFocusKeyId}
                    actuationHallTravelMm={
                      hallVm.hallStreamFocusSample
                        ? hallVm.actuationHallTravelMm
                        : hallVm.actuationHallTravelMm
                    }
                    actuationHallTravelPercent={hallVm.actuationHallTravelPercent}
                    actuationHallThresholdPercent={hallVm.actuationHallThresholdPercent}
                    actuationHallThresholdMm={hallVm.actuationHallThresholdMm}
                    rapidTrigger={perf.rapidTrigger}
                    splitSensitivity={perf.splitSensitivity}
                    rapidSensitivity={perf.rapidSensitivity}
                    pressSensitivity={perf.pressSensitivity}
                    releaseSensitivity={perf.releaseSensitivity}
                    deadzoneEnabled={perf.deadzoneEnabled}
                    topDeadzone={perf.topDeadzone}
                    bottomDeadzone={perf.bottomDeadzone}
                  />
                ) : activePage === 'rapid' ? (
                  <RapidPage
                    model={deviceModel}
                    advancedBindings={workspace.advancedBindings}
                    selectedKeys={selection.selectedKeys}
                    toggleKey={selection.toggleKey}
                    onSelectKeys={selection.setSelectedKeys}
                    quickPreviewMode={ui.quickPreviewMode}
                    rapidPreviewByKey={perf.rapidPreviewByKey}
                    deadzonePreviewByKey={perf.deadzonePreviewByKey}
                    hasSelection={selection.hasSelection}
                    allSelected={selection.allSelected}
                    selectAll={selection.selectAll}
                    discardSelection={selection.discardSelection}
                    rapidTrigger={perf.rapidTrigger}
                    rapidTriggerMixed={perf.rapidTriggerMixed}
                    setRapidTriggerForSelection={perf.setRapidTriggerForSelection}
                    rapidTriggerControlsEnabled={perf.rapidTriggerControlsEnabled}
                    splitSensitivity={perf.splitSensitivity}
                    splitSensitivityMixed={perf.splitSensitivityMixed}
                    setSplitSensitivityForSelection={perf.setSplitSensitivityForSelection}
                    splitSensitivityControlsEnabled={perf.splitSensitivityControlsEnabled}
                    rapidSensitivity={perf.rapidSensitivity}
                    rapidSensitivityMixed={perf.rapidSensitivityMixed}
                    setRapidSensitivityForSelection={perf.setRapidSensitivityForSelection}
                    pressSensitivity={perf.pressSensitivity}
                    pressSensitivityMixed={perf.pressSensitivityMixed}
                    setPressSensitivityForSelection={perf.setPressSensitivityForSelection}
                    releaseSensitivity={perf.releaseSensitivity}
                    releaseSensitivityMixed={perf.releaseSensitivityMixed}
                    setReleaseSensitivityForSelection={perf.setReleaseSensitivityForSelection}
                    deadzoneEnabled={perf.deadzoneEnabled}
                    deadzoneEnabledMixed={perf.deadzoneEnabledMixed}
                    setDeadzoneEnabledForSelection={perf.setDeadzoneEnabledForSelection}
                    deadzoneControlsEnabled={perf.deadzoneControlsEnabled}
                    topDeadzone={perf.topDeadzone}
                    topDeadzoneMixed={perf.topDeadzoneMixed}
                    setTopDeadzoneForSelection={perf.setTopDeadzoneForSelection}
                    bottomDeadzone={perf.bottomDeadzone}
                    bottomDeadzoneMixed={perf.bottomDeadzoneMixed}
                    setBottomDeadzoneForSelection={perf.setBottomDeadzoneForSelection}
                    setQuickPreviewMode={ui.setQuickPreviewMode}
                    rapidTriggerByKey={perf.rapidTriggerByKey}
                  />
                ) : activePage === 'quick' ? (
                  <QuickSettingsPage
                    model={deviceModel}
                    advancedBindings={workspace.advancedBindings}
                    selectedKeys={selection.selectedKeys}
                    toggleKey={selection.toggleKey}
                    onSelectKeys={selection.setSelectedKeys}
                    quickPreviewMode={ui.quickPreviewMode}
                    actuationByKey={perf.actuationByKey}
                    rapidPreviewByKey={perf.rapidPreviewByKey}
                    deadzonePreviewByKey={perf.deadzonePreviewByKey}
                    hasSelection={selection.hasSelection}
                    allSelected={selection.allSelected}
                    selectAll={selection.selectAll}
                    discardSelection={selection.discardSelection}
                    selectedSwitch={perf.selectedSwitch}
                    switchProfileMixed={perf.switchProfileMixed}
                    actuation={perf.actuation}
                    actuationMixed={perf.actuationMixed}
                    setActuationForSelection={perf.setActuationForSelection}
                    rapidTrigger={perf.rapidTrigger}
                    rapidTriggerMixed={perf.rapidTriggerMixed}
                    setRapidTriggerForSelection={perf.setRapidTriggerForSelection}
                    rapidTriggerControlsEnabled={perf.rapidTriggerControlsEnabled}
                    splitSensitivity={perf.splitSensitivity}
                    splitSensitivityMixed={perf.splitSensitivityMixed}
                    setSplitSensitivityForSelection={perf.setSplitSensitivityForSelection}
                    splitSensitivityControlsEnabled={perf.splitSensitivityControlsEnabled}
                    rapidSensitivity={perf.rapidSensitivity}
                    rapidSensitivityMixed={perf.rapidSensitivityMixed}
                    setRapidSensitivityForSelection={perf.setRapidSensitivityForSelection}
                    pressSensitivity={perf.pressSensitivity}
                    pressSensitivityMixed={perf.pressSensitivityMixed}
                    setPressSensitivityForSelection={perf.setPressSensitivityForSelection}
                    releaseSensitivity={perf.releaseSensitivity}
                    releaseSensitivityMixed={perf.releaseSensitivityMixed}
                    setReleaseSensitivityForSelection={perf.setReleaseSensitivityForSelection}
                    deadzoneEnabled={perf.deadzoneEnabled}
                    deadzoneEnabledMixed={perf.deadzoneEnabledMixed}
                    setDeadzoneEnabledForSelection={perf.setDeadzoneEnabledForSelection}
                    deadzoneControlsEnabled={perf.deadzoneControlsEnabled}
                    topDeadzone={perf.topDeadzone}
                    topDeadzoneMixed={perf.topDeadzoneMixed}
                    setTopDeadzoneForSelection={perf.setTopDeadzoneForSelection}
                    bottomDeadzone={perf.bottomDeadzone}
                    bottomDeadzoneMixed={perf.bottomDeadzoneMixed}
                    setBottomDeadzoneForSelection={perf.setBottomDeadzoneForSelection}
                    tachyon={tachyon}
                    tachyonBusy={deviceSettings.tachyonBusy}
                    handleTachyonChange={deviceSettings.handleTachyonChange}
                    deviceConnected={deviceConnectionState === 'connected'}
                    setQuickPreviewMode={ui.setQuickPreviewMode}
                  />
                ) : activePage === 'stream' ? (
                  <StreamPage
                    model={deviceModel}
                    hallStream={hallStream}
                    deviceConnected={
                      hpServiceOwnsDevice ||
                      (deviceConnected && (!isHp || supportsHpWrites(hpDevice.identity)))
                    }
                    handleHallStreamToggle={
                      hpServiceOwnsDevice
                        ? async () => {
                            await stopHpBackground();
                          }
                        : hallVm.handleHallStreamToggle
                    }
                    backgroundControls={
                      isHp ? (
                        <HpBackgroundControls
                          connection={hpBackground}
                          mode="hall"
                          canStart={supportsHpWrites(hpDevice.identity)}
                        />
                      ) : undefined
                    }
                    advancedBindings={workspace.advancedBindings}
                    hallStreamPreviewSelection={hallVm.hallStreamPreviewSelection}
                    toggleHallStreamPin={hallVm.toggleHallStreamPin}
                    hallStreamPreviewByKey={hallVm.hallStreamPreviewByKey}
                    hallStreamPinnedKeyId={hallVm.hallStreamPinnedKeyId}
                    hallStreamFocusKeyId={hallVm.hallStreamFocusKeyId}
                    hallStreamFocusSample={hallVm.hallStreamFocusSample}
                    hallStreamFocusPercent={hallVm.hallStreamFocusPercent}
                    hallStreamActiveSamples={hallVm.hallStreamActiveSamples}
                    hallStreamListKeyIds={hallVm.hallStreamListKeyIds}
                  />
                ) : activePage === 'gamepad' ? (
                  <GamepadPage
                    key={workspace.profileSlot}
                    slot={workspace.profileSlot}
                    busy={workspace.profileBusy || tachyon}
                    onSetup={() => {
                      ui.setActiveSettingsPage('background-service');
                      ui.setActiveRail('settings');
                    }}
                  />
                ) : activePage === 'rgb' ? (
                  <RgbPage
                    onSetup={() => {
                      ui.setActiveSettingsPage('background-service');
                      ui.setActiveRail('settings');
                    }}
                    initialCustom={ui.rgbCustomEntry || activeRgbTab === 'custom'}
                    onEntered={() => ui.setRgbCustomEntry(false)}
                    onTabChange={ui.setActiveRgbTab}
                    advancedBindings={workspace.advancedBindings}
                    profileSlot={workspace.profileSlot}
                    onSelectProfileSlot={slot => {
                      workspace.setActiveProfileNamespace('onboard');
                      workspace.setActiveProfileUid(`onboard-${slot}`);
                      void sync.selectOnboardProfile(slot);
                    }}
                    rgb={workspace.rgb}
                    profileBusy={workspace.profileBusy}
                    setRgb={workspace.setRgb}
                    setSaveState={workspace.setSaveState}
                    RgbSettingsPage={RgbSettingsPage}
                    canUndo={sync.canUndo}
                    canRedo={sync.canRedo}
                    onUndo={sync.undoProfileChange}
                    onRedo={sync.redoProfileChange}
                  />
                ) : (
                  <div className="placeholder-page page-enter">
                    <div className="placeholder-icon">
                      <SlidersHorizontal size={28} />
                    </div>
                    <h1>{tr('Profile')}</h1>
                    <p>{tr('This page is not implemented yet.')}</p>
                  </div>
                )
              ) : ui.activeRail === 'settings' ? (
                ui.activeSettingsPage === 'general' ||
                (isHp && ui.activeSettingsPage === 'switches') ? (
                  <GeneralSettingsPage
                    model={selectedModel}
                    deviceConnected={deviceConnectionState === 'connected'}
                    deviceSettingsState={deviceSettings.deviceSettingsState}
                    devicePollingRate={deviceSettings.devicePollingRate}
                    deviceOsModeMac={deviceSettings.deviceOsModeMac}
                    setDeviceOsModeMac={deviceSettings.setDeviceOsModeMac}
                    deviceWinLock={deviceSettings.deviceWinLock}
                    setDeviceWinLock={deviceSettings.setDeviceWinLock}
                    deviceHallDebounce={deviceSettings.deviceHallDebounce}
                    setDeviceHallDebounce={deviceSettings.setDeviceHallDebounce}
                    deviceAutoCalibration={deviceSettings.deviceAutoCalibration}
                    setDeviceAutoCalibration={deviceSettings.setDeviceAutoCalibration}
                    showAdvancedPages={ui.showAdvancedPages}
                    readDeviceGeneralSettings={deviceSettings.readDeviceGeneralSettings}
                    handlePollingRateChange={deviceSettings.handlePollingRateChange}
                    applyBooleanDeviceSetting={deviceSettings.applyBooleanDeviceSetting}
                    hp={
                      isHp
                        ? {
                            writable: supportsHpWrites(hpDevice.identity),
                            sleep: deviceSettings.hpLightingSleep,
                            onSleep: minutes => void deviceSettings.applyHpLightingSleep(minutes)
                          }
                        : undefined
                    }
                  />
                ) : ui.activeSettingsPage === 'switches' ? (
                  <SwitchSelectorPage
                    model={deviceModel}
                    selectedKeys={selection.selectedKeys}
                    hasSelection={selection.hasSelection}
                    allSelected={selection.allSelected}
                    onToggleKey={selection.toggleKey}
                    onSelectKeys={selection.setSelectedKeys}
                    onSelectAll={selection.selectAll}
                    onDiscardSelection={selection.discardSelection}
                    switchPreviewByKey={perf.switchPreviewByKey}
                    selectedSwitch={perf.selectedSwitch}
                    switchProfileMixed={perf.switchProfileMixed}
                    onAssignSwitchProfile={perf.assignSwitchProfile}
                    switchSearch={ui.switchSearch}
                    onSwitchSearchChange={ui.setSwitchSearch}
                    switchBrandFilter={ui.switchBrandFilter}
                    onSwitchBrandFilterChange={ui.setSwitchBrandFilter}
                    canSave={
                      deviceConnected &&
                      workspace.loadedProfileSlot === workspace.profileSlot &&
                      (perf.dirtyKeys.size > 0 ||
                        workspace.dirtyRemaps.size > 0 ||
                        workspace.rgbPending > 0)
                    }
                    profileBusy={workspace.profileBusy}
                    saveState={workspace.saveState}
                    onSave={() => void sync.handleSaveAll()}
                    canUndo={sync.canUndo}
                    canRedo={sync.canRedo}
                    onUndo={sync.undoProfileChange}
                    onRedo={sync.redoProfileChange}
                  />
                ) : ui.activeSettingsPage === 'background-service' ? (
                  <>
                    {isHp && (
                      <HpBackgroundControls
                        connection={hpBackground}
                        mode="hall"
                        canStart={supportsHpWrites(hpDevice.identity)}
                      />
                    )}
                    <BackgroundServicePage
                      onOpenCustom={() => {
                        ui.setRgbCustomEntry(true);
                        ui.setActivePage('rgb');
                        ui.setActiveRail('keyboard');
                      }}
                      onOpenGamepad={
                        supportsGamepad
                          ? () => {
                              ui.setActivePage('gamepad');
                              ui.setActiveRail('keyboard');
                            }
                          : undefined
                      }
                      autoProfileEnabled={workspace.autoProfileEnabled}
                      onToggleAutoProfile={workspace.setAutoProfileEnabled}
                      revertToDefaultOnFocusLoss={workspace.revertToDefaultOnFocusLoss}
                      onToggleRevertToDefault={workspace.setRevertToDefaultOnFocusLoss}
                      notifyOnProfileSwitch={workspace.notifyOnProfileSwitch}
                      onToggleNotifyOnSwitch={workspace.setNotifyOnProfileSwitch}
                    />
                  </>
                ) : ui.activeSettingsPage === 'diagnostics' ? (
                  <DiagnosticsPage />
                ) : ui.activeSettingsPage === 'interface' ? (
                  <InterfaceSettingsPage
                    languagePreference={ui.languagePreference}
                    onSelectLanguage={ui.selectLanguage}
                    showAdvancedPages={ui.showAdvancedPages}
                    onShowAdvancedPagesChange={ui.setShowAdvancedPages}
                    compactSidebar={ui.compactSidebar}
                    onCompactSidebarChange={ui.setCompactSidebar}
                    rememberSelection={ui.rememberSelection}
                    onRememberSelectionChange={ui.setRememberSelection}
                  />
                ) : (
                  <div className="page settings-page page-enter">
                    <div className="settings-hero">
                      <div>
                        <h1>{tr('Settings')}</h1>
                        <p>
                          {tr(
                            'Choose Interface for language and sidebar preferences, Device Settings for keyboard options, or Background Service for installation and connection help.'
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              ) : (
                <HelpPage
                  onOpenBackgroundService={() => {
                    ui.setActiveSettingsPage('background-service');
                    ui.setActiveRail('settings');
                  }}
                  onOpenDiagnostics={() => {
                    ui.setActiveSettingsPage('diagnostics');
                    ui.setActiveRail('settings');
                  }}
                  onOpenProfiles={() => {
                    ui.setActivePage('profile');
                    ui.setActiveRail('keyboard');
                  }}
                />
              )}
            </AppShell>
          </TachyonContext.Provider>
        </DeviceModelContext.Provider>
      </DeviceFamilyContext.Provider>
    </I18nProvider>
  );
}
export default App;
