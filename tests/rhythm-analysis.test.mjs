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

test('fast upper notes move the field independently of bass and playback volume', () => {
  function phrase(volume, moving, bass = 0) {
    const analyzer = new RhythmAnalyzer(48000)
    for (let i = 0; i < 48000; i++) {
      const angle = 2 * Math.PI * i / 48000
      const note = moving && Math.floor(i / 1920) % 2 ? 1600 : 600
      analyzer.push(volume * (.3 * Math.sin(note * angle) + bass * Math.sin(60 * angle)))
    }
    const result = analyzer.snapshot()
    for (let i = 0; i < 4800; i++) analyzer.push(0)
    const quiet = analyzer.snapshot()
    assert.equal(quiet.intensity, 0)
    assert.equal(quiet.density, 0)
    assert.equal(quiet.bassWeight, 0)
    assert.equal(quiet.phase, result.phase)
    return result
  }
  const held = phrase(1, false)
  const notes = phrase(1, true)
  const soft = phrase(.1, true)
  assert.deepEqual(notes.hits, [])
  assert.ok(notes.density > held.density + .25)
  assert.ok(notes.intensity > held.intensity + .08)
  assert.ok(Math.abs(notes.intensity - soft.intensity) < .01)
  assert.ok(phrase(1, true, .4).bassWeight > notes.bassWeight + .5)
})

function rampTrack(rate, volume) {
  const analyzer = new RhythmAnalyzer(rate)
  const hits = new Map()
  for (let i=0;i<rate*2;i++) {
    const t=i/rate
    let sample=.23*Math.sin(2*Math.PI*870*t)
    for(const [onset,amp] of [[.5,.065],[.95,.55],[1.4,.4]]){
      const age=t-onset
      if(age>=0)sample+=amp*Math.exp(-7*age)*Math.sin(2*Math.PI*70*age)
    }
    if(analyzer.push(sample*volume))for(const hit of analyzer.snapshot().hits)hits.set(hit.id,hit)
  }
  return [...hits.values()].filter(h=>h.atMs>300)
}

function roll(rate, volume) {
  const analyzer = new RhythmAnalyzer(rate)
  const hits = new Map()
  for (let i=0;i<rate*1.8;i++) {
    const t=i/rate
    let sample=.35*Math.sin(2*Math.PI*65*t)
    if(t>=.6&&t<1.56) {
      const age=(t-.6)%.08
      sample+=.29*Math.exp(-27*age)*Math.sin(2*Math.PI*160*age)
    }
    if(analyzer.push(sample*volume))for(const hit of analyzer.snapshot().hits)hits.set(hit.id,hit)
  }
  return [...hits.values()].filter(h=>h.atMs>300)
}

test('the bass roll retains all twelve attacks on a held sub at 10% and full volume', () => {
  for (const rate of [44100, 48000, 96000]) {
    for (const volume of [.1, 1]) {
      const hits = roll(rate, volume)
      assert.equal(hits.length, 12, JSON.stringify({ rate, volume, hits }))
      hits.forEach(({ atMs }, i) => {
        const delay = atMs - (600 + 80*i)
        assert.ok(delay >= 0 && delay <= 25, 'delay '+delay)
      })
    }
  }
})

test('decaying bass leaves a single hit per attack and keeps quiet accents distinct', () => {
  for (const rate of [44100, 48000, 96000]) {
    const loud = rampTrack(rate, 1)
    const soft = rampTrack(rate, .1)
    assert.equal(loud.length, 3)
    assert.deepEqual(soft.map(h=>h.atMs), loud.map(h=>h.atMs))
    assert.ok(loud[1].strength > loud[0].strength + .15)
    loud.forEach((h,i) => assert.ok(Math.abs(h.strength-soft[i].strength)<.01))
  }
})
