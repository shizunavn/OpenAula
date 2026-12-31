import { decodeXsydProfileReply } from '../../src/protocol/xsyd/commands';
import { decodeXsydFrame } from '../../src/protocol/xsyd/codec';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { GamepadReport } from '../../src/keyboard/gamepad';
import type { HallKeyMetric } from '../../src/protocol/gamepadService';
import { decodeReport } from '../../src/protocol/hero68/codec';
import type { HallRecord, ServiceContext } from '../context';
import type { NativeFrameTotals } from '../frameTelemetry';
import { decodeHero68Input } from '../keyInput';
import type { ForegroundAppInfo } from '../profile/autoProfileSwitcher';
import { profileRequest } from '../profileSelection';
import { nativeRhythmCommand, type RhythmConfiguration } from '../rhythm';

export type NativeGamepadInputPayload = {
  enabled: boolean;
  armed?: boolean;
  stale?: boolean;
  xinputVerified?: boolean;
  report: GamepadReport;
  sequence: number;
};

export type NativeHallSnapshotPayload = {
  publishedMs?: number;
  requests: number;
  timeouts: number;
  records: Omit<HallRecord, 'keyId'>[];
};

export type NativeCustomFramePayload = NativeFrameTotals & {
  submission: number;
  frameMs: number;
  gapMs: number;
  droppedFrames: number;
  reusedFrames: number;
};

export type NativeRhythmFramePayload = NativeFrameTotals & {
  colors: string[];
  frameMs: number;
  gapMs: number;
  droppedFrames: number;
  audioLevel: number;
  audioBands?: [number, number, number, number];
  kick?: number;
  audioState: string;
  audioError: string;
  audioEndpoint: string;
  sampleRate: number;
  audioToWriteMs: number;
  captureToWriteMs: number;
  audioTimestampInvalid: boolean;
  renderMs: number;
  encodeMs: number;
  writeMs: number;
};

export type NativeBridgeHandlers = {
  onGamepadInput: (payload: NativeGamepadInputPayload) => void;
  onHallSnapshot: (payload: NativeHallSnapshotPayload) => void;
  onPowerOrHallRecovery: () => void;
  onHallErrorRecovery: () => void;
  onGamepadStatusChanged: () => void;
  onCustomTick: () => void;
  onRgbHotkey: (mode: 'custom' | 'rhythm') => void;
  onCustomFrame: (payload: NativeCustomFramePayload) => void;
  onRhythmFrame: (payload: NativeRhythmFramePayload) => void;
  onRgbKey: (keyId: string, pressed: boolean) => void;
  onGamepadToggleInput: (keyId: string, pressed: boolean) => void;
  publishFrame: (value: unknown) => void;
  publishGamepad: () => void;
  onFatalExit: (exitCode: number) => void;
};

export class NativeBridge {
  // Downloaded cores live in the state folder; the supervisor retains the
  // installed app folder as cwd, where its compatible native helper resides.
  private readonly process: ReturnType<typeof spawn>;
  // stdio is declared as 'pipe' above, so these streams exist at runtime.
  private readonly stdout: NodeJS.ReadableStream;
  private readonly stdin: NodeJS.WritableStream;
  private readonly stderr: NodeJS.ReadableStream;
  private readonly ctx: ServiceContext;
  private readonly binaryDir: string;
  private readonly handlers: NativeBridgeHandlers;

  private pending: {
    resolve: (v: string) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  private gone = false;

  constructor(
    ctx: ServiceContext,
    binaryDir: string,
    handlers: NativeBridgeHandlers,
  ) {
    this.ctx = ctx;
    this.binaryDir = binaryDir;
    this.handlers = handlers;
    this.process = spawn(
      existsSync(path.join(binaryDir, 'hid-bridge.exe'))
        ? path.join(binaryDir, 'hid-bridge.exe')
        : path.join(process.cwd(), 'hid-bridge.exe'),
      [],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    this.stdout = this.process.stdout!;
    this.stdin = this.process.stdin!;
    this.stderr = this.process.stderr!;
    createInterface({
      input: this.stdout,
    }).on('line', line => {
      if (line.startsWith('gamepad-input:')) {
        try {
          this.handlers.onGamepadInput(JSON.parse(line.slice(14)) as NativeGamepadInputPayload);
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line.startsWith('hall-snapshot:')) {
        try {
          this.handlers.onHallSnapshot(JSON.parse(line.slice(14)) as NativeHallSnapshotPayload);
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line.startsWith('hall-stats:')) {
        try {
          const v = JSON.parse(line.slice(11));
          this.ctx.hallMetrics = {
            ...v,
            keys: v.keys.map((k: HallKeyMetric) => ({
              ...k,
              keyId: this.ctx.keyByPosition.get(k.pos) ?? '',
            })),
          };
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line.startsWith('bridge-stats:')) {
        try {
          this.ctx.bridgeIpc = JSON.parse(line.slice(13));
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line === 'power:suspend' || line === 'power:resume') {
        this.handlers.onPowerOrHallRecovery();
        return;
      }
      if (line.startsWith('hall-error:')) {
        this.ctx.hallSamples.clear();
        this.ctx.hallReceivedAt.clear();
        this.ctx.lastError = line.slice(11);
        this.ctx.timeouts++;
        this.handlers.onHallErrorRecovery();
        return;
      }
      if (line.startsWith('gamepad-status:')) {
        try {
          const enabled = this.ctx.gamepadState.enabled;
          this.ctx.gamepadState = JSON.parse(line.slice(15));
          if (enabled !== this.ctx.gamepadState.enabled) {
            this.handlers.onGamepadStatusChanged();
          }
          this.handlers.publishGamepad();
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line === 'custom-tick:') {
        this.handlers.onCustomTick();
        return;
      }
      if (line.startsWith('custom-frame:')) {
        try {
          this.handlers.onCustomFrame(JSON.parse(line.slice(13)) as NativeCustomFramePayload);
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line.startsWith('custom-error:')) {
        if (this.ctx.mode === 'custom') {
          this.ctx.connected = false;
          this.ctx.lastError = line.slice(13);
          this.ctx.timeouts++;
          this.handlers.publishFrame({
            enabled: true,
            connected: false,
            sessionId: this.ctx.sessionId,
          });
        }
        return;
      }
      if (line.startsWith('rhythm-frame:')) {
        try {
          this.handlers.onRhythmFrame(JSON.parse(line.slice(13)) as NativeRhythmFramePayload);
        } catch {
          // Ignore truncated JSON telemetry line if pipe closes mid-write.
        }
        return;
      }
      if (line.startsWith('rhythm-error:')) {
        if (this.ctx.mode === 'rhythm') {
          this.ctx.connected = false;
          this.ctx.lastError = line.slice(13);
          this.ctx.timeouts++;
          this.handlers.publishFrame({
            enabled: true,
            connected: false,
            sessionId: this.ctx.sessionId,
          });
        }
        return;
      }
      if (line === 'rgb-hotkey!' || line === 'rhythm-hotkey!') {
        this.handlers.onRgbHotkey(line === 'rgb-hotkey!' ? 'custom' : 'rhythm');
        return;
      }
      if (line === 'raw:ready' || line === 'raw:unavailable') {
        this.ctx.rawInputReady = line === 'raw:ready';
        return;
      }
      if (line.startsWith('key:')) {
        const input = decodeHero68Input(line);
        if (input) {
          this.handlers.onRgbKey(input.id, input.pressed);
          this.handlers.onGamepadToggleInput(input.id, input.pressed);
        }
        return;
      }
      const p = this.pending;
      if (p) {
        this.pending = null;
        clearTimeout(p.timer);
        p.resolve(line);
      }
    });

    this.stderr.on('data', data => this.ctx.log(`bridge: ${data}`));
    this.process.on('error', e => this.fail(e));
    this.process.on('exit', () => this.fail(Error('Native HID bridge exited')));
  }

  private fail(e: Error) {
    if (this.gone) {
      return;
    }
    this.gone = true;
    this.ctx.gamepadState = {
      ...this.ctx.gamepadState,
      enabled: false,
      armed: false,
      stale: true,
      error: e.message,
      report: {
        buttons: 0,
        lx: 0,
        ly: 0,
        rx: 0,
        ry: 0,
        lt: 0,
        rt: 0,
      },
    };
    this.ctx.hallSamples.clear();
    this.ctx.hallReceivedAt.clear();
    this.handlers.publishGamepad();
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(e);
      this.pending = null;
    }
    if (!this.ctx.closing) {
      setImmediate(() => this.handlers.onFatalExit(1));
    }
  }

  async line(value: string) {
    if (this.gone) {
      throw Error('Native HID bridge unavailable; restart service');
    }
    if (this.pending) {
      throw Error('Concurrent HID operation');
    }
    return new Promise<string>((resolve, reject) => {
      // A cold Xbox device can need Windows driver enumeration beyond ViGEm's
      // one-second ready wait. Ordinary HID commands retain their short watchdog.
      const timeout = value === 'gamepad-start' || value === 'gamepad-start-paused' ? 15000 : 2000;
      const timer = setTimeout(() => {
        this.fail(Error('Native HID bridge stalled'));
        this.process.kill();
      }, timeout);
      this.pending = {
        resolve,
        reject,
        timer,
      };
      this.stdin.write(value + '\n', e => {
        if (e) {
          this.fail(e);
        }
      });
    });
  }

  // The native bridge streams the authoritative gamepad state; the mirror in
  // `ctx.gamepadState` lags behind it because a start stays paused until Hall
  // sampling is armed.
  gamepadEnabled() {
    return this.ctx.gamepadState.enabled;
  }

  async readXsydSlot() {
    const reply = await this.line('xsyd-profile-read');
    if (!/^[0-9a-f]{128}$/.test(reply)) throw Error('Could not read WIN 68 HE MAX profile.');
    return decodeXsydProfileReply(decodeXsydFrame(Buffer.from(reply, 'hex')));
  }

  async request(packet: Uint8Array, sendOnly = false) {
    return profileRequest(packet, nextPacket => this.requestOnce(nextPacket, sendOnly));
  }

  private async requestOnce(packet: Uint8Array, sendOnly = false) {
    const result = await this.line((sendOnly ? 'send:' : '') + Buffer.from(packet).toString('hex'));
    if (result.startsWith('error:')) {
      throw Error(result.slice(6));
    }
    if (!/^[0-9a-f]{128}$/.test(result)) {
      throw Error('Invalid bridge response');
    }
    const reply = decodeReport(Uint8Array.from(Buffer.from(result, 'hex')));
    if (!reply.checksumValid || reply.command !== packet[1] || reply.zone !== packet[2]) {
      throw Error('Unexpected HID response');
    }
    this.ctx.packets++;
    return reply;
  }

  async configureRgbHotkey(binding: string | null, mode: 'custom' | 'rhythm' = 'custom') {
    const prefix = mode === 'rhythm' ? 'rhythm-hotkey:' : 'rgb-hotkey:';
    const reply = await this.line(prefix + (binding ?? ''));
    if (reply !== 'rgb-hotkey-ready') {
      throw Error(reply.startsWith('error:') ? reply.slice(6) : 'Could not configure the RGB hotkey.');
    }
  }

  async startCustom() {
    const result = await this.line('custom-start');
    if (result !== 'custom-ready') {
      throw Error('Native custom scheduler did not start');
    }
    this.ctx.customDelivery.reset();
  }

  async stopCustom() {
    const result = await this.line('custom-stop');
    if (result !== 'custom-stopped') {
      throw Error('Native custom scheduler did not stop');
    }
  }

  async queueFrame(id: number, values: Uint8Array[]) {
    const result = await this.line(
      'frame:' + id + ':' + values.map(p => Buffer.from(p).toString('hex')).join(','),
    );
    if (result !== 'frame-queued') {
      throw Error(result.startsWith('error:') ? result.slice(6) : 'Invalid frame queue acknowledgement');
    }
  }

  async batch(values: Uint8Array[]) {
    const result = await this.line('batch:' + values.map(p => Buffer.from(p).toString('hex')).join(','));
    if (result !== 'batch-written') {
      throw Error(result.startsWith('error:') ? result.slice(6) : 'Invalid RGB batch acknowledgement');
    }
    this.ctx.packets += values.length;
  }

  async syncModel() {
    if (this.ctx.deviceModel) {
      try {
        await this.line('device-model:' + this.ctx.deviceModel);
      } catch {
        /* older native bridge: Rhythm stays 68-key */
      }
    }
  }

  async configureRhythm(value: RhythmConfiguration) {
    await this.syncModel();
    const result = await this.line(nativeRhythmCommand(value));
    if (result !== 'rhythm-ready') {
      throw Error(result.startsWith('error:') ? result.slice(6) : 'Native rhythm did not start');
    }
    if (this.ctx.mode !== 'rhythm') {
      this.ctx.rhythmDelivery.reset();
    }
  }

  async stopRhythm() {
    const result = await this.line('rhythm-stop');
    if (result !== 'rhythm-stopped') {
      throw Error('Native rhythm did not stop');
    }
  }

  async audioDevices() {
    const result = await this.line('audio-devices');
    if (!result.startsWith('audio-devices:')) {
      throw Error('Audio enumeration failed');
    }
    return JSON.parse(result.slice(14));
  }

  async foregroundApp(): Promise<ForegroundAppInfo | null> {
    const result = await this.line('foreground-app');
    if (!result.startsWith('foreground-app:')) {
      return null;
    }
    return JSON.parse(result.slice(15)) as ForegroundAppInfo;
  }

  async openWindows(): Promise<ForegroundAppInfo[]> {
    const result = await this.line('list-windows');
    if (!result.startsWith('open-windows:')) {
      return [];
    }
    return JSON.parse(result.slice(13)) as ForegroundAppInfo[];
  }

  async close() {
    await this.line('close');
  }

  async wait(ms: number) {
    await this.line(`wait:${Math.max(0, Math.min(25, ms))}`);
  }

  end() {
    this.stdin.end();
  }
}
