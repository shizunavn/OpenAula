import type {
  HIDConnectionEventLike,
  HIDDeviceLike,
  HIDInputReportEventLike,
  NavigatorHIDLike
} from '../xsyd/commands';
import type { OfflineBoard } from '../../keyboard/registry/models/witmod';
import { identifyWitmod, hallRequests, sample } from './driver';
import { isWitmodCandidate, witmodFilter } from './discovery';
import { decodeHallSample } from './hallStream';

type Sample = NonNullable<ReturnType<typeof decodeHallSample>>;
type HallStatus = 'active' | 'unsupported' | 'failed' | 'disconnected' | 'stop-unconfirmed';
let sessionRunning = false;

export function getHallHid() {
  return (navigator as Navigator & { hid?: NavigatorHIDLike }).hid;
}

const isHallAck = (p: Uint8Array) => p.length === 63 && p[0] === 0x21 && p[4] === 1 && p[5] === 0;

export async function runLiveHall(
  hid: NavigatorHIDLike,
  board: OfflineBoard,
  signal: AbortSignal,
  onSample: (input: Sample) => void,
  onStatus: (status: HallStatus) => void
) {
  if (signal.aborted) return;
  if (sessionRunning) {
    onStatus('failed');
    return;
  }
  sessionRunning = true;
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  signal.addEventListener('abort', abort, { once: true });
  const indices = new Set(board.keys.map(key => key.index));
  const { reportId } = board.usb;
  let device: HIDDeviceLike | undefined;
  let opened = false;
  let startAttempted = false;
  let disconnected = false;
  let acceptingSamples = false;
  let receive: ((p: Uint8Array) => void) | undefined;
  const handleReport = (event: HIDInputReportEventLike) => {
    if (event.reportId !== reportId) return;
    const { buffer, byteOffset, byteLength } = event.data;
    const p = new Uint8Array(buffer, byteOffset, byteLength);
    receive?.(p);
    if (!acceptingSamples || cancel.signal.aborted) return;
    const input = decodeHallSample(reportId, p);
    if (input && indices.has(input.index)) onSample(input);
  };
  const handleDisconnect = (event: HIDConnectionEventLike) => {
    if (event.device !== device) return;
    disconnected = true;
    abort();
    onStatus('disconnected');
  };
  async function exchange(
    target: HIDDeviceLike,
    command: Uint8Array<ArrayBuffer>,
    match: (p: Uint8Array) => boolean,
    activeSignal?: AbortSignal
  ) {
    activeSignal?.throwIfAborted();
    const reply = new Promise<Uint8Array>(resolve => {
      receive = p => {
        if (match(p)) resolve(p.slice());
      };
    });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let stopWaiting: (() => void) | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Hall reply timed out')), 1500);
      stopWaiting = () => reject(activeSignal?.reason);
      activeSignal?.addEventListener('abort', stopWaiting, { once: true });
    });
    try {
      // Install the listener before sending so a fast response is captured.
      const [payload] = await Promise.race([
        Promise.all([
          reply,
          Promise.resolve().then(() => {
            activeSignal?.throwIfAborted();
            return target.sendReport(reportId, command);
          })
        ]),
        deadline
      ]);
      return payload;
    } finally {
      clearTimeout(timeout);
      if (stopWaiting) activeSignal?.removeEventListener('abort', stopWaiting);
      receive = undefined;
    }
  }

  try {
    const picked = await hid.requestDevice({ filters: [witmodFilter] });
    if (cancel.signal.aborted || !picked.length) return;
    device = picked.length === 1 && isWitmodCandidate(picked[0]) ? picked[0] : undefined;
    if (!device || device.opened) {
      onStatus('failed');
      return;
    }
    hid.addEventListener?.('disconnect', handleDisconnect);
    await device.open();
    opened = true;
    device.addEventListener('inputreport', handleReport);
    const identity = await exchange(
      device,
      sample('identity'),
      p => p[0] === 13 && p[3] === 0,
      cancel.signal
    );
    const identified = identifyWitmod(board.usb, identity);
    // The OEM editor sends the same Hall test commands for both catalog products.
    // HE has firmware evidence for 3.14.30. KZ uses the OEM commands and must ACK them.
    if (
      !identified ||
      (board.id === 'win68HeKz' && identified.board.id !== board.id) ||
      (identified.board.id === 'win68He' && !identified.known)
    ) {
      onStatus('unsupported');
      return;
    }

    // Clear a previous session's mask before starting. Both commands are transient.
    await exchange(device, sample('stopTest'), isHallAck, cancel.signal);
    cancel.signal.throwIfAborted();
    startAttempted = acceptingSamples = true;
    await exchange(device, hallRequests(identified.board, 'test')[0], isHallAck, cancel.signal);
    cancel.signal.throwIfAborted();
    onStatus('active');
    if (!cancel.signal.aborted)
      await new Promise<void>(resolve =>
        cancel.signal.addEventListener('abort', () => resolve(), { once: true })
      );
  } catch {
    if (!cancel.signal.aborted) onStatus('failed');
  } finally {
    acceptingSamples = false;
    if (opened && device) {
      if (startAttempted && !disconnected) {
        try {
          await exchange(device, sample('stopTest'), isHallAck);
        } catch {
          onStatus('stop-unconfirmed');
        }
      }
      device.removeEventListener('inputreport', handleReport);
      await device.close().catch(() => {});
    }
    hid.removeEventListener?.('disconnect', handleDisconnect);
    signal.removeEventListener('abort', abort);
    sessionRunning = false;
  }
}
