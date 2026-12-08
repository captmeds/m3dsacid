import test from 'node:test';
import assert from 'node:assert/strict';
import {recognizeCircle} from '../drawing.js';

const tau = 2 * Math.PI;
const ellipse = ({sweep = tau, rx = .08, ry = .22, count = 41, shake = 0} = {}) =>
  Array.from({length: count}, (_, i) => {
    const theta = i * sweep / (count - 1);
    const jitter = 1 + shake * Math.sin(i * 1.7);
    return {x: .54 + rx * Math.cos(theta) * jitter, y: .42 + ry * Math.sin(theta) * jitter};
  });

test('closed O recognizes direction, camera-rate samples and mild drawing wobble', () => {
  const clockwise = recognizeCircle(ellipse({sweep: tau - .32, count: 12, shake: .045}), 900, 320);
  assert.equal(clockwise.direction, 'clockwise');
  assert(Math.abs(clockwise.x - .54) < .02);
  assert(Math.abs(clockwise.y - .42) < .03);
  assert.equal(recognizeCircle(ellipse({sweep: -tau}), 900, 320).direction, 'counterclockwise');
});

test('open arcs, tiny loops, retraces, boxes and figure eights remain ordinary ink', () => {
  for (const path of [
    ellipse({sweep: tau - 1.2}),
    ellipse({rx: .003, ry: .01}),
    ellipse({sweep: 2 * tau}),
    [...ellipse({sweep: .65 * tau}), ...ellipse({sweep: .65 * tau}).reverse()],
    ellipse().map(p => ({x: p.x, y: .42})),
    ellipse().map((p, i) => ({x: p.x, y: .42 + .2 * Math.sin(tau * i / 20)})),
  ]) assert.equal(recognizeCircle(path, 900, 320), null);

  const box = [[.46, .2], [.62, .2], [.62, .64], [.46, .64]];
  const corners = box.flatMap(([x, y], i) => {
    const [endX, endY] = box[(i + 1) % box.length];
    return Array.from({length: 11}, (_, j) => ({x: x + j / 10 * (endX - x), y: y + j / 10 * (endY - y)}));
  });
  assert.equal(recognizeCircle(corners, 900, 320), null);
});
