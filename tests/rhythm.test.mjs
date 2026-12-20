import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {rolldown} from 'rolldown'
async function bundle(input){const b=await rolldown({input,external:/^node:/});try{const {output}=await b.generate({format:'esm'});return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)}finally{await b.close()}}
const {defaultRhythm,defaultRhythmResponse,validateRhythm,restoreRhythm,rhythmDemo,rhythmRelease,renderRhythmAudioFrame,RHYTHM_MODES}=await bundle('src/keyboard/rhythm.ts')
const {nativeRhythmCommand}=await bundle('service/rhythm.ts')
const {HERO68_KEY_POSITIONS}=await bundle('src/protocol/hero68/keyPositions.ts')
test('rhythm defaults use low-latency controls and reject invalid persisted/API configuration',()=>{
  const c=defaultRhythm();assert.deepEqual(validateRhythm(c),c);assert.equal(c.releaseMs,80);assert.equal(c.spectrum.window,'hann');assert.equal(c.spectrum.db,35)
  for(const patch of [{version:2},{keyMode:168},{keyMode:430},{sideMode:507},{brightness:101},{sensitivity:0},{releaseMs:201},{color:'#xyzxyz'},{endpoint:'x\nstop'},{palette:'unknown'},{spectrum:{...c.spectrum,spatialRadius:1.5}},{spectrum:{...c.spectrum,window:'unknown'}},{brightness:NaN}])assert.throws(()=>validateRhythm({...c,...patch}))
  assert.equal(validateRhythm({...c,keyMode:169,sensitivity:.1}).sensitivity,.1)
})
test('native command preserves endpoint UTF-8 and all control fields, gates unverified side output',()=>{
  const c={...defaultRhythm(),endpoint:'Thiết bị âm thanh;test'};const fields=nativeRhythmCommand(c).slice(7).split(';');assert.equal(fields.length,14);assert.equal(Buffer.from(fields[13],'hex').toString('utf8'),c.endpoint);assert.equal(+fields[4],80)
  assert.throws(()=>nativeRhythmCommand({...c,keyMode:430}),/Invalid rhythm/)
  for(const sideMode of [501,502,503,504,505,506])assert.throws(()=>nativeRhythmCommand({...c,sideMode}),/not been verified/)
})
test('saved removed Beat Pulse migrates to Spectrum and web-synth migrates to default while new API commands reject 430',()=>{
  const old={...defaultRhythm(),keyMode:430,brightness:53,endpoint:'saved-speakers',color:'#abcdef',syncOffsetMs:-40,tempoMode:'target',tempoBpm:600}
  const migrated=restoreRhythm(old)
  assert.deepEqual(migrated,{...defaultRhythm(),brightness:53,endpoint:'saved-speakers',color:'#abcdef'})
  assert.equal(nativeRhythmCommand(migrated).slice(7).split(';')[0],'428')
  assert.equal(restoreRhythm({...defaultRhythm(),endpoint:'web-synth'}).endpoint,'default')
  assert.throws(()=>validateRhythm(old));assert.throws(()=>nativeRhythmCommand(old))
  assert.throws(()=>restoreRhythm({...old,keyMode:999}));assert.throws(()=>restoreRhythm({...old,brightness:101}))
  for(const mode of RHYTHM_MODES)assert.deepEqual(restoreRhythm({...defaultRhythm(),keyMode:mode.id}),validateRhythm({...defaultRhythm(),keyMode:mode.id}))
})
test('optional response settings survive migration and native encoding without overwriting the saved source',()=>{
  const response={...defaultRhythmResponse,nationStyle:'cinematic',punch:1.65,noiseGate:0.012}
  const saved={...defaultRhythm(),keyMode:435,endpoint:'app:C:\\Music\\player.exe',response}
  assert.deepEqual(restoreRhythm(saved),saved)
  const fields=nativeRhythmCommand(saved).slice(7).split(';')
  assert.equal(fields.length,29)
  assert.equal(Buffer.from(fields[13],'hex').toString('utf8'),saved.endpoint)
  assert.deepEqual(fields.slice(14,17),['2','2','1.65'])
  assert.throws(()=>validateRhythm({...saved,response:{...response,bassLow:100,bassHigh:105}}))
})
test('Release decreases with elapsed time and a longer setting preserves more of the previous level',()=>{
  assert.equal(rhythmRelease(1,0,16,0),0)
  assert.ok(rhythmRelease(1,0,16,80)>rhythmRelease(1,0,16,40))
  assert.ok(Math.abs(rhythmRelease(rhythmRelease(1,0,16,80),0,16,80)-rhythmRelease(1,0,32,80)) < 1e-12)
})
test('native color order exactly matches all web key IDs and real POS, including AltRight',()=>{
  const header=readFileSync('service/native/rhythm_core.h','utf8'),body=header.match(/positions\s*=\s*\{([^}]+)\}/)[1]
  const positions=body.split(',').map(Number).filter(Number.isFinite)
  assert.deepEqual(positions,Object.values(HERO68_KEY_POSITIONS));assert.equal(positions.length,68);assert.equal(new Set(positions).size,68)
})
test('illustrative demo covers every mode and all keys without hardware or hidden 168',()=>{
  assert.deepEqual(RHYTHM_MODES.map(mode=>mode.id),[169,170,171,172,173,428,429,432,434,435,436,437,438,180]);assert.ok(!RHYTHM_MODES.some(m=>m.id===430));assert.ok(!RHYTHM_MODES.some(m=>m.id===168))
  for(const mode of RHYTHM_MODES){const f=rhythmDemo({...defaultRhythm(),keyMode:mode.id},250);assert.deepEqual(Object.keys(f.keys),Object.keys(HERO68_KEY_POSITIONS));assert.equal(f.side.length,18);assert.ok(f.level>=0&&f.level<=1)}
  assert.ok(Object.values(rhythmDemo({...defaultRhythm(),keyMode:180,palette:'fixed'},0).keys).every(c=>c==='#000000'))
})
test('live renderRhythmAudioFrame stays 100% dark with 0% level across all modes when no audio or silence is playing',()=>{
  const silentFft=new Uint8Array(512)
  const silentWave=new Uint8Array(1024).fill(128)
  for(const mode of RHYTHM_MODES){
    const cfg={...defaultRhythm(),keyMode:mode.id,sideMode:503}
    const noSource=renderRhythmAudioFrame(cfg,500,null,null,'win68HeMax',false)
    assert.equal(noSource.level,0,`mode ${mode.id} with null audio must have level 0`)
    assert.ok(Object.values(noSource.keys).every(c=>c==='#000000'),`mode ${mode.id} with null audio must keep all keys #000000`)
    assert.ok(noSource.side.every(c=>c==='#181c20'),`mode ${mode.id} with null audio must keep side LEDs dark`)

    const zeroAudio=renderRhythmAudioFrame(cfg,500,silentFft,silentWave,'win68HeMax',false)
    assert.equal(zeroAudio.level,0,`mode ${mode.id} with silent audio must have level 0`)
    assert.ok(Object.values(zeroAudio.keys).every(c=>c==='#000000'),`mode ${mode.id} with silent audio must keep all keys #000000`)
    assert.ok(zeroAudio.side.every(c=>c==='#181c20'),`mode ${mode.id} with silent audio must keep side LEDs dark`)
  }
})
test('Spectrum Bars lights up top number row on strong bands and Audio Marquee / Radial Chase scale with music energy',()=>{
  const topRowIds=['Escape','Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8','Digit9','Digit0','Minus','Equal','Backspace','Insert']
  const loudFft=new Uint8Array(512).fill(220)
  const loudWave=new Uint8Array(1024).map((_,i)=>i%2?220:36)
  const sbFrame=renderRhythmAudioFrame({...defaultRhythm(),keyMode:429},200,loudFft,loudWave,'win68HeMax',false)
  assert.ok(topRowIds.every(id=>sbFrame.keys[id]!=='#000000'),'Spectrum Bars must light the top number row when bands are strong')

  const lowFft=new Uint8Array(512).fill(45)
  const lowWave=new Uint8Array(1024).map((_,i)=>i%2?142:114)
  for(const modeId of [432,434]){
    const low=renderRhythmAudioFrame({...defaultRhythm(),keyMode:modeId},200,lowFft,lowWave,'win68HeMax',false)
    const high=renderRhythmAudioFrame({...defaultRhythm(),keyMode:modeId},200,loudFft,loudWave,'win68HeMax',false)
    const countLit=f=>Object.values(f.keys).filter(c=>c!=='#000000').length
    assert.ok(countLit(low)>0&&countLit(high)>countLit(low),`mode ${modeId} must light more keys on louder beats`)
  }
})

test('live spectrum modes lift on a kick and settle with unchanged FFT bins',()=>{
  for(const keyMode of [428,429]){
    const cfg={...defaultRhythm(),keyMode,sensitivity:.8,palette:'fixed',color:'#ffffff'}
    const analysis={level:.4,bands:[.4,.4,.2,.1],spectrum:Array(16).fill(.25),hits:[{id:1,atMs:1000,strength:.9}]}
    const light=t=>Object.values(renderRhythmAudioFrame(cfg,t,null,null,'win68HeMax',false,analysis,.04,analysis.spectrum).keys)
      .reduce((sum,c)=>sum+parseInt(c.slice(1,3),16),0)/68
    const base=light(980)
    assert.ok(light(1016)>base+10)
    assert.ok(light(1170)<base+3)
  }
})

test('Nation moves between hits, respects background and leaves room for the kick', () => {
  const cfg={...defaultRhythm(),keyMode:435,palette:'fixed',color:'#ffffff'}
  const base={level:.5,bassMotion:0,bassWeight:.3,density:.6,intensity:.8,phase:0,
    bands:[0,0,.4,0],spectrum:Array(16).fill(.25),hits:[]}
  function render(nationStyle, changes={}, background=.45) {
    const response={...defaultRhythmResponse,nationStyle,background}
    const frame=renderRhythmAudioFrame({...cfg,response},1015,null,null,'win68HeMax',false,{...base,...changes})
    return Object.values(frame.keys).map(c=>parseInt(c.slice(1,3),16))
  }
  const sum=keys=>keys.reduce((a,b)=>a+b,0)
  const normal=render('elastic')
  assert.equal(sum(render('elastic',{},0)),0)
  assert.ok(sum(normal)>sum(render('elastic',{intensity:.2})))
  assert.notDeepEqual(normal,render('elastic',{phase:Math.PI}))
  assert.ok(sum(render('punchy'))<sum(normal))
  assert.ok(sum(render('cinematic'))>sum(normal))
  const kick={hits:[{id:1,atMs:1000,strength:.9}]}
  assert.ok(sum(render('elastic',kick))>sum(normal)*2)
})

test('Nation retracts faster during a roll while the bass bed moves independently',()=>{
  const cfg={...defaultRhythm(),keyMode:435,palette:'fixed',color:'#ffffff'}
  function light(t,bassMotion,hits){
    const analysis={level:.5,bassMotion,bands:[.5,.5,.2,.1],spectrum:Array(16).fill(.25),hits}
    const frame=renderRhythmAudioFrame(cfg,t,null,null,'win68HeMax',false,analysis)
    return Object.values(frame.keys).reduce((sum,c)=>sum+parseInt(c.slice(1,3),16),0)
  }
  const fast=[{id:1,atMs:940,strength:.9},{id:2,atMs:1000,strength:.9}]
  const single=fast.slice(1)
  assert.ok(light(1015,.6,fast)>68*102)
  assert.equal(light(1015,.6,fast),light(1015,.6,single))
  assert.ok(light(1050,.6,fast)<light(1050,.6,single))
  assert.ok(light(1050,.6,[])>light(1050,0,[]))
})
