
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bundleWitmod} from './witmod-bundle.mjs';
const [fx,play,profile,{offlineBoards}]=await Promise.all(['effects','playback','profile','../../keyboard/registry/models/witmod'].map(bundleWitmod));
const board=offlineBoards[0], draft=profile.defaults(board);
const fixture=readFileSync(new URL('./fixtures/witmod-hall-emulated.json',import.meta.url),'utf8');
const samples=play.parseCapture(fixture,board);
test('Hall playback separates channels, expires missing releases, rewinds and respects travel',()=>{
 const records=[...samples,{...samples[0],at:430,raw:340},{...samples[0],at:440,raw:0}];
 const one=play.timeline(board,draft.keys,records,1),two=play.timeline(board,draft.keys,records,2);
 assert.equal(one(0).depths.get(46),123);
 assert.equal(two(100).depths.size,0);
 assert.equal(two(120).depths.get(46),123);
 assert.equal(one(300).depths.size,0);
 assert.equal(one(430).pulses.at(-1).at,430);
 assert.equal(one(440).depths.size,0);
 const replay=one(1940+430);
 assert.equal(replay.at,2370);
 assert.equal(replay.pulses.at(-1).at,2370);
 assert.equal(one(0).depths.get(46),123);
 assert.equal(two(430).depths.size,0);
});
test('reject inconsistent, malformed, out-of-range or unsorted Hall recordings',()=>{
 const [a,b]=JSON.parse(fixture);
 for(const rows of [[],[{}],[{...a,kind:2}],[{...a,queue:a.queue.replace('7b00','5501')}],[{...a,queue:a.queue.replace('0201','0301')}],[{...a,at:10},{...b,at:9}],[{...b,at:null}]]){
 assert.throws(()=>play.parseCapture(JSON.stringify(rows),board));
 }
});
test('demo matches sparse board positions and creates multiple pressure events',()=>{
 const keys=play.layout(board);
 assert.equal(new Set(keys.map(k=>k.index)).size,68);
 const read=play.timeline(board,draft.keys,play.demoSamples(),1);
 assert.equal(read(60).depths.get(46),340);
 assert.equal(read(240).depths.get(68),340);
 assert.equal(read(300).depths.has(46),false);
 assert.ok(read(500).pulses.length>=2);
});
test('pressure endpoints, independent ripples, sync switch and brightness',()=>{
 const base={...fx.defaultFx,brightness:100};
 const render=(effect,d,extra={},p=[],ms=0)=>fx.pixel({...base,effect,...extra},0,0,ms,d,p);
 assert.equal(render('pressure',1),base.primary);
 assert.equal(render('pressure',0),base.secondary);
 assert.equal(render('solid',1,{sync:false}),base.primary);
 assert.notEqual(render('solid',1),base.primary);
 assert.equal(render('ripple',0,{},[{at:0,x:0,y:0},{at:0,x:14,y:3}]),base.primary);
 assert.equal(render('ripple',0,{},[{at:0,x:0,y:0}],1400),base.secondary);
 for(const mode of ['wave','breathing','solid','pressure','ripple'])assert.equal(render(mode,1,{brightness:0}),'#000000');
});
test('local effects roundtrip on both variants without changing any device preview bytes',()=>{
 for(const b of offlineBoards){
 const original=profile.defaults(b);
 const load=fx=>profile.restore(b,JSON.stringify({...original,fx}));
 assert.deepEqual(load(undefined),JSON.parse(JSON.stringify(original)));
 assert.deepEqual(load(fx.defaultFx).fx,fx.defaultFx);
 assert.deepEqual(profile.preview(b,load(fx.defaultFx)),profile.preview(b,original));
 for(const bad of [{speed:11},{effect:'missing'},{primary:'#zzz'},{brightness:-1},{sync:1}])assert.throws(()=>load({...fx.defaultFx,...bad}));
 }
});
test('HE BIN shared travel survives a long hold and release from the other producer',()=>{
 const text=readFileSync(new URL('./fixtures/witmod-hall-mixed.json',import.meta.url),'utf8');
 const events=play.parseCapture(text,board);
 assert.deepEqual(events.map(s=>[s.index,s.kind,s.raw]),[[46,2,340],[46,1,0]]);
 const read=play.timeline(board,draft.keys,events,0);
 assert.equal(read(0).depths.get(46),340);
 assert.equal(read(899).depths.get(46),340);
 assert.equal(read(900).depths.size,0);
 assert.equal(read(901).pulses.length,1);
 const incomplete=play.timeline(board,draft.keys,events.slice(0,1),0);
 assert.equal(incomplete(300).depths.size,0);
});

test('capture and playback reject malformed rows or indices absent from the current layout', () => {
  assert.throws(() => play.parseCapture('[null]', board), RangeError);
  const smallerBoard = {
    ...board,
    keys: board.keys.filter(k => k.index !== 46),
    rows: board.rows.map(row => row.filter(k => k.matrixKey !== 46))
  };
  assert.throws(() => play.parseCapture(fixture, smallerBoard), RangeError);
  assert.equal(play.timeline(smallerBoard, draft.keys, samples, 0)(100).depths.size, 0);
  assert.equal(play.timeline(board, {}, samples, 0)(100).depths.size, 0);
  assert.equal(play.timeline(board, draft.keys, [], 0)(100).depths.size, 0);
});
