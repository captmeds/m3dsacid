import test from 'node:test';
import assert from 'node:assert/strict';
import {circlePitches, compile, compileCircles, compileLayers, FINGER_COUNT, SCALES} from '../music.js';

const settings = {grid: 32, root: 9, scale: 'minor', voice: 'acid'};

test('ten touch lanes retain their notes at the same time', () => {
  const strokes = Array.from({length: FINGER_COUNT}, (_, lane) => {
    const stroke = [{x: .2, y: lane / FINGER_COUNT}];
    stroke.lane = lane;
    return stroke;
  });
  const cell = compileLayers(strokes, settings)[6];
  assert.equal(cell.length, FINGER_COUNT);
  assert.deepEqual(cell.map(note => note.lane), strokes.map(stroke => stroke.lane));
  assert.equal(new Set(cell.map(note => note.midi)).size, FINGER_COUNT);

  const replacement = [{x: .2, y: .02}];
  replacement.lane = 3;
  strokes.push(replacement);
  const updated = compileLayers(strokes, settings)[6];
  assert.equal(updated.length, FINGER_COUNT);
  assert.equal(updated.find(note => note.lane === 3).stroke, FINGER_COUNT);
  assert.equal(compile(strokes, settings)[6].stroke, FINGER_COUNT);
});

test('sequenced pressure interpolates for both directions of a stroke', () => {
  const right = [{x: 0, y: .2, pressure: .2}, {x: 1, y: .8, pressure: .8}];
  const left = [...right].reverse();
  const forward = compileLayers([right], {...settings, grid: 8});
  const backward = compileLayers([left], {...settings, grid: 8});
  const note = forward[12][0];
  assert.equal(note.midi, backward[12][0].midi);
  assert.equal(note.length, 4);
  assert.ok(Math.abs(note.pressure - .4625) < 1e-9);
  assert.ok(Math.abs(note.pressure - backward[12][0].pressure) < 1e-9);
});

test('circle cues snap their left edge onto the grid and retain independent lanes', () => {
  const circle = {x: .6, y: .4, width: .4, height: .3, direction: 'clockwise'};
  const first = Object.assign([{x: .4, y: .4}], {circle});
  const second = Object.assign([{x: .4, y: .4}], {circle, lane: 1});
  const cells = compileCircles([first, second], {...settings, grid: 8});
  assert.equal(cells.filter(cell => cell.length).length, 1);
  assert.deepEqual(cells[12], [
    {...circle, lane: 0, stroke: 0},
    {...circle, lane: 1, stroke: 1},
  ]);
});

test('a closed circle arpeggiates four chosen-scale notes in its drawing direction', () => {
  for (const [scale, intervals] of Object.entries(SCALES)) {
    const rising = circlePitches({y: .5, direction: 'clockwise'}, {...settings, scale});
    const falling = circlePitches({y: .5, direction: 'counterclockwise'}, {...settings, scale});
    assert.equal(rising.length, 4);
    assert.ok(rising.every((midi, index) => index === 0 || midi > rising[index - 1]));
    assert.ok(rising.every(midi => intervals.includes((midi - 33) % 12)));
    assert.equal(rising.at(-1) - rising[0], 12);
    assert.deepEqual(falling, rising.slice().reverse());
  }
});
