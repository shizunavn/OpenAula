import assert from 'node:assert/strict'
import {test} from 'node:test'
import {rolldown} from 'rolldown'
import {spawn} from 'node:child_process'
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises'
import path from 'node:path'
async function load(input){const b=await rolldown({input});try{const {output}=await b.generate({format:'esm',codeSplitting:false});return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'))}finally{await b.close()}}
const {defaultRgb}=await load('src/protocol/hero68/rgb.ts'),{defaultCustomRgb}=await load('src/keyboard/customRgbModel.ts'),{defaultRhythm}=await load('src/keyboard/rhythm.ts')
await mkdir('.refactor',{recursive:true})
const dir=await mkdtemp(path.resolve('.refactor/service-custom-test-')),state=path.join(dir,'state');await mkdir(state)
const b=await rolldown({input:'service/main.ts',external:/^node:/});try{await b.write({format:'cjs',file:path.join(dir,'service.cjs')})}finally{await b.close()}
const base='http://127.0.0.1:16915';let service,output=''
const readStatus=async()=>(await fetch(base+'/status')).json()
const post=async(url,input={})=>{const r=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});return{code:r.status,value:await r.json()}}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
test('Custom service revisions, persistence and unchanged onboard restoration use the existing pipeline',async t=>{
 service=spawn(process.execPath,['--require',path.resolve('tests/fixtures/gamepad-service-bridge.cjs'),path.join(dir,'service.cjs'),'--state-dir',state,'--port','16915'],{windowsHide:true})
 service.stdout.on('data',d=>output+=d);service.stderr.on('data',d=>output+=d);t.after(()=>{if(service.exitCode===null)service.kill()})
 let ready=false;for(let i=0;i<80;i++){if(service.exitCode!==null)throw Error(output);try{await readStatus();ready=true;break}catch{}await wait(50)}assert.ok(ready,output)
 const profile=defaultRgb();profile.keys.mode=3;profile.custom=defaultCustomRgb(profile);profile.custom.base.mode=19;profile.custom.enabled=true
 let active
 await t.test('Start exposes configuration; polling status adds zero Hall demand',async()=>{
  const r=await post('/mode',{mode:'custom',profile});assert.equal(r.code,200,r.value.error);active=r.value
  assert.equal(active.customRevision,1);assert.equal(active.customConfiguration.custom.base.mode,19)
  for(let i=0;i<3;i++)assert.equal((await readStatus()).sharedHall,true)
  assert.equal((await readStatus()).gamepad.hall.consumers.length,0)
 })
 await t.test('intermittent native frame stalls retain their timestamp and log bounded diagnostics',async()=>{
  const event=gapMs=>'custom-frame:'+JSON.stringify({submission:0,packets:4,frameMs:7,gapMs,droppedFrames:2,reusedFrames:1})
  await writeFile(path.join(state,'fixture-events.json'),JSON.stringify([event(160),event(180)]))
  let status
  for(let i=0;i<30;i++){status=await readStatus();if(status.gapsOver100===2)break;await wait(50)}
  assert.equal(status.gapsOver100,2);assert.equal(status.maxGapMs,180)
  assert.ok(Number.isFinite(Date.parse(status.lastLongGapAt)))
  await wait(50)
  const log=await readFile(path.join(state,'service.log'),'utf8')
  assert.match(log,/RGB frame gap 160\.0ms mode=custom .*hallTimeouts=0 eventLoopP99=/)
  assert.equal(log.match(/RGB frame gap/g).length,1,'repeated stalls must not cause synchronous log spam')
 })
 await t.test('coalesced frame telemetry retains native output totals, hidden gaps and IPC statistics',async()=>{
  const before=await readStatus()
  const events=[
   'bridge-stats:'+JSON.stringify({customTicks:73,queuedReplies:0,queuedKeys:0,queuedTelemetry:2,coalescedTelemetry:24}),
   'custom-frame:'+JSON.stringify({submission:0,packets:4,frameMs:1,gapMs:17,droppedFrames:2,reusedFrames:19,outputFrames:20,outputPackets:80,renderedFrames:1,outputMaxGapMs:180,outputLongGaps:2}),
   'custom-frame:'+JSON.stringify({submission:0,packets:4,frameMs:1,gapMs:17,droppedFrames:2,reusedFrames:19,outputFrames:20,outputPackets:80,renderedFrames:1,outputMaxGapMs:180,outputLongGaps:2}),
  ]
  await writeFile(path.join(state,'fixture-events.json'),JSON.stringify(events))
  let status
  for(let i=0;i<30;i++){status=await readStatus();if(status.ipc?.coalescedTelemetry===24&&status.frames===before.frames+20)break;await wait(50)}
  assert.equal(status.frames,before.frames+20);assert.equal(status.packets,before.packets+80)
  assert.equal(status.gapsOver100,2);assert.equal(status.maxGapMs,180);assert.equal(status.writeMs,1)
  assert.equal(status.ipc.coalescedTelemetry,24)
  // A long gap can disappear from the latest frame while its native total remains.
  await writeFile(path.join(state,'fixture-events.json'),JSON.stringify([
   'custom-frame:'+JSON.stringify({submission:0,packets:4,frameMs:1,gapMs:17,droppedFrames:3,reusedFrames:20,outputFrames:21,outputPackets:84,renderedFrames:1,outputMaxGapMs:220,outputLongGaps:3}),
  ]))
  for(let i=0;i<30;i++){status=await readStatus();if(status.gapsOver100===3)break;await wait(50)}
  assert.equal(status.frames,before.frames+21);assert.equal(status.gapsOver100,3);assert.equal(status.maxGapMs,220)
 })
 await t.test('live edits retain session/target and defer disk persistence',async()=>{
  const stored=await readFile(path.join(state,'preset.json'),'utf8')
  for(const brightness of [10,11,12]){
   const p=structuredClone(profile);p.custom.base.brightness=brightness;p.colors.KeyW=[0,0,0]
   const r=await post('/preset',{profile:p,sessionId:active.sessionId,expectedRevision:active.customRevision});assert.equal(r.code,200,r.value.error);assert.equal(r.value.sessionId,active.sessionId);active=r.value
  }
  assert.equal(await readFile(path.join(state,'preset.json'),'utf8'),stored)
  assert.equal(JSON.parse(await readFile(path.join(state,'fixture-hid.json'),'utf8')).customStarts,1)
  await wait(350);const saved=JSON.parse(await readFile(path.join(state,'preset.json'),'utf8'));assert.equal(saved.profile.custom.base.brightness,12);assert.deepEqual(saved.profile.colors.KeyW,[0,0,0])
 })
 await t.test('stale revisions return 409 without changing configuration; legacy requests remain valid',async()=>{
  const before=active.customRevision,r=await post('/preset',{profile,sessionId:active.sessionId,expectedRevision:before-1});assert.equal(r.code,409)
  assert.equal((await readStatus()).customRevision,before)
  const old=await post('/preset',{profile,sessionId:active.sessionId});assert.equal(old.code,200);active=old.value
 })
 await t.test('Stop flushes final colors and returns to the same onboard mode with no dirty workaround',async()=>{
  const p=structuredClone(profile);p.custom.base.brightness=8
  const r=await post('/preset',{profile:p,sessionId:active.sessionId,expectedRevision:active.customRevision});assert.equal(r.code,200);active=r.value
  const stop=await post('/mode',{mode:'onboard'});assert.equal(stop.code,200);assert.equal(stop.value.mode,'onboard');assert.equal(stop.value.enabled,false)
  const saved=JSON.parse(await readFile(path.join(state,'preset.json'),'utf8'));assert.equal(saved.profile.custom.base.brightness,8);assert.equal(saved.mode,'onboard')
  const late=await post('/preset',{profile,sessionId:active.sessionId,expectedRevision:active.customRevision});assert.equal(late.code,400)
 })
 await t.test('Rhythm to unchanged onboard and shutdown retain saved Custom draft',async()=>{
  const start=await post('/rhythm/start',{configuration:defaultRhythm()});assert.equal(start.code,200,start.value.error)
  const before=await readStatus()
  await writeFile(path.join(state,'fixture-events.json'),JSON.stringify([
   'rhythm-frame:'+JSON.stringify({colors:Array(68).fill('#123456'),packets:4,frameMs:1,gapMs:17,droppedFrames:0,audioLevel:0,audioState:'stopped',audioError:'',audioEndpoint:'',sampleRate:48000,audioToWriteMs:-1,captureToWriteMs:-1,audioTimestampInvalid:false,renderMs:.2,encodeMs:.3,writeMs:.5,outputFrames:1,outputPackets:4,renderedFrames:0,outputMaxGapMs:150,outputLongGaps:1}),
  ]))
  let status
  for(let i=0;i<30;i++){status=await readStatus();if(status.frames===1)break;await wait(50)}
  assert.equal(status.frames,1);assert.equal(status.gapsOver100,before.gapsOver100+1)
  assert.equal(status.maxGapMs,150,'a fresh Rhythm counter must preserve its first coalesced long gap')
  const stop=await post('/mode',{mode:'onboard'});assert.equal(stop.code,200);assert.equal(stop.value.mode,'onboard')
  assert.equal(stop.value.customConfiguration.custom.base.brightness,8)
 })
 await t.test('debounce can be set independently of app rules and is stored for restart',async()=>{
  let result=await post('/profiles/debounce',{debounceMs:200});assert.equal(result.code,200)
  assert.equal(result.value.autoProfile.debounceMs,200)
  result=await post('/profiles/sync',{notifyOnSwitch:false});assert.equal(result.value.autoProfile.debounceMs,200)
  assert.equal((await post('/profiles/debounce',{debounceMs:'0'})).code,400)
  assert.equal(result.value.autoProfile.minDwellMs,3000)
  const dwell=await post('/profiles/dwell',{minDwellMs:0});assert.equal(dwell.code,200)
  assert.equal(dwell.value.autoProfile.minDwellMs,1000)
  assert.equal(dwell.value.autoProfile.debounceMs,200)
  assert.equal((await post('/profiles/dwell',{minDwellMs:'1000'})).code,400)
 })
 await t.test('physical slot readback selects saved RGB, preserves fallback and isolates stale editors',async()=>{
  const configure=input=>post('/rgb/profile-links',input)
  const model='hero68',slot0=structuredClone(profile),slot1=structuredClone(profile)
  slot0.custom.base.brightness=6;slot1.custom.base.brightness=16
  assert.equal((await configure({model,enabled:true})).code,200)
  for(const [slot,entry] of [slot0,slot1].entries()){
   const saved=await configure({model,slot,profile:entry});assert.equal(saved.code,200,saved.value.error);
  }
  assert.equal((await configure({model,slot:3,profile})).code,400)
  for (const [slot, brightness] of [[0,6],[1,16],[2,null]]) {
   const response = await fetch(base+`/rgb/profile-links?model=${model}&slot=${slot}`)
   assert.equal(response.status,200)
   const {profile:saved}=await response.json()
   assert.equal(saved?.custom.base.brightness ?? null,brightness)
  }
  const separate = await configure({model:'hero84',enabled:true,initialProfile:slot0})
  assert.equal(separate.code,200,separate.value.error)
  assert.deepEqual(separate.value.rgbProfileLinks.models.hero84.savedSlots,[0,1,2])
  const start=await post('/mode',{mode:'custom',linkModel:model,slot:0,profile:slot0})
  assert.equal(start.code,200,start.value.error);assert.equal(start.value.rgbProfileLinks.activeSlot,0)
  const changeSlot=async slot=>{
   await writeFile(path.join(state,'fixture-profile-slot.json'),JSON.stringify(slot))
   for(let i=0;i<45;i++){const status=await readStatus();if(status.rgbProfileLinks.activeSlot===slot)return status;await wait(40)}
   assert.fail('physical slot did not update')
  }
  const switched=await changeSlot(1)
  assert.equal(switched.customConfiguration.custom.base.brightness,16)
  assert.notEqual(switched.sessionId,start.value.sessionId)
  const stale=await post('/preset',{profile:slot0,linkModel:model,slot:0,sessionId:start.value.sessionId,expectedRevision:start.value.customRevision})
  assert.equal(stale.code,409)
  assert.equal((await changeSlot(2)).customConfiguration.custom.base.brightness,8)
  assert.equal((await changeSlot(1)).customConfiguration.custom.base.brightness,16)
 })
 await t.test('native hotkey events toggle modes and a rejected registration retains the previous shortcut',async()=>{
  const configure=hotkey=>post('/rgb/profile-links',{hotkey})
  assert.equal((await configure('L')).code,400)
  assert.equal((await configure('Ctrl+Alt+L')).code,200)
  assert.equal((await configure('Ctrl+Alt+F12')).code,400)
  assert.equal((await readStatus()).rgbProfileLinks.hotkey,'Ctrl+Alt+L')
  for(const mode of ['onboard','custom']){
   await writeFile(path.join(state,'fixture-events.json'),JSON.stringify(['rgb-hotkey!']))
   let status
   for(let i=0;i<40;i++){status=await readStatus();if(status.mode===mode)break;await wait(40)}
   assert.equal(status.mode,mode)
   if(mode==='custom')assert.equal(status.customConfiguration.custom.base.brightness,16)
  }
  const saved=JSON.parse(await readFile(path.join(state,'profiles.json'),'utf8'))
  assert.equal(saved.debounceMs,200)
  assert.equal(saved.rgbProfileBindings.hero68.profiles[1].custom.base.brightness,16)
  assert.equal(saved.rgbToggleHotkey,'Ctrl+Alt+L')
 })
 await t.test('Rhythm has its own per-slot presets and hotkey, then restores Custom on the current slot',async()=>{
  const model='hero68',slotFile=path.join(state,'fixture-profile-slot.json')
  const preset=brightness=>({...defaultRhythm(),brightness})
  const link=input=>post('/rhythm/profile-links',input)
  const hotkey=()=>writeFile(path.join(state,'fixture-events.json'),JSON.stringify(['rhythm-hotkey!']))
  async function until(predicate){
   for(let i=0;i<50;i++){const status=await readStatus();if(predicate(status))return status;await wait(40)}
   assert.fail('Rhythm state did not converge')
  }
  assert.equal((await link({hotkey:'Alt+Ctrl+L'})).code,400)
  assert.equal((await link({hotkey:'Ctrl+Alt+R'})).code,200)
  assert.equal((await link({hotkey:'Ctrl+Alt+F12'})).code,400)
  const linked=await link({model,enabled:true,configuration:preset(27)})
  assert.equal(linked.code,200,linked.value.error)
  assert.deepEqual(linked.value.rhythmProfileLinks.models[model].savedSlots,[0,1,2])
  assert.equal((await link({model,slot:0,configuration:preset(31)})).code,200)
  assert.equal((await link({model,slot:1,configuration:preset(63)})).code,200)
  await hotkey()
  const active=await until(status=>status.mode==='rhythm')
  assert.equal(active.rhythmConfiguration.brightness,63)
  assert.equal((await post('/mode',{mode:'custom'})).code,409)
  await writeFile(slotFile,'0')
  const late=await post('/rhythm/config',{configuration:preset(98),sessionId:active.sessionId,linkModel:model,slot:1})
  assert.equal(late.code,409)
  const switched=await until(status=>status.rhythmProfileLinks.activeSlot===0 && status.rhythmConfiguration.brightness===31)
  assert.notEqual(switched.sessionId,active.sessionId)
  assert.equal(JSON.parse(await readFile(path.join(state,'fixture-hid.json'),'utf8')).rhythmBrightness,31)
  const edit=await post('/rhythm/config',{configuration:preset(34),sessionId:switched.sessionId,linkModel:model,slot:0})
  assert.equal(edit.code,200,edit.value.error)
  await hotkey()
  const custom=await until(status=>status.mode==='custom')
  assert.equal(custom.customConfiguration.custom.base.brightness,6)
  await post('/stop')
  const start=await post('/rhythm/start',{configuration:preset(38),linkModel:model,slot:0})
  assert.equal(start.code,200,start.value.error)
  const off=await post('/rhythm/stop')
  assert.equal(off.code,200,off.value.error)
  assert.equal(off.value.mode,'onboard')
  await writeFile(slotFile,'1')
  const shutdown=await post('/shutdown');assert.equal(shutdown.code,200);await new Promise(r=>service.once('exit',r))
 })
 await t.test('restart reloads the assigned profiles and registers the saved shortcut',async()=>{
  const fixture=path.join(state,'fixture-hid.json')
  const firmware=JSON.parse(await readFile(fixture,'utf8'));firmware.rgbHotkey='';firmware.rhythmHotkey=''
  await writeFile(fixture,JSON.stringify(firmware))
  service=spawn(process.execPath,['--require',path.resolve('tests/fixtures/gamepad-service-bridge.cjs'),path.join(dir,'service.cjs'),'--state-dir',state,'--port','16915'],{windowsHide:true})
  service.stdout.on('data',d=>output+=d);service.stderr.on('data',d=>output+=d)
  let status
  for(let i=0;i<60;i++){
   if(service.exitCode!==null)throw Error(output)
   try{
    status=await readStatus()
    const bindings=JSON.parse(await readFile(fixture,'utf8'))
    if(bindings.rgbHotkey==='Ctrl+Alt+L'&&bindings.rhythmHotkey==='Ctrl+Alt+R')break
   }catch{}
   await wait(50)
  }
  assert.equal(status.autoProfile.debounceMs,200)
  assert.equal(status.autoProfile.minDwellMs,1000)
  assert.deepEqual(status.rgbProfileLinks.models.hero68,{enabled:true,savedSlots:[0,1]})
  const bindings=JSON.parse(await readFile(fixture,'utf8'))
  assert.equal(bindings.rgbHotkey,'Ctrl+Alt+L')
  assert.equal(bindings.rhythmHotkey,'Ctrl+Alt+R')
  assert.deepEqual(status.rhythmProfileLinks.models.hero68.savedSlots,[0,1,2])
  const resumed=await post('/start')
  assert.equal(resumed.code,200,resumed.value.error)
  assert.equal(resumed.value.rhythmConfiguration.brightness,63)
  const shutdown=await post('/shutdown');assert.equal(shutdown.code,200);await new Promise(r=>service.once('exit',r))
 })
 await t.test('WIN68 MAX follows all four physical profiles in Custom and Rhythm',async()=>{
  const model='win68HeMax',folder=path.join(dir,'max'),slotFile=path.join(folder,'fixture-profile-slot.json')
  await mkdir(folder)
  await writeFile(path.join(folder,'fixture-win68.json'),'true')
  await writeFile(slotFile,'3')
  service=spawn(process.execPath,['--require',path.resolve('tests/fixtures/gamepad-service-bridge.cjs'),path.join(dir,'service.cjs'),'--state-dir',folder,'--port','16915'],{windowsHide:true})
  for(let i=0;i<80;i++){try{await readStatus();break}catch{await wait(50)}}
  const ok=async(url,input)=>{const r=await post(url,input);assert.equal(r.code,200,r.value.error);return r.value}
  const configuration={...defaultRhythm(),brightness:28}
  const custom=await ok('/rgb/profile-links',{model,enabled:true,initialProfile:profile})
  assert.deepEqual(custom.rgbProfileLinks.models[model].savedSlots,[0,1,2,3])
  assert.equal(custom.rgbProfileLinks.activeSlot,3)
  const rhythm=await ok('/rhythm/profile-links',{model,enabled:true,configuration})
  assert.deepEqual(rhythm.rhythmProfileLinks.models[model].savedSlots,[0,1,2,3])
  for(const url of ['/rgb/profile-links','/rhythm/profile-links']){
   assert.equal((await post(url,{model,slot:4,configuration,profile})).code,400)
  }
  const fourth=structuredClone(profile)
  fourth.custom.base.brightness=17
  await ok('/mode',{mode:'custom',linkModel:model,slot:3,profile:fourth})
  const read=await fetch(base+'/rgb/profile-links?model='+model+'&slot=3')
  assert.equal((await read.json()).profile.custom.base.brightness,17)
  await ok('/rhythm/start',{linkModel:model,slot:3,configuration:{...configuration,brightness:61}})
  for(const slot of [0,1,2,3]){
   await writeFile(slotFile,String(slot))
   for(let i=0;i<60 && (await readStatus()).rhythmProfileLinks.activeSlot!==slot;i++)await wait(50)
   const status=await readStatus()
   assert.equal(status.rhythmProfileLinks.activeSlot,slot)
   assert.equal(status.rhythmConfiguration.brightness,slot===3?61:28)
  }
  const restored=await ok('/rhythm/stop')
  assert.equal(restored.customConfiguration.custom.base.brightness,17)
  await ok('/shutdown');await new Promise(r=>service.once('exit',r))
 })
})
