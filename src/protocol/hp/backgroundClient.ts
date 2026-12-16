import { useEffect, useSyncExternalStore } from 'react';
import { fetchLocalService } from '../localServiceAccess';
import { RGB_SERVICE_ENDPOINT } from '../rgbService';
import { useRgbServiceState } from '../rgbServiceState';
import type { RgbProfile } from '../hero68/rgb';
import { hpSession } from './session';
import { hpLiveStreams } from './live';
import type { HpHallData } from './streamCodec';

export type HpBackgroundMode = 'hall' | 'custom';
type HpBackgroundStatus = {
  owner: 'service' | null;
  firmwareVersion: string | null;
  mode: HpBackgroundMode | null;
  frames: number;
  hall: HpHallData;
  transition: boolean;
  error: string | null;
};
const idle: HpBackgroundStatus = {
  owner: null,
  firmwareVersion: null,
  mode: null,
  frames: 0,
  hall: {},
  transition: false,
  error: null
};
let snapshot = idle;
let revision = 0;
let pending = false;
const listeners = new Set<() => void>();
const getSnapshot = () => snapshot;
export const getHpBackgroundSnapshot = getSnapshot;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function publish(value: HpBackgroundStatus) {
  snapshot = value;
  listeners.forEach(listener => listener());
}

async function request(path: string, input?: object): Promise<HpBackgroundStatus> {
  const response = await fetchLocalService(
    `${RGB_SERVICE_ENDPOINT}/hp/${path}`,
    input
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input)
        }
      : {},
    5000
  );
  const value = await response.json();
  if (!response.ok)
    throw new Error(
      typeof value?.error === 'string' ? value.error : 'WIN60 SE service request failed'
    );
  return value as HpBackgroundStatus;
}

async function refresh() {
  if (pending) return;
  pending = true;
  const current = revision;
  try {
    const value = await request('status');
    if (current === revision && !snapshot.transition) publish(value);
  } catch {
    if (current === revision && !snapshot.transition) {
      publish({ ...snapshot, hall: {}, error: 'WIN60 SE background service is unavailable' });
    }
  } finally {
    pending = false;
  }
}

async function change(path: 'start' | 'stop', input: object) {
  if (snapshot.transition) return false;
  ++revision;
  publish({ ...snapshot, transition: true, error: null });
  try {
    if (path === 'start') {
      hpLiveStreams.stopRgb();
      await hpLiveStreams.stopHall();
      await hpSession.disconnect();
    }
    publish(await request(path, input));
    return true;
  } catch (failure) {
    publish({
      ...snapshot,
      transition: false,
      error: failure instanceof Error ? failure.message : String(failure)
    });
    return false;
  }
}

export const startHpBackground = (mode: HpBackgroundMode, profile?: RgbProfile) =>
  change('start', { mode, profile });
export const stopHpBackground = () => change('stop', {});

export function useHpBackground(enabled: boolean) {
  const { status } = useRgbServiceState();
  const available = enabled && status?.supportsWin60Se === true;
  const hp = useSyncExternalStore(subscribe, getSnapshot);
  useEffect(() => {
    if (!available) return;
    let stopped = false;
    let interval: ReturnType<typeof setTimeout>;
    async function poll() {
      await refresh();
      if (!stopped) interval = setTimeout(() => void poll(), getSnapshot().owner ? 100 : 1500);
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(interval);
    };
  }, [available]);
  return { available, status: available ? hp : idle };
}
