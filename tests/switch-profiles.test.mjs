import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import { rolldown } from 'rolldown'

async function bundle(path) {
  const build = await rolldown({ input: path })
  try {
    const { output } = await build.generate({ format: 'esm' })
    return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  } finally { await build.close() }
}
const encoder = await bundle('src/protocol/hero68/hero68Encoder.ts')
const switches = await bundle('src/protocol/hero68/switchProfiles.ts')
const positions = await bundle('src/protocol/hero68/keyPositions.ts')
const codec = await bundle('src/protocol/hero68/codec.ts')
// Only switch/settings packet data is retained; no machine-specific capture metadata.
const capture = JSON.parse(fs.readFileSync(new URL('./fixtures/switch-profiles.json', import.meta.url), 'utf8'))

test('capture preserves the twelve firmware IDs while the retired profile has no catalog name', () => {
  assert.deepEqual(capture.switchRuns.map(run => run.switchIds[0]), [8,4,13,1,3,5,14,15,16,22,24,27,8])
  assert.equal(switches.HERO68_SWITCH_PROFILES.length, 11)
  assert.equal(switches.HERO68_SWITCH_PROFILES.some(profile => profile.firmwareId === 27), false)
  assert.equal(switches.HERO68_XS_SWITCH_PROFILES.length, 6)
  assert.deepEqual(
    switches.HERO68_XS_SWITCH_PROFILES.map(profile => profile.firmwareId),
    [60, 62, 59, 37, 61, 76]
  )
  assert.equal(switches.switchProfileId(60), "switch-60")
  assert.equal(switches.switchProfileLabel("switch-60"), "Snow God")
  assert.equal(switches.switchProfileLabel("switch-62"), "Ice Jade")
  assert.equal(switches.switchProfileLabel("switch-59"), "Lingyun")
  assert.equal(switches.switchProfileLabel("switch-37"), "Ash Wood")
  assert.equal(switches.switchProfileLabel("switch-61"), "Nick Magnetic")
  assert.equal(switches.switchProfileLabel("switch-76"), "HERO 68 XS Custom (ID 76)")
  for (const run of capture.switchRuns) assert.deepEqual(run.positions, [56,57,62,63])
  assert.equal(switches.switchProfileLabel('clear'), 'Jade')
  assert.equal(switches.switchProfileLabel('switch-14'), 'Jade King')
})

test('retired ID 27 stays raw through readback and persisted-profile lookup without being renamed as another switch', () => {
  assert.equal(switches.switchProfileId(27), 'switch-27')
  assert.equal(switches.isSwitchProfileId('switch-27'), true)
  assert.equal(switches.switchFirmwareId('switch-27'), 27)
  assert.equal(switches.switchProfileLabel('switch-27'), 'Stored profile (ID 27)')
  assert.equal(switches.switchProfileLabel('switch-255'), 'Stored profile (ID 255)')
})

test('all 13 individual-key saves match the captured 0x15 -> AP -> RT -> DZ packets exactly', () => {
  const out = capture.reports.filter(report => report.direction === 'out')
  assert.equal(out.length, 13 * 4)
  for (let index = 0; index < out.length; index += 4) {
    const burst = out.slice(index, index + 4)
    assert.deepEqual(burst.map(report => report.command), [0x15,0x13,0x19,0x16])
    const keys = burst[0].records.map(record => ({
      keyId: positions.posToKeyId(record.pos),
      switchProfile: switches.switchProfileId(record.switchId),
      actuationMm: 0.8, rapidTriggerEnabled: true, splitSensitivity: false,
      rapidSensitivityMm: 0.2, pressSensitivityMm: 0.2, releaseSensitivityMm: 0.2,
      deadzoneEnabled: true, topDeadzoneMm: 0.1, bottomDeadzoneMm: 0.1,
    }))
    const packets = encoder.hero68ProtocolEncoder.encodeSave({ keys, profileSlot: 1, tachyon: false })
    assert.deepEqual(packets.slice(1).map(hex => hex.toLowerCase()), burst.map(report => report.hex))
  }
})

test('readback preserves every captured switch and unlisted firmware IDs', async () => {
  for (const firmwareId of [...new Set(capture.switchRuns.map(run => run.switchIds[0])), 34, 255]) {
    const hydrated = await encoder.hydrateFromDevice({
      async request(packet, command) {
        const request = codec.decodeReport(packet)
        if (command !== 0x95) return { data: new Uint8Array() }
        const records = []
        for (let i = 0; i < request.data.length; i += 2) records.push(request.data[i], request.data[i+1], firmwareId)
        return { data: Uint8Array.from(records) }
      },
    }, 1)
    assert.equal(hydrated.size, 68)
    for (const settings of hydrated.values()) assert.equal(switches.switchFirmwareId(settings.switchProfile), firmwareId)
    const keys = [...hydrated].map(([keyId, settings]) => ({ keyId, ...settings, actuationMm: 0.8, rapidTriggerEnabled: false, splitSensitivity: false, rapidSensitivityMm: 0.2, pressSensitivityMm: 0.2, releaseSensitivityMm: 0.2, deadzoneEnabled: false, topDeadzoneMm: 0, bottomDeadzoneMm: 0 }))
    const reports = encoder.hero68ProtocolEncoder.encodeSave({ keys, profileSlot: 1, tachyon: false }).map(hex => codec.decodeReport(Uint8Array.from(Buffer.from(hex, 'hex')))).filter(report => report.command === 0x15)
    assert.deepEqual(reports.map(report => report.data.length / 3), [18,18,18,14])
    for (const report of reports) for (const record of codec.decodeSwitchTypeRecords(report.data)) assert.equal(record.switchType, firmwareId)
  }
})

test('invalid switch values fail before producing partial saves', () => {
  for (const value of ['switch--1', 'switch-256', 'wrong', '', 'switch-1.5']) {
    assert.equal(switches.isSwitchProfileId(value), false)
    assert.throws(() => switches.switchFirmwareId(value), RangeError)
  }
})

test('incomplete, duplicate and unrelated switch readbacks cannot silently retain a cached profile', async () => {
  const a=positions.keyIdToPos('KeyA'),s=positions.keyIdToPos('KeyS'),d=positions.keyIdToPos('KeyD')
  const dataFor=records=>Uint8Array.from(records.flatMap(([pos,id])=>[pos>>8,pos&255,id]))
  for(const records of [[[a,13]],[[a,13],[a,27]],[[a,13],[d,27]]]){
    await assert.rejects(encoder.hydrateFromDevice({async request(_,command){return {data:command===0x95?dataFor(records):new Uint8Array()}}},0,['KeyA','KeyS']),/switch profile readback/)
  }
})

test('saving Meteor for all 68 keys writes only ID 13 and reads back all keys in the selected profile', async () => {
  const stored=new Map()
  const layout=await bundle('src/keyboard/hero68Layout.ts')
  const values=layout.HERO68_KEY_IDS.map(keyId=>({keyId,switchProfile:'white',actuationMm:1.6,rapidTriggerEnabled:false,splitSensitivity:false,rapidSensitivityMm:.65,pressSensitivityMm:.5,releaseSensitivityMm:.55,deadzoneEnabled:true,topDeadzoneMm:0,bottomDeadzoneMm:0}))
  const packets=encoder.hero68ProtocolEncoder.encodeSave({keys:values,profileSlot:0,tachyon:false}).map(hex=>codec.decodeReport(Buffer.from(hex,'hex')))
  assert.equal(packets[0].command,0x10);assert.equal(packets[0].data[0],0)
  for(const packet of packets.filter(packet=>packet.command===0x15))for(const record of codec.decodeSwitchTypeRecords(packet.data)){assert.equal(record.switchType,13);stored.set(record.keyId,record.switchType)}
  assert.equal(stored.size,68)
  const readback=await encoder.hydrateFromDevice({async request(packet,command){const request=codec.decodeReport(packet);if(command===0x10){assert.equal(request.data[0],0);return {data:new Uint8Array()}}if(command!==0x95)return {data:new Uint8Array()};const data=[];for(let i=0;i<request.data.length;i+=2)data.push(request.data[i],request.data[i+1],stored.get((request.data[i]<<8)|request.data[i+1]));return {data:Uint8Array.from(data)}}},0)
  assert.equal(readback.size,68)
  for(const settings of readback.values())assert.equal(settings.switchProfile,'white')
})

const hero75 = await bundle('src/protocol/hero68/hero75.ts')
const hero75Ids = Object.keys(positions.keyPositionsForModel('hero75'))
test('HERO75 queries separate RT/AP units and gates unsupported calibration IDs',async()=>{
  const read = async (packet, zone) => {
    assert.equal(codec.decodeReport(packet).command,0x82)
    assert.equal(codec.decodeReport(packet).zone,zone)
    return {data:Uint8Array.from(({3:[0,32],6:[5],8:[10]})[zone])}
  }
  assert.deepEqual(await hero75.checkHero75Performance(read,['white']),{precisionMm:0.01,rtPrecisionMm:0.005})
  await assert.rejects(hero75.checkHero75Performance(read,['switch-27']),/switch ID 27/)
  await assert.rejects(hero75.readHero75Units(async()=>({data:Uint8Array.of(0)})),/precision/)
})

test('HERO75 all 84 keys round-trip split RT, AP, deadzones and raw switch IDs independently',async()=>{
  const keys = hero75Ids.map((keyId,i)=>({keyId,actuationMm:(100+i)/100,rapidTriggerEnabled:i%3!==0,
    splitSensitivity:true,pressSensitivityMm:0.105,releaseSensitivityMm:0.21,
    deadzoneEnabled:true,topDeadzoneMm:0.12,bottomDeadzoneMm:0.07,switchProfile:'switch-201'}))
  const sizes = {21:3,19:5,25:8,22:8}
  const records = new Map()
  for(const hex of encoder.hero68ProtocolEncoder.encodeSave({keys,profileSlot:2,model:'hero75',precisionMm:0.01,rtPrecisionMm:0.005})){
    const {command,data}=codec.decodeReport(Buffer.from(hex,'hex'))
    if(command===16)continue
    const n=sizes[command]; assert.ok(n)
    for(let i=0;i<data.length;i+=n)records.set([command+128,data[i],data[i+1]].join(),Array.from(data.slice(i,i+n)))
  }
  assert.equal(records.size,84*4)
  const requester={async request(packet,command){
    const {data}=codec.decodeReport(packet)
    const result=[]
    if(command!==16)for(let i=0;i<data.length;i+=2)result.push(...records.get([command,data[i],data[i+1]].join()))
    return {data:Uint8Array.from(result)}
  }}
  const back=await encoder.hydrateFromDevice(requester,2,hero75Ids,'hero75',0.01,0.005)
  assert.equal(back.size,84)
  for(const key of keys){
    const actual=back.get(key.keyId)
    for(const field of ['actuationMm','rapidTriggerEnabled','switchProfile','deadzoneEnabled','topDeadzoneMm','bottomDeadzoneMm'])assert.equal(actual[field],key[field])
    assert.equal(actual.pressSensitivityMm,key.rapidTriggerEnabled?0.105:0)
    assert.equal(actual.releaseSensitivityMm,key.rapidTriggerEnabled?0.21:0)
  }
  await assert.rejects(encoder.hydrateFromDevice({async request(){return {data:new Uint8Array()}}},2,hero75Ids,'hero75'),/incomplete performance/)
})

test('ByteTech support is specific to the connected UUID and XS variant', async () => {
  const caps = await bundle('src/protocol/hero68/switchCapabilities.ts')
  const device = {state:'connected', detectedModel:'hero68', detectedModelFromUuid:true, isXs:false}
  assert.equal(caps.matchesByteTechModel(device,'hero68'),true)
  assert.equal(caps.matchesByteTechModel(device,'hero84'),false)
  assert.equal(caps.matchesByteTechModel({...device,isXs:true},'hero68Xs'),true)
  assert.equal(caps.matchesByteTechModel({...device,detectedModelFromUuid:false},'hero68'),false)
  const bitmap = new Uint8Array(30)
  bitmap[0] = 0x12 // IDs 1, 4
  bitmap[7] = 0x10 // ID 60
  bitmap[29] = 0xff // padding is not a capability
  const read = async (p,z) => {assert.equal(z,3); assert.equal(codec.decodeReport(p).command,0x82);return {data:bitmap}}
  assert.deepEqual(await caps.readSupportedSwitchIds(read),[1,4,60])
  await caps.validateSwitchProfiles(read,['jade-pro','switch-60'])
  await assert.rejects(caps.validateSwitchProfiles(read,['white']),/switch ID 13/)
  await assert.rejects(caps.readSupportedSwitchIds(async()=>({data:new Uint8Array(26)})),/did not report/)
  await assert.rejects(caps.validateSwitchProfiles(async()=>{throw Error('offline')},['white']),/offline/)
})

test('WIN68 HE MAX rejects unsupported presets rather than silently mapping them to another curve', async () => {
  const xsyd = await bundle('src/protocol/xsyd/commands.ts')
  for (const [id, profile] of [[0,'switch-4'],[1,'switch-1'],[2,'black'],[3,'white']]) {
    assert.equal(xsyd.xsydSwitchTypeId(profile),id)
    assert.equal(xsyd.xsydSwitchProfileId(id),profile)
  }
  for (const profile of ['switch-5','switch-14','switch-22','switch-24','switch-60','clear','blue','switch-2','__proto__']) {
    assert.throws(()=>xsyd.xsydSwitchTypeId(profile),/unsupported switch/)
  }
  assert.throws(()=>xsyd.xsydSwitchProfileId(4),/unknown firmware/)
})
