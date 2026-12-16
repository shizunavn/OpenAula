import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rolldown } from 'rolldown';

async function load(input) {
  const build = await rolldown({ input });
  try {
    const { output } = await build.generate({ format: 'esm', codeSplitting: false });
    return import(
      `data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`
    );
  } finally {
    await build.close();
  }
}

const catalog = await load('src/keyboard/registry/models/win60SeRgb.ts');
const en = await load('src/i18n/locales/en.ts');
const vi = await load('src/i18n/locales/vi/index.ts');

const expectedNames = [
  'Serene Eternity',
  'Dynamic Wave',
  'Wind Over Wheat',
  'Spectrum Breathing',
  'Steady Spectrum',
  'Brook Flow',
  'Rainbow Loop',
  'Grain of Light',
  'Chaos',
  'Downpour',
  'Dragonfly Touch',
  'Pinwheel Spin',
  'Tides',
  'Water Vortex',
  'Double Vortex',
  'Scan',
  'Color Block Slide',
  'Spark',
  'Snow Trail',
  'Ripple Touch'
];

test('WIN60 SE onboard RGB catalog keeps the 20 OEM IDs in wire order', () => {
  const modes = catalog.WIN60_SE_RGB_MODES;
  assert.equal(modes.length, 20);
  assert.deepEqual(modes.map(mode => mode.id), Array.from({ length: 20 }, (_, id) => id));
  assert.deepEqual(modes.map(mode => mode.name), expectedNames);
  assert.ok(modes.every(mode => mode.color && typeof mode.reactive === 'boolean'));
  assert.equal(modes[0].speed, false, 'static OEM effect has no speed control');
  assert.ok(modes.slice(1).every(mode => mode.speed));
});

test('WIN60 SE effect names have English and Vietnamese labels', () => {
  for (const name of expectedNames) {
    assert.equal(en.EN_PROFILES_AND_SERVICE[name], name);
    assert.ok(vi.VI[name], `missing Vietnamese label for ${name}`);
  }
});
