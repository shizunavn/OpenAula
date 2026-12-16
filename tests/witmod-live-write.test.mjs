
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundleWitmod } from './witmod-bundle.mjs';

const [{ writeLiveActuation, triggerForTarget, WitmodLiveWriteError }, registry, witmod] =
  await Promise.all([
    bundleWitmod('liveWrite'),
    bundleWitmod('../../keyboard/registry/index'),
    bundleWitmod('../../keyboard/registry/models/witmod')
  ]);

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/witmod.json', import.meta.url)));
const heBoard = registry.getBoard('win68He');
const kzBoard = registry.getBoard('win68HeKz');
const usb = witmod.WITMOD_USB;
const heIdentity = fixtures.identity[0][1].hex;
const kzIdentity = fixtures.identity[1][1].hex;
const ESCAPE = 22;
const DIGIT_1 = 23;

const target = (overrides = {}) => ({
  keyId: 'Escape',
  actuationMm: 0.8,
  rapidTriggerEnabled: true,
  splitSensitivity: false,
  rapidSensitivityMm: 0.2,
  pressSensitivityMm: 0.2,
  releaseSensitivityMm: 0.3,
  ...overrides
});

/** A per-key trigger reply: [mode, travel, down, up]. */
function triggerReply(values, row, column) {
  const [mode, travel, down, up] = values;
  const p = new Uint8Array(63);
  p[0] = 33;
  p[4] = 12;
  p[5] = 5;
  p[6] = mode;
  p[7] = travel & 0xff;
  p[11] = travel >>> 8;
  p[9] = down & 0xff;
  p[13] = down >>> 8;
  p[10] = up & 0xff;
  p[14] = up >>> 8;
  p[15] = row;
  p[16] = column;
  return p;
}

function writeTargets(p) {
  const indices = [];
  for (let index = 0; index <= 131; index += 1) {
    if (p[6 + (index % 22)] & (1 << Math.floor(index / 22))) {
      indices.push(index);
    }
  }
  return indices;
}

let active = null;

function release() {
  if (!active) return;
  active.hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: active.device }));
  active = null;
}

function setup({ identity = heIdentity, table = new Map(), applyWrites = true, authorized = true } = {}) {
  release();
  const sent = [];
  const writes = [];
  const device = new EventTarget();
  const triggers = new Map(table);
  let hid;
  const emit = bytes => {
    const data = Uint8Array.from(bytes);
    device.dispatchEvent(
      Object.assign(new Event('inputreport'), {
        reportId: 1,
        data: new DataView(data.buffer, data.byteOffset, data.byteLength)
      })
    );
  };
  Object.assign(device, {
    ...usb,
    opened: false,
    collections: [{ usagePage: usb.usagePage, usage: usb.usage }],
    async open() {
      this.opened = true;
    },
    async close() {
      this.opened = false;
    },
    async sendReport(id, data) {
      assert.equal(id, 1);
      assert.equal(this.opened, true);
      sent.push(Buffer.from(data).toString('hex'));
      if (data[0] === 13) {
        emit(Buffer.from(identity, 'hex'));
        return;
      }
      if (data[0] !== 33 || data[4] !== 24) return;
      const row = data[6];
      const column = data[7];
      if (data[5] === 5) {
        emit(triggerReply(triggers.get(row * 22 + column) ?? [0, 150, 20, 20], row, column));
        return;
      }
      // Trigger write: like the firmware, no ACK comes back.
      const travel = data[28] | (data[32] << 8);
      const down = data[30] | (data[34] << 8);
      const up = data[31] | (data[35] << 8);
      const indices = writeTargets(data);
      writes.push({ mode: data[5], travel, down, up, indices });
      if (!applyWrites) return;
      for (const index of indices) {
        triggers.set(index, [data[5], travel, down, up]);
      }
    }
  });
  hid = new EventTarget();
  hid.getDevices = async () => (authorized ? [device] : []);
  hid.requestDevice = async () => (authorized ? [device] : []);
  Object.defineProperty(globalThis.navigator, 'hid', { value: hid, configurable: true });
  active = { hid, device, sent, writes, triggers };
  return active;
}

test('Actuation/RT targets map to trigger mode 0, 12 and 13 with clamped units', () => {
  assert.deepEqual(triggerForTarget(target({ rapidTriggerEnabled: false })), {
    mode: 0,
    travel: 80,
    down: 20,
    up: 20
  });
  assert.deepEqual(triggerForTarget(target()), { mode: 12, travel: 80, down: 20, up: 20 });
  assert.deepEqual(
    triggerForTarget(target({ splitSensitivity: true, releaseSensitivityMm: 0.3 })),
    { mode: 13, travel: 80, down: 20, up: 30 }
  );
  assert.equal(triggerForTarget(target({ actuationMm: 0 })).travel, 8);
  assert.equal(triggerForTarget(target({ actuationMm: 9 })).travel, 340);
  assert.equal(triggerForTarget(target({ actuationMm: 1.234 })).travel, 123);
});

test('a write opens an authorized keyboard, verifies each key and keeps the session', async () => {
  const { device, writes, triggers } = setup({ table: new Map([[ESCAPE, [0, 150, 20, 20]]]) });
  const result = await writeLiveActuation(heBoard, [target()]);
  assert.deepEqual(result, { writtenKeyIds: ['Escape'], unchangedKeys: 0, verifiedKeys: 1 });
  assert.deepEqual(triggers.get(ESCAPE), [12, 80, 20, 20]);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].indices, [ESCAPE]);
  // The session is reused by the next action instead of reopening the interface.
  assert.equal(device.opened, true);
  release();
});

test('a cancelled device picker reports a missing keyboard and sends nothing', async () => {
  const { sent } = setup({ authorized: false });
  const error = await writeLiveActuation(heBoard, [target()]).catch(e => e);
  assert.ok(error instanceof WitmodLiveWriteError);
  assert.equal(error.message, 'Connect the WIN 68 HE before writing to it.');
  assert.equal(error.rolledBack, false);
  assert.deepEqual(sent, []);
  release();
});

test('a repeated write sends nothing once the keyboard already matches', async () => {
  setup({ table: new Map([[ESCAPE, [12, 80, 20, 20]]]) });
  const result = await writeLiveActuation(heBoard, [target()]);
  assert.deepEqual(result, { writtenKeyIds: [], unchangedKeys: 1, verifiedKeys: 0 });
  assert.equal(active.writes.length, 0);
  release();
});

test('a readback mismatch reports an unconfirmed write and restores the backup', async () => {
  const { triggers } = setup({
    table: new Map([
      [ESCAPE, [0, 150, 20, 20]],
      [DIGIT_1, [0, 150, 20, 20]]
    ]),
    applyWrites: false
  });
  const error = await writeLiveActuation(heBoard, [
    target(),
    target({ keyId: 'Digit1' })
  ]).catch(e => e);
  assert.ok(error instanceof WitmodLiveWriteError);
  assert.equal(error.rolledBack, true);
  assert.match(error.message, /did not read back/);
  assert.match(error.message, /previous trigger table was restored/);
  assert.deepEqual(triggers.get(ESCAPE), [0, 150, 20, 20]);
  assert.deepEqual(triggers.get(DIGIT_1), [0, 150, 20, 20]);
  release();
});

test('a partially applied batch is rolled back key by key', async () => {
  const { device, triggers } = setup({
    table: new Map([
      [ESCAPE, [0, 150, 20, 20]],
      [DIGIT_1, [0, 150, 20, 20]]
    ])
  });
  // The keyboard accepts Escape but drops the Digit1 write.
  const send = device.sendReport.bind(device);
  device.sendReport = async (id, data) => {
    if (data[0] === 33 && data[4] === 24 && data[5] !== 5 && writeTargets(data).includes(DIGIT_1)) {
      return;
    }
    return send(id, data);
  };
  const error = await writeLiveActuation(heBoard, [
    target(),
    target({ keyId: 'Digit1' })
  ]).catch(e => e);
  assert.ok(error instanceof WitmodLiveWriteError);
  assert.equal(error.rolledBack, true);
  assert.deepEqual(triggers.get(ESCAPE), [0, 150, 20, 20]);
  assert.deepEqual(triggers.get(DIGIT_1), [0, 150, 20, 20]);
  release();
});

test('KZ, unknown firmware and the wrong model never reach the trigger table', async () => {
  setup({ identity: kzIdentity });
  const kzError = await writeLiveActuation(kzBoard, [target()]).catch(e => e);
  assert.ok(kzError instanceof WitmodLiveWriteError);
  assert.match(kzError.message, /KZ firmware/);
  assert.equal(active.sent.length, 1);
  assert.equal(active.writes.length, 0);
  release();

  const altered = Buffer.from(heIdentity, 'hex');
  altered.write('V3.14.31', altered.indexOf('V3.14.30'));
  setup({ identity: altered.toString('hex') });
  const firmwareError = await writeLiveActuation(heBoard, [target()]).catch(e => e);
  assert.ok(firmwareError instanceof WitmodLiveWriteError);
  assert.match(firmwareError.message, /3\.14\.31/);
  assert.equal(active.sent.length, 1);
  release();

  setup({ identity: kzIdentity });
  const modelError = await writeLiveActuation(heBoard, [target()]).catch(e => e);
  assert.ok(modelError instanceof WitmodLiveWriteError);
  assert.match(modelError.message, /Select that model/);
  assert.equal(active.sent.length, 1);
  release();
});

test('a key that is not on the board is rejected before any write', async () => {
  setup({ table: new Map([[ESCAPE, [0, 150, 20, 20]]]) });
  const error = await writeLiveActuation(heBoard, [target({ keyId: 'NotAKey' })]).catch(e => e);
  assert.ok(error instanceof WitmodLiveWriteError);
  assert.match(error.message, /No keys were selected/);
  assert.equal(active.writes.length, 0);
  release();
});
