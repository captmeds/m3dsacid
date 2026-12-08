import {compileCircles, compileLayers, defaultDrums, demoStrokes, clamp, FINGER_COUNT, SCALES} from './music.js';
import {Transport} from './audio.js';
import {INK_COLORS, recognizeCircle} from './drawing.js';
import {PERFORMANCE_ROLES} from './performance.js';
import {setupWebcam} from './webcam.js';

const $ = id => document.getElementById(id);
const state = {
  strokes: demoStrokes(), voice: 'acid', accent: true, glide: true,
  drumsOn: true, drums: defaultDrums(), step: -1, cursor: {x: .02, y: .5}, keyboard: false,
};
const settings = () => ({
  voice: state.voice, root: Number($('root').value), scale: $('scale').value,
  grid: Number($('grid').value), tempo: clamp(Number($('tempo').value) || 124, 50, 180),
  cutoff: Number($('cutoff').value), resonance: Number($('resonance').value), envelope: Number($('envelope').value),
  accent: state.accent, glide: state.glide, volume: Number($('volume').value) / 100,
  drumsOn: state.drumsOn, drums: state.drums,
});

const canvas = $('score'), ctx = canvas.getContext('2d');
const active = new Map(), cameraCursors = new Map();
const performanceFingers = new Map();
let width = 0, height = 0, colors;
let notes = [], layers = [], circleSteps = [], scoreDirty = true, paintDirty = true;
let liveSound = false;
const circleHint = 'Close an O to play an arpeggio.';

function refreshScore() {
  if (!scoreDirty) return;
  const s = settings();
  layers = compileLayers(state.strokes, s);
  notes = layers.map(cell => {
    if (!cell.length) return null;
    const {midi, length, stroke} = cell.at(-1);
    return {midi, length, stroke};
  });
  circleSteps = compileCircles(state.strokes, s);
  const count = layers.reduce((sum, cell) => sum + cell.length, 0);
  $('note-count').textContent = `${count} ${count === 1 ? 'NOTE' : 'NOTES'}`;
  $('empty').hidden = state.strokes.length > 0;
  scoreDirty = false;
}

function updateScore() {
  scoreDirty = true;
  paintDirty = true;
}

const transport = new Transport(() => ({...settings(), notes, layers, circles: circleSteps}), step => {
  state.step = step;
  $('position').textContent = `${String(Math.max(0, step) + 1).padStart(2, '0')} / 32`;
  document.querySelectorAll('.step').forEach(button => {
    button.classList.toggle('playing', step >= 0 && Number(button.dataset.step) === step % 16);
  });
  paintDirty = true;
});

function resize() {
  const rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const style = getComputedStyle(canvas);
  const color = (name, fallback) => style.getPropertyValue(`--canvas-${name}`).trim() || fallback;
  colors = {
    grid: color('grid', '#232c28'), strong: color('grid-strong', '#3a493f'),
    accent: color('accent', INK_COLORS[0]), head: color('playhead', '#f1ffe4'),
    ink: color('ink', '#84996e'), circle: color('circle', '#d4a7ff'),
  };
  paintDirty = true;
}

function line(x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function dot(x, y, radius, fill = true) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) ctx.fill();
  else ctx.stroke();
}

function paintStroke(stroke) {
  const ink = stroke.circle ? colors.circle : INK_COLORS[stroke.colorIndex ?? stroke.lane];
  ctx.strokeStyle = ink || colors.ink;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.globalAlpha = stroke.circle ? .96 : stroke.source ? .75 : .6;
  ctx.lineCap = 'round';
  if (stroke.length === 1) {
    const p = stroke[0];
    dot(p.x * width, p.y * height, 1.6 + (p.pressure ?? .5) * 2);
  }
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1], b = stroke[i], previous = stroke[i - 2];
    ctx.lineWidth = (stroke.circle ? 3.1 : 1.35) + (a.pressure ?? .45) * 2.6;
    ctx.beginPath();
    ctx.moveTo(previous ? (previous.x + a.x) * width / 2 : a.x * width,
      previous ? (previous.y + a.y) * height / 2 : a.y * height);
    ctx.quadraticCurveTo(a.x * width, a.y * height, (a.x + b.x) * width / 2, (a.y + b.y) * height / 2);
    if (i === stroke.length - 1) ctx.lineTo(b.x * width, b.y * height);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
}

function paint() {
  if (!width || !height) return;
  ctx.clearRect(0, 0, width, height);
  const s = settings(), intervals = SCALES[s.scale];
  const rows = intervals.length * 2 - 1;
  ctx.lineWidth = 1;
  for (let i = 0; i <= s.grid; i++) {
    ctx.strokeStyle = i % (s.grid / 8) === 0 ? colors.strong : colors.grid;
    line(i * width / s.grid, 0, i * width / s.grid, height);
  }
  for (let i = 0; i <= rows; i++) {
    ctx.strokeStyle = i === intervals.length - 1 ? colors.strong : colors.grid;
    line(0, i * height / rows, width, i * height / rows);
  }
  if (state.step >= 0) {
    const x = state.step * width / 32;
    ctx.fillStyle = colors.accent;
    ctx.globalAlpha = .09;
    ctx.fillRect(x, 0, width / 32, height);
    ctx.globalAlpha = 1;
  }
  for (const stroke of state.strokes) paintStroke(stroke);
  layers.forEach((cell, step) => {
    for (const note of cell) {
      const offset = note.midi - ((s.voice === 'piano' ? 48 : 24) + s.root);
      const degree = Math.floor(offset / 12) * intervals.length + intervals.indexOf(offset % 12);
      const y = height * (1 - degree / rows);
      const stroke = state.strokes[note.stroke];
      const ink = stroke?.circle ? colors.circle : INK_COLORS[stroke?.colorIndex ?? note.lane] || colors.accent;
      ctx.fillStyle = step === state.step ? colors.head : ink;
      ctx.shadowColor = ink;
      ctx.shadowBlur = state.step === step ? 12 : 0;
      ctx.beginPath();
      ctx.roundRect(step * width / 32 + 2, clamp(y - 3, 2, height - 8), Math.max(3, note.length * width / 32 - 4), 6, 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  });
  for (const stroke of state.strokes) {
    if (!stroke.circle) continue;
    const {x, y, height: diameter} = stroke.circle;
    ctx.fillStyle = colors.circle;
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    if (diameter * height > 38) ctx.fillText('ARP', x * width, y * height + 4);
  }
  if (state.step >= 0) {
    const x = state.step * width / 32;
    ctx.strokeStyle = colors.head;
    ctx.lineWidth = 1;
    line(x, 0, x, height);
  }
  for (const {point, down, colorIndex} of cameraCursors.values()) {
    ctx.fillStyle = ctx.strokeStyle = INK_COLORS[colorIndex] || colors.accent;
    ctx.globalAlpha = down ? .95 : .55;
    ctx.lineWidth = 1.5;
    dot(point.x * width, point.y * height, down ? 4.5 : 5.5, down);
  }
  ctx.globalAlpha = 1;
  if (state.keyboard) {
    ctx.strokeStyle = INK_COLORS[1];
    ctx.lineWidth = 2;
    ctx.strokeRect(state.cursor.x * width - 7, state.cursor.y * height - 7, 14, 14);
  }
}

function gestureStatus(message) {
  const el = $('gesture-status');
  if (el && el.textContent !== message) el.textContent = message;
}

function showInputCount() {
  const el = $('input-count');
  if (!el) return;
  const count = `${active.size + performanceFingers.size} / ${FINGER_COUNT} ACTIVE`;
  if (el.textContent !== count) el.textContent = count;
}

function startStroke(id, point, source, colorIndex) {
  if (!point || active.has(id) || active.size >= FINGER_COUNT) return false;
  const used = new Set([...active.values()].map(stroke => stroke.lane));
  let lane = Number.isInteger(colorIndex) && !used.has(colorIndex) ? colorIndex : 0;
  while (used.has(lane)) lane++;
  const stroke = [point];
  Object.assign(stroke, {lane, source, colorIndex: colorIndex ?? lane});
  active.set(id, stroke);
  state.strokes.push(stroke);
  state.keyboard = false;
  if (liveSound) transport.beginTouch(id, point);
  showInputCount();
  updateScore();
  return true;
}

function appendPoint(stroke, point) {
  const last = stroke.at(-1);
  const distance = Math.hypot((point.x - last.x) * width, (point.y - last.y) * height);
  if (distance < 1.35 && Math.abs(point.pressure - last.pressure) < .12) return;
  if (stroke.length >= 2048) {
    // Keep the first and latest samples while thinning older samples in very long gestures.
    const thinned = stroke.slice(1, -1).filter((_, i) => i % 2 === 0);
    stroke.splice(1, stroke.length - 2, ...thinned);
  }
  stroke.push(point);
  updateScore();
}

function moveStroke(id, points) {
  const stroke = active.get(id);
  if (!stroke || !points.length) return;
  for (const point of points) appendPoint(stroke, point);
  if (liveSound) transport.moveTouch(id, points.at(-1));
}

function markCircle(stroke) {
  const circle = recognizeCircle(stroke, width, height);
  if (!circle) return;
  stroke.circle = circle;
  gestureStatus('O captured · arpeggio added to the loop.');
  if (liveSound) transport.playCircle(circle);
  updateScore();
}

function endStroke(id, point, cancelled = false) {
  const stroke = active.get(id);
  if (!stroke) return;
  if (point) appendPoint(stroke, point);
  active.delete(id);
  transport.endTouch(id);
  if (!cancelled) markCircle(stroke);
  showInputCount();
  paintDirty = true;
}

const anyManualInput = () => [...active.values()].some(stroke => stroke.source !== 'camera');
function onPerformanceGesture({id, phase, point, down, colorIndex}) {
  if (!down || !point || anyManualInput()) {
    if (performanceFingers.delete(id)) {
      transport.endPerformance(id);
      showInputCount();
    }
    return;
  }

  if (phase === 'start') {
    const role = PERFORMANCE_ROLES[colorIndex]?.id;
    if (!role || performanceFingers.has(id)) return;
    performanceFingers.set(id, role);
    if (liveSound) transport.beginPerformance(id, role, point);
    showInputCount();
  } else if (phase === 'move' && liveSound) {
    const role = performanceFingers.get(id);
    if (role) transport.movePerformance(id, role, point);
  }
}

function onGesture({id, phase, point, down, cancelled, colorIndex, mode}) {
  if (mode === 'performance') {
    onPerformanceGesture({id, phase, point, down, colorIndex});
    return;
  }
  if (point && !anyManualInput()) {
    cameraCursors.set(id, {point, down, colorIndex});
  } else {
    cameraCursors.delete(id);
  }
  if (phase === 'start' && !anyManualInput()) startStroke(id, point, 'camera', colorIndex);
  if (phase === 'move' && point) moveStroke(id, [point]);
  if (phase === 'end' || phase === 'cancel') endStroke(id, null, cancelled || phase === 'cancel');
  paintDirty = true;
}

const webcam = setupWebcam({
  onGesture,
  canDraw: () => !anyManualInput(),
  async onPerformanceStart(isCurrent = () => !document.hidden) {
    await transport.unlock();
    if (isCurrent()) setLiveSound(true);
  },
  onPerformanceStop() {
    performanceFingers.clear();
    transport.releasePerformance();
    showInputCount();
  },
});
function resetInput() {
  webcam.reset();
  for (const id of active.keys()) endStroke(id, null, true);
  cameraCursors.clear();
  transport.releaseTouches();
  performanceFingers.clear();
  transport.releasePerformance();
  showInputCount();
  paintDirty = true;
}

function pointerPoint(event, rect, fallbackPressure = .5) {
  return {
    x: clamp((event.clientX - rect.left) / rect.width, 0, .9999),
    y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    pressure: event.pressure > 0 ? clamp(event.pressure, .1, 1) : fallbackPressure,
  };
}

const pointerKey = event => `pointer:${event.pointerId}`;
canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 && event.pointerType !== 'touch') return;
  if (!anyManualInput()) {
    webcam.reset();
    cameraCursors.clear();
  }
  if (!startStroke(pointerKey(event), pointerPoint(event, canvas.getBoundingClientRect()), event.pointerType || 'pointer')) return;
  event.preventDefault();
  canvas.focus({preventScroll: true});
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
  }
});
canvas.addEventListener('pointermove', event => {
  const id = pointerKey(event), stroke = active.get(id);
  if (!stroke) return;
  const rect = canvas.getBoundingClientRect();
  const samples = event.getCoalescedEvents?.();
  moveStroke(id, (samples?.length ? samples : [event]).map(sample => pointerPoint(sample, rect, stroke.at(-1).pressure)));
});
canvas.addEventListener('pointerup', event => {
  const id = pointerKey(event), stroke = active.get(id);
  if (stroke) endStroke(id, pointerPoint(event, canvas.getBoundingClientRect(), stroke.at(-1).pressure));
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => endStroke(pointerKey(event), null, true));
}

function removeLastStroke() {
  resetInput();
  state.strokes.pop();
  if (!state.strokes.some(stroke => stroke.circle)) gestureStatus(circleHint);
  updateScore();
  refreshScore();
}

canvas.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Backspace'].includes(event.key)) return;
  event.preventDefault();
  const delta = 1 / Number($('grid').value);
  if (event.key === 'ArrowLeft') state.cursor.x = clamp(state.cursor.x - delta, .001, .999);
  if (event.key === 'ArrowRight') state.cursor.x = clamp(state.cursor.x + delta, .001, .999);
  if (event.key === 'ArrowUp') state.cursor.y = clamp(state.cursor.y - .07, 0, 1);
  if (event.key === 'ArrowDown') state.cursor.y = clamp(state.cursor.y + .07, 0, 1);
  if (event.key === 'Enter') {
    state.strokes.push([{...state.cursor, pressure: .5}]);
    updateScore();
  }
  if (event.key === 'Backspace') removeLastStroke();
  state.keyboard = true;
  paintDirty = true;
});

function replaceScore(strokes) {
  resetInput();
  state.strokes = strokes;
  gestureStatus(circleHint);
  updateScore();
  refreshScore();
}

$('clear').onclick = () => replaceScore([]);
$('undo').onclick = removeLastStroke;
$('demo').onclick = () => replaceScore(demoStrokes());
const exampleCircle = $('add-circle');
if (exampleCircle) exampleCircle.onclick = () => {
  if (!width || !height) resize();
  if (!width || !height) return;
  const radius = Math.min(width, height) * .19;
  const stroke = Array.from({length: 49}, (_, i) => {
    const angle = (i / 48 - .25) * 2 * Math.PI;
    return {x: .67 + Math.cos(angle) * radius / width, y: .48 + Math.sin(angle) * radius / height, pressure: .62};
  });
  Object.assign(stroke, {lane: 0, source: 'example'});
  state.strokes.push(stroke);
  markCircle(stroke);
  updateScore();
  refreshScore();
};

for (const id of ['root', 'scale', 'grid']) $(id).addEventListener('change', updateScore);
$('tempo').addEventListener('change', () => { $('tempo').value = settings().tempo; });
for (const id of ['cutoff', 'resonance', 'envelope']) $(id).oninput = () => {
  $(`${id}-value`).textContent = `${$(id).value}${id === 'resonance' ? '' : ' Hz'}`;
};
$('volume').addEventListener('input', () => transport.updateVolume());
document.querySelectorAll('[data-voice]').forEach(button => {
  button.onclick = () => {
    state.voice = button.dataset.voice;
    document.querySelectorAll('[data-voice]').forEach(btn => btn.setAttribute('aria-pressed', String(btn === button)));
    $('voice-description').textContent = state.voice === 'acid' ? '303-inspired bass · saw / resonant envelope' : 'Soft harmonic piano · synthesized';
    for (const id of ['cutoff', 'resonance', 'envelope', 'accent', 'glide']) $(id).disabled = state.voice === 'piano';
    updateScore();
  };
});
for (const id of ['accent', 'glide', 'drums']) $(id).onclick = () => {
  const key = id === 'drums' ? 'drumsOn' : id;
  state[key] = !state[key];
  $(id).setAttribute('aria-pressed', String(state[key]));
  $(id).textContent = `${id[0].toUpperCase() + id.slice(1)} ${state[key] ? 'on' : 'off'}`;
};

const seq = $('sequencer');
seq.append(document.createElement('span'));
for (let i = 0; i < 16; i++) {
  const n = document.createElement('span');
  n.className = 'step-number';
  n.textContent = String(i + 1).padStart(2, '0');
  seq.append(n);
}
for (const [kind, pattern] of Object.entries(state.drums)) {
  const label = document.createElement('span');
  label.className = 'track-name';
  label.textContent = kind.toUpperCase();
  seq.append(label);
  pattern.forEach((on, i) => {
    const button = document.createElement('button');
    button.className = 'step';
    button.dataset.track = kind;
    button.dataset.step = i;
    button.setAttribute('aria-label', `${kind} step ${i + 1}`);
    button.setAttribute('aria-pressed', String(on));
    button.onclick = () => {
      pattern[i] = !pattern[i];
      button.setAttribute('aria-pressed', String(pattern[i]));
    };
    seq.append(button);
  });
}

const sound = $('sound');
function setLiveSound(enabled) {
  liveSound = enabled;
  transport.setLiveEnabled(enabled);
  sound.setAttribute('aria-pressed', String(enabled));
  sound.textContent = enabled ? 'Mute live sound' : 'Enable live sound';
  if (enabled) {
    for (const [id, stroke] of active) transport.beginTouch(id, stroke.at(-1));
  }
}

if (sound) sound.onclick = async () => {
  sound.disabled = true;
  try {
    const enabled = !liveSound;
    if (enabled) await transport.unlock();
    setLiveSound(enabled);
  } catch (error) {
    $('status').textContent = error.message;
  } finally {
    sound.disabled = false;
  }
};

async function toggle() {
  const button = $('play');
  if (button.disabled) return;
  if (transport.playing) {
    stop();
    return;
  }
  button.disabled = true;
  try {
    refreshScore();
    await transport.start();
    button.textContent = '■ Stop loop';
    button.setAttribute('aria-pressed', 'true');
    $('status').textContent = 'Audio running';
  } catch (error) {
    $('status').textContent = error.message;
    transport.stop();
  } finally {
    button.disabled = false;
  }
}
function stop() {
  transport.stop();
  $('play').textContent = '▶ Play loop';
  $('play').setAttribute('aria-pressed', 'false');
  $('status').textContent = 'Stopped';
}
$('play').onclick = toggle;
document.addEventListener('keydown', event => {
  if (event.code === 'Space' && !event.repeat && !['INPUT', 'SELECT', 'BUTTON', 'SUMMARY'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    toggle();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  resetInput();
  if (transport.playing) {
    stop();
    $('status').textContent = 'Paused while tab is hidden';
  }
});
window.addEventListener('blur', resetInput);
window.addEventListener('pagehide', () => {
  resetInput();
  transport.stop();
});
new ResizeObserver(resize).observe(canvas);
refreshScore();
showInputCount();
function frame() {
  transport.visualStep();
  if (paintDirty) {
    refreshScore();
    paint();
    paintDirty = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Read-only diagnostics for browser and audio verification.
window.m3dsacid = {getState: () => {
  refreshScore();
  return {
    settings: settings(), notes: notes.map(note => note ? {...note} : null),
    layers: layers.map(cell => cell.map(note => ({...note}))), strokes: state.strokes.length,
    circles: state.strokes.filter(stroke => stroke.circle).map(stroke => ({...stroke.circle})),
    circleSteps: circleSteps.map(cell => cell.map(circle => ({...circle}))),
    activePointers: [...active.values()].filter(stroke => stroke.source !== 'camera').length,
    activeCameraFingers: [...active.values()].filter(stroke => stroke.source === 'camera').length,
    performanceRoles: [...performanceFingers.values()],
    performanceAudio: transport.performanceState(),
    liveSound, activeLiveVoices: transport.liveVoices.size,
    playing: transport.playing, audioState: transport.ctx?.state || 'not-started', step: state.step,
  };
}};
