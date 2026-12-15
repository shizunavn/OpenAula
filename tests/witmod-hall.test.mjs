import {readFileSync} from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bundleWitmod } from './witmod-bundle.mjs';

const mock = await bundleWitmod('mock');
const hallStream = await bundleWitmod('hallStream');
const hallMap = await bundleWitmod('hallMap');

const { syntheticHall } = mock;
const { decodeHallSample, hallMillimeters } = hallStream;
const { hallIndex } = hallMap;
const canonicalPayload = syntheticHall(46, 340);
const validReportId = 1;
const invalidReportId = 2;
const clonePayload = payload => payload.slice();

test('syntheticHall returns 63-byte samples for kinds 1 and 2', () => {
  const kind1 = syntheticHall(46, 340);
  assert.ok(kind1 instanceof Uint8Array);
  assert.strictEqual(kind1.length, 63);

  const kind2 = syntheticHall(46, 340, 2);
  assert.ok(kind2 instanceof Uint8Array);
  assert.strictEqual(kind2.length, 63);
  assert.strictEqual(kind1[4], 3);
  assert.strictEqual(kind2[4], 5);
  assert.strictEqual(kind1[5], 1);
  assert.strictEqual(kind2[5], 1);
});

test('decodeHallSample decodes W index 46 raw 340 for kinds 1 and 2', () => {
  assert.notStrictEqual(validReportId, undefined);
  assert.deepStrictEqual(
    decodeHallSample(validReportId, syntheticHall(46, 340, 1)),
    { index: 46, raw: 340, kind: 1 },
  );
  assert.deepStrictEqual(
    decodeHallSample(validReportId, syntheticHall(46, 340, 2)),
    { index: 46, raw: 340, kind: 2 },
  );
});

test('decodeHallSample rejects invalid report IDs and payload lengths', () => {
  assert.notStrictEqual(validReportId, undefined);
  assert.notStrictEqual(invalidReportId, undefined);
  assert.strictEqual(decodeHallSample(invalidReportId, canonicalPayload), null);

  assert.strictEqual(
    decodeHallSample(validReportId, canonicalPayload.slice(0, 62)),
    null,
  );

  const tooLong = new Uint8Array(64);
  tooLong.set(canonicalPayload);
  assert.strictEqual(decodeHallSample(validReportId, tooLong), null);
});

test('decodeHallSample rejects invalid opcode, ACK p4, wrong p5, and zero row/col', () => {
  assert.notStrictEqual(validReportId, undefined);
  const valid = syntheticHall(46, 340, 1);
  assert.notStrictEqual(decodeHallSample(validReportId, valid), null);

  const invalidOpcode = clonePayload(valid);
  invalidOpcode[0] ^= 0xff;
  assert.strictEqual(decodeHallSample(validReportId, invalidOpcode), null);

  const ack = clonePayload(valid);
  ack[4] = 1;
  assert.strictEqual(decodeHallSample(validReportId, ack), null);

  const wrongP5 = clonePayload(valid);
  wrongP5[5] ^= 0xff;
  assert.strictEqual(decodeHallSample(validReportId, wrongP5), null);

  const wrongKind2P5 = clonePayload(syntheticHall(46, 340, 2));
  wrongKind2P5[5] = 2;
  assert.strictEqual(decodeHallSample(validReportId, wrongKind2P5), null);

  const zeroRowCol = clonePayload(valid);
  zeroRowCol[6] = 0;
  zeroRowCol[7] = 0;
  assert.strictEqual(decodeHallSample(validReportId, zeroRowCol), null);
});

test('hallIndex maps W to sparse index 46 and rejects invalid coordinates', () => {
  assert.strictEqual(hallIndex(2, 2), 46);
  assert.strictEqual(hallIndex(1, 22), null);
});

test('hallMillimeters rejects raw > max and invalid units', () => {
  const unit = 0.01;
  assert.equal(hallMillimeters(123, unit, 340), 1.23);

  assert.doesNotThrow(() => hallMillimeters(1000, unit, 1000));
  assert.throws(() => hallMillimeters(1001, unit, 1000));
  assert.throws(() => hallMillimeters(340, '__invalid_hall_unit__', 1000));
});

test('syntheticHall rejects invalid index, raw, and kind', () => {
  assert.throws(() => syntheticHall(-1, 340));
  assert.throws(() => syntheticHall(1_000_000, 340));
  assert.throws(() => syntheticHall(46, -1));
  assert.throws(() => syntheticHall(46, 1_000_000));
  assert.throws(() => syntheticHall(46, 340, 0));
  assert.throws(() => syntheticHall(46, 340, 3));
});

test('HE Thumb output excerpts retain the W address and little-endian value', () => {
  const samples = JSON.parse(readFileSync(new URL('./fixtures/witmod-hall-emulated.json', import.meta.url)));
  assert.deepEqual(samples.map(s => s.kind), [1,2]);
  for (const {kind,queue} of samples) {
    const bytes = Buffer.from(queue,'hex');
    assert.equal(bytes[0], 2);
    assert.deepEqual(decodeHallSample(bytes[1],bytes.subarray(2)), {index:46,raw:123,kind});
  }
});
