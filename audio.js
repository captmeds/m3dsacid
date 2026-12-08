const frequency = midi => 440*2**((midi-69)/12);
export function createBus(ctx, volume=.55) {
  const input=ctx.createGain(), compressor=ctx.createDynamicsCompressor(), master=ctx.createGain();
  input.gain.value=.6; compressor.threshold.value=-15;compressor.knee.value=15;compressor.ratio.value=6;master.gain.value=volume;
  input.connect(compressor).connect(master).connect(ctx.destination);
  return {input,master,disconnect(){input.disconnect();compressor.disconnect();master.disconnect();}};
}
function envelope(ctx,out,time,peak,decay) {
  const amp=ctx.createGain();amp.gain.setValueAtTime(.0001,time);amp.gain.exponentialRampToValueAtTime(peak,time+.004);amp.gain.exponentialRampToValueAtTime(.0001,time+decay);amp.connect(out);return amp;
}
function clean(nodes,source){source.onended=()=>nodes.forEach(n=>n.disconnect());}
export function synthNote(ctx,out,note,time,duration,settings,previous=null,accent=false) {
  const hz=frequency(note), amp=envelope(ctx,out,time,settings.voice==='piano'?.32:accent?.24:.17,settings.voice==='piano'?duration+.8:duration+.05);
  if(settings.voice==='piano') {
    // A struck, decaying harmonic stack; not a sampled acoustic instrument.
    [1,2,3.005,4.01].forEach((ratio,i)=>{const osc=ctx.createOscillator(),g=ctx.createGain();osc.type='sine';osc.frequency.value=hz*ratio;g.gain.setValueAtTime([1,.34,.15,.06][i],time);g.gain.exponentialRampToValueAtTime(.0001,time+duration+(i? .18:.8));osc.connect(g).connect(amp);osc.start(time);osc.stop(time+duration+.85);clean([osc,g],osc);if(i===0)osc.addEventListener('ended',()=>amp.disconnect());});
  } else {
    const osc=ctx.createOscillator(),filter=ctx.createBiquadFilter();osc.type='sawtooth';
    osc.frequency.setValueAtTime(settings.glide&&previous!==null?frequency(previous):hz,time);
    osc.frequency.exponentialRampToValueAtTime(hz,time+(settings.glide?.065:.001));
    filter.type='lowpass';filter.Q.value=Number(settings.resonance);
    const cut=Number(settings.cutoff),peak=Math.min(ctx.sampleRate*.42,cut+Number(settings.envelope)*(accent?1.4:1));
    filter.frequency.setValueAtTime(cut,time);filter.frequency.exponentialRampToValueAtTime(peak,time+.008);filter.frequency.exponentialRampToValueAtTime(cut,time+Math.max(.04,duration*.8));
    osc.connect(filter).connect(amp);osc.start(time);osc.stop(time+duration+.08);clean([osc,filter,amp],osc);
  }
}
const noiseBuffers = new WeakMap();
function noise(ctx){if(!noiseBuffers.has(ctx)){const b=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=b.getChannelData(0);let seed=31337;for(let i=0;i<d.length;i++){seed=(seed*16807)%2147483647;d[i]=seed/1073741824-1;}noiseBuffers.set(ctx,b);}return noiseBuffers.get(ctx);}
export function drum(ctx,out,kind,time) {
  if(kind==='kick') {
    const osc=ctx.createOscillator(),amp=envelope(ctx,out,time,.8,.38);osc.frequency.setValueAtTime(145,time);osc.frequency.exponentialRampToValueAtTime(45,time+.13);osc.connect(amp);osc.start(time);osc.stop(time+.4);clean([osc,amp],osc);return;
  }
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),duration=kind==='hat'?.07:kind==='clap'?.19:.2;
  source.buffer=noise(ctx);filter.type=kind==='hat'?'highpass':'bandpass';filter.frequency.value=kind==='hat'?7400:kind==='clap'?1350:1900;filter.Q.value=kind==='hat'?.6:1;
  const amp=envelope(ctx,out,time,kind==='hat'?.18:.38,duration);
  if(kind==='clap'){for(const offset of [.015,.03]){amp.gain.setValueAtTime(.05,time+offset);amp.gain.linearRampToValueAtTime(.38,time+offset+.003);}amp.gain.exponentialRampToValueAtTime(.0001,time+duration);}
  source.connect(filter).connect(amp);source.start(time);source.stop(time+duration+.01);clean([source,filter,amp],source);
  if(kind==='snare'){const osc=ctx.createOscillator(),tone=envelope(ctx,out,time,.2,.13);osc.frequency.value=180;osc.type='triangle';osc.connect(tone);osc.start(time);osc.stop(time+.15);clean([osc,tone],osc);}
}
export class Transport {
  constructor(read,onStep){this.read=read;this.onStep=onStep;this.ctx=null;this.playing=false;this.step=0;this.events=[];}
  async start(){if(this.playing)return;this.ctx ||= new AudioContext();await this.ctx.resume();if(this.ctx.state!=='running')throw Error('Audio could not start. Try Play again.');this.bus=createBus(this.ctx,this.read().volume);this.playing=true;this.step=0;this.previous=null;this.next=this.ctx.currentTime+.06;this.events=[];this.tick();this.timer=setInterval(()=>this.tick(),25);}
  tick(){if(!this.playing)return;const s=this.read();this.bus.master.gain.setTargetAtTime(s.volume,this.ctx.currentTime,.025);
    // Resynchronise instead of emitting a burst after a stalled/background tab.
    if(this.next<this.ctx.currentTime-.15){this.next=this.ctx.currentTime+.03;this.previous=null;}
    while(this.next<this.ctx.currentTime+.1){const n=s.notes[this.step],dt=60/s.tempo/4;if(n){const prior=this.previous&&this.previous.end===this.step&&this.previous.stroke===n.stroke?this.previous.midi:null;synthNote(this.ctx,this.bus.input,n.midi,this.next,dt*n.length*.86,s,prior,s.accent&&this.step%4===0);this.previous={midi:n.midi,end:this.step+n.length,stroke:n.stroke};}else if(!this.previous||this.previous.end<=this.step)this.previous=null;
      if(s.drumsOn)for(const [kind,pattern] of Object.entries(s.drums))if(pattern[this.step%16])drum(this.ctx,this.bus.input,kind,this.next);
      this.events.push({step:this.step,time:this.next});this.next+=dt;this.step=(this.step+1)%32;if(!this.step)this.previous=null;
    }
  }
  visualStep(){if(!this.playing)return null;let latest=null;while(this.events.length&&this.events[0].time<=this.ctx.currentTime)latest=this.events.shift();if(latest)this.onStep(latest.step);return latest;}
  stop(){this.playing=false;clearInterval(this.timer);this.events=[];if(this.bus){const bus=this.bus;bus.master.gain.cancelScheduledValues(this.ctx.currentTime);bus.master.gain.setTargetAtTime(.0001,this.ctx.currentTime,.01);setTimeout(()=>bus.disconnect(),100);this.bus=null;}this.onStep(-1);}
}
