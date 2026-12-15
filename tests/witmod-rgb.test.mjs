import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleWitmod } from './witmod-bundle.mjs';

const mock = await bundleWitmod('mock');
const rgbStream = await bundleWitmod('rgbStream');

const W_INDEX = 46;
const W_OFFSET = W_INDEX * 3;
const BANK_LENGTH = 396;
const PAGE_COUNT = 8;
const PAGE_LENGTH = 63;

const syntheticBank = mock.syntheticBank;
const encodeBankPreview = rgbStream.encodeBankPreview;
const decodeBankPreview = rgbStream.decodeBankPreview;

const fixtures = [
  syntheticBank([W_INDEX], [255, 255, 255]),
  syntheticBank([W_INDEX], [17, 34, 51]),
];
const banks = [0, 1];

test('syntheticBank writes RGB at index * 3 and validates input', () => {
  const bank = syntheticBank([W_INDEX], [255, 250, 245]);
  assert.ok(bank instanceof Uint8Array);
  assert.equal(bank.length, BANK_LENGTH);
  assert.deepEqual(Array.from(bank.subarray(W_OFFSET, W_OFFSET + 3)), [255, 250, 245]);

  assert.throws(() => syntheticBank([W_INDEX, W_INDEX], [1, 2, 3]), undefined, 'duplicate index');
  assert.throws(() => syntheticBank([W_INDEX], [256, 0, 0]), undefined, 'invalid color');
  assert.throws(() => syntheticBank([W_INDEX], [-1, 0, 0]), undefined, 'invalid color');
  assert.throws(() => syntheticBank([0], [1, 2, 3]), undefined, 'sparse invalid index 0');
  assert.throws(() => syntheticBank([W_INDEX, 0], [1, 2, 3]), undefined, 'sparse invalid index 0');
  assert.throws(() => syntheticBank([132], [1, 2, 3]), undefined, 'nonphysical index');
});

test('rgbStream reports canStreamRgb as false', () => {
  assert.equal(rgbStream.canStreamRgb, false);
});

test('encodeBankPreview and decodeBankPreview round-trip both banks', () => {
  assert.equal(banks.length, 2, 'expected both preview banks');
  for (let i = 0; i < banks.length; i += 1) {
    const bank = banks[i];
    const data = fixtures[i];
    const frames = encodeBankPreview(bank, data);
    assert.ok(Array.isArray(frames));
    assert.equal(frames.length, PAGE_COUNT);
    for (const frame of frames) {
      assert.ok(frame instanceof Uint8Array);
      assert.equal(frame.length, PAGE_LENGTH);
    }

    const decoded = decodeBankPreview(bank, frames);
    assert.ok(decoded instanceof Uint8Array);
    assert.equal(decoded.length, BANK_LENGTH);
    assert.deepEqual(Array.from(decoded), Array.from(data));
  }
});

test('decodeBankPreview rejects missing, duplicate, and swapped pages for both banks', () => {
  assert.equal(banks.length, 2, 'expected both preview banks');
  for (let i = 0; i < banks.length; i += 1) {
    const bank = banks[i];
    const frames = encodeBankPreview(bank, fixtures[i]);

    const missing = frames.slice(0, PAGE_COUNT - 1);
    assert.throws(() => decodeBankPreview(bank, missing), undefined, 'missing page');

    const duplicate = [frames[0], ...frames.slice(0, PAGE_COUNT - 1)];
    assert.throws(() => decodeBankPreview(bank, duplicate), undefined, 'duplicate page');

    const swapped = frames.slice();
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    assert.throws(() => decodeBankPreview(bank, swapped), undefined, 'swapped pages');
  }
});

test('decodeBankPreview rejects wrong bank, short frames, and wrong opcode for both banks', () => {
  assert.equal(banks.length, 2, 'expected both preview banks');
  for (let i = 0; i < banks.length; i += 1) {
    const bank = banks[i];
    const otherBank = banks[(i + 1) % banks.length];
    const frames = encodeBankPreview(bank, fixtures[i]);

    assert.throws(() => decodeBankPreview(otherBank, frames), undefined, 'wrong bank');

    const shortFrames = frames.map((frame, page) => (
      page === 0 ? frame.slice(0, PAGE_LENGTH - 1) : frame
    ));
    assert.throws(() => decodeBankPreview(bank, shortFrames), undefined, 'short frame');

    const badOpcodeFrames = frames.map((frame, page) => {
      if (page !== 0) return frame;
      const corrupt = frame.slice();
      corrupt[0] ^= 0xff;
      return corrupt;
    });
    assert.throws(() => decodeBankPreview(bank, badOpcodeFrames), undefined, 'wrong opcode');
  }
});
