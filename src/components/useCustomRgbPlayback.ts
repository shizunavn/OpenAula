import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RgbProfile } from '../protocol/hero68/rgb';
import { isRgbProfileSlot } from '../protocol/hero68/rgbProfileLinks';
import type { HeroDeviceModelId } from '../keyboard/registry/types';
import { restoreCustomRgb } from '../keyboard/customRgbModel';
import { rgbService } from '../protocol/rgbService';
import {
  publishRgbServiceStatus,
  refreshRgbService,
  unsupportedRgbEffects,
  useRgbServiceState
} from '../protocol/rgbServiceState';
import { hero68DeviceManager } from '../protocol/hero68/webhid';
import { hero68HallStream } from '../protocol/hero68/hallStream';
import { xsydDeviceManager } from '../protocol/xsyd/device';
import {
  isXsydCustomRgbActive,
  isXsydRhythmActive,
  startXsydCustomRgb,
  stopXsydCustomRgb,
  subscribeXsydCustomRgb,
  updateXsydCustomRgbProfile
} from '../protocol/serviceLighting';
import {
  CustomRgbSession,
  customSignature,
  mergeRunningCustom,
  type CustomSessionState
} from '../protocol/customRgbSession';
import { BRAND } from '../brand';
export function useCustomRgbPlayback(
  value: RgbProfile,
  onChange: (value: RgbProfile) => void,
  onSetup: () => void,
  slot = 0,
  editing = true,
  linkModel?: HeroDeviceModelId
) {
  const { status, checking, reconnecting } = useRgbServiceState();
  const target = linkModel && isRgbProfileSlot(slot) ? { linkModel, slot } : undefined;
  const links = status?.rgbProfileLinks;
  const canJoin =
    !linkModel ||
    !links?.models[linkModel]?.enabled ||
    (links.model === linkModel && links.activeSlot === slot);
  const editableStatus = canJoin ? status : null;
  const [state, setState] = useState<CustomSessionState>({
    session: null,
    syncing: false,
    conflict: false,
    error: null
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewOnly, setPreviewOnly] = useState(false);
  const xsydLive = useSyncExternalStore(subscribeXsydCustomRgb, isXsydCustomRgbActive, () => false);
  const xsydRhythmLive = useSyncExternalStore(
    subscribeXsydCustomRgb,
    isXsydRhythmActive,
    () => false
  );
  const [backup, setBackup] = useState<RgbProfile | null>(null);
  const current = useRef(value);
  current.current = value;
  const callbacks = useRef(onChange);
  callbacks.current = onChange;
  const action = useRef(0);
  const queue = useRef<CustomRgbSession | null>(null);
  const config = restoreCustomRgb(value.custom, value);
  const unsupported = status ? unsupportedRgbEffects(config, status) : [];
  const updateRequired =
    !!status &&
    ((status.apiVersion ?? 0) < 3 || status.customRevision === undefined || unsupported.length > 0);
  const applied =
    (xsydLive && !previewOnly) ||
    (!!state.session &&
      editableStatus?.sessionId === state.session &&
      editableStatus.enabled &&
      editableStatus.mode === 'custom' &&
      !previewOnly);
  const signature = customSignature(value);
  const previousSignature = useRef(signature);
  const previousEditing = useRef(false);
  useEffect(() => {
    if (xsydLive) {
      updateXsydCustomRgbProfile(value);
    }
  }, [value, xsydLive]);
  useEffect(() => {
    let active = true;
    const key = `${BRAND.storagePrefix}:custom-recovery:${slot}`;
    try {
      setBackup(JSON.parse(localStorage.getItem(key) ?? 'null'));
    } catch {
      setBackup(null);
    }
    const session = new CustomRgbSession({
      draft: () => current.current,
      adopt: profile => {
        if (active) {
          current.current = profile;
          previousSignature.current = customSignature(profile);
          callbacks.current(profile);
        }
      },
      backup: profile => {
        if (!active) {
          return;
        }
        setBackup(profile);
        try {
          localStorage.setItem(key, JSON.stringify(profile));
        } catch {} /* Keep recovery in memory. */
      },
      write: (profile, id, revision) =>
        rgbService.update(
          profile,
          id,
          revision,
          linkModel && isRgbProfileSlot(slot) ? { linkModel, slot } : undefined
        ),
      status: publishRgbServiceStatus,
      state: next => {
        if (active) {
          setState(next);
        }
      },
      refresh: () => {
        void refreshRgbService();
      }
    });
    queue.current = session;
    return () => {
      active = false;
      action.current++;
      session.dispose();
    };
  }, [slot, linkModel]);
  useEffect(() => {
    const changed = previousSignature.current !== signature;
    previousSignature.current = signature;
    if (changed && editing && canJoin) {
      queue.current?.stage(value);
    }
  }, [signature, slot, editing, canJoin]);
  useEffect(() => {
    if (busy) {
      return;
    }
    if (editing && !previousEditing.current) {
      queue.current?.join(editableStatus);
    } else if (editing || status?.mode !== 'custom') {
      queue.current?.observe(editableStatus);
    }
    previousEditing.current = editing;
  }, [editableStatus, busy, slot, editing]);
  function demo(enabled: boolean) {
    queue.current?.setSuspended(enabled);
    setPreviewOnly(enabled);
  }
  async function start(): Promise<boolean> {
    if (busy) {
      return false;
    }
    const isXsydContext =
      xsydDeviceManager.connected ||
      current.current.keys?.colorIndex !== undefined ||
      current.current.keys?.reverse !== undefined ||
      Array.isArray(current.current.keys?.palette);

    // When the Windows background service is NOT running, WIN 68 HE MAX can still
    // run Custom RGB directly over WebHID in the browser.
    if (!status && isXsydContext) {
      const token = ++action.current;
      setBusy(true);
      setError(null);
      try {
        if (!xsydDeviceManager.connected && (await xsydDeviceManager.hasAuthorizedDevice())) {
          await xsydDeviceManager.connect(false).catch(() => {});
        }
        const profile = {
          ...current.current,
          custom: {
            ...restoreCustomRgb(current.current.custom, current.current),
            enabled: true
          }
        };
        await startXsydCustomRgb(profile);
        if (token !== action.current) {
          return false;
        }
        current.current = profile;
        previousSignature.current = customSignature(profile);
        callbacks.current(profile);
        demo(false);
        return true;
      } catch (reason) {
        if (token === action.current) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
        return false;
      } finally {
        if (token === action.current) {
          setBusy(false);
        }
      }
    }

    if (!status || updateRequired) {
      onSetup();
      return false;
    }
    const token = ++action.current;
    setBusy(true);
    setError(null);
    try {
      await queue.current?.pause();
      const fresh = await refreshRgbService();
      if (token !== action.current) {
        return false;
      }
      if (!fresh) {
        if (isXsydContext) {
          const profile = {
            ...current.current,
            custom: {
              ...restoreCustomRgb(current.current.custom, current.current),
              enabled: true
            }
          };
          await startXsydCustomRgb(profile);
          if (token !== action.current) {
            return false;
          }
          current.current = profile;
          previousSignature.current = customSignature(profile);
          callbacks.current(profile);
          demo(false);
          return true;
        }
        throw Error('Background service is not responding. Run the app and try again.');
      }
      const profile = {
        ...current.current,
        custom: {
          ...restoreCustomRgb(current.current.custom, current.current),
          enabled: true
        }
      };
      if (
        fresh.customRevision === undefined ||
        unsupportedRgbEffects(profile.custom, fresh).length
      ) {
        throw Error('Update the background app to use this preset.');
      }
      if (hero68HallStream.getSnapshot().active || hero68HallStream.getSnapshot().starting) {
        await hero68HallStream.stop();
      }
      if (token !== action.current) {
        return false;
      }
      if (hero68DeviceManager.connected && !hero68DeviceManager.viaService) {
        await hero68DeviceManager.disconnect();
      }
      if (token !== action.current) {
        return false;
      }
      // Always call `rgbService.mode('custom', profile)` when the service is running so
      // `preset.json` persists `savedMode: 'custom'` and `profile` across service restarts!
      const result = await rgbService.mode('custom', profile, target);
      if (token !== action.current) {
        return false;
      }
      if (isXsydContext) {
        await startXsydCustomRgb(profile);
      }
      current.current = profile;
      previousSignature.current = customSignature(profile);
      callbacks.current(profile);
      publishRgbServiceStatus(result);
      queue.current?.observe(result);
      demo(false);
      if (result.connected && !isXsydContext && !xsydDeviceManager.connected) {
        await hero68DeviceManager.connectViaService();
      }
      return token === action.current;
    } catch (reason) {
      if (token === action.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
      return false;
    } finally {
      if (token === action.current) {
        setBusy(false);
      }
    }
  }
  async function onboard() {
    if (busy) {
      return;
    }
    const token = ++action.current;
    setBusy(true);
    setError(null);
    try {
      if (xsydLive || xsydRhythmLive) {
        await stopXsydCustomRgb(current.current);
      }
      if (status) {
        await queue.current?.pause();
        const result = await ((status.apiVersion ?? 0) >= 3
          ? rgbService.mode('onboard')
          : rgbService.stop());
        if (token !== action.current) {
          return;
        }
        publishRgbServiceStatus(result);
      }
      if (token !== action.current) {
        return;
      }
      callbacks.current({
        ...current.current,
        custom: {
          ...restoreCustomRgb(current.current.custom, current.current),
          enabled: false
        }
      });
    } catch (reason) {
      if (token === action.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      if (token === action.current) {
        setBusy(false);
      }
    }
  }
  function restoreDraft() {
    if (!backup || busy) {
      return;
    }
    const profile = mergeRunningCustom(current.current, backup);
    callbacks.current(profile);
    setError(null);
    if (editableStatus?.enabled && editableStatus.mode === 'custom' && !previewOnly) {
      queue.current?.resolve(profile);
    }
  }
  return {
    status,
    checking,
    reconnecting,
    session: state.session,
    applied,
    busy,
    error: error ?? state.error,
    conflict: state.conflict,
    syncing: state.syncing,
    backup,
    restoreDraft,
    updateRequired,
    unsupported,
    start,
    onboard,
    demo
  };
}
