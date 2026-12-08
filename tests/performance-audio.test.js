import assert from 'node:assert/strict';
import test from 'node:test';
import {Transport} from '../audio.js';
import {SCALES} from '../music.js';

function audioParam() {
  return {
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
    cancelScheduledValues() {},
  };
}

function audioNode() {
  return {
    frequency: audioParam(), gain: audioParam(), Q: audioParam(),
    started: 0, stopped: false,
    connect(next) { return next; },
    disconnect() {},
    start() { this.started++; },
    stop() { this.stopped = true; },
    setPeriodicWave() {},
  };
}

function setup(overrides = {}) {
  const oscillators = [], buffers = [];
  function makeSource(collection) {
    const source = audioNode();
    collection.push(source);
    return source;
  }
  const settings = {voice: 'piano', root: 9, scale: 'major', ...overrides};
  const transport = new Transport(() => settings, () => {});
  transport.ctx = {
    state: 'running', currentTime: 1, sampleRate: 48000,
    createGain: audioNode, createBiquadFilter: audioNode, createPeriodicWave() {},
    createOscillator: () => makeSource(oscillators),
    createBufferSource: () => makeSource(buffers),
    createBuffer: (_, length) => ({getChannelData: () => new Float32Array(length)}),
  };
  transport.liveBus = audioNode();
  return {transport, settings, oscillators, buffers};
}

test('performance holds ten fingertips and releases pitched contacts independently', () => {
  const {transport} = setup();
  const roles = ['bass', 'kick', 'snare', 'hat', 'clap', 'low', 'lead', 'high', 'chord', 'octave'];
  roles.forEach((role, index) => assert.equal(transport.beginPerformance(index, role, {y: .55}), true));
  const {activeFingers, activeVoices, contacts} = transport.performanceState();
  assert.equal(activeFingers, 10);
  assert.equal(activeVoices, 9);
  assert.equal(contacts[0].midi.length, 1);
  assert.ok(contacts[0].midi[0] < contacts[5].midi[0]);
  assert.deepEqual(contacts.slice(1, 5).map(contact => contact.midi), [[], [], [], []]);
  const [low, lead, high, chord, octave] = contacts.slice(5).map(contact => contact.midi);
  assert.deepEqual([lead[0] - low[0], high[0] - lead[0]], [12, 12]);
  assert.deepEqual(octave, [lead[0], lead[0] + 12]);
  assert.equal(chord.length, 3);
  assert.equal(chord[0], lead[0]);
  assert.ok(chord.every(midi => SCALES.major.includes((midi - 9) % 12)));
  assert.equal(transport.beginPerformance('overflow', 'lead', {y: .4}), false);

  transport.movePerformance(6, 'lead', {y: .2});
  assert.ok(transport.performanceState().contacts.find(contact => contact.id === 6).midi[0] > lead[0]);
  assert.deepEqual(transport.performanceState().contacts.find(contact => contact.id === 8).midi, chord);
  transport.endPerformance(8);
  assert.equal(transport.performanceState().activeFingers, 9);
  assert.equal(transport.performanceState().activeVoices, 6);
  transport.releasePerformance();
  assert.deepEqual(transport.performanceState(), {activeFingers: 0, activeVoices: 0, contacts: []});
});

test('drums fire only on a new start and can rearm after release', () => {
  const {transport, oscillators, buffers} = setup();
  assert.equal(transport.beginPerformance('index', 'kick'), true);
  assert.equal(oscillators[0].started, 1);
  assert.equal(transport.beginPerformance('index', 'kick'), false);
  transport.movePerformance('index', 'kick', {y: .4});
  assert.equal(oscillators.length, 1);
  transport.endPerformance('index');
  assert.equal(transport.beginPerformance('index', 'kick'), true);
  assert.equal(oscillators.length, 2);
  assert.equal(transport.beginPerformance('pinky', 'clap'), true);
  assert.equal(buffers.length, 1);
  transport.releasePerformance();
});

test('muting clears performance notes and stops new sounds until re-enabled', () => {
  const {transport, oscillators, settings} = setup();
  assert.equal(transport.beginPerformance('finger', 'lead', {y: .55}), true);
  settings.voice = 'acid';
  transport.movePerformance('finger', 'lead', {y: .55});
  assert.equal(oscillators.length, 2);
  assert.equal(oscillators[0].stopped, true);
  assert.equal(transport.performanceState().activeVoices, 1);
  transport.setLiveEnabled(false);
  assert.equal(oscillators[1].stopped, true);
  assert.equal(transport.performanceState().activeFingers, 0);
  assert.equal(transport.beginPerformance('finger', 'lead', {y: .55}), false);
  transport.setLiveEnabled(true);
  assert.equal(transport.beginPerformance('finger', 'lead', {y: .55}), true);
  transport.releasePerformance();
});
