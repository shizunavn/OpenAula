import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rolldown } from 'rolldown'

const compiler = await rolldown({ input: 'src/keyboard/rhythmAnalysis.ts' })
const { output } = await compiler.generate({ format: 'esm' })
await compiler.close()
const { RhythmAnalyzer } = await import(
  'data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64')
)

function listen(rate, { timing = [], volume = 0.8, bass = 0.33, high = 0 } = {}) {
  const analyzer = new RhythmAnalyzer(rate)
  const hits = new Map()
  let now = 0
  for (let i = 0; i < 1.6 * rate; i++) {
    now = i / rate
    let sample = bass * Math.sin(2 * Math.PI * 42 * now)
    for (const onset of timing) {
      const age = now - onset
      if (age >= 0 && age < 0.07) {
        sample += 0.63 * Math.exp(-46 * age) * Math.sin(2 * Math.PI * 118 * age)
      }
    }
    sample += high * Math.sin(2 * Math.PI * 5400 * now) * (now > 0.5 && now < 0.8 ? 1 : 0)
    if (analyzer.push(sample * volume)) {
      for (const hit of analyzer.snapshot().hits) hits.set(hit.id, hit)
    }
  }
  return [...hits.values()].filter(hit => hit.atMs > 400)
}

test('steady sub-bass and a high-frequency burst do not generate repeated kick events', () => {
  for (const rate of [44100, 48000]) {
    assert.deepEqual(listen(rate), [])
    assert.deepEqual(listen(rate, { bass: 0, high: 0.7 }), [])
  }
})

test('the same dense bass track preserves three kick attacks over changes in playback volume', () => {
  for (const rate of [44100, 48000]) {
    for (const volume of [0.3, 0.8]) {
      for (const spacing of [0.05, 0.0625, 0.075, 0.083, 0.1, 0.125]) {
        const timing = [0.7, 0.7 + spacing, 1.2]
        const hits = listen(rate, { timing, volume })
        assert.equal(hits.length, timing.length, JSON.stringify({ rate, volume, spacing, hits }))
        hits.forEach((hit, index) => {
          const delay = hit.atMs - timing[index] * 1000
          assert.ok(delay >= 0 && delay <= 25, `event at ${hit.atMs}ms was ${delay}ms late`)
        })
      }
    }
  }
})
