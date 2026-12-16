import assert from 'node:assert/strict';
import test from 'node:test';
import { rolldown } from 'rolldown';

const bundle = await rolldown({
  input: 'hp-test-entry',
  plugins: [{
    name: 'hp-test-entry',
    resolveId: id => id === 'hp-test-entry' ? id : null,
    load: id => id === 'hp-test-entry' ? [
      'src/protocol/hp/codec.ts',
      'src/protocol/hp/session.ts',
      'src/protocol/hp/configuration.ts',
      'src/protocol/hp/lighting.ts',
      'src/protocol/hp/live.ts',
      'src/protocol/hp/advanced.ts',
      'src/protocol/hp/macros.ts',
      'src/keyboard/registry/models/win60Se.layout.ts',
    ].map(path => `export * from '${process.cwd().replaceAll('\\', '/')}/${path}';`).join('\n') : null,
  }],
});
const {output} = await bundle.generate({format: 'esm', codeSplitting: false});
await bundle.close();
const hp = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

function syncReply() {
  // Dispatcher reply from WIN60 SE 0.1.0.1. Omit the emulated serial.
  const data = new Uint8Array(64);
  data.set([0, 1, 1, 2, 4, 1, 4, 64]);
  data.set([1, 0, 1, 0, 1, 4, 5, 14, 4, 4, 4], 43);
  return data;
}

function device(respond, overrides) {
  const events = new Map();
  const input = new Set();
  const sent = [];
  const emit = (bytes, reportId = 0) => {
    const wrapped = new Uint8Array(bytes.length + 3);
    wrapped.set(bytes, 3);
    for (const listener of input) listener({device: keyboard, reportId, data: new DataView(wrapped.buffer, 3)});
  };
  const keyboard = {
    vendorId: 0x38a6,
    productId: 0x291a,
    productName: 'WIN 60 SE',
    collections: [{usagePage: 0xff00, usage: 1, inputReports: [{reportId: 0}], outputReports: [{reportId: 0}]}],
    opened: false,
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    addEventListener(_event, listener) { input.add(listener); },
    removeEventListener(_event, listener) { input.delete(listener); },
    async sendReport(reportId, buffer) {
      assert.equal(reportId, 0);
      const packet = new Uint8Array(buffer);
      sent.push(packet);
      const reply = respond(packet);
      if (reply) emit(reply);
    },
    ...overrides,
  };
  const hid = {
    getDevices: async () => [keyboard],
    requestDevice: async ({filters}) => {
      assert.deepEqual(filters, [{vendorId: 0x38a6, productId: 0x291a, usagePage: 0xff00, usage: 1}]);
      return [keyboard];
    },
    addEventListener(event, listener) { events.set(event, listener); },
    removeEventListener(event) { events.delete(event); },
  };
  return {session: new hp.HpSession(() => hid, 60), keyboard, sent, emit,
    unplug: () => events.get('disconnect')?.({device: keyboard})};
}

test('WIN60 SE identity accepts APP and rejects bootloader and other board IDs', async () => {
  const good = device(syncReply);
  assert.equal(await good.session.connect(), true);
  assert.deepEqual(good.session.getSnapshot().identity, {
    boardId: '0204010440000000', firmwareVersion: '0.1.0.1', runMode: 1,
    fnLayers: 4, profileCount: 4, userProfileCount: 4, lightProfileCount: 4,
  });
  await good.session.disconnect();
  for (const [offset, value] of [[43, 0], [3, 9], [50, 13]]) {
    const wrongIdentity = syncReply();
    wrongIdentity[offset] = value;
    const wrong = device(() => wrongIdentity);
    assert.equal(await wrong.session.connect(false), false);
    assert.equal(wrong.keyboard.opened, false);
    assert.equal(wrong.sent.length, 1);
    await assert.rejects(wrong.session.run(async () => {}), /disconnected/);
  }
});

test('WIN60 V2 and HID interfaces without input or output report 0 receive no packet', async () => {
  for (const overrides of [{productId: 0x291b}, {collections: []}]) {
    const wrong = device(syncReply, overrides);
    assert.equal(await wrong.session.connect(false), false);
    assert.equal(wrong.sent.length, 0);
  }
});

test('slot selection checks readback and never sends an out-of-range slot', async () => {
  let slot = 0;
  const target = device(packet => {
    if (packet[1] === 1) return syncReply();
    const reply = packet.slice();
    if (packet[3] === 1) slot = packet[5];
    reply[5] = slot;
    return reply;
  });
  assert.equal(await target.session.connect(false), true);
  await target.session.run((exchange, identity) => hp.selectHpSlot(exchange, identity, 3));
  assert.equal(slot, 3);
  assert.deepEqual(target.sent.slice(1).map(packet => [...packet.slice(1, 6)]), [
    [7, 1, 0, 7, 0], [7, 1, 1, 7, 3], [7, 1, 0, 7, 0],
  ]);
  await assert.rejects(target.session.run((exchange, identity) => hp.selectHpSlot(exchange, identity, 4)), /Unknown/);
  assert.equal(target.sent.length, 4);
  await target.session.disconnect();
});

test('transactions keep requests in order and reject queued work when unplugged', async () => {
  const target = device(packet => packet[1] === 1 ? syncReply() : null);
  assert.equal(await target.session.connect(false), true);
  const sent = hp.hpPacket(7, 1, 0, 7);
  const inFlight = target.session.run(exchange => exchange(sent, 5));
  const queued = target.session.run(exchange => exchange(sent, 5));
  await Promise.resolve();
  assert.equal(target.sent.length, 2);
  target.emit(hp.hpPacket(7, 1, 0, 6));
  target.emit(sent, 1);
  target.unplug();
  await assert.rejects(inFlight, /ended/);
  await assert.rejects(queued, /disconnected/);
  assert.equal(target.sent.length, 2);
  assert.equal(target.session.connected, false);
});

test('live RGB and Hall share the WebHID queue and clear on unplug', async () => {
  const layout = ['22222222222222','22222222222222','22222222222202','20222222222202','22202222202222'];
  const pages = new Map();
  const target = device(packet => {
    if (packet[1] === 1) return syncReply();
    const reply = packet.slice();
    if (packet[1] === 4 && packet[2] === 8) new DataView(reply.buffer).setUint16(6, 1234);
    if (packet[1] === 5 && packet[2] === 1) reply.set([1,0,1,5,14,20,0],3);
    if (packet[1] === 5 && packet[2] === 2) reply.set(Uint8Array.from(layout[packet[4]], Number),5);
    if (packet[1] === 6 && packet[2] === 1) reply[8] = 2;
    if (packet[1] === 6 && packet[2] === 6) {
      reply.fill(0,4,7);
      if (packet[4]) pages.set(packet[6],packet.subarray(7));
      else reply.set(pages.get(packet[6]),7);
    }
    return reply;
  });
  const live = new hp.HpLiveStreams(target.session);
  assert.equal(await target.session.connect(false), true);
  try {
    const [rgb] = await Promise.all([live.startRgb({Escape:'#112233'}), live.startHall()]);
    assert.equal(rgb, true);
    const {hall, rgbActive} = live.getSnapshot();
    assert.equal(rgbActive, true);
    assert.equal(hall.samples.Escape.distanceMm, 1.234);
    assert.deepEqual(target.sent.slice(8,16).map(p => [p[1],p[2],p[4],p[6]]),
      [1,2,3,4,1,2,3,4].map((page,index) => [6,6,Number(index < 4),page]));
    assert.ok(target.sent.slice(16).every(packet => packet[1] === 4));
    live.offerRgbFrame({Escape:'#010203'});
  } finally {
    target.unplug();
  }
  assert.deepEqual(live.getSnapshot().hall.samples, {});
  assert.equal(live.getSnapshot().rgbActive, false);
});

test('standard remap uses OEM matrix coordinates and preserves unknown bindings', async () => {
  let value = 0x102c;
  const output = [];
  const exchange = async request => {
    if (request[1] === 3) {
      assert.deepEqual([...request.slice(1, 5)], [3, 1, 2, 4]);
      const reply = request.slice();
      new DataView(reply.buffer).setUint16(17, value);
      return reply;
    }
    if (request[6] === 0) {
      const reply = request.slice();
      reply[7] = 0x40;
      return reply;
    }
    output.push([...request.slice(1, 10)]);
    value = request[8] * 256 + request[9];
    return request;
  };
  await hp.remapHpKey(exchange, 2, 'Space', 4);
  assert.deepEqual(output, [[4, 1, 2, 4, 6, 1, 64, 16, 4]]);
  value = 0xf101;
  await assert.rejects(hp.remapHpKey(exchange, 2, 'Space', 5), /special binding/);
  assert.equal(output.length, 1);
});

test('OEM physical geometry has 61 keys distinct from sensor and LED grid size', () => {
  assert.deepEqual(hp.WIN60_SE_ROWS.map(row => row.length), [14, 14, 13, 12, 8]);
  assert.deepEqual(hp.WIN60_SE_ROWS.map(row => row.reduce((sum, key) => sum + (key.width ?? 1), 0)), [15, 15, 15, 15, 15]);
  assert.deepEqual(hp.getHpKeyCoordinates('Enter'), [2, 13]);
  assert.deepEqual(hp.getHpKeyCoordinates('KeyZ'), [3, 2]);
  assert.deepEqual(hp.getHpKeyCoordinates('Space'), [4, 6]);
  assert.deepEqual(hp.getHpKeyCoordinates('Fn'), [4, 13]);
  assert.throws(() => hp.getHpKeyCoordinates('constructor'), /Unknown/);
});

test('firmware key properties preserve axis data, inactive trigger and secondary dead zones', () => {
  const file = Buffer.from('0004030000000010010514006400c80011002204b000fa015e0ed8106803','hex');
  const data = new Uint8Array(64);
  data.set(file);
  const patch = hp.buildHpKeyPerformanceUpdate(data, {
    rapidTriggerEnabled: true, actuationMm: 1.45, splitSensitivity: true,
    pressSensitivityMm: 0.31, releaseSensitivityMm: 0.42,
    deadzoneEnabled: true, topDeadzoneMm: 0.05, bottomDeadzoneMm: 0.08
  });
  assert.equal(Buffer.from(patch).toString('hex'), '0110010514003200500011002205aa013601a40ed8106803');
});

test('advanced command payloads match independently emulated WIN60 SE packets', () => {
  const fixture = {
    DKS: [0xe3,'0384096010040010100500011006000810070040'],
    MPT: [0xe4,'03841004070810050a8c1006'],
    MT: [0xe6,'1004100500b4'],
    TGL: [0xe7,'100400b4'],
    END: [0xe8,'1004100500b4'],
    SOCD: [0xea,'010001011004100500010000'],
    RS: [0xe2,'01000101100410050000'],
    SnapFlex: [0xf0,'100410050000'],
    SnapTap: [0xf1,'010001011004100500000000'],
    DKP: [0xf3,'010001011004100500020000'],
    DKSH: [0xf2,'0384096010040008100500041006000210070001'],
  };
  for (const [kind,[type,hex]] of Object.entries(fixture)) {
    const read = {type, data: Uint8Array.from(Buffer.from(hex,'hex'))};
    const definition = hp.decodeHpAdvancedDefinition('Tab', read);
    assert.equal(definition.kind, kind);
    assert.deepEqual(hp.encodeHpAdvancedDefinition(definition), {type, coords:[1,0],data:[...read.data]});
  }
});

test('RGB applies global enable and a named onboard mode using checked readback', async () => {
  let mode = [0,2,0,38,72];
  let flags = [0,0,0,0,0,25];
  const packets = [];
  const exchange = async request => {
    const reply = request.slice();
    packets.push(request);
    if (request[1] === 5) reply.set([1,0,1,5,14,20,0],3);
    if (request[1] === 6 && request[2] === 1) {
      if (request[4]) flags = [...request.slice(5,11)];
      else reply.set(flags,5);
    }
    if (request[1] === 6 && request[2] === 2) {
      if (request[4]) mode = [...request.slice(5,10)];
      else reply.set(mode,5);
    }
    return reply;
  };
  await hp.writeHpEffect(exchange,{enabled:true,mode:8,direction:1,brightness:60,speed:40});
  assert.deepEqual(flags,[0,0,0,2,0,25]);
  assert.deepEqual(mode,[1,8,1,60,40]);
  assert.equal(packets.filter(packet => packet[1] === 6 && packet[4] === 1).length,2);
});
