export const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  pentatonic: [0, 3, 5, 7, 10],
  chromatic: Array.from({length: 12}, (_, index) => index),
};
export const FINGER_COUNT = 10;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function midiForDegree(base, intervals, degree) {
  return base + intervals[degree % intervals.length] + 12 * Math.floor(degree / intervals.length);
}

export function pitchAt(y, root = 9, scale = 'minor', voice = 'acid') {
  const base = (voice === 'piano' ? 48 : 24) + Number(root);
  const intervals = SCALES[scale] || SCALES.minor;
  const degree = Math.round((1 - clamp(y, 0, 1)) * (intervals.length * 2 - 1));
  return midiForDegree(base, intervals, degree);
}

export function circlePitches(circle, {root = 9, scale = 'minor', voice = 'acid'}) {
  const intervals = SCALES[scale] || SCALES.minor;
  const base = pitchAt(circle.y, root, scale, voice);
  const basePitch = (voice === 'piano' ? 48 : 24) + Number(root);
  const semitones = base - basePitch;
  const degree = Math.floor(semitones / 12) * intervals.length + intervals.indexOf(semitones % 12);
  const pitches = scale === 'chromatic'
    ? [0, 3, 7, 12].map(offset => base + offset)
    : [0, 2, 4, intervals.length].map(offset => midiForDegree(basePitch, intervals, degree + offset));
  return circle.direction === 'counterclockwise' ? pitches.reverse() : pitches;
}

const getLane = stroke => clamp(Math.trunc(stroke.lane) || 0, 0, FINGER_COUNT - 1);
const getPressure = point => clamp(point.pressure ?? .5, .05, 1);

function samplesBySlot(stroke, count) {
  const samples = Array(count).fill(null);
  const fallbacks = Array(count).fill(null);
  for (const point of stroke) {
    const slot = Math.floor(clamp(point.x, 0, .999999) * count);
    fallbacks[slot] ??= point;
  }
  for (let index = 1; index < stroke.length; index++) {
    const a = stroke[index - 1], b = stroke[index];
    const first = Math.max(0, Math.ceil(Math.min(a.x, b.x) * count - .5));
    const last = Math.min(count - 1, Math.floor(Math.max(a.x, b.x) * count - .5));
    for (let slot = first; slot <= last; slot++) {
      const fraction = a.x === b.x ? 1 : ((slot + .5) / count - a.x) / (b.x - a.x);
      samples[slot] = {
        y: a.y + (b.y - a.y) * fraction,
        pressure: getPressure(a) + (getPressure(b) - getPressure(a)) * fraction,
      };
    }
  }
  return samples.map((sample, slot) => sample ?? fallbacks[slot]);
}

// Each lane keeps its latest stroke in a cell. Interpolation never crosses pen-up gaps.
export function compileLayers(strokes, settings) {
  const count = Number(settings.grid), stride = 32 / count;
  const cells = Array.from({length: 32}, () => new Map());
  for (const [index, stroke] of strokes.entries()) {
    if (!stroke.length) continue;
    const lane = getLane(stroke);
    for (const [slot, sample] of samplesBySlot(stroke, count).entries()) {
      if (!sample) continue;
      cells[slot * stride].set(lane, {
        midi: pitchAt(sample.y, settings.root, settings.scale, settings.voice),
        length: stride,
        stroke: index,
        lane,
        pressure: getPressure(sample),
      });
    }
  }
  return cells.map(cell => [...cell.values()].sort((a, b) => a.stroke - b.stroke));
}

export function compileCircles(strokes, settings) {
  const count = Number(settings.grid), stride = 32 / count;
  const cells = Array.from({length: 32}, () => new Map());
  for (const [index, stroke] of strokes.entries()) {
    if (!stroke.circle) continue;
    const lane = getLane(stroke);
    const left = stroke.circle.x - (stroke.circle.width ?? 0) / 2;
    const slot = Math.floor(clamp(left, 0, .999999) * count);
    cells[slot * stride].set(lane, {...stroke.circle, stroke: index, lane});
  }
  return cells.map(cell => [...cell.values()]);
}

// Keep the original monophonic result available to existing callers.
export function compile(strokes, settings) {
  return compileLayers(strokes, settings).map(cell => {
    const note = cell.at(-1);
    return note ? {midi: note.midi, length: note.length, stroke: note.stroke} : null;
  });
}

export function defaultDrums() {
  return {
    kick: Array.from({length: 16}, (_, index) => [0, 4, 8, 11, 12].includes(index)),
    snare: Array.from({length: 16}, (_, index) => index === 4 || index === 12),
    hat: Array.from({length: 16}, (_, index) => index % 2 === 0),
    clap: Array.from({length: 16}, (_, index) => index === 14),
  };
}

export const demoStrokes = () => [
  [{x: .015, y: .77}, {x: .19, y: .77}, {x: .27, y: .42}, {x: .34, y: .55}],
  [{x: .405, y: .7}, {x: .48, y: .32}],
  [{x: .535, y: .75}, {x: .66, y: .75}, {x: .74, y: .24}],
  [{x: .81, y: .53}, {x: .9, y: .4}, {x: .965, y: .72}],
];
