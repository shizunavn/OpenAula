import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const bundle = await rolldown({
  input: 'hp-ui-entry',
  platform: 'node',
  plugins: [{
    name: 'hp-ui-fixtures',
    resolveId(id) {
      if (id === 'hp-ui-entry') return id;
      if (/\.(css|png|webp|svg)$/.test(id)) return '\0fixture:' + id + '.js';
    },
    load(id) {
      if (id.startsWith('\0fixture:')) return `export default ${JSON.stringify(id.slice(9, -3))}`;
      if (id === 'hp-ui-entry') return `
        export { createElement } from 'react';
        export { renderToStaticMarkup } from 'react-dom/server.node';
        export { DeviceConnectionPanel } from './src/app/components/DeviceConnectionPanel';
        export { heroDeviceModel } from './src/keyboard/devices';
      `;
    },
  }],
});
const directory = await mkdtemp(join(tmpdir(), 'openaula-hp-ui-'));
const modulePath = join(directory, 'hp-ui.mjs');
let ui;
try {
  const {output} = await bundle.generate({format:'esm', codeSplitting:false});
  await writeFile(modulePath, output[0].code);
  ui = await import(pathToFileURL(modulePath).href);
} finally {
  await bundle.close();
  await rm(modulePath, { force: true });
  await rmdir(directory);
}
const {createElement, renderToStaticMarkup, DeviceConnectionPanel, heroDeviceModel} = ui;

function panel(model, state, firmwareVersion) {
  return renderToStaticMarkup(createElement(DeviceConnectionPanel, {
    deviceConnectionState: state, checkingConnection: false, deviceModel: model,
    selectedModel: heroDeviceModel(model), profileSlot: 0, profileBusy: false,
    deviceReadState: 'idle', deviceActionError: null, deviceError: null,
    win60Se: model === 'win60Se', firmwareVersion,
    onConnectOrDisconnect() {}, onReadFromDevice() {}, onSelectDeviceModel() {}, onSelectProfileSlot() {},
  }));
}

test('main connection panel shows WIN60 SE beta, firmware and OEM link', () => {
  const connected = panel('win60Se', 'connected', '0.1.0.1');
  assert.match(connected, /Beta testing/);
  assert.match(connected, /Firmware: 0\.1\.0\.1/);
  assert.match(connected, /href="https:\/\/hub\.aulacn\.com\/"[^>]*>Open AULA HUB/);
  assert.doesNotMatch(connected, /<img/);
  assert.doesNotMatch(panel('win60Se', 'disconnected', '0.1.0.1'), /Firmware:/);
  assert.doesNotMatch(panel('hero68', 'connected', '0.1.0.1'), /Open AULA HUB/);
});
