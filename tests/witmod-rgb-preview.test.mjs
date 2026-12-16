import test from 'node:test';
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function bundle(input) {
  const build = await rolldown({ input });
  try {
    const { output } = await build.generate({ format: 'esm', codeSplitting: false });
    return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
  } finally {
    await build.close();
  }
}

const preview = await bundle('src/keyboard/witmodRgbPreview.ts');
const { WIN68_HE_BOARD } = await bundle('src/keyboard/registry/models/witmod.board.ts');
const { WITMOD_RGB_MODES, getWitmodRgbMode } = await bundle(
  'src/keyboard/registry/models/witmodRgb.ts'
);

const layout = WIN68_HE_BOARD.keyCoordinates;
const keyIds = WIN68_HE_BOARD.keyIds;
const FIRMWARE_IDS = [0, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 14, 15, 16];
const CONTINUOUS = [1, 2, 3, 4, 7, 9, 14, 15, 16];
const EVENT = [6, 8, 11, 12];
const HEX = /^#[0-9a-f]{6}$/;

const config = overrides => ({
  firmwareId: 0,
  layout,
  foreground: [255, 80, 0],
  background: [0, 0, 0],
  fullColor: false,
  direction: 0,
  brightness: 4,
  speed: 2,
  ...overrides
});

const state = (timeMs, presses = []) => ({ timeMs, presses });

const nonBlack = frame => Object.entries(frame).filter(([, color]) => color !== '#000000');

function neighborPair() {
  for (const [id, [x, y]] of Object.entries(layout)) {
    for (const [otherId, [ox, oy]] of Object.entries(layout)) {
      if (otherId !== id && Math.abs(oy - y) < 0.01 && Math.abs(ox - x - 1) < 0.01) {
        return [id, otherId];
      }
    }
  }
  throw new Error('no horizontal neighbour pair');
}

test('catalog exposes Off, Custom and all simulated firmware effects on 68 keys', () => {
  assert.equal(keyIds.length, 68);
  assert.equal(Object.keys(layout).length, 68);
  assert.equal(getWitmodRgbMode(0)?.firmwareId, null);
  assert.equal(getWitmodRgbMode(1)?.perKey, true);
  for (const firmwareId of FIRMWARE_IDS) {
    const mode = getWitmodRgbMode(300 + firmwareId);
    assert.ok(mode, `mode 300 + ${firmwareId}`);
    assert.equal(mode.firmwareId, firmwareId);
    assert.ok(Array.isArray(mode.directions));
  }
  assert.equal(WITMOD_RGB_MODES.length, FIRMWARE_IDS.length + 2);
});

test('every effect renders a deterministic 68-key hex frame', () => {
  for (const firmwareId of [...FIRMWARE_IDS, null]) {
    const first = preview.witmodRgbFrame(config({ firmwareId }), state(1234));
    const second = preview.witmodRgbFrame(config({ firmwareId }), state(1234));
    assert.deepEqual(first, second, `deterministic fw ${firmwareId}`);
    assert.equal(Object.keys(first).length, 68, `68 keys fw ${firmwareId}`);
    for (const [id, color] of Object.entries(first)) {
      assert.match(color, HEX, `hex ${id} fw ${firmwareId}`);
    }
  }
});

test('only continuous effects animate; static and Off stay still', () => {
  for (const firmwareId of CONTINUOUS) {
    const start = preview.witmodRgbFrame(config({ firmwareId }), state(0));
    const later = preview.witmodRgbFrame(config({ firmwareId }), state(900));
    assert.notDeepEqual(start, later, `animated fw ${firmwareId}`);
  }
  for (const firmwareId of [0, null]) {
    const start = preview.witmodRgbFrame(config({ firmwareId }), state(0));
    const later = preview.witmodRgbFrame(config({ firmwareId }), state(900));
    assert.deepEqual(start, later, `static fw ${firmwareId}`);
  }
});

test('animation kind maps every effect to the loop the UI needs', () => {
  assert.equal(preview.witmodRgbAnimationKind(null), 'off');
  assert.equal(preview.witmodRgbAnimationKind(0), 'static');
  for (const firmwareId of CONTINUOUS) {
    assert.equal(preview.witmodRgbAnimationKind(firmwareId), 'continuous', `fw ${firmwareId}`);
  }
  for (const firmwareId of EVENT) {
    assert.equal(preview.witmodRgbAnimationKind(firmwareId), 'event', `fw ${firmwareId}`);
  }
  assert.equal(preview.witmodRgbAnimationKind(99), 'static');
});

test('zero brightness is black for every effect and direction', () => {
  for (const firmwareId of [...FIRMWARE_IDS, null]) {
    for (let direction = 0; direction <= 5; direction += 1) {
      const frame = preview.witmodRgbFrame(
        config({ firmwareId, brightness: 0, direction, background: [255, 255, 255] }),
        state(500)
      );
      assert.deepEqual(
        nonBlack(frame),
        [],
        `fw ${firmwareId} dir ${direction} must be dark`
      );
    }
  }
});

test('every direction changes the travelling wave and invalid codes fall back to right', () => {
  const frames = [];
  for (let direction = 0; direction <= 5; direction += 1) {
    frames.push(
      JSON.stringify(preview.witmodRgbFrame(config({ firmwareId: 2, direction }), state(900)))
    );
  }
  assert.equal(new Set(frames).size, 6, 'all six directions differ');
  const fallback = preview.witmodRgbFrame(config({ firmwareId: 2, direction: 42 }), state(900));
  const right = preview.witmodRgbFrame(config({ firmwareId: 2, direction: 0 }), state(900));
  assert.deepEqual(fallback, right);
});

test('continuous effects scale brightness and react to speed', () => {
  const full = preview.witmodRgbFrame(config({ firmwareId: 0 }), state(0));
  const half = preview.witmodRgbFrame(config({ firmwareId: 0, brightness: 2 }), state(0));
  const channel = color => parseInt(color.slice(1, 3), 16);
  const sample = keyIds[0];
  assert.ok(channel(full[sample]) > channel(half[sample]));
  assert.equal(channel(half[sample]), Math.round((255 * 2) / 4));

  const slow = preview.witmodRgbFrame(config({ firmwareId: 2, speed: 0 }), state(1000));
  const fast = preview.witmodRgbFrame(config({ firmwareId: 2, speed: 4 }), state(1000));
  assert.notDeepEqual(slow, fast);
});

test('reactive mode stays dark until a press and fades back to background', () => {
  const key = keyIds.find(id => id.startsWith('Key'));
  assert.ok(key);
  const idle = preview.witmodRgbFrame(config({ firmwareId: 6 }), state(0));
  assert.deepEqual(nonBlack(idle), []);

  const pressed = preview.witmodRgbFrame(config({ firmwareId: 6 }), state(0, [{ keyId: key, atMs: 0 }]));
  assert.notEqual(pressed[key], '#000000');
  assert.equal(nonBlack(pressed).length, 1);

  const decayed = preview.witmodRgbFrame(
    config({ firmwareId: 6 }),
    state(preview.WITMOD_RGB_PRESS_DECAY_MS, [{ keyId: key, atMs: 0 }])
  );
  assert.deepEqual(nonBlack(decayed), []);

  const withBackground = preview.witmodRgbFrame(
    config({ firmwareId: 6, background: [0, 0, 255] }),
    state(0)
  );
  assert.equal(withBackground[key], '#0000ff');
});

test('cross mode lights the pressed key and its orthogonal neighbours', () => {
  const [left, right] = neighborPair();
  const frame = preview.witmodRgbFrame(
    config({ firmwareId: 11 }),
    state(0, [{ keyId: left, atMs: 0 }])
  );
  assert.notEqual(frame[left], '#000000');
  assert.notEqual(frame[right], '#000000');
  assert.ok(nonBlack(frame).length >= 2);
  assert.ok(nonBlack(frame).length < 68);
});

test('Ripple starts at the pressed key independently of the preview clock', () => {
  const keyId = 'KeyW';
  const pressed = [{ keyId, atMs: 17000 }];
  for (const speed of [0, 4]) {
    const input = config({ firmwareId: 8, speed });
    assert.deepEqual(nonBlack(preview.witmodRgbFrame(input, state(17000))), []);
    const frame = preview.witmodRgbFrame(input, state(17000, pressed));
    assert.notEqual(frame[keyId], '#000000');
    assert.notDeepEqual(preview.witmodRgbFrame(input, state(17400, pressed)), frame);
  }
});

test('the background control changes animated frames and Aurora direction changes single-color output', () => {
  const wave = config({ firmwareId: 2 });
  assert.notDeepEqual(
    preview.witmodRgbFrame({ ...wave, background: [0, 0, 255] }, state(850)),
    preview.witmodRgbFrame(wave, state(850))
  );
  const aurora = config({ firmwareId: 7, fullColor: false });
  assert.notDeepEqual(
    preview.witmodRgbFrame({ ...aurora, direction: 4 }, state(850)),
    preview.witmodRgbFrame({ ...aurora, direction: 5 }, state(850))
  );
});

test('speed respond brightens with recent presses', () => {
  const key = keyIds[0];
  const idle = preview.witmodRgbFrame(config({ firmwareId: 12 }), state(0));
  const presses = Array.from({ length: 8 }, (_, index) => ({ keyId: key, atMs: index * 10 }));
  const busy = preview.witmodRgbFrame(config({ firmwareId: 12 }), state(200, presses));
  const brightness = frame =>
    Object.values(frame).reduce((sum, color) => sum + parseInt(color.slice(1), 16), 0);
  assert.ok(brightness(busy) > brightness(idle));
  assert.equal(preview.witmodRgbPressActive(presses, 200), true);
  assert.equal(preview.witmodRgbPressActive(presses, 5000), false);
});

test('single color uses the foreground and full color spreads hues', () => {
  const red = preview.witmodRgbFrame(
    config({ firmwareId: 0, foreground: [255, 0, 0], fullColor: false }),
    state(0)
  );
  for (const color of Object.values(red)) {
    assert.equal(color.slice(3, 7), '0000', 'red foreground keeps green/blue at zero');
  }

  const green = preview.witmodRgbFrame(
    config({ firmwareId: 2, foreground: [0, 255, 0], fullColor: false }),
    state(700)
  );
  for (const color of Object.values(green)) {
    assert.equal(color.slice(1, 3), '00', 'green foreground keeps red at zero');
  }

  const multi = preview.witmodRgbFrame(config({ firmwareId: 3, fullColor: true }), state(0));
  const distinct = new Set(Object.values(multi));
  assert.ok(distinct.size > 6, 'neon full color spreads multiple hues');
  assert.notDeepEqual(multi, red);
});

test('replay from the same state reproduces the same frame', () => {
  for (const firmwareId of CONTINUOUS) {
    const frame = preview.witmodRgbFrame(config({ firmwareId, fullColor: true }), state(4321));
    const replay = preview.witmodRgbFrame(config({ firmwareId, fullColor: true }), state(4321));
    assert.deepEqual(frame, replay, `replay fw ${firmwareId}`);
  }
});
