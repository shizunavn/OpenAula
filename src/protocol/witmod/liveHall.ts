import type { BoardDescriptor } from '../../keyboard/registry/types';
import { frame } from './frame';
import { sample } from './driver';
import { witmodDeviceManager, type WitmodSample } from './manager';

export type LiveHallStatus =
  'active' | 'unsupported' | 'failed' | 'disconnected' | 'stop-unconfirmed';

type Session = { abort: AbortController; finished: Promise<void> };

let current: Session | null = null;

const isHallAck = (p: Uint8Array) => p.length === 63 && p[0] === 0x21 && p[4] === 1 && p[5] === 0;

/** Hall test start: one bit per matrix position of the selected board. */
function testStartCommand(board: BoardDescriptor): Uint8Array {
  const command = frame(33);
  command[4] = 24;
  command[5] = 2;
  for (const index of Object.values(board.keyIdToPos)) {
    command[6 + (index % 22)] |= 1 << Math.floor(index / 22);
  }
  return command;
}

/**
 * Live Hall test stream. Shares the single WebHID session with the Live write path,
 * so `stopLiveHall` must complete before Actuation/RT is written.
 */
export async function runLiveHall(
  board: BoardDescriptor,
  signal: AbortSignal,
  onSample: (input: WitmodSample) => void,
  onStatus: (status: LiveHallStatus) => void
): Promise<void> {
  if (signal.aborted) return;
  if (current) {
    onStatus('failed');
    return;
  }
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  signal.addEventListener('abort', abort, { once: true });
  let markFinished = () => {};
  const finished = new Promise<void>(resolve => {
    markFinished = resolve;
  });
  current = { abort: cancel, finished };
  const indices = new Set(Object.values(board.keyIdToPos));
  let startAttempted = false;
  let transportLost = false;
  let unsubscribeSamples: (() => void) | undefined;
  let unsubscribeStatus: (() => void) | undefined;
  try {
    if (!(await witmodDeviceManager.connect())) {
      onStatus('unsupported');
      return;
    }
    const identity = witmodDeviceManager.identity;
    // The OEM editor sends the same Hall test commands for both catalog products.
    // HE has firmware evidence for 3.14.30. KZ uses the OEM commands and must ACK them.
    if (
      !identity ||
      identity.board.id !== board.id ||
      (board.id === 'win68He' && !identity.known)
    ) {
      onStatus('unsupported');
      return;
    }

    // A disconnect between the start command and the stop command would otherwise
    // leave this loop streaming a dead interface forever.
    unsubscribeStatus = witmodDeviceManager.subscribe(() => {
      if (witmodDeviceManager.status === 'connected') {
        return;
      }
      transportLost = true;
      onStatus(witmodDeviceManager.status === 'error' ? 'failed' : 'disconnected');
      cancel.abort();
    });

    // Clear a previous session's mask before starting. Both commands are transient.
    await witmodDeviceManager.request(sample('stopTest'), isHallAck);
    cancel.signal.throwIfAborted();
    unsubscribeSamples = witmodDeviceManager.subscribeSamples(input => {
      if (!cancel.signal.aborted && indices.has(input.index)) {
        onSample(input);
      }
    });
    startAttempted = true;
    await witmodDeviceManager.request(testStartCommand(board), isHallAck);
    cancel.signal.throwIfAborted();
    onStatus('active');
    if (!cancel.signal.aborted) {
      await new Promise<void>(resolve =>
        cancel.signal.addEventListener('abort', () => resolve(), { once: true })
      );
    }
  } catch {
    if (!cancel.signal.aborted) onStatus('failed');
  } finally {
    unsubscribeSamples?.();
    unsubscribeStatus?.();
    if (startAttempted && !transportLost && witmodDeviceManager.connected) {
      try {
        await witmodDeviceManager.request(sample('stopTest'), isHallAck);
      } catch {
        onStatus('stop-unconfirmed');
      }
    }
    signal.removeEventListener('abort', abort);
    if (current?.abort === cancel) {
      current = null;
    }
    markFinished();
  }
}

/** Stops the running Live Hall session and waits for its stop command to finish. */
export async function stopLiveHall(): Promise<void> {
  const active = current;
  if (!active) {
    return;
  }
  active.abort.abort();
  await active.finished;
}
