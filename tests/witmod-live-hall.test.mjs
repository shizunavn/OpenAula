
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundleWitmod } from './witmod-bundle.mjs';

const [{ runLiveHall, stopLiveHall }, registry, witmod, {witmodDeviceManager}] = await Promise.all([
  bundleWitmod('liveHall'),
  bundleWitmod('../../keyboard/registry/index'),
  bundleWitmod('../../keyboard/registry/models/witmod'),
  bundleWitmod('manager')
]);
const fixtures = JSON.parse(readFileSync(new URL('./fixtures/witmod.json', import.meta.url)));
const mixed = JSON.parse(readFileSync(new URL('./fixtures/witmod-hall-mixed.json', import.meta.url)));
const board = registry.getBoard('win68He');
const kz = registry.getBoard('win68HeKz');
const usb = witmod.WITMOD_USB;
const identityRequest = fixtures.identity[0][0].hex;
const heIdentity = fixtures.identity[0][1].hex;
const kzIdentity = fixtures.identity[1][1].hex;
const stopCommand = fixtures.out[6][0];
const ack = Buffer.from([0x21, 0, 0, 0, 1, ...Array(58).fill(0)]).toString('hex');
const flush = () => new Promise(resolve => setTimeout(resolve, 20));

let active = null;

/** The manager keeps the session open for the write path, so every case releases it. */
function release() {
  if (!active) return;
  active.hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: active.device }));
  active = null;
}

function setup(identity = heIdentity, options = {}) {
  // One physical keyboard, one session: close anything the previous case left open.
  release();
  const sent = [];
  const device = new EventTarget();
  let hid;
  const emit = hex => {
    const bytes = Buffer.from(hex, 'hex');
    device.dispatchEvent(
      Object.assign(new Event('inputreport'), {
        reportId: 1,
        data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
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
      assert.equal(this.opened, true);
      assert.equal(id, 1);
      const hex = Buffer.from(data).toString('hex');
      sent.push(hex);
      if (data[0] === 13) {
        if (options.failSend) throw new Error('transfer failed');
        emit(identity);
      } else if (data[0] === 37) {
        emit(fixtures.extra[54][0].hex ?? fixtures.extra[54][0]);
      } else if (sent.length !== options.silentAt) {
        emit(ack);
      }
    }
  });
  hid = new EventTarget();
  hid.getDevices = async () => (options.hidden ? [] : [device]);
  hid.requestDevice = async () => {
    throw new Error('Live Hall must not prompt for a new permission');
  };
  Object.defineProperty(globalThis.navigator, 'hid', { value: hid, configurable: true });
  active = { hid, device, sent, emit };
  return active;
}

test('HE and KZ use only identity, Hall stop, Hall start and cleanup stop', async () => {
  for (const [workspace, identity] of [
    [board, heIdentity],
    [kz, kzIdentity]
  ]) {
    const { device, sent, emit } = setup(identity);
    const control = new AbortController();
    const statuses = [];
    const values = [];
    await runLiveHall(
      workspace,
      control.signal,
      input => values.push(input),
      status => {
        statuses.push(status);
        if (status !== 'active') return;
        for (const { queue } of mixed) emit(queue.slice(4));
        control.abort();
      }
    );
    assert.deepEqual(statuses, ['active']);
    assert.deepEqual(
      values.map(({ index, kind, raw }) => [index, kind, raw]),
      [
        [46, 2, 340],
        [46, 1, 0]
      ]
    );
    assert.deepEqual(sent.slice(0, 3), [identityRequest, stopCommand, sent[2]]);
    assert.equal(sent.length, 4);
    assert.equal(sent[3], stopCommand);
    // The start frame must request exactly the Hall positions of this board.
    const start = Uint8Array.from(Buffer.from(sent[2], 'hex'));
    assert.equal(start[0], 0x21);
    assert.equal(start[4], 24);
    assert.equal(start[5], 2);
    for (const index of Object.values(workspace.keyIdToPos)) {
      assert.ok(start[6 + (index % 22)] & (1 << Math.floor(index / 22)), `position ${index}`);
    }
    // The session stays open so a following Actuation write reuses it.
    assert.equal(device.opened, true);
    release();
  }
});

test('unlisted products, unverified HE firmware and a model mismatch cannot enter Hall mode', async () => {
  const altered = Buffer.from(heIdentity, 'hex');
  const version = altered.indexOf('V3.14.30');
  altered.write('V3.14.31', version);
  for (const [workspace, identity] of [
    [board, altered.toString('hex')],
    [board, fixtures.identity[2][1].hex],
    [kz, heIdentity],
    [board, kzIdentity]
  ]) {
    const { sent } = setup(identity);
    const statuses = [];
    await runLiveHall(workspace, new AbortController().signal, assert.fail, s => statuses.push(s));
    assert.deepEqual(statuses, ['unsupported']);
    assert.deepEqual(sent, [identityRequest]);
    release();
  }
});

test('KZ must acknowledge the initial stop before any start request', async () => {
  const { sent } = setup(kzIdentity, { silentAt: 2 });
  const statuses = [];
  await runLiveHall(kz, new AbortController().signal, assert.fail, s => statuses.push(s));
  assert.deepEqual(statuses, ['failed']);
  assert.deepEqual(sent, [identityRequest, stopCommand]);
  release();
});

test('a USB disconnect ends the live session without a write to a disconnected interface', async () => {
  const { hid, device, sent } = setup();
  const statuses = [];
  await runLiveHall(board, new AbortController().signal, assert.fail, status => {
    statuses.push(status);
    if (status === 'active') {
      device.opened = false;
      hid.dispatchEvent(Object.assign(new Event('disconnect'), { device }));
    }
  });
  assert.deepEqual(statuses, ['active', 'disconnected']);
  // identity, stop, start — no cleanup stop once the transport is gone.
  assert.equal(sent.length, 3);
  active = null;
});

test('an unacknowledged start is stopped, and a failed transport reports unsupported', async () => {
  const lostStart = setup(heIdentity, { silentAt: 3 });
  const statuses = [];
  await runLiveHall(board, new AbortController().signal, assert.fail, s => statuses.push(s));
  assert.deepEqual(statuses, ['failed']);
  assert.equal(lostStart.sent.at(-1), stopCommand);
  release();

  setup(heIdentity, { failSend: true });
  await runLiveHall(board, new AbortController().signal, assert.fail, s => statuses.push(s));
  assert.deepEqual(statuses, ['failed', 'unsupported']);
  release();
});

test('stopLiveHall waits for the Hall stop command of the running session', async () => {
  const { sent } = setup();
  const statuses = [];
  const session = runLiveHall(board, new AbortController().signal, () => {}, s => statuses.push(s));
  await flush();
  assert.deepEqual(statuses, ['active']);
  await stopLiveHall();
  await session;
  assert.deepEqual(statuses, ['active']);
  assert.equal(sent.at(-1), stopCommand);
  // A second call has nothing to wait for.
  await stopLiveHall();
  release();
});

test('Switch support query uses only the dedicated read operation and rejects incorrect model', async () => {
  const { sent } = setup()
  try {
    assert.equal(await witmodDeviceManager.connect(false),true)
    await assert.rejects(witmodDeviceManager.readSupportedSwitches('win68HeKz'),/Select the connected/)
    assert.deepEqual(await witmodDeviceManager.readSupportedSwitches('win68He'),[1,2,3,5])
    assert.equal(sent.length,2)
    assert.equal(sent[1], '25'+'00'.repeat(62))
    await assert.rejects(witmodDeviceManager.send(Uint8Array.of(37,2)),/Blocked/)
  } finally { await witmodDeviceManager.disconnect(); release() }
})
