
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleWitmod } from './witmod-bundle.mjs';

const [registry, layoutMod, devices, witmod] = await Promise.all([
  bundleWitmod('../../keyboard/registry/index'),
  bundleWitmod('../../keyboard/layout'),
  bundleWitmod('../../keyboard/devices'),
  bundleWitmod('../../keyboard/registry/models/witmod')
]);

const HE = registry.getBoard('win68He');
const KZ = registry.getBoard('win68HeKz');

test('both WIN 68 HE boards are local boards with the same 68-key matrix', () => {
  assert.equal(HE.protocol, 'witmod');
  assert.equal(HE.localOnly, true);
  assert.equal(KZ.protocol, 'witmod');
  assert.equal(KZ.localOnly, true);
  assert.notEqual(HE.label, KZ.label);

  for (const board of [HE, KZ]) {
    assert.equal(board.keyIds.length, 68);
    assert.equal(board.capabilities.keyCount, 68);
    assert.equal(board.capabilities.rowCount, 5);
    assert.equal(board.capabilities.widthUnits, 16);
    assert.equal(board.capabilities.maxTravelMm, 3.4);
    assert.equal(board.capabilities.writablePollingRate, false);
    assert.equal(board.capabilities.hasSideRgb, false);
    assert.equal(board.capabilities.maxGamepadBindings, 0);
    assert.deepEqual(board.keyIds, witmod.WITMOD_KEYS.map(key => key.code));
    assert.deepEqual(Object.values(board.keyIdToPos), witmod.WITMOD_KEYS.map(key => key.index));
    assert.equal(board.posToKeyId.size, new Set(Object.values(board.keyIdToPos)).size);
    for (const [keyId, position] of Object.entries(board.keyIdToPos)) {
      assert.equal(board.posToKeyId.get(position), keyId);
    }
  }
  // KZ is a firmware variant of the same physical board.
  assert.deepEqual(KZ.keyIdToPos, HE.keyIdToPos);
});

test('each row is flush at 16U and the Fn key keeps its matrix address', () => {
  const { keyIds, rows } = layoutMod.heroLayout('win68He');
  assert.equal(new Set(keyIds).size, 68);
  assert.deepEqual(
    rows.map(row => row.length),
    [15, 15, 14, 14, 10]
  );
  assert.deepEqual(
    rows.map(row => row.reduce((sum, key) => sum + (key.width ?? 1), 0)),
    [16, 16, 16, 16, 16]
  );
  assert.equal(rows[0][0].id, 'Escape');
  assert.equal(rows[0][14].id, 'Insert');
  assert.equal(rows[4].at(-1).id, 'ArrowRight');
  const fn = rows[4].find(key => key.id === 'KeyFn');
  assert.equal(fn.matrixKey, 121);
  assert.equal(HE.keyIdToPos.KeyFn, 121);
});

test('the 14 onboard effects preserve the existing local Off and Custom IDs', () => {
  const nativeModes = [2, 1, 3, 9, 4, 0, 14, 15, 6, 7, 11, 12, 16, 8];
  for (const board of [HE, KZ]) {
    const modes = board.rgb.keyModes;
    assert.deepEqual(modes.map(mode => mode.firmwareId), [null, ...nativeModes, 10]);
    assert.deepEqual(modes.map(mode => mode.id), [0, ...nativeModes.map(mode => mode + 300), 1]);
    assert.equal(board.rgb.offModeId, 0);
    assert.equal(board.rgb.perKeyModeId, 1);
    assert.equal(modes.find(mode => mode.firmwareId === 0).name, 'Static');
    assert.equal(modes.find(mode => mode.firmwareId === 1).name, 'Breath');
    assert.deepEqual(modes.find(mode => mode.name === 'Wave').directions, [0, 1, 2, 3, 4, 5]);
    assert.equal(modes.find(mode => mode.name === 'Speed Respond').speed, false);
  }
});

test('local boards never take part in device detection', () => {
  assert.equal(registry.isLocalOnlyModel('win68He'), true);
  assert.equal(registry.isLocalOnlyModel('win68HeKz'), true);
  assert.equal(registry.isLocalOnlyModel('hero68'), false);
  assert.equal(registry.isWin68HeMaxModel('win68'), true);

  for (const name of ['AULA WIN 68 HE', 'AULA WIN 68 HE KZ', 'SI2828HEARGB', 'Win68He']) {
    assert.equal(registry.detectBoardFromProductName(name), null);
  }
  assert.equal(registry.detectBoardFromUuid([0x2e, 0x3c, 0xc3, 0x65, 0x00, 0x91]), null);
  // The MAX board still resolves through its own name pattern, and the local
  // board's near-identical name never shadows it.
  assert.equal(devices.detectHeroDeviceFamily('WIN 68 HE MAX', 0, 0), 'win68HeMax');
  assert.equal(devices.detectHeroDeviceFamily('AULA WIN 68 HE', 0, 0), null);

  const positions = registry.allRegisteredKeyPositions();
  assert.equal(Object.values(positions).includes(121), false);
  assert.equal(registry.allRegisteredPosToKeyId().has(121), false);
});

test('the model dropdown separates selectable boards from USB-detected boards', () => {
  assert.deepEqual(
    devices.HERO_DEVICE_MODELS.map(model => model.id),
    ['hero68', 'hero84', 'hero75']
  );
  assert.deepEqual(
    devices.ALL_DEVICE_MODELS.map(model => model.id),
    ['hero68', 'hero68Xs', 'hero84', 'hero75', 'win68HeMax', 'win68He', 'win68HeKz', 'win60Se']
  );
  assert.equal(devices.heroDeviceModel('win68HeKz').label, 'AULA WIN 68 HE KZ');
});

test('factory remap layers use the HID usage of every key', () => {
  for (const board of [HE, KZ]) {
    for (const layer of [0, 1, 2]) {
      const map = board.factoryRemapLayers[layer];
      assert.equal(Object.keys(map).length, 68);
      for (const [keyId, usage] of Object.entries(map)) {
        assert.equal(
          usage,
          witmod.WITMOD_KEYS.find(key => key.code === keyId).hid,
          keyId
        );
      }
    }
  }
});
