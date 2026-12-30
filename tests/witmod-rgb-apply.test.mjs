import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleWitmod } from './witmod-bundle.mjs';

const [{ applyWitmodRgb }, { witmodDeviceManager }] = await Promise.all([
  bundleWitmod('rgbApply'),
  bundleWitmod('manager')
]);
const catalog = [2, 1, 3, 9, 4, 0, 14, 15, 6, 7, 11, 12, 16, 8];
const verifiedCatalog = { modes: catalog, maxSpeed: 4, maxBrightness: 4 };
const apply = (device, zone, evidence = verifiedCatalog) => applyWitmodRgb(device, zone, evidence);
const wave = {
  mode: 302, rgb: [13, 42, 96], speed: 3, brightness: 2, mix: true,
  witmod: { direction: 5, background: [27, 63, 100] }
};

function mock({ catalogModes = catalog, maxSpeed = 4, mismatch = false, lostReply = false } = {}) {
  const actions = [];
  const light = new Uint8Array(63);
  light.set([7, 0, 0, 0, 12, 1, 4, 1, 255, 255, 255, 0, 0, 0, 0, 0, 1]);
  return {
    actions,
    light,
    async request(payload, match) {
      actions.push(Array.from(payload.slice(0, 2)));
      if (payload[0] === 0x0a) {
        const list = new Uint8Array(63);
        list.set([0x0a, 0, 0, 0, catalogModes.length + 4, ...catalogModes, 0xa5, 0x5a, maxSpeed, 4]);
        assert.equal(match(list), true);
        return list;
      }
      assert.equal(payload[1], 1);
      if (lostReply && actions.length === 4) throw new Error('Disconnected');
      assert.equal(match(light), true);
      return light.slice();
    },
    async send(payload) {
      actions.push(Array.from(payload.slice(0, 17)));
      assert.equal(payload.length, 63);
      if (mismatch) return;
      light.set(payload.subarray(5, 17), 5);
      if (light[5] === 4 || light[5] === 15) light[14] += 6;
    }
  };
}

test('the offline Apply transaction uses the catalog, writes once, and verifies the readback', async () => {
  const device = mock();
  assert.equal(await apply(device, wave), 'verified');
  assert.deepEqual(device.actions, [
    [10, 0], [7, 1], [7, 0, 0, 0, 14, 2, 2, 3, 13, 42, 96, 27, 63, 100, 5, 1, 1], [7, 1]
  ]);
  device.actions.length = 0;
  assert.equal(await apply(device, wave), 'unchanged');
  assert.deepEqual(device.actions, [[10, 0], [7, 1]]);
});

test('Off preserves the active effect and direction codes 6/7 compare with 0/1', async () => {
  for (const id of [4, 15]) {
    const device = mock();
    const zone = { ...wave, mode: 300 + id, witmod: { ...wave.witmod, direction: 1 } };
    assert.equal(await apply(device, zone), 'verified');
    assert.equal(device.light[14], 7);
    const original = device.light.slice();
    assert.equal(await apply(device, { ...zone, mode: 0 }), 'verified');
    assert.equal(device.light[16], 0);
    assert.deepEqual(device.light.slice(5, 16), original.slice(5, 16));
    assert.equal(await apply(device, zone), 'verified');
    assert.deepEqual(device.light, original);
  }
});

test('unsupported modes and impossible brightness are rejected before a write', async () => {
  const modes = [0, 1];
  const device = mock({ catalogModes: modes });
  await assert.rejects(apply(device, wave, { ...verifiedCatalog, modes }), /does not advertise/);
  assert.deepEqual(device.actions, [[10, 0], [7, 1]]);
  const bright = mock();
  await assert.rejects(apply(bright, { ...wave, brightness: 5 }), /does not advertise/);
  assert.deepEqual(bright.actions, [[10, 0], [7, 1]]);
  const custom = mock();
  await assert.rejects(apply(custom, { ...wave, mode: 1 }), /onboard lighting effect/);
  assert.deepEqual(custom.actions, []);
});

test('a changed catalog blocks RGB writes even when the requested mode remains advertised', async () => {
  for (const options of [{ catalogModes: [...catalog, 17] }, { maxSpeed: 5 }]) {
    const device = mock(options);
    await assert.rejects(apply(device, wave), /differs from the tested catalog/);
    assert.deepEqual(device.actions, [[10, 0]]);
  }
});

test('mismatch or lost readback leaves the write unconfirmed and never retries', async () => {
  for (const [options, error] of [
    [{ mismatch: true }, /did not confirm/], [{ lostReply: true }, /Disconnected/]
  ]) {
    const device = mock(options);
    await assert.rejects(apply(device, wave), error);
    assert.equal(device.actions.filter(action => action[0] === 7 && action[1] === 0).length, 1);
  }
});

test('production blocks Apply before opening WebHID for both unverified models', async () => {
  for (const model of ['win68He', 'win68HeKz']) {
    await assert.rejects(witmodDeviceManager.applyRgb(model, wave), /verification is pending/);
    assert.equal(witmodDeviceManager.status, 'idle');
  }
  for (const op of [7, 10]) {
    await assert.rejects(witmodDeviceManager.send(Uint8Array.of(op)), /Blocked WIN 68 HE command/);
  }
});
