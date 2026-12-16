import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rolldown} from 'rolldown';
const f=JSON.parse(readFileSync(new URL('./fixtures/witmod.json',import.meta.url)));
async function bundle(input){
 const b=await rolldown({input});
 try{const {output}=await b.generate({format:'esm',codeSplitting:false});return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'))}finally{await b.close()}
}
const [registry,d,h,m,l,profile,witmod]=await Promise.all(['keyboard/registry/index','protocol/witmod/driver','protocol/witmod/hall','protocol/witmod/mapping','protocol/witmod/lighting','protocol/witmod/profile','keyboard/registry/models/witmod'].map(x=>bundle('src/'+x+'.ts')));
const bytes=s=>Uint8Array.from(Buffer.from(s,'hex'));
const [board,kz]=witmod.offlineBoards;
test('identity needs collection, report, product and valid version',async()=>{
 const p=bytes(f.identity[0][1].hex);
 assert.deepEqual(d.sample('identity'),bytes(f.identity[0][0].hex));
 assert.equal(d.identifyWitmod(board.usb,p).board.id,'win68He');
 assert.equal(d.identifyWitmod(board.usb,bytes(f.identity[1][1].hex)).board.id,kz.id);
 assert.equal(d.identifyWitmod(board.usb,bytes(f.identity[2][1].hex)),null);
 for(const k of Object.keys(board.usb))assert.equal(d.identifyWitmod({...board.usb,[k]:0},p),null);
 assert.equal(d.identifyWitmod(board.usb,p.slice(1)),null);
 assert.equal(registry.getBoard('win68').id,'win68HeMax');
 assert.equal(registry.detectBoardFromProductName('WIN 68 HE'),null);
 assert.equal(await d.witmodDriver.connect(),false);
 assert.throws(()=>d.witmodDriver.send(p));
 assert.deepEqual(Object.values(d.witmodDriver.permissions),[false,false,false]);
});
test('P4 all 62 outbound function cases match vendor byte order on both layouts',()=>{
 for(const b of witmod.offlineBoards){
 const pf=profile.defaults(b);
 const v=profile.preview(b,pf);
 const macros=m.encodeMacros([{index:0,count:1,type:1,steps:[{hid:26,state:1,type:0,delay:0},{hid:26,state:0,type:0,delay:40}]}]);
 const colors=new Uint8Array(396);colors.set([10,20,30],138);
 const trigger=(mode,down=20,keys=[46])=>h.encodeTrigger(keys,{mode,travel:150,down,up:30});
 const adv=new Map([1,2,3,4,5].map((type,i)=>[i,profile.advancedRecord(b,{type,keys:[46,22,23,24],steps:Array(16).fill(1),routes:[1,2,3,4],duration:20})]));
 const s=d.sample;
 const all=[s('info'),s('info'),s('musicOn'),s('musicOff'),s('resetTravel'),d.hallRequests(b,'test'),s('stopTest'),s('limits'),d.hallRequests(b,'read'),s('polling'),s('base'),s('fn'),s('base'),v.base,v.fn,s('fnState'),d.macroRequests(),macros,s('effects'),s('sideEffects'),s('light'),s('sideLight'),v.light,v.side,s('banks'),s('bank0'),s('bank1'),l.encodeColors(0,colors),l.encodeColors(1,colors),l.encodePerformance(5,true),s('reset'),...[0,1,2].map(n=>d.utilitySample('gamepad',n)),d.sleepRequest(),d.utilitySample('sleep',30,300),trigger(0),trigger(12),trigger(12,21),trigger(13),trigger(12,20,b.keys.map(k=>k.index)),d.hallRequests(b,'calibrate',46),v.polling,s('calibrationStop'),s('allStop'),s('calibrationStart'),s('allStart'),s('advanced'),m.encodeAdvanced(adv),s('enablePairs'),s('disablePairs'),s('pairState'),m.encodePairs([[1,26,41]]),s('pairs'),s('switches'),s('switchMap'),v.switches,s('deadband'),v.deadband,s('deadband'),s('preset'),d.utilitySample('preset',1)];
 assert.equal(all.length,62);
 all.forEach((x,i)=>assert.deepEqual((Array.isArray(x)?x:[x]).map(p=>Buffer.from(p).toString('hex')),f.out[i],'C'+i));
 }
});
test('readback is ordered, complete and address-checked',()=>{
 const rx=f.rx.map(bytes);
 const info=d.decodeInfo(rx[0]);assert.equal(info.gamepad,false);
 assert.deepEqual(d.decodeLimits(rx[1],info.highPrecision),{max:340,min:8,unit:0.01});
 const frames=rx.slice(2,70);
 assert.equal(d.decodeHallTable(board,frames)[46].down,21);
 assert.throws(()=>d.decodeHallTable(board,frames.slice(1)));
 assert.throws(()=>d.decodeHallTable(board,frames.toReversed()));
 for(const [i,name] of Object.entries({13:'base',14:'fn',27:'bank0',28:'bank1',48:'advanced',52:'pairs',56:'switches',58:'deadband'})){
 const msgs=f.tables[i].map(bytes);
 assert.ok(d.decodeTable(name,msgs).length);
 assert.throws(()=>d.decodeTable(name,msgs.slice(1)));
 assert.throws(()=>d.decodeTable(name,msgs.toReversed()));
 }
});
test('isolated profiles reject corrupt and cross-board state',()=>{
 const p=profile.defaults(board),old=JSON.stringify(p);
 assert.notEqual(profile.storageKey(board,1),profile.storageKey(kz,1));
 assert.throws(()=>profile.restore(kz,old));
 assert.throws(()=>profile.restore(board,'{}'));
 assert.deepEqual(profile.restore(board,old),p);
 const corrupt=JSON.parse(old);
 corrupt.keys[0]=corrupt.keys[46];
 delete corrupt.keys[46];
 assert.throws(()=>profile.restore(board,JSON.stringify(corrupt)),{message:'Invalid profile'});
 corrupt.keys[46]={...corrupt.keys[0],hall:null};
 delete corrupt.keys[0];
 assert.throws(()=>profile.restore(board,JSON.stringify(corrupt)),{message:'Invalid profile'});
 assert.throws(()=>h.encodeTrigger([46,46],p.keys[46].hall));
 assert.throws(()=>m.encodeMacros([{steps:Array(63).fill({})}]));
 assert.throws(()=>l.encodePolling(3));
 assert.throws(()=>d.hallRequests(board,'read',0));
});

test('firmware replay separates macro, switch, polling and lighting responses',()=>{
 assert.equal(m.decodeMacro(f.extra[16].map(bytes),0),null);
 assert.throws(()=>m.decodeMacro(f.extra[16].map(bytes),1));
 const poll=bytes(f.extra[9][0]);
 assert.throws(()=>d.decodePolling(poll));
 poll[6]=2;
 assert.equal(d.decodePolling(poll),2);
 poll[4]=1;
 assert.throws(()=>d.decodePolling(poll));
 assert.deepEqual(d.decodeSwitchList(bytes(f.extra[54][0])),[1,2,3,5]);
 assert.equal(l.decodeLight(bytes(f.extra[20][0])).power,false);
 assert.equal(l.decodeLight(bytes(f.extra[21][0]),true).power,false);
 assert.throws(()=>l.decodeLight(bytes(f.extra[21][0])));
});
test('offline save validates edited keys without touching any HID endpoint',()=>{
 for(const b of [board,kz]){
 const p=profile.defaults(b);
 p.keys[46].hall.down=21;
 const saved=JSON.stringify(p);
 const result=profile.preview(b,profile.restore(b,saved));
 assert.equal(result.trigger.length,2);
 assert.equal(result.trigger.find(v=>v[8]===4)[30],21);
 assert.equal(JSON.stringify(p),saved);
 assert.equal(d.witmodDriver.connected,false);
 assert.throws(()=>d.witmodDriver.send(result.base[0]));
 }
});
test('discovery accepts only the shared vendor collection', async () => {
 const {isWitmodCandidate, witmodFilter} = await bundle('src/protocol/witmod/discovery.ts');
 const {vendorId,productId,usagePage,usage}=board.usb;
 assert.deepEqual(witmodFilter,{vendorId,productId,usagePage,usage});
 const candidate={vendorId,productId,collections:[{usagePage,usage}],open:()=>assert.fail(),sendReport:()=>assert.fail()};
 assert.equal(isWitmodCandidate(candidate),true);
 for(const patch of [{productId:0},{vendorId:0},{collections:undefined},{collections:[{usagePage,usage:0},{usage,usagePage:0}]}])
   assert.equal(isWitmodCandidate({...candidate,...patch}),false);
});

test('offline base assignments persist and cannot reference missing or conflicting slots', () => {
 for (const b of witmod.offlineBoards) {
  const p=profile.defaults(b);
  assert.equal(profile.restore(b,JSON.stringify(p)).keys[46].binding,undefined);
  p.keys[46].binding=3;
  assert.throws(()=>profile.preview(b,p));
  p.advanced[3]={type:3,keys:[46,22,23,24],steps:Array(16).fill(0),routes:[1,2,3,4],duration:20};
  const restored=profile.restore(b,JSON.stringify(p));
  const page=profile.preview(b,restored).base[3];
  assert.deepEqual([...page.slice(21,25)],[23,3,3,0]);
  p.keys[46].macro=0;
  p.macros[0]={index:0,type:1,count:1,steps:[{hid:26,state:1,type:0,delay:0}]};
  assert.throws(()=>profile.preview(b,p));
 }
});
