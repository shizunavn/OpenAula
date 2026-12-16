import { useCallback, useEffect, useRef, useState } from 'react';
import { getBoard } from '../../keyboard/registry';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import { WITMOD_LIMITS } from '../../keyboard/registry/models/witmod';
import type { HallStreamSample, HallStreamState } from '../../protocol/hero68/hallStream';
import { runLiveHall, stopLiveHall, type LiveHallStatus } from '../../protocol/witmod/liveHall';

const STATUS_ERRORS: Partial<Record<LiveHallStatus, string>> = {
  unsupported: 'This keyboard or firmware does not match the Live Hall requirements.',
  failed: 'Could not start Live Hall.',
  disconnected: 'USB disconnected. Reconnect and start Live Hall again.',
  'stop-unconfirmed': 'Hall stop was not confirmed. Replug the keyboard before writing Actuation.'
};

const IDLE_STATE: HallStreamState = {
  active: false,
  starting: false,
  recovering: false,
  source: 'direct-poll',
  error: null,
  sampleCount: 0,
  frameCount: 0,
  telemetryHz: null,
  samples: {},
  keyTelemetryHz: {}
};

/**
 * Live Hall preview for the local WIN 68 HE boards. The pages read the same
 * `HallStreamState` shape as the HERO68 stream, but the samples come straight from the
 * shared witmod WebHID session. `pressed` is inferred from travel because the vendor
 * Hall test report has no switch-state bit.
 */
export function useWitmodHallStream(model: HeroDeviceModelId | null) {
  const [state, setState] = useState<HallStreamState>(IDLE_STATE);
  const board = model ? getBoard(model) : null;
  const running = useRef(false);
  const session = useRef<AbortController | null>(null);
  const pending = useRef<Record<string, HallStreamSample>>({});
  const frame = useRef<number | null>(null);

  const start = useCallback(async () => {
    if (!board || running.current || board.protocol !== 'witmod') {
      return;
    }
    running.current = true;
    const controller = new AbortController();
    session.current = controller;
    pending.current = {};
    setState({ ...IDLE_STATE, active: true, starting: true });
    const keyIds = new Map<number, string>(board.posToKeyId);
    let settle: (started: boolean) => void = () => {};
    const settled = new Promise<boolean>(resolve => {
      settle = resolve;
    });
    void runLiveHall(
      board,
      controller.signal,
      ({ index, raw }) => {
        const keyId = keyIds.get(index);
        if (!keyId) {
          return;
        }
        const distanceMm = Math.min(
          board.performance.defaultMaxTravelMm,
          Math.max(0, raw * WITMOD_LIMITS.unitMm)
        );
        pending.current[keyId] = {
          keyId,
          pos: index,
          distanceMm,
          visualDistanceMm: distanceMm,
          distanceUnits: raw,
          rawAdc: raw,
          pressed: raw > 0,
          releaseInferred: true,
          timestampMs: performance.now()
        };
        if (frame.current === null) {
          frame.current = requestAnimationFrame(() => {
            frame.current = null;
            setState(previous => ({
              ...previous,
              samples: { ...pending.current },
              sampleCount: previous.sampleCount + 1
            }));
          });
        }
      },
      status => {
        settle(status === 'active');
        const error = STATUS_ERRORS[status] ?? null;
        setState(previous => ({
          ...previous,
          active: status === 'active',
          starting: false,
          error: status === 'active' ? null : error
        }));
      }
    ).finally(() => {
      running.current = false;
      session.current = null;
      pending.current = {};
      settle(false);
      setState(previous => ({ ...previous, active: false, starting: false, samples: {} }));
    });
    await settled;
  }, [board]);

  const stop = useCallback(async () => {
    if (!running.current) {
      return;
    }
    session.current?.abort();
    await stopLiveHall();
  }, []);

  useEffect(() => {
    return () => {
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
      }
      if (running.current) {
        session.current?.abort();
        void stopLiveHall();
      }
    };
  }, []);

  return { state, start, stop };
}
