
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleWitmod } from './witmod-bundle.mjs';

const [local, registry, witmod, rgb] = await Promise.all([
  bundleWitmod('localDriver'),
  bundleWitmod('../../keyboard/registry/index'),
  bundleWitmod('../../keyboard/registry/models/witmod'),
  bundleWitmod('../hero68/rgb')
]);

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    clear: () => store.clear()
  }
});

const heBoard = registry.getBoard('win68He');
const kzBoard = registry.getBoard('win68HeKz');
const HE_PRODUCT = 'SI2828HEARGB';
const KZ_PRODUCT = 'SI2828KZHEARGB';

test('animated RGB parameters save per model and slot without replacing painted colors', async () => {
  const slot = 0;
  const model = 'win68HeKz';
  const otherSlot = await local.witmodLocalDriver.readRgbProfile(1, undefined, model);
  const otherModel = await local.witmodLocalDriver.readRgbProfile(slot, undefined, 'win68He');
  const custom = local.emptySlotProfile(slot, model).rgb;
  const set = { slot, model };
  custom.colors.Escape = [10, 20, 30];
  await local.witmodLocalDriver.saveRgb(custom, set);
  const keys = {
    ...custom.keys,
    mode: 302,
    brightness: 3,
    speed: 4,
    mix: true,
    rgb: [12, 34, 56],
    witmod: { background: [78, 90, 12], direction: 5 }
  };
  const initial = { ...custom, keys };
  await local.witmodLocalDriver.saveRgb(initial, set);
  const { baseline } = await local.witmodLocalDriver.readRgbProfile(slot, undefined, model);
  assert.deepEqual(baseline.keys, keys);
  const draft = structuredClone(baseline);
  draft.keys.witmod.direction = 4;
  assert.equal(rgb.rgbChanges(draft, baseline, kzBoard.keyIds, model).keys, true);
  draft.keys.witmod.direction = baseline.keys.witmod.direction;
  draft.keys.rgb = [21, 43, 65];
  assert.equal(rgb.rgbChanges(draft, baseline, kzBoard.keyIds, model).keys, true);
  const restoredCustom = await local.witmodLocalDriver.saveRgb({
    ...baseline, keys: { ...baseline.keys, mode: 1 }
  }, set);
  assert.deepEqual(restoredCustom.colors.Escape, [10, 20, 30]);
  assert.deepEqual(await local.witmodLocalDriver.readRgbProfile(1, undefined, model), otherSlot);
  assert.deepEqual(await local.witmodLocalDriver.readRgbProfile(slot, undefined, 'win68He'), otherModel);
});

const snapshotKey = (keyId, overrides = {}) => ({
  keyId,
  actuationMm: 1.5,
  rapidTriggerEnabled: false,
  splitSensitivity: false,
  rapidSensitivityMm: 0.2,
  pressSensitivityMm: 0.2,
  releaseSensitivityMm: 0.3,
  deadzoneEnabled: true,
  topDeadzoneMm: 0,
  bottomDeadzoneMm: 0,
  switchProfile: 'switch-1',
  ...overrides
});

test('local profiles are stored per product and slot, never on a HID session', async () => {
  assert.equal(local.witmodStorageKey(0, 'win68He'), `OpenAula.witmod.v1.${HE_PRODUCT}.0`);
  assert.equal(local.witmodStorageKey(3, 'win68HeKz'), `OpenAula.witmod.v1.${KZ_PRODUCT}.3`);
  assert.notEqual(local.witmodStorageKey(1, 'win68He'), local.witmodStorageKey(1, 'win68HeKz'));
  assert.throws(() => local.witmodStorageKey(4, 'win68He'), RangeError);
  assert.throws(() => local.witmodStorageKey(-1, 'win68He'), RangeError);

  assert.equal(local.witmodLocalDriver.connected, false);
  assert.equal(await local.witmodLocalDriver.connect(), false);
  assert.equal(await local.witmodLocalDriver.hasAuthorizedDevice(), false);
  await assert.rejects(async () => local.witmodLocalDriver.transport.sendHex('00'));
  assert.equal(local.witmodLocalDriver.getSnapshot().state, 'disconnected');
});

test('an empty slot hydrates the board defaults for every key', async () => {
  const hydrated = await local.witmodLocalDriver.hydrate(0, undefined, 'win68He');
  assert.equal(hydrated.size, heBoard.keyIds.length);
  const escape = hydrated.get('Escape');
  assert.equal(escape.actuationMm, 1.5);
  assert.equal(escape.rapidTriggerEnabled, false);
  assert.equal(escape.switchProfile, heBoard.switches.defaultSwitchId);
  assert.equal(escape.deadzoneEnabled, true);
});

test('saving clamps out-of-range distances instead of trusting the caller', async () => {
  const saved = await local.witmodLocalDriver.savePerformanceAndVerify({
    profileSlot: 1,
    model: 'win68He',
    keys: [
      snapshotKey('Escape', {
        actuationMm: 0.001,
        rapidSensitivityMm: 99,
        releaseSensitivityMm: -3,
        topDeadzoneMm: 4,
        switchProfile: 'switch-5'
      }),
      snapshotKey('Digit1', { actuationMm: 2 })
    ],
    tachyon: false
  });
  assert.equal(saved.get('Escape').actuationMm, heBoard.performance.minActuationMm);
  assert.equal(saved.get('Escape').rapidSensitivityMm, heBoard.performance.defaultMaxTravelMm);
  assert.equal(saved.get('Escape').releaseSensitivityMm, heBoard.performance.minRapidTriggerMm);
  assert.equal(saved.get('Escape').topDeadzoneMm, 1);
  assert.equal(saved.get('Escape').switchProfile, 'switch-5');
  assert.equal(saved.get('Digit1').actuationMm, 2);

  const reread = await local.witmodLocalDriver.hydrate(1, ['Escape'], 'win68He');
  assert.equal(reread.get('Escape').actuationMm, heBoard.performance.minActuationMm);
  assert.equal(reread.get('Escape').switchProfile, 'switch-5');

  // The untouched key keeps its own value and every other key stays at the default.
  const other = await local.witmodLocalDriver.hydrate(1, ['KeyQ'], 'win68He');
  assert.equal(other.get('KeyQ').actuationMm, 1.5);
  assert.equal(store.has(`OpenAula.witmod.v1.${HE_PRODUCT}.1`), true);
});

test('a beta record with firmware Hall units is migrated onto key ids', async () => {
  store.set(
    `OpenAula.witmod.v1.${HE_PRODUCT}.2`,
    JSON.stringify({
      version: 0,
      keys: {
        22: { hall: { mode: 13, travel: 150, down: 20, up: 30, top: 10, bottom: 20, switchId: 5 } },
        23: { hall: { mode: 0, travel: 340 } },
        999: { hall: { mode: 0, travel: 100 } },
        24: { hall: null }
      }
    })
  );
  const hydrated = await local.witmodLocalDriver.hydrate(2, ['Escape', 'Digit1', 'Digit2'], 'win68He');
  const escape = hydrated.get('Escape');
  assert.equal(escape.actuationMm, 1.5);
  assert.equal(escape.rapidTriggerEnabled, true);
  assert.equal(escape.splitSensitivity, true);
  assert.equal(escape.rapidSensitivityMm, 0.2);
  assert.equal(escape.releaseSensitivityMm, 0.3);
  assert.equal(escape.topDeadzoneMm, 0.1);
  assert.equal(escape.bottomDeadzoneMm, 0.2);
  assert.equal(escape.switchProfile, 'switch-5');
  // Travel is clamped to the board maximum, mode 0 keeps Rapid Trigger off.
  assert.equal(hydrated.get('Digit1').actuationMm, heBoard.performance.defaultMaxTravelMm);
  assert.equal(hydrated.get('Digit1').rapidTriggerEnabled, false);
  assert.equal(hydrated.has('Digit2'), true);
});

test('corrupt records fall back to defaults and names round-trip per model', async () => {
  store.set(`OpenAula.witmod.v1.${HE_PRODUCT}.3`, '{not json');
  const hydrated = await local.witmodLocalDriver.hydrate(3, ['Escape'], 'win68He');
  assert.equal(hydrated.get('Escape').actuationMm, 1.5);

  local.setWitmodActiveModel('win68He');
  await local.witmodLocalDriver.saveProfileName(3, 'Office');
  assert.equal(await local.witmodLocalDriver.readProfileName(3), 'Office');

  // The KZ product keeps its own record even though the slot and keys match.
  local.setWitmodActiveModel('win68HeKz');
  assert.equal(await local.witmodLocalDriver.readProfileName(3), 'Onboard Profile 3');
  await local.witmodLocalDriver.saveProfileName(3, 'KZ');
  assert.equal(await local.witmodLocalDriver.readProfileName(3), 'KZ');
  local.setWitmodActiveModel('win68He');
  assert.equal(await local.witmodLocalDriver.readProfileName(3), 'Office');
  assert.equal(store.has(`OpenAula.witmod.v1.${KZ_PRODUCT}.3`), true);
});

test('remap, advanced and RGB stay in the browser profile', async () => {
  const layers = await local.witmodLocalDriver.readRemapLayers(
    ['Escape'],
    'win68He'
  );
  assert.equal(layers[0].Escape, heBoard.factoryRemapLayers[0].Escape);

  await local.witmodLocalDriver.saveRemapChanges(
    0,
    { 0: { Escape: 41 }, 1: {}, 2: {} },
    new Set(['0:Escape']),
    ['Escape'],
    'win68He'
  );
  const reread = await local.witmodLocalDriver.readRemapLayers(['Escape'], 'win68He');
  assert.equal(reread[0].Escape, 41);

  const advanced = await local.witmodLocalDriver.saveAdvancedBindings(
    0,
    [{ type: 3, keys: ['Escape'], steps: [], routes: [1], duration: 20 }],
    [],
    'win68He'
  );
  assert.equal(advanced.length, 1);
  await assert.rejects(async () => local.witmodLocalDriver.setPollingRate(8000));
});

test('the KZ board shares the key matrix but not the storage record', async () => {
  await local.witmodLocalDriver.savePerformanceAndVerify({
    profileSlot: 0,
    model: 'win68HeKz',
    keys: [snapshotKey('Escape', { actuationMm: 2.5 })],
    tachyon: false
  });
  const kz = await local.witmodLocalDriver.hydrate(0, ['Escape'], 'win68HeKz');
  assert.equal(kz.get('Escape').actuationMm, 2.5);
  const he = await local.witmodLocalDriver.hydrate(0, ['Escape'], 'win68He');
  assert.notEqual(he.get('Escape').actuationMm, 2.5);
  assert.equal(kzBoard.keyIds.length, heBoard.keyIds.length);
});

test('local RGB uses the selected board and normalizes previously stored settings', async () => {
  const he = local.emptySlotProfile(0, 'win68He').rgb;
  assert.equal(he.keys.mode, heBoard.rgb.perKeyModeId);
  assert.equal(he.keys.brightness, heBoard.rgb.maxBrightness);
  const painted = { ...he, keys: { ...he.keys, brightness: 2 }, colors: { ...he.colors, KeyFn: [1, 20, 255] } };
  await local.witmodLocalDriver.saveRgb(painted, { slot: 0, model: 'win68He' });
  const saved = await local.witmodLocalDriver.readRgbProfile(0, undefined, 'win68He');
  const kz = await local.witmodLocalDriver.readRgbProfile(0, undefined, 'win68HeKz');
  assert.deepEqual(saved.current.colors.KeyFn, [1, 20, 255]);
  assert.notDeepEqual(kz.current.colors.KeyFn, saved.current.colors.KeyFn);
  assert.deepEqual(new Set(Object.keys(saved.current.colors)), heBoard.keyIdSet);

  store.set(local.witmodStorageKey(2, 'win68HeKz'), JSON.stringify({
    product: KZ_PRODUCT, light: {}, keys: { 121: { colors: ['#123456', '#ff00ff'] } }
  }));
  assert.deepEqual(
    (await local.witmodLocalDriver.readRgbProfile(2, undefined, 'win68HeKz')).current.colors.KeyFn,
    [18, 52, 86]
  );
  store.set(local.witmodStorageKey(2, 'win68HeKz'), JSON.stringify({
    version: 1, keys: {}, rgb: {
      keys: { mode: 999, brightness: 20 },
      colors: { KeyFn: [1, 2], Escape: [8, 9, 10], nonexistent: [1, 2, 3] }
    }
  }));
  const recovered = (await local.witmodLocalDriver.readRgbProfile(2, undefined, 'win68HeKz')).current;
  assert.equal(recovered.keys.mode, kzBoard.rgb.perKeyModeId);
  assert.equal(recovered.keys.brightness, kzBoard.rgb.maxBrightness);
  assert.deepEqual(recovered.colors.KeyFn, [255, 255, 255]);
  assert.deepEqual(recovered.colors.Escape, [8, 9, 10]);
  assert.equal(recovered.colors.nonexistent, undefined);
});
