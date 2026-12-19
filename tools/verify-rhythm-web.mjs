import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

// Run after npm run build. The local page feeds inaudible synthetic PCM into the built worklet.
const files = await readdir('dist/assets')
const asset = files.find(file => /^rhythmWorklet-.+\.js$/.test(file))
assert.ok(asset, 'Build the Vite app before running the worklet smoke test')
const worklet = await readFile(path.join('dist', 'assets', asset))
const server = createServer((request, response) => {
  if (request.url === '/worklet.js') {
    response.setHeader('Content-Type', 'text/javascript')
    response.end(worklet)
  } else {
    response.setHeader('Content-Type', 'text/html')
    response.end('<!doctype html><title>Rhythm Sync worklet smoke test</title>')
  }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const url = 'http://127.0.0.1:' + server.address().port
const exercise = async () => {
  const ctx = new AudioContext()
  if (!ctx.audioWorklet) throw new Error('AudioWorklet unavailable at ' + location.href + ', secure=' + isSecureContext + ', title=' + document.title)
  await ctx.audioWorklet.addModule('/worklet.js')
  await ctx.resume()
  const frames = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.8), ctx.sampleRate)
  const pcm = frames.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) {
    const t = i / ctx.sampleRate
    const age = t - 0.4
    pcm[i] = 0.3 * Math.sin(Math.PI * 2 * 42 * t) +
      (age >= 0 ? 0.65 * Math.exp(-age * 46) * Math.sin(Math.PI * 2 * 118 * age) : 0)
  }
  const node = new AudioWorkletNode(ctx, 'openaula-rhythm')
  const muted = ctx.createGain()
  muted.gain.value = 0
  const source = ctx.createBufferSource()
  source.buffer = frames
  source.connect(node).connect(muted).connect(ctx.destination)
  const received = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('No kick or spectrum from AudioWorklet')), 5000)
    node.port.onmessage = ({ data }) => {
      const { bands, hits, spectrum } = data.analysis
      if (bands[0] > 0 && spectrum.some(value => value > 0) && hits.some(hit => hit.atMs > 300)) {
        clearTimeout(timeout)
        resolve({ rate: ctx.sampleRate, bands, kick: hits.at(-1).strength })
      }
    }
  })
  source.start()
  try {
    return await received
  } finally {
    await ctx.close()
  }
}

const browsers = process.argv.length > 2 ? process.argv.slice(2) : [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
].filter(existsSync)
assert.ok(browsers.length, 'Pass a path to a Chromium browser')
try {
  for (const executable of browsers) {
    const directory = await mkdtemp(path.join(tmpdir(), 'openaula-rhythm-browser-'))
    const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run',
      '--no-default-browser-check', '--disable-background-mode', '--autoplay-policy=no-user-gesture-required',
      '--unsafely-treat-insecure-origin-as-secure=' + url,
      '--remote-debugging-port=0', '--user-data-dir=' + directory, url],
      { windowsHide: true, stdio: 'ignore' })
    const exited = new Promise(resolve => {
      child.once('close', resolve)
      child.once('error', resolve)
    })
    let socket
    try {
      let target
      for (let i = 0; i < 100 && !target; i++) {
        const portFile = await readFile(path.join(directory, 'DevToolsActivePort'), 'utf8').catch(() => '')
        const port = Number(portFile.split('\n')[0])
        if (port) {
          const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then(res => res.json()).catch(() => [])
          target = tabs.find(tab => tab.url === url + '/')
        }
        if (!target) await wait(100)
      }
      assert.ok(target, 'Browser did not open the test tab')
      socket = new WebSocket(target.webSocketDebuggerUrl)
      await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true })
        socket.addEventListener('error', reject, { once: true })
      })
      let command = 0
      const evaluate = expression => new Promise((resolve, reject) => {
        const id = ++command
        const timer = setTimeout(() => {
          socket.removeEventListener('message', onMessage)
          reject(new Error('DevTools did not respond'))
        }, 8000)
        function onMessage({ data }) {
          const message = JSON.parse(data)
          if (message.id !== id) return
          clearTimeout(timer)
          socket.removeEventListener('message', onMessage)
          resolve(message)
        }
        socket.addEventListener('message', onMessage)
        socket.send(JSON.stringify({ id, method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true } }))
      })
      let ready
      for (let i = 0; i < 50 && !ready; i++) {
        const state = await evaluate('isSecureContext && document.title === "Rhythm Sync worklet smoke test"')
        ready = state.result?.result?.value === true
        if (!ready) await wait(100)
      }
      assert.ok(ready, 'Browser did not finish navigating to the local smoke page')
      const message = await evaluate('(' + exercise.toString() + ')()')
      const measurement = message.result?.result?.value
      assert.ok(measurement?.rate > 0 && measurement.kick > 0, JSON.stringify(message))
      console.log(path.basename(executable) + ' ' + JSON.stringify(measurement))
    } finally {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ id: 1000, method: 'Browser.close' }))
      }
      await Promise.race([exited, wait(2000)])
      socket?.close()
      if (child.exitCode === null) child.kill()
      const resolved = path.resolve(directory)
      assert.equal(path.dirname(resolved), path.resolve(tmpdir()))
      assert.ok(path.basename(resolved).startsWith('openaula-rhythm-browser-'))
      await rm(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(error => console.warn(error.message))
    }
  }
} finally {
  server.closeAllConnections()
  server.close()
}
