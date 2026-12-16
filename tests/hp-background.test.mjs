import assert from 'node:assert/strict';
import test from 'node:test';
import { rolldown } from 'rolldown';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bundle = await rolldown({input: 'service/hpBackground.ts', platform:'node'});
const {output} = await bundle.generate({format:'cjs',codeSplitting:false});
await bundle.close();
const module = {exports: {}};
new Function('module','exports','require',output[0].code)(module,module.exports,require);
const {createHpBackground} = module.exports;

const sync = Buffer.alloc(64);
sync.set([0,1,1,2,4,1,4,64]);
sync.set([1,0,1,0,1,4,5,14,4,4,4],43);
const layout = ['22222222222222','22222222222222','22222222222202','20222222222202','22202222202222'];
const keys = [
  'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace',
  'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash',
  'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter',
  'ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight',
  'ControlLeft MetaLeft AltLeft Space AltRight ContextMenu ControlRight Fn',
].join(' ').split(' ');
const profile = {
  keys:{mode:1,mix:false,brightness:20,speed:2,rgb:[255,15,0]},
  side:{mode:0,mix:false,brightness:0,speed:0,rgb:[0,0,0]},
  colors:Object.fromEntries(keys.map(key => [key,[255,255,255]])),
  custom:{version:1,enabled:true,layers:[],base:{mode:1,mix:false,brightness:20,speed:2,rgb:[255,15,0]}},
};
const exclusive = async work => work();

function fakeNative({identity = sync, failFirstRead = false} = {}) {
  const lines = [];
  const pages = new Map();
  const bridge = {
    async line(text) {
      lines.push(text);
      if (text === 'hp-open') return identity.toString('hex');
      if (text === 'hp-close') return 'hp-closed';
      assert.match(text, /^hp-request:/);
      const packet = Buffer.from(text.slice(11),'hex');
      const reply = Buffer.alloc(64);
      packet.copy(reply,0,0,7);
      if (packet[1] === 4) {
        if (failFirstRead) return 'error:disconnected';
        if (packet[2] === 8) reply.writeUInt16BE(1234,6);
      }
      if (packet[1] === 6 && packet[2] === 1) reply[8] = 2;
      if (packet[1] === 5 && packet[2] === 1) reply.set([1,0,1,5,14,20,0],3);
      if (packet[1] === 5 && packet[2] === 2) {
        reply.set(Array.from(layout[packet[4]], Number),5);
      }
      if (packet[1] === 6 && packet[2] === 6) {
        reply.fill(0,4,7);
        if (packet[4]) pages.set(packet[6],packet.subarray(7));
        else reply.set(pages.get(packet[6]),7);
      }
      return reply.toString('hex');
    },
  };
  return {bridge, lines};
}

test('background can take ownership with Hall and RAM-only RGB, then releases it', async () => {
  const native = fakeNative();
  const service = createHpBackground(native.bridge,{exclusive});
  try {
    const result = await service.start('custom',profile);
    assert.equal(result.owner,'service');
    assert.equal(result.firmwareVersion,'0.1.0.1');
    assert.equal(result.hall.Escape.travelUm,1234);
    assert.equal(Object.keys(result.hall).length,61);
    const output = native.lines.filter(line => line.startsWith('hp-request:0006060001'));
    assert.equal(output.length,4);
    assert.ok(native.lines.every(line => !line.startsWith('hp-request:000602')));
  } finally {
    await service.stop();
  }
  assert.equal(native.lines.at(-1),'hp-close');
  assert.deepEqual(service.status().hall,{});
  assert.equal(service.status().owner,null);
});

test('background closes the handle after unverified firmware or failed telemetry', async () => {
  const boot = Buffer.from(sync);
  boot[43] = 0;
  for (const options of [{identity:boot},{failFirstRead:true}]) {
    const native = fakeNative(options);
    const service = createHpBackground(native.bridge, {exclusive});
    await assert.rejects(service.start('hall'));
    assert.equal(native.lines.at(-1),'hp-close');
    assert.equal(service.status().owner,null);
    assert.deepEqual(service.status().hall,{});
  }
});

test('background drops stale Hall data when an active device stops responding', async () => {
  const {bridge} = fakeNative();
  const service = createHpBackground(bridge, {exclusive});
  const line = bridge.line;
  let disconnect = false;
  const closed = Promise.withResolvers();
  bridge.line = async text => {
    if (text === 'hp-close') closed.resolve();
    if (disconnect && text.startsWith('hp-request:')) return 'error:disconnected';
    return line(text);
  };
  await service.start('hall');
  assert.equal(service.status().hall.Escape.travelUm,1234);
  disconnect = true;
  await closed.promise;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(service.status().owner,null);
  assert.deepEqual(service.status().hall,{});
  assert.equal(service.status().error,'disconnected');
});
