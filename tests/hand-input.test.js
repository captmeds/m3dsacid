import test from 'node:test';
import assert from 'node:assert/strict';
import {FINGERTIPS, HandInput, TwoHandInput} from '../hand-input.js';
import {compile} from '../music.js';
test('coordinates mirror, calibrate working margin, clamp and smooth within a stroke',()=>{
 const input=new HandInput();
 assert.equal(input.next(hand(.1,.1)).point.x,.9999);
 assert.equal(input.next(hand(.1,.1),{mirror:false}).point.x,0);
 assert.equal(input.next(hand(.2,.2),{mirror:false,margin:.2}).point.y,0);
 input.next(hand());input.next(hand(.2,.3,.01));
 const a=input.next(hand(.2,.3,.01));const b=input.next(hand(.6,.7,.01));
 assert(b.point.x<a.point.x);assert(b.point.x>.375);assert(b.point.y>a.point.y);assert(b.point.y<.75);
 assert.equal(input.next(hand(2,-1)).point.y,0);
 assert.equal(input.next(hand(2,-1)).point.x,0);
});
test('invalid/degenerate landmarks reset and independent camera strokes preserve rests',()=>{
 const input=new HandInput(),strokes=[];let current;
 const feed=h=>{const r=input.next(h,{mirror:false});if(r.phase==='start'){current=[r.point];strokes.push(current);}else if(r.phase==='move')current.push(r.point);};
 feed(hand());feed(hand(.15,.4,.01));feed(hand(.15,.4,.01));feed(hand(.2,.4,.01));feed(hand());
 feed(hand(.85,.4,.01));feed(hand(.85,.4,.01));feed(hand(.9,.4,.01));
 assert.equal(strokes.length,2);
 assert(compile(strokes,{grid:32,root:9,scale:'minor',voice:'acid'}).slice(6,28).every(n=>n===null));
 const bad=hand();bad[8].x=NaN;assert.equal(input.next(bad).phase,'end');
 assert.equal(input.next([]).point,null);
 const tiny=hand();tiny[9]=tiny[0];assert.equal(input.next(tiny).point,null);
});
const hand=(x=.3,y=.4,gap=.12)=>{const h=Array.from({length:21},()=>({x:.5,y:.5}));h[0]={x:.5,y:.8};h[9]={x:.5,y:.5};h[8]={x,y};h[4]={x:x+gap,y};return h;};
test('camera gesture requires open hand then deliberate pinch; release and loss end strokes',()=>{
 const input=new HandInput();
 assert.equal(input.next(hand(.3,.4,.01)).down,false);
 input.next(hand());
 assert.equal(input.next(hand(.3,.4,.01)).down,false);
 assert.equal(input.next(hand(.3,.4,.01)).phase,'start');
 assert.equal(input.next(hand(.4,.4,.01)).phase,'move');
 assert.equal(input.next(hand()).phase,'end');
 input.next(hand(.7,.4,.01));assert.equal(input.next(hand(.7,.4,.01)).phase,'start');
 assert.equal(input.next(null).phase,'end');
 assert.equal(input.next(hand(.7,.4,.01)).down,false);
});

const palm=(x, pinch=false)=>{
 const points=hand(x,.35,pinch ? .012 : .11);
 points[0]={x,y:.8};
 points[9]={x,y:.58};
 points[12]={x:x+.02,y:.32};
 points[16]={x:x+.05,y:.36};
 points[20]={x:x+.08,y:.42};
 return points;
};
const frame=(...hands)=>({
 landmarks:hands.map(([,points])=>points),
 handedness:hands.map(([side])=>[{categoryName:side}]),
});

test('all mode keeps ten stable lanes when tracking order and labels change',()=>{
 const input=new TwoHandInput();
 const all={mode:'all',mirror:false,margin:0,inking:false};
 const home=frame(['Left',palm(.24)],['Right',palm(.66)]);
 const hover=input.next(home,all).gestures;
 assert.equal(hover.length,10);
 assert(hover.every(event=>event.phase==='hover'&&!event.down));
 const inks={...all,inking:true};
 const start=input.next(home,inks).gestures;
 assert.equal(new Set(start.map(event=>event.id)).size,10);
 assert.deepEqual(start.map(event=>event.colorIndex),Array.from({length:10},(_,i)=>i));
 assert(start.every(event=>event.phase==='start'&&event.down));

 for(const result of [
  frame(['Right',palm(.61)],['Left',palm(.28)]),
  frame(['Left',palm(.6)],['Right',palm(.29)]),
 ]){
  const move=input.next(result,inks).gestures;
  assert(move.every(event=>event.phase==='move'));
  assert(move.find(event=>event.id==='camera-left-index').point.x<.35);
  assert(move.find(event=>event.id==='camera-right-index').point.x>.57);
 }

 const partial=input.next(frame(['Right',palm(.6)]),inks).gestures;
 const missing=partial.filter(event=>event.phase==='end');
 assert.equal(missing.length,5);
 assert(missing.every(event=>event.id.startsWith('camera-left-')&&event.cancelled&&!event.point));
 assert.equal(partial.filter(event=>event.phase==='move').length,5);
 const lifted=input.lift();
 assert.equal(lifted.length,5);
 assert(lifted.every(event=>event.phase==='end'&&!event.cancelled&&!event.down));
 assert.equal(input.lift().length,0);
});

test('pinch gestures can overlap and loss cancels only the missing hand',()=>{
 const input=new TwoHandInput();
 const options={mode:'pinch'};
 const open=frame(['Left',palm(.26)],['Right',palm(.65)]);
 const both=frame(['Left',palm(.26,true)],['Right',palm(.65,true)]);
 input.next(open,options);
 input.next(both,options);
 assert.deepEqual(input.next(both,options).gestures.map(event=>event.phase),['start','start']);
 const after=input.next(frame(['Right',palm(.65,true)]),options).gestures;
 assert(after.some(event=>event.id==='camera-left-index'&&event.phase==='end'&&event.cancelled));
 assert(after.some(event=>event.id==='camera-right-index'&&event.phase==='move'));
 const released=input.next(open,options).gestures;
 assert(released.some(event=>event.id==='camera-right-index'&&event.phase==='end'&&!event.cancelled));
 const cleared=input.reset();
 assert(cleared.every(event=>event.phase==='hover'&&event.point===null));
 assert.equal(cleared.length,2);
 assert.equal(FINGERTIPS.length,5);
});
