import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rolldown } from 'rolldown';

async function importBundle(name) {
  const build = await rolldown({ input: `src/protocol/hp/${name}.ts` });
  const { output } = await build.generate({ format: 'esm', codeSplitting: false });
  await build.close();
  return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`);
}
const [hp, gif] = await Promise.all([importBundle('streamCodec'), importBundle('gif')]);

const hex = bytes => Buffer.from(bytes).toString('hex');
const zeros = count => '00'.repeat(count);

// WIN60 SE 0.1.0.1 emulator LED rows: 2 = LED, 0 = no LED. Columns are 0-based.
// Holes: row2 col12, row3 col1/col12, row4 col3/col9 -> 14+14+13+12+12 = 65.
const layout = [
  '22222222222222',
  '22222222222222',
  '22222222222202',
  '20222222222202',
  '22202222202222',
];
const ledMask = () => layout.map(row => Uint8Array.from(row, Number));

// 61 physical keys. Row4 cols 4,5,7,8 are spare LEDs wired to Space beside col6.
const expectedKeys = [
  ['Escape', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace'],
  ['Tab', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
  ['CapsLock', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'],
  ['ShiftLeft', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'ShiftRight'],
  ['ControlLeft', 'MetaLeft', 'AltLeft', 'Space', 'Space', 'Space', 'Space', 'Space', 'AltRight', 'ContextMenu', 'ControlRight', 'Fn'],
];

function hallReply(request, values, wide) {
  const reply = new Uint8Array(64);
  reply.set(request.subarray(0, 6));
  values.forEach((value, index) => {
    if (wide) {
      reply[6 + index * 2] = value >> 8;
      reply[7 + index * 2] = value & 0xff;
    } else {
      reply[6 + index] = value;
    }
  });
  return reply;
}

test('WIN60 SE P6 map: 65 LEDs, 61 keys, five Space LEDs, exact holes', () => {
  const leds = hp.decodeHpLedMap(ledMask());
  assert.equal(hp.HP_LED_COUNT, 65);
  assert.equal(leds.length, 65);
  assert.equal(new Set(leds.map(led => led.position)).size, 65);
  assert.equal(new Set(leds.map(led => led.key)).size, 61);
  assert.deepEqual(leds.map(led => led.key), expectedKeys.flat());
  assert.deepEqual(
    leds.filter(led => led.key === 'Space').map(led => led.position),
    [60, 61, 62, 63, 64]
  );
  assert.deepEqual(
    ledMask().flatMap((row, r) =>
      [...row].flatMap((value, c) => (value === 0 ? [r * 14 + c] : []))
    ),
    [40, 43, 54, 59, 65]
  );
});

test('WIN60 SE P6 map rejects malformed firmware rows', () => {
  const mask = ledMask();
  assert.throws(() => hp.decodeHpLedMap(mask.slice(0, 4)), /Invalid WIN60 SE LED layout/);
  assert.throws(
    () => hp.decodeHpLedMap(mask.map((row, index) => (index === 0 ? row.subarray(0, 13) : row))),
    /Invalid WIN60 SE LED layout/
  );
  const wrongValue = ledMask();
  wrongValue[0][0] = 1;
  assert.throws(() => hp.decodeHpLedMap(wrongValue), /Unrecognized WIN60 SE LED position/);
  const filledHole = ledMask();
  filledHole[4][3] = 2;
  assert.throws(() => hp.decodeHpLedMap(filledHole), /Unrecognized WIN60 SE LED position/);
  const missingLed = ledMask();
  missingLed[0][0] = 0;
  assert.throws(() => hp.decodeHpLedMap(missingLed), /Incomplete WIN60 SE LED layout/);
});

test('WIN60 SE P6 frame colors follow key ids and the shared Space LED group', () => {
  const leds = hp.decodeHpLedMap(ledMask());
  const colors = hp.hpLedColors(leds, {
    Escape: '#112233',
    KeyA: '#ABCDEF',
    Space: '#445566',
    Fn: '#ffffff',
  });
  assert.deepEqual(colors[leds.findIndex(led => led.key === 'Escape')], [0x11, 0x22, 0x33]);
  assert.deepEqual(colors[leds.findIndex(led => led.key === 'KeyA')], [0xab, 0xcd, 0xef]);
  assert.deepEqual(colors[leds.findIndex(led => led.key === 'Fn')], [0xff, 0xff, 0xff]);
  const space = leds.flatMap((led, index) => (led.key === 'Space' ? [index] : []));
  assert.deepEqual(space, [56, 57, 58, 59, 60]);
  assert.ok(space.every(index => colors[index].join() === '68,85,102'));
  assert.deepEqual(colors[leds.findIndex(led => led.key === 'Digit1')], [0, 0, 0]);
  assert.throws(
    () => hp.hpLedColors(leds, { Escape: '#12345' }),
    /Invalid WIN60 SE RGB frame color/
  );
});

test('WIN60 SE GIF colors preserve each Space LED and blend transparency on black', () => {
  const leds = hp.decodeHpLedMap(ledMask());
  const pixels = new Uint8ClampedArray(70 * 4);
  pixels.set([255, 50, 0, 128], 60 * 4);
  pixels.set([3, 7, 11, 255], 61 * 4);
  const colors = gif.hpGifLedColors(leds, pixels);
  assert.deepEqual(colors.slice(56, 61), [[128, 25, 0], [3, 7, 11], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
});

test('WIN60 SE P6 temporary RGB uses 19-LED pages and exact OEM headers', () => {
  assert.equal(hp.HP_LED_CHUNK, 19);
  const uniform = Array.from({ length: 65 }, () => [1, 2, 3]);
  const packets = hp.hpTemporaryRgbPackets(uniform);
  assert.equal(packets.length, 4);
  assert.deepEqual(
    packets.map(packet => [...packet.slice(0, 7)]),
    [
      [0, 6, 6, 0, 1, 4, 1],
      [0, 6, 6, 0, 1, 4, 2],
      [0, 6, 6, 0, 1, 4, 3],
      [0, 6, 6, 0, 1, 4, 4],
    ]
  );
  assert.equal(hex(packets[0]), '00060600010401' + '010203'.repeat(19));
  assert.equal(hex(packets[3]), '00060600010404' + '010203'.repeat(8) + zeros(33));

  const ramp = Array.from({ length: 65 }, (_, index) => [index, 0, 0]);
  const pages = hp.hpTemporaryRgbPackets(ramp);
  assert.deepEqual([...pages[1].slice(7, 7 + 57)], ramp.slice(19, 38).flat());
  assert.deepEqual([...pages[3].slice(7, 7 + 24)], ramp.slice(57).flat());
  assert.ok(pages[3].subarray(31).every(byte => byte === 0));

  assert.throws(() => hp.hpTemporaryRgbPackets(uniform.slice(0, 64)), RangeError);
  const shortColor = uniform.map(() => [1, 2, 3]);
  shortColor[0] = [1, 2];
  assert.throws(() => hp.hpTemporaryRgbPackets(shortColor), RangeError);
});

test('WIN60 SE P6 Hall row requests carry the OEM command bytes', () => {
  assert.equal(hex(hp.hpHallRowRequest(2, 'travel')), '00040802ff00' + zeros(58));
  assert.equal(hex(hp.hpHallRowRequest(2, 'adc')), '00040402ff00' + zeros(58));
  assert.equal(hex(hp.hpHallRowRequest(4, 'pressed')), '00040a04ff00' + zeros(58));
  for (const row of [-1, 5, 0.5, Number.NaN]) {
    assert.throws(() => hp.hpHallRowRequest(row, 'travel'), RangeError);
  }
});

test('WIN60 SE P6 Hall replies decode big-endian words and raw pressed bytes', () => {
  // Known emulator reply: writeUInt16BE(1234, 6) for the first travel row.
  const emulatedRequest = hp.hpHallRowRequest(0, 'travel');
  const emulatedReply = new Uint8Array(64);
  emulatedReply.set(emulatedRequest.subarray(0, 6));
  new DataView(emulatedReply.buffer).setUint16(6, 1234);
  assert.deepEqual(hp.decodeHpHallRow(emulatedRequest, emulatedReply), [
    1234, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);

  const travel = [
    0x0102, 0x0304, 0x0506, 0x0708, 0x090a, 0x0b0c, 0x0d0e, 0x0f10, 0x1112, 0x1314, 0x1516, 0x1718,
    0x191a, 0x1b1c,
  ];
  const travelRequest = hp.hpHallRowRequest(1, 'travel');
  assert.deepEqual(
    hp.decodeHpHallRow(travelRequest, hallReply(travelRequest, travel, true)),
    travel
  );

  const adc = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 0xffff];
  const adcRequest = hp.hpHallRowRequest(3, 'adc');
  assert.deepEqual(hp.decodeHpHallRow(adcRequest, hallReply(adcRequest, adc, true)), adc);

  const pressed = [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1];
  const pressedRequest = hp.hpHallRowRequest(4, 'pressed');
  assert.deepEqual(
    hp.decodeHpHallRow(pressedRequest, hallReply(pressedRequest, pressed, false)),
    pressed
  );

  const wrongEcho = hallReply(travelRequest, travel, true);
  wrongEcho[2] = 9;
  assert.throws(
    () => hp.decodeHpHallRow(travelRequest, wrongEcho),
    /Invalid WIN60 SE Hall row reply/
  );
  assert.throws(
    () => hp.decodeHpHallRow(travelRequest, new Uint8Array(63)),
    /Invalid WIN60 SE Hall row reply/
  );
});
