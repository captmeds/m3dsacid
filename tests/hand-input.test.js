import test from 'node:test';
import assert from 'node:assert/strict';
import {HandInput} from '../hand-input.js';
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
