import {
  getHid,
  type HIDConnectionEventLike,
  type HIDDeviceLike,
  type HIDInputReportEventLike,
  type NavigatorHIDLike
} from '../xsyd/commands';
import type { Hero68DeviceSnapshot } from '../hero68/webhid';
import {
  decodeHpIdentity,
  HP_PRODUCT_ID,
  HP_REPORT_ID,
  HP_REPORT_SIZE,
  HP_USAGE,
  HP_USAGE_PAGE,
  HP_VENDOR_ID,
  hpReplyMatches,
  hpSync,
  type HpIdentity
} from './codec';

const filter = {
  vendorId: HP_VENDOR_ID,
  productId: HP_PRODUCT_ID,
  usagePage: HP_USAGE_PAGE,
  usage: HP_USAGE
};

export function isHpControlDevice(device: HIDDeviceLike): boolean {
  return (
    device.vendorId === filter.vendorId &&
    device.productId === filter.productId &&
    !!device.collections?.some(
      collection =>
        collection.usagePage === filter.usagePage &&
        collection.usage === filter.usage &&
        collection.inputReports?.some(report => report.reportId === HP_REPORT_ID) &&
        collection.outputReports?.some(report => report.reportId === HP_REPORT_ID)
    )
  );
}

export type HpExchange = (packet: Uint8Array, echoEnd?: number) => Promise<Uint8Array>;
export type HpSnapshot = Hero68DeviceSnapshot & { identity: HpIdentity | null };

export class HpSession {
  #device?: HIDDeviceLike;
  #hid?: NavigatorHIDLike;
  #snapshot: HpSnapshot = { state: 'disconnected', deviceName: '', error: null, identity: null };
  #listeners = new Set<() => void>();
  #queue: Promise<unknown> = Promise.resolve();
  #opening?: Promise<boolean>;
  #closing?: Promise<void>;
  #generation = 0;
  #request?: {
    accept(report: Uint8Array): void;
    reject(error: Error): void;
  };

  constructor(
    private readonly lookupHid = getHid,
    private readonly timeoutMs = 500
  ) {}

  get connected() {
    return !!(this.#device?.opened && this.#snapshot.identity);
  }

  getSnapshot = () => this.#snapshot;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  #update(next: Partial<HpSnapshot>) {
    this.#snapshot = { ...this.#snapshot, ...next };
    for (const listener of this.#listeners) listener();
  }

  async hasAuthorizedDevice() {
    return (await this.lookupHid()?.getDevices())?.some(isHpControlDevice) ?? false;
  }

  connect(requestPermission = true): Promise<boolean> {
    if (this.connected) return Promise.resolve(true);
    if (!this.#opening) {
      const generation = ++this.#generation;
      this.#opening = this.#connect(requestPermission, generation).finally(() => {
        this.#opening = undefined;
      });
    }
    return this.#opening;
  }

  async #connect(requestPermission: boolean, generation: number) {
    const hid = this.lookupHid();
    if (!hid) {
      this.#update({ state: 'unsupported' });
      return false;
    }
    this.#update({ state: 'connecting', error: null });
    try {
      const candidates = requestPermission
        ? await hid.requestDevice({ filters: [filter] })
        : await hid.getDevices();
      const device = candidates.find(isHpControlDevice);
      await this.#closing;
      if (generation !== this.#generation) return false;
      if (!device) {
        this.#update({ state: 'disconnected' });
        return false;
      }
      this.#device = device;
      this.#hid = hid;
      hid.addEventListener?.('disconnect', this.#onDisconnect);
      if (!device.opened) await device.open();
      if (generation !== this.#generation) {
        if (device.opened) await device.close();
        return false;
      }
      device.addEventListener('inputreport', this.#onInput);
      const identity = decodeHpIdentity(await this.#exchange(hpSync(), 3, generation));
      if (generation !== this.#generation) return false;
      this.#update({
        state: 'connected',
        deviceName: device.productName || 'AULA WIN 60 SE',
        identity
      });
      return true;
    } catch (error) {
      if (generation === this.#generation) await this.#close(error);
      return false;
    }
  }

  disconnect() {
    return this.#close();
  }

  #close(error?: unknown): Promise<void> {
    ++this.#generation;
    this.#request?.reject(new Error('WIN60 SE connection ended'));
    const device = this.#device;
    this.#device = undefined;
    this.#hid?.removeEventListener?.('disconnect', this.#onDisconnect);
    this.#hid = undefined;
    device?.removeEventListener('inputreport', this.#onInput);
    if (device?.opened) this.#closing = device.close().catch(() => {});
    this.#update({
      state: error ? 'error' : 'disconnected',
      identity: null,
      deviceName: '',
      error: error instanceof Error ? error.message : error ? String(error) : null
    });
    return this.#closing ?? Promise.resolve();
  }

  #onDisconnect = ({ device }: HIDConnectionEventLike) => {
    if (device === this.#device) void this.disconnect();
  };

  #onInput = ({ device, reportId, data }: HIDInputReportEventLike) => {
    if (
      reportId === HP_REPORT_ID &&
      data.byteLength === HP_REPORT_SIZE &&
      (!device || device === this.#device)
    ) {
      this.#request?.accept(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
  };

  run<T>(work: (exchange: HpExchange, identity: HpIdentity) => Promise<T>): Promise<T> {
    const generation = this.#generation;
    const next = this.#queue.then(async () => {
      const identity = this.#snapshot.identity;
      if (!identity || generation !== this.#generation) {
        throw new Error('WIN60 SE is disconnected');
      }
      let open = true;
      try {
        const result = await work((packet, echoEnd = 3) => {
          if (!open) return Promise.reject(new Error('WIN60 SE transaction ended'));
          return this.#exchange(packet, echoEnd, generation);
        }, identity);
        if (generation !== this.#generation) throw new Error('WIN60 SE connection changed');
        return result;
      } finally {
        open = false;
      }
    });
    this.#queue = next.catch(() => {});
    return next;
  }

  async #exchange(packet: Uint8Array, echoEnd: number, generation: number): Promise<Uint8Array> {
    const device = this.#device;
    if (generation !== this.#generation || !device?.opened || this.#request) {
      throw new Error('WIN60 SE session unavailable');
    }
    try {
      return await new Promise<Uint8Array>((resolve, reject) => {
        let settled = false;
        const finish = () => {
          if (settled) return false;
          settled = true;
          clearTimeout(timeout);
          this.#request = undefined;
          return true;
        };
        const fail = (error: Error) => {
          if (finish()) reject(error);
        };
        const timeout = setTimeout(
          () => fail(new Error('WIN60 SE report timed out')),
          this.timeoutMs
        );
        this.#request = {
          accept: reply => {
            if (hpReplyMatches(packet, reply, echoEnd) && finish()) {
              resolve(reply.slice());
            }
          },
          reject: fail
        };
        void device.sendReport(HP_REPORT_ID, Uint8Array.from(packet).buffer).catch(error => {
          if (generation === this.#generation) fail(error);
        });
      });
    } catch (error) {
      if (generation === this.#generation) await this.#close(error);
      throw error;
    }
  }
}

export const hpSession = new HpSession();
