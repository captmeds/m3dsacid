export const SCALES = { minor: [0,2,3,5,7,8,10], major: [0,2,4,5,7,9,11], pentatonic: [0,3,5,7,10], chromatic: Array.from({length:12},(_,i)=>i) };
export const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
export function pitchAt(y, root=9, scale='minor', voice='acid') {
  const base = (voice === 'piano' ? 48 : 24) + Number(root);
  const intervals = SCALES[scale] || SCALES.minor;
  const index = Math.round((1-clamp(y,0,1))*(intervals.length*2-1));
  return base + intervals[index%intervals.length] + 12*Math.floor(index/intervals.length);
}
// Each stroke is independent: interpolation never bridges a pen-up gap.
export function compile(strokes, settings) {
  const count = Number(settings.grid), notes = Array(32).fill(null), stride=32/count;
  for (const stroke of strokes) {
    if (!stroke.length) continue;
    for(let slot=0;slot<count;slot++) {
      const x=(slot+.5)/count;
      let y=null;
      if(stroke.length===1 && Math.floor(clamp(stroke[0].x,0,.9999)*count)===slot) y=stroke[0].y;
      for(let i=1;i<stroke.length;i++) {
        const a=stroke[i-1],b=stroke[i];
        if(x>=Math.min(a.x,b.x) && x<=Math.max(a.x,b.x)) y=a.x===b.x?b.y:a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x);
      }
      // Even a short tap/segment gets its own cell, but no neighbouring cells.
      if(y===null) { const p=stroke.find(p=>Math.floor(clamp(p.x,0,.9999)*count)===slot); if(p)y=p.y; }
      if(y!==null) notes[slot*stride]={midi:pitchAt(y,settings.root,settings.scale,settings.voice),length:stride,stroke:strokes.indexOf(stroke)};
    }
  }
  return notes;
}
export function defaultDrums() { return {kick:Array.from({length:16},(_,i)=>[0,4,8,11,12].includes(i)),snare:Array.from({length:16},(_,i)=>i===4||i===12),hat:Array.from({length:16},(_,i)=>i%2===0),clap:Array.from({length:16},(_,i)=>i===14)}; }
export const demoStrokes = () => [[{x:.015,y:.77},{x:.19,y:.77},{x:.27,y:.42},{x:.34,y:.55}],[{x:.405,y:.7},{x:.48,y:.32}],[{x:.535,y:.75},{x:.66,y:.75},{x:.74,y:.24}],[{x:.81,y:.53},{x:.9,y:.4},{x:.965,y:.72}]];
