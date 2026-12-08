import {clamp} from './music.js';

// Pure gesture state. All coordinates are normalized camera coordinates.
export class HandInput {
  constructor(){this.reset();}
  reset(){this.down=false;this.armed=false;this.pending=0;this.point=null;}
  next(hand,{mirror=true,margin=.1,threshold=.25,aspect=4/3}={}){
    const wasDown=this.down;
    if(!hand||![0,4,8,9].every(i=>Number.isFinite(hand[i]?.x)&&Number.isFinite(hand[i]?.y))){
      this.reset();return {phase:wasDown?'end':'hover',down:false,point:null};
    }
    const distance=(a,b)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
    const scale=distance(hand[0],hand[9]);
    if(scale<.025)return this.next(null);
    const ratio=distance(hand[4],hand[8])/scale;
    if(ratio>threshold*1.5){this.armed=true;this.down=false;this.pending=0;}
    else if(!this.down&&this.armed&&ratio<threshold){
      if(++this.pending>=2)this.down=true;
    }else if(!this.down)this.pending=0;
    const raw={x:clamp(((mirror?1-hand[8].x:hand[8].x)-margin)/(1-2*margin),0,.9999),y:clamp((hand[8].y-margin)/(1-2*margin),0,1)};
    // Reset smoothing on pen-up so separate strokes cannot smear into each other.
    this.point=this.down&&wasDown&&this.point?{x:this.point.x+(raw.x-this.point.x)*.4,y:this.point.y+(raw.y-this.point.y)*.4}:raw;
    return {phase:this.down?(wasDown?'move':'start'):(wasDown?'end':'hover'),down:this.down,point:this.point,armed:this.armed};
  }
}
