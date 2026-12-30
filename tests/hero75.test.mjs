import assert from 'node:assert/strict'
import {test} from 'node:test'
import {rolldown} from 'rolldown'
async function load(input){
 const bundle=await rolldown({input,external:/^node:/})
 try{
  const {output}=await bundle.generate({format:'esm',codeSplitting:false})
  return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'))
 }finally{await bundle.close()}
}
const [h,codec,macro,remap,rgb,policy,boards]=await Promise.all([
 ...['hero75','codec','macroDevice','remap','rgb'].map(x=>'src/protocol/hero68/'+x+'.ts'),
 'service/deviceRequests.ts','src/keyboard/registry/index.ts'
].map(load))
const board=boards.getBoard('hero75')
const reply=data=>({data:Uint8Array.from(data)})
function checked(packet){
 const d=codec.decodeReport(packet)
 assert.ok(d.checksumValid)
 policy.validateDeviceRequest({hex:Buffer.from(packet).toString('hex')})
 return d
}
test('HERO75 v3 polling rate mask, disconnect, paired UUID and readback',async()=>{
 let rate=3,writes=0,unplugged=false
 const dev={async request(p,c,z){
  checked(p)
  if(c===0x84)return reply([rate])
  if(z===15)return reply([128,11])
  return z===1?reply([32,0,0,0,0,0]):reply([18,0,0,0,0,unplugged?5:21,1,1])
 },async sendReenumerating(p){const d=checked(p);assert.equal(d.command,4);assert.equal(d.zone,23);rate=d.data[0];writes++}}
 assert.deepEqual(await h.hero75Rates(dev),[8000,4000,1000])
 await assert.rejects(h.setHero75Rate(dev,500),/unsupported/)
 assert.equal(writes,0)
 await h.setHero75Rate(dev,8000)
 assert.equal(rate,0)
 await h.setHero75Rate(dev,8000)
 assert.equal(writes,1)
 unplugged=true
 await assert.rejects(h.setHero75Rate(dev,4000),/device changed/)
})
test('HERO75 side count, side sync, full seven-byte RGB zone and zero LEDs',async()=>{
 let count=12,sync=0,zone=[2,7,1,2,3,4,2],writes=0
 const dev={async request(p,c,z){
  const d=checked(p)
  if(c===0x82)return reply([84,count,0,0,0])
  if(z===34){if(c===4)sync=d.data[0];return reply([sync])}
  if(c===4){assert.equal(z,6);assert.equal(d.dataLength,7);zone=[...d.data];writes++}
  return reply(zone)
 }}
 await h.setHero75SideSync(dev,true)
 assert.equal(sync,1)
 const original=await rgb.readRgbProfile(dev,[],'hero75')
 assert.equal(original.sideCount,12)
 const edited=structuredClone(original);edited.side.speed=3
 await rgb.saveRgbProfile(dev,edited,original,()=>{},[],'hero75')
 assert.equal(writes,1);assert.equal(zone[6],3)
 count=0
 await assert.rejects(h.setHero75SideSync(dev,false))
 await assert.rejects(rgb.saveRgbProfile(dev,edited,original,()=>{},[],'hero75'))
 assert.equal(writes,1)
})
test('HERO75 macro capacity and extended offset, exact echoes, legacy unchanged',async()=>{
 const macros=[{name:'Test',events:Array.from({length:90},(_,i)=>({key:'KeyZ',type:i%2?'up':'down',delayMs:5}))}]
 const reports=macro.buildHero68MacroReports(macros,'hero75')
 assert.equal(reports[5][3],1)
 assert.equal(macro.buildHero68MacroReports(macros)[5][3],0)
 let count=0,capacity=1
 const dev={async request(p,c){const d=checked(p);if(c===0x82)return reply([0,16,0,capacity,0]);count++;return d}}
 await assert.rejects(macro.syncHero68MacroLibrary(dev,macros,'hero75'),/limit/)
 assert.equal(count,0)
 capacity=8
 await macro.syncHero68MacroLibrary(dev,macros,'hero75')
 assert.equal(count,reports.length)
})
test('HERO75 all 252 remaps round trip, reject invalid edits before profile select',async()=>{
 const ids=board.keyIds, layers=remap.defaultRemapLayers(ids)
 const data=new Map(),dirty=new Set()
 for(const layer of [0,1,2])for(const id of ids){layers[layer][id]=0x1000000+layer*256+board.keyIdToPos[id];dirty.add(layer+':'+id)}
 const dev={async request(p,c,z){
  const d=checked(p)
  if(c===3)for(const r of codec.decodeRemapRecords(d.data))data.set(z+':'+r.keyId,r.keycode)
  if(c===0x83){const result=[]
    for(let i=0;i<d.data.length;i+=2){const pos=d.data[i]*256+d.data[i+1];result.push(...codec.u16be(pos),...codec.u32be(data.get(z+':'+pos)))}
    return reply(result)
  }
  return d
 }}
 await assert.rejects(remap.saveRemapChanges(dev,1,layers,new Set(['2:unknown']),ids,'hero75'),/invalid remap/)
 await remap.saveRemapChanges(dev,1,layers,dirty,ids,'hero75')
 assert.equal(data.size,252)
 assert.deepEqual(await remap.readRemapLayers(dev,ids,'hero75'),layers)
})

test('observing a ByteTech profile reads it without issuing a slot-select command', async () => {
  const bundle = await rolldown({ input: 'src/protocol/hero68/hero68Encoder.ts' });
  try {
    const { output } = await bundle.generate({ format: 'esm', codeSplitting: false });
    const { hydrateFromDevice } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
    const commands = [];
    const requester = { async request(_packet, command) { commands.push(command); } };
    await hydrateFromDevice(requester, 1, [], 'hero68', undefined, undefined, true);
    assert.deepEqual(commands, []);
    await hydrateFromDevice(requester, 1, [], 'hero68');
    assert.deepEqual(commands, [0x10]);
  } finally {
    await bundle.close();
  }
});
