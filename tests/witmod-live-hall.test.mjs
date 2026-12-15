
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundleWitmod } from './witmod-bundle.mjs';

const [{ runLiveHall }, { offlineBoards }] = await Promise.all([
  bundleWitmod('liveHall'), bundleWitmod('../../keyboard/registry/models/witmod')
]);
const fixtures = JSON.parse(readFileSync(new URL('./fixtures/witmod.json', import.meta.url)));
const mixed = JSON.parse(readFileSync(new URL('./fixtures/witmod-hall-mixed.json', import.meta.url)));
const [board, kz] = offlineBoards;
const normalIdentity = fixtures.identity[0][1].hex;
const ack = Buffer.from([0x21, 0, 0, 0, 1, ...Array(58).fill(0)]).toString('hex');

function transport(identity = normalIdentity, options = {}) {
  const sent = [];
  const device = new EventTarget();
  const emit = (hex, reportId = 1) => {
    const bytes = Buffer.from(hex, 'hex');
    device.dispatchEvent(Object.assign(new Event('inputreport'), {
      reportId, data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    }));
  };
  const disconnect = () => {
    device.opened = false;
    hid.dispatchEvent(Object.assign(new Event('disconnect'), { device }));
  };
  Object.assign(device, {
    ...board.usb,
    opened: false,
    collections: [board.usb],
    async open() { this.opened = true },
    async close() { this.opened = false },
    async sendReport(id, data) {
      assert.equal(this.opened, true);
      assert.equal(id, 1);
      const hex = Buffer.from(data).toString('hex');
      sent.push(hex);
      if (data[0] === 13) {
        emit(identity, 2);
        if (!options.silent) emit(identity);
      } else if (sent.length !== options.silentAt) emit(ack);
      if (options.hangIdentity && data[0] === 13) await new Promise(() => {});
    }
  });
  const hid = new EventTarget();
  hid.requestDevice = async ({ filters }) => {
    assert.deepEqual(filters, [{
      vendorId: board.usb.vendorId, productId: board.usb.productId,
      usagePage: board.usb.usagePage, usage: board.usb.usage
    }]);
    return [device];
  };
  return { hid, device, sent, emit, disconnect };
}

const kzIdentity = fixtures.identity[1][1].hex;

test('HE and KZ use only identity, Hall stop, Hall start and cleanup stop', async () => {
  for (const [workspace, identity] of [[board, normalIdentity], [board, kzIdentity], [kz, kzIdentity]]) {
    const { hid, device, sent, emit } = transport(identity);
    const control = new AbortController();
    const statuses = [];
    const values = [];
    await runLiveHall(hid, workspace, control.signal, input => values.push(input), status => {
      statuses.push(status);
      if (status !== 'active') return;
      emit(mixed[0].queue.slice(4), 2);
      for (const { queue } of mixed) emit(queue.slice(4));
      control.abort();
    });
    assert.deepEqual(statuses, ['active']);
    assert.deepEqual(values.map(({ index, kind, raw }) => [index, kind, raw]), [[46,2,340],[46,1,0]]);
    assert.deepEqual(sent, [fixtures.identity[0][0].hex, ...fixtures.out[6], ...fixtures.out[5], ...fixtures.out[6]]);
    assert.equal(device.opened, false);
  }
});

test('unlisted products, unverified HE firmware and HE in the KZ workspace cannot enter Hall mode', async () => {
  const altered = Buffer.from(normalIdentity, 'hex');
  const version = altered.indexOf('V3.14.30');
  altered.write('V3.14.31', version);
  for (const [workspace, identity] of [[board, altered.toString('hex')], [board, fixtures.identity[2][1].hex], [kz, normalIdentity]]) {
    const { hid, device, sent } = transport(identity);
    const statuses = [];
    await runLiveHall(hid, workspace, new AbortController().signal, assert.fail, s => statuses.push(s));
    assert.deepEqual(statuses, ['unsupported']);
    assert.deepEqual(sent, [fixtures.identity[0][0].hex]);
    assert.equal(device.opened, false);
  }
});

test('KZ must acknowledge the initial stop before any start request', async () => {
  const { hid, device, sent } = transport(kzIdentity, { silentAt: 2 });
  const statuses = [];
  await runLiveHall(hid, board, new AbortController().signal, assert.fail, s => statuses.push(s));
  assert.deepEqual(statuses, ['failed']);
  assert.deepEqual(sent, [fixtures.identity[0][0].hex, ...fixtures.out[6]]);
  assert.equal(device.opened, false);
});

test('a USB disconnect ends the live session without a write to a disconnected interface', async () => {
  const { hid, sent, disconnect } = transport();
  const statuses = [];
  await runLiveHall(hid, board, new AbortController().signal, assert.fail, status => {
    statuses.push(status);
    if (status === 'active') disconnect();
  });
  assert.deepEqual(statuses, ['active', 'disconnected']);
  assert.equal(sent.length, 3);
});

test('an unacknowledged start is stopped and an unanswered transport is closed', async () => {
  const lostStart = transport(normalIdentity, { silentAt: 3 });
  const stalled = transport(normalIdentity, { hangIdentity: true });
  const statuses = [];
  await runLiveHall(lostStart.hid, board, new AbortController().signal, assert.fail, s => statuses.push(s));
  assert.deepEqual(statuses, ['failed']);
  assert.equal(lostStart.sent.at(-1), fixtures.out[6][0]);
  assert.equal(lostStart.device.opened, false);
  await runLiveHall(stalled.hid, board, new AbortController().signal, assert.fail, s => statuses.push(s));
  assert.deepEqual(statuses, ['failed', 'failed']);
  assert.equal(stalled.device.opened, false);
});
