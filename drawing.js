export const INK_COLORS = [
  '#d5ff70', '#ffb16a', '#79f0d0', '#e1b0ff', '#ff85a9',
  '#f4e589', '#82c9ff', '#ff977c', '#a8d78c', '#c1b0ff',
];

const TAU = 2 * Math.PI;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Measure the path in display pixels so a fast camera trace and a slow pen
// trace have the same weight, even if they generate very different event rates.
function resample(points, count = 40) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  }
  const result = [points[0]];
  let i = 1;
  for (let j = 1; j < count - 1; j++) {
    const target = lengths.at(-1) * j / (count - 1);
    while (lengths[i] < target) i++;
    const a = points[i - 1], b = points[i];
    const t = (target - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    result.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
  }
  result.push(points.at(-1));
  return result;
}

export function recognizeCircle(stroke, width, height) {
  if (stroke.length < 8 || !width || !height) return null;
  const points = [];
  for (const p of stroke) {
    const point = {x: p.x * width, y: p.y * height};
    if (!points.length || distance(points.at(-1), point) >= 1) points.push(point);
  }
  if (points.length < 8) return null;

  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const spanX = Math.max(...xs) - left, spanY = Math.max(...ys) - top;
  const minimum = Math.max(19, Math.min(width, height) * .072);
  if (Math.min(spanX, spanY) < minimum || Math.max(spanX / spanY, spanY / spanX) > 4) return null;

  const center = {x: left + spanX / 2, y: top + spanY / 2};
  const around = resample(points).map(p => ({
    x: (p.x - center.x) * 2 / spanX,
    y: (p.y - center.y) * 2 / spanY,
  }));
  if (distance(around[0], around.at(-1)) > .66) return null;

  let area = 0, turn = 0, motion = 0, radialError = 0;
  for (let i = 0; i < around.length; i++) {
    const a = around[i], b = around[(i + 1) % around.length];
    area += a.x * b.y - a.y * b.x;
    radialError += (Math.hypot(a.x, a.y) - 1) ** 2;
    if (i === around.length - 1) break; // The imaginary closing line is not a drawn turn.
    const angle = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
    turn += angle;
    motion += Math.abs(angle);
  }
  const fill = Math.abs(area) / 8;
  if (fill < .53 || fill > .92 || Math.abs(turn) < TAU - .78 || Math.abs(turn) > TAU + .82 ||
      motion - Math.abs(turn) > 1.1 || Math.sqrt(radialError / around.length) > .205) return null;

  return {
    x: center.x / width,
    y: center.y / height,
    width: spanX / width,
    height: spanY / height,
    direction: turn > 0 ? 'clockwise' : 'counterclockwise',
  };
}
