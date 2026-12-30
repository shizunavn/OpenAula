import type {
  HIDConnectionEventLike,
  HIDDeviceLike,
  HIDInputReportEventLike,
  NavigatorHIDLike
} from '../xsyd/commands';
import { decodeSwitchList, identifyWitmod, sample } from './driver';
import { isWitmodCandidate, witmodFilter } from './discovery';
import { decodeHallSample } from './hallStream';
import { WITMOD_USB } from '../../keyboard/registry/models/witmod';
import type { HeroDeviceModelId } from '../../keyboard/registry/types';
import type { RgbZone } from '../hero68/rgb';
import { applyWitmodRgb, hasVerifiedWitmodRgbMode } from './rgbApply';

export type WitmodSample = NonNullable<ReturnType<typeof decodeHallSample>>;
export type WitmodIdentity = NonNullable<ReturnType<typeof identifyWitmod>>;
export type WitmodStatus =
  'idle' | 'connecting' | 'connected' | 'unsupported' | 'error' | 'disconnected';

type Pending = {
  match: (payload: Uint8Array) => boolean;
  resolve: (payload: Uint8Array) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * Commands allowed by the generic request and send methods. RGB configuration
 * has a separate transaction guarded by exact-model hardware evidence.
 */
const ALLOWED_OPS = new Set([0x0d, 0x21]);

const DEFAULT_TIMEOUT_MS = 1500;

export function getWitmodHid(): NavigatorHIDLike | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  return (navigator as Navigator & { hid?: NavigatorHIDLike }).hid;
}

function toPayload(event: HIDInputReportEventLike): Uint8Array {
  const { buffer, byteOffset, byteLength } = event.data;
  return new Uint8Array(buffer, byteOffset, byteLength);
}

/**
 * One WebHID session shared by Live Hall and device writes. RGB configuration
 * holds the queue across the initial read, write and verification.
 */
class WitmodDeviceManager {
  #device: HIDDeviceLike | undefined;
  #identity: WitmodIdentity | undefined;
  #status: WitmodStatus = 'idle';
  #error: string | null = null;
  #pending: Pending | undefined;
  #queue: Promise<unknown> = Promise.resolve();
  #listeners = new Set<() => void>();
  #sampleListeners = new Set<(sample: WitmodSample) => void>();
  #connecting: Promise<boolean> | undefined;

  get status(): WitmodStatus {
    return this.#status;
  }

  get identity(): WitmodIdentity | undefined {
    return this.#identity;
  }

  get error(): string | null {
    return this.#error;
  }

  get connected(): boolean {
    return this.#status === 'connected' && Boolean(this.#device);
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeSamples(listener: (sample: WitmodSample) => void): () => void {
    this.#sampleListeners.add(listener);
    return () => this.#sampleListeners.delete(listener);
  }

  #emit() {
    for (const listener of this.#listeners) {
      listener();
    }
  }

  #setStatus(status: WitmodStatus, error: string | null = null) {
    this.#status = status;
    this.#error = error;
    this.#emit();
  }

  #handleReport = (event: HIDInputReportEventLike) => {
    if (event.reportId !== WITMOD_USB.reportId) {
      return;
    }
    const payload = toPayload(event);
    if (this.#pending?.match(payload)) {
      const pending = this.#pending;
      this.#pending = undefined;
      clearTimeout(pending.timer);
      pending.resolve(payload.slice());
      return;
    }
    const sample = decodeHallSample(WITMOD_USB.reportId, payload);
    if (sample) {
      for (const listener of this.#sampleListeners) {
        listener(sample);
      }
    }
  };

  #handleDisconnect = (event: HIDConnectionEventLike) => {
    if (event.device !== this.#device) {
      return;
    }
    this.#teardown('disconnected');
  };

  #teardown(reason: WitmodStatus, error: string | null = null) {
    const device = this.#device;
    this.#pending?.reject(new Error('WIN 68 HE disconnected'));
    if (this.#pending) {
      clearTimeout(this.#pending.timer);
      this.#pending = undefined;
    }
    this.#device = undefined;
    this.#identity = undefined;
    if (device) {
      device.removeEventListener('inputreport', this.#handleReport);
      void device.close().catch(() => {});
    }
    getWitmodHid()?.removeEventListener?.('disconnect', this.#handleDisconnect);
    this.#setStatus(reason, error);
  }

  async #openDevice(device: HIDDeviceLike): Promise<void> {
    if (device.opened) {
      throw new Error('The WIN 68 HE HID interface is already open in another tab.');
    }
    await device.open();
    this.#device = device;
    device.addEventListener('inputreport', this.#handleReport);
    getWitmodHid()?.addEventListener?.('disconnect', this.#handleDisconnect);
  }

  async connect(requestPermission = true): Promise<boolean> {
    if (this.connected) {
      return true;
    }
    if (this.#connecting) {
      return this.#connecting;
    }
    this.#connecting = this.#connect(requestPermission).finally(() => {
      this.#connecting = undefined;
    });
    return this.#connecting;
  }

  async #connect(requestPermission: boolean): Promise<boolean> {
    const hid = getWitmodHid();
    if (!hid) {
      this.#setStatus('unsupported', 'WebHID is not available in this browser.');
      return false;
    }
    this.#setStatus('connecting');
    try {
      let device = (await hid.getDevices()).find(isWitmodCandidate);
      if (!device && requestPermission) {
        const picked = await hid.requestDevice({ filters: [witmodFilter] });
        device = picked.find(isWitmodCandidate);
      }
      if (!device) {
        this.#setStatus('idle');
        return false;
      }
      await this.#openDevice(device);
      const identity = await this.request(
        sample('identity'),
        payload => payload[0] === 13 && payload[3] === 0,
        2000
      );
      const identified = identifyWitmod(WITMOD_USB, identity);
      if (!identified) {
        this.#teardown(
          'unsupported',
          'This device did not identify as a WIN 68 HE / WIN 68 HE KZ.'
        );
        return false;
      }
      this.#identity = identified;
      this.#setStatus('connected');
      return true;
    } catch (error) {
      this.#teardown('error', error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  /** Serialized request/reply. Rejects on timeout, disconnect, or a blocked command. */
  async request(
    command: Uint8Array,
    match: (payload: Uint8Array) => boolean,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Uint8Array> {
    if (!ALLOWED_OPS.has(command[0] ?? -1)) {
      throw new Error(`Blocked WIN 68 HE command 0x${(command[0] ?? 0).toString(16)}`);
    }
    return this.#enqueue(() => this.#exchange(command, match, timeoutMs));
  }

  /** Serialized fire-and-forget write for commands that have no trustworthy ACK. */
  async send(command: Uint8Array): Promise<void> {
    if (!ALLOWED_OPS.has(command[0] ?? -1)) {
      throw new Error(`Blocked WIN 68 HE command 0x${(command[0] ?? 0).toString(16)}`);
    }
    await this.#enqueue(async () => {
      const device = this.#device;
      if (!device) {
        throw new Error('WIN 68 HE is not connected');
      }
      await device.sendReport(
        WITMOD_USB.reportId,
        new Uint8Array(command) as Uint8Array<ArrayBuffer>
      );
    });
  }

  /** Dedicated read-only operation; keep 0x25 writes outside the generic allowlist. */
  async readSupportedSwitches(model: HeroDeviceModelId): Promise<number[]> {
    const identity = this.#identity;
    const device = this.#device;
    if (!device || !identity || identity.board.id !== model) {
      throw Error('Select the connected WIN68 model.');
    }
    return this.#enqueue(async () => {
      if (this.#identity !== identity || this.#device !== device) throw Error('Keyboard changed.');
      const reply = await this.#exchange(
        sample('switches'),
        p => p[0] === 37 && p[1] === 0,
        DEFAULT_TIMEOUT_MS
      );
      const ids = decodeSwitchList(reply);
      if (!ids.length) throw Error('Firmware did not report any supported switch IDs.');
      return ids;
    });
  }

  async applyRgb(model: HeroDeviceModelId, zone: RgbZone): Promise<'unchanged' | 'verified'> {
    const target = structuredClone(zone);
    if (!hasVerifiedWitmodRgbMode(model, target.mode)) {
      throw new Error('RGB hardware verification is pending for this effect.');
    }
    if (!(await this.connect())) {
      throw new Error('Connect the WIN 68 HE before applying an RGB effect.');
    }
    const device = this.#device;
    const identity = this.#identity;
    if (
      !device ||
      identity?.board.id !== model ||
      !hasVerifiedWitmodRgbMode(model, target.mode, identity.version)
    ) {
      throw new Error('This keyboard or firmware is not verified for the selected RGB effect.');
    }

    const checkSession = () => {
      if (this.#device !== device || this.#identity !== identity) {
        throw new Error('WIN 68 HE disconnected');
      }
    };
    return this.#enqueue(() =>
      applyWitmodRgb(
        {
          request: (payload, match) => {
            checkSession();
            return this.#exchange(payload, match, DEFAULT_TIMEOUT_MS);
          },
          send: async payload => {
            checkSession();
            await device.sendReport(WITMOD_USB.reportId, new Uint8Array(payload));
          }
        },
        target
      )
    );
  }

  #enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(work, work);
    this.#queue = run.catch(() => {});
    return run;
  }

  #exchange(
    command: Uint8Array,
    match: (payload: Uint8Array) => boolean,
    timeoutMs: number
  ): Promise<Uint8Array> {
    const device = this.#device;
    if (!device) {
      return Promise.reject(new Error('WIN 68 HE is not connected'));
    }
    if (this.#pending) {
      return Promise.reject(new Error('A WIN 68 HE request is already in flight'));
    }
    const payload = new Uint8Array(command);
    return new Promise<Uint8Array>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending = undefined;
        reject(new Error('WIN 68 HE did not answer in time'));
      }, timeoutMs);
      this.#pending = { match, resolve, reject, timer };
      // Install the waiter before sending so a fast reply cannot be missed.
      device.sendReport(WITMOD_USB.reportId, payload as Uint8Array<ArrayBuffer>).catch(error => {
        if (this.#pending?.timer === timer) {
          this.#pending = undefined;
          clearTimeout(timer);
        }
        reject(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  async disconnect(): Promise<void> {
    if (this.#device) {
      this.#teardown('idle');
    }
  }
}

export const witmodDeviceManager = new WitmodDeviceManager();
