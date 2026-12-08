import {circlePitches, clamp, FINGER_COUNT, pitchAt} from './music.js';

const MIN_GAIN = .0001;
const frequency = midi => 440 * 2 ** ((midi - 69) / 12);
const layerLevel = count => Math.min(1, 1.45 / Math.sqrt(Math.max(1, count)));
const softLimit = Float32Array.from({length: 513}, (_, index) => {
  const value = index / 256 - 1;
  const peak = Math.abs(value);
  return peak < .7 ? value : Math.sign(value) * (.7 + .2 * Math.tanh((peak - .7) / .2));
});

export function createBus(ctx, volume = .55) {
  const input = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  const limiter = ctx.createWaveShaper();
  const master = ctx.createGain();
  input.gain.value = .65;
  compressor.threshold.value = -17;
  compressor.knee.value = 16;
  compressor.ratio.value = 7;
  compressor.attack.value = .003;
  compressor.release.value = .18;
  limiter.curve = softLimit;
  master.gain.value = clamp(volume, 0, 1);
  input.connect(compressor).connect(limiter).connect(master).connect(ctx.destination);
  return {
    input,
    master,
    disconnect() {
      for (const node of [input, compressor, limiter, master]) node.disconnect();
    },
  };
}

function envelope(ctx, out, time, peak, decay) {
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(MIN_GAIN, time);
  amp.gain.exponentialRampToValueAtTime(Math.max(MIN_GAIN, peak), time + .004);
  amp.gain.exponentialRampToValueAtTime(MIN_GAIN, time + decay);
  amp.connect(out);
  return amp;
}

function clean(nodes, source) {
  source.onended = () => nodes.forEach(node => node.disconnect());
}

export function synthNote(ctx, out, note, time, duration, settings, previous = null, accent = false, level = 1) {
  const hz = frequency(note);
  const piano = settings.voice === 'piano';
  const peak = piano ? .27 : accent ? .24 : .17;
  const amp = envelope(ctx, out, time, peak * level, duration + (piano ? .7 : .05));
  if (piano) {
    // A struck, decaying harmonic stack.
    [1, 2, 3.005, 4.01].forEach((ratio, index) => {
      const oscillator = ctx.createOscillator(), partial = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = hz * ratio;
      partial.gain.setValueAtTime([1, .34, .15, .06][index], time);
      partial.gain.exponentialRampToValueAtTime(MIN_GAIN, time + duration + (index ? .18 : .7));
      oscillator.connect(partial).connect(amp);
      oscillator.start(time);
      oscillator.stop(time + duration + .74);
      clean(index === 0 ? [oscillator, partial, amp] : [oscillator, partial], oscillator);
    });
    return;
  }

  const oscillator = ctx.createOscillator(), filter = ctx.createBiquadFilter();
  const glide = settings.glide && previous !== null;
  oscillator.type = 'sawtooth';
  oscillator.frequency.setValueAtTime(glide ? frequency(previous) : hz, time);
  oscillator.frequency.exponentialRampToValueAtTime(hz, time + (glide ? Math.min(.065, duration * .65) : .001));
  filter.type = 'lowpass';
  filter.Q.value = Number(settings.resonance ?? 9);
  const ceiling = ctx.sampleRate * .42;
  const cutoff = Math.min(ceiling, Number(settings.cutoff ?? 720));
  const filterPeak = Math.min(ceiling, cutoff + Number(settings.envelope ?? 2400) * (accent ? 1.4 : 1));
  filter.frequency.setValueAtTime(cutoff, time);
  filter.frequency.exponentialRampToValueAtTime(filterPeak, time + .008);
  filter.frequency.exponentialRampToValueAtTime(cutoff, time + Math.max(.04, duration * .8));
  oscillator.connect(filter).connect(amp);
  oscillator.start(time);
  oscillator.stop(time + duration + .08);
  clean([oscillator, filter, amp], oscillator);
}

export function synthCircle(ctx, out, circle, time, settings, level = 1) {
  const interval = 60 / clamp(Number(settings.tempo) || 124, 50, 180) / 4;
  const pitches = circlePitches(circle, settings);
  pitches.forEach((midi, index) => {
    synthNote(ctx, out, midi, time + index * interval, interval * (index === 3 ? 1.25 : .8),
      settings, null, settings.accent && index === 0, level * (1 - .12 * index));
  });
}

const noiseBuffers = new WeakMap();
function noise(ctx) {
  if (!noiseBuffers.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 31337;
    for (let index = 0; index < data.length; index++) {
      seed = (seed * 16807) % 2147483647;
      data[index] = seed / 1073741824 - 1;
    }
    noiseBuffers.set(ctx, buffer);
  }
  return noiseBuffers.get(ctx);
}

export function drum(ctx, out, kind, time) {
  if (kind === 'kick') {
    const oscillator = ctx.createOscillator(), amp = envelope(ctx, out, time, .8, .38);
    oscillator.frequency.setValueAtTime(145, time);
    oscillator.frequency.exponentialRampToValueAtTime(45, time + .13);
    oscillator.connect(amp);
    oscillator.start(time);
    oscillator.stop(time + .4);
    clean([oscillator, amp], oscillator);
    return;
  }

  const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
  const duration = kind === 'hat' ? .07 : kind === 'clap' ? .19 : .2;
  source.buffer = noise(ctx);
  filter.type = kind === 'hat' ? 'highpass' : 'bandpass';
  filter.frequency.value = kind === 'hat' ? 7400 : kind === 'clap' ? 1350 : 1900;
  filter.Q.value = kind === 'hat' ? .6 : 1;
  const amp = envelope(ctx, out, time, kind === 'hat' ? .18 : .38, duration);
  if (kind === 'clap') {
    for (const offset of [.015, .03]) {
      amp.gain.setValueAtTime(.05, time + offset);
      amp.gain.linearRampToValueAtTime(.38, time + offset + .003);
    }
    amp.gain.exponentialRampToValueAtTime(MIN_GAIN, time + duration);
  }
  source.connect(filter).connect(amp);
  source.start(time);
  source.stop(time + duration + .01);
  clean([source, filter, amp], source);

  if (kind === 'snare') {
    const oscillator = ctx.createOscillator(), tone = envelope(ctx, out, time, .2, .13);
    oscillator.frequency.value = 180;
    oscillator.type = 'triangle';
    oscillator.connect(tone);
    oscillator.start(time);
    oscillator.stop(time + .15);
    clean([oscillator, tone], oscillator);
  }
}

const pianoWaves = new WeakMap();
function pianoWave(ctx) {
  if (!pianoWaves.has(ctx)) {
    const harmonics = Float32Array.of(0, 1, .32, .12, .045);
    pianoWaves.set(ctx, ctx.createPeriodicWave(new Float32Array(harmonics.length), harmonics));
  }
  return pianoWaves.get(ctx);
}

function heldVoice(ctx, out, voice, initialMidi) {
  const oscillator = ctx.createOscillator(), amp = ctx.createGain();
  const piano = voice === 'piano';
  const filter = piano ? null : ctx.createBiquadFilter();
  oscillator.frequency.value = frequency(initialMidi);
  if (piano) {
    oscillator.setPeriodicWave(pianoWave(ctx));
    oscillator.connect(amp);
  } else {
    oscillator.type = 'sawtooth';
    filter.type = 'lowpass';
    oscillator.connect(filter).connect(amp);
  }
  amp.gain.value = MIN_GAIN;
  amp.connect(out);
  clean(filter ? [oscillator, filter, amp] : [oscillator, amp], oscillator);
  oscillator.start();

  let currentMidi = null;
  let currentPressure = null;
  let currentCutoff = null;
  let currentResonance = null;
  return {
    voice,
    update(midi, pressure, settings) {
      const now = ctx.currentTime;
      const noteChanged = currentMidi !== midi;
      if (noteChanged) {
        oscillator.frequency.setTargetAtTime(frequency(midi), now, settings.glide && !piano ? .026 : .004);
        currentMidi = midi;
      }
      if (filter) {
        const cutoff = Math.min(ctx.sampleRate * .42,
          Number(settings.cutoff ?? 720) + Number(settings.envelope ?? 2400) * (.12 + pressure * .35));
        if (cutoff !== currentCutoff) {
          filter.frequency.setTargetAtTime(cutoff, now, .022);
          currentCutoff = cutoff;
        }
        const resonance = Number(settings.resonance ?? 9);
        if (resonance !== currentResonance) {
          filter.Q.setTargetAtTime(resonance, now, .024);
          currentResonance = resonance;
        }
      }
      if (noteChanged || currentPressure === null || Math.abs(currentPressure - pressure) > .035) {
        const strength = .55 + .45 * pressure;
        amp.gain.cancelScheduledValues(now);
        if (piano && noteChanged) {
          amp.gain.setTargetAtTime(.11 * strength, now, .008);
          amp.gain.setTargetAtTime(.026 * strength, now + .025, .17);
        } else {
          amp.gain.setTargetAtTime((piano ? .026 : .095) * strength, now, .018);
        }
        currentPressure = pressure;
      }
    },
    release() {
      const now = ctx.currentTime;
      amp.gain.cancelScheduledValues(now);
      amp.gain.setTargetAtTime(MIN_GAIN, now, .012);
      oscillator.stop(now + .09);
    },
  };
}

const performanceDrums = new Set(['kick', 'snare', 'hat', 'clap']);
const melodyOffsets = new Map([
  ['low', [-12]], ['lead', [0]], ['high', [12]], ['octave', [0, 12]],
]);

function performanceTones(role, y, settings) {
  const {root, scale} = settings;
  if (role === 'bass') {
    return {voice: 'acid', midi: [pitchAt(.5 + .5 * clamp(y, 0, 1), root, scale, 'acid')]};
  }
  const voice = settings.voice === 'piano' ? 'piano' : 'acid';
  const register = voice === 'acid' ? 12 : 0;
  if (role === 'chord') {
    const triad = circlePitches({y}, {root, scale, voice}).slice(0, 3);
    return {voice, midi: triad.map(note => note + register)};
  }
  const offsets = melodyOffsets.get(role);
  if (!offsets) return null;
  const lead = pitchAt(y, root, scale, voice) + register;
  return {voice, midi: offsets.map(offset => lead + offset)};
}

export class Transport {
  constructor(read, onStep) {
    this.read = read;
    this.onStep = onStep;
    this.ctx = null;
    this.playing = false;
    this.starting = false;
    this.playVersion = 0;
    this.liveEnabled = true;
    this.liveVoices = new Map();
    this.performanceContacts = new Map();
    this.previous = new Map();
    this.step = 0;
    this.events = [];
  }

  async unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw Error('This browser does not support Web Audio.');
    this.ctx ||= new Audio();
    if (this.ctx.state !== 'running') {
      this.resumePending ??= this.ctx.resume().finally(() => { this.resumePending = null; });
      await this.resumePending;
    }
    if (this.ctx.state !== 'running') throw Error('Audio could not start. Try again.');
    if (!this.output) {
      this.output = createBus(this.ctx, this.read().volume);
      this.liveBus = this.ctx.createGain();
      this.liveBus.gain.value = Number(this.liveEnabled);
      this.liveBus.connect(this.output.input);
      this.liveNoteBus = this.ctx.createGain();
      this.liveNoteBus.connect(this.liveBus);
    }
  }

  updateVolume(volume = this.read().volume ?? .55) {
    this.output?.master.gain.setTargetAtTime(clamp(volume, 0, 1), this.ctx.currentTime, .025);
  }

  setLiveEnabled(enabled) {
    this.liveEnabled = enabled;
    this.liveBus?.gain.setTargetAtTime(Number(enabled), this.ctx.currentTime, .012);
    if (!enabled) {
      this.releaseTouches();
      this.releasePerformance();
    }
  }

  beginTouch(id, point) {
    this.moveTouch(id, point);
  }

  moveTouch(id, point) {
    if (!this.liveEnabled || this.ctx?.state !== 'running' || !this.liveNoteBus) return;
    const settings = this.read();
    const midi = pitchAt(point.y, settings.root, settings.scale, settings.voice);
    let voice = this.liveVoices.get(id);
    if (voice && voice.voice !== settings.voice) {
      this.endTouch(id);
      voice = null;
    }
    if (!voice) {
      if (this.liveVoices.size >= FINGER_COUNT) return;
      voice = heldVoice(this.ctx, this.liveNoteBus, settings.voice, midi);
      this.liveVoices.set(id, voice);
      this.balanceTouches();
    }
    voice.update(midi, clamp(point.pressure ?? .5, .05, 1), settings);
  }

  endTouch(id) {
    const voice = this.liveVoices.get(id);
    if (!voice) return;
    voice.release();
    this.liveVoices.delete(id);
    this.balanceTouches();
  }

  balanceTouches() {
    this.liveNoteBus?.gain.setTargetAtTime(layerLevel(this.liveVoices.size), this.ctx.currentTime, .02);
  }

  releaseTouches() {
    for (const voice of this.liveVoices.values()) voice.release();
    this.liveVoices.clear();
    this.balanceTouches();
  }

  performanceState() {
    const contacts = [...this.performanceContacts].map(([id, contact]) => ({
      id, role: contact.role, midi: [...contact.midi],
    }));
    return {
      contacts,
      activeFingers: contacts.length,
      activeVoices: contacts.reduce((sum, contact) => sum + contact.midi.length, 0),
    };
  }

  performanceOutput() {
    if (!this.performanceBus) {
      const master = this.ctx.createGain();
      const pitched = this.ctx.createGain();
      const percussion = this.ctx.createGain();
      percussion.gain.value = .72;
      pitched.connect(master);
      percussion.connect(master);
      master.connect(this.liveBus);
      this.performanceBus = {master, pitched, percussion};
    }
    return this.performanceBus;
  }

  balancePerformance() {
    if (!this.performanceBus) return;
    const count = [...this.performanceContacts.values()].reduce((sum, contact) => sum + contact.voices.length, 0);
    this.performanceBus.pitched.gain.setTargetAtTime(layerLevel(count), this.ctx.currentTime, .02);
  }

  beginPerformance(id, role, point) {
    if (!this.liveEnabled || this.ctx?.state !== 'running' || !this.liveBus) return false;
    if (this.performanceContacts.has(id) || this.performanceContacts.size >= FINGER_COUNT) return false;
    if (performanceDrums.has(role)) {
      drum(this.ctx, this.performanceOutput().percussion, role, this.ctx.currentTime);
      this.performanceContacts.set(id, {role, midi: [], voices: []});
      return true;
    }
    if (!Number.isFinite(point?.y)) return false;
    const settings = this.read();
    const tones = performanceTones(role, point.y, settings);
    if (!tones) return false;
    const {voice, midi} = tones;
    const out = this.performanceOutput();
    const voices = midi.map(note => heldVoice(this.ctx, out.pitched, voice, note));
    const pressure = clamp(point.pressure ?? .5, .05, 1);
    voices.forEach((source, index) => source.update(midi[index], pressure, settings));
    this.performanceContacts.set(id, {role, voice, midi, voices});
    this.balancePerformance();
    return true;
  }

  movePerformance(id, role, point) {
    const contact = this.performanceContacts.get(id);
    if (!contact || contact.role !== role || !contact.voices.length || !Number.isFinite(point?.y)) return;
    const settings = this.read();
    const {voice, midi} = performanceTones(role, point.y, settings);
    if (voice !== contact.voice) {
      this.endPerformance(id);
      this.beginPerformance(id, role, point);
      return;
    }
    const pressure = clamp(point.pressure ?? .5, .05, 1);
    contact.voices.forEach((source, index) => source.update(midi[index], pressure, settings));
    contact.midi = midi;
  }

  endPerformance(id) {
    const contact = this.performanceContacts.get(id);
    if (!contact) return;
    contact.voices.forEach(voice => voice.release());
    this.performanceContacts.delete(id);
    this.balancePerformance();
  }

  releasePerformance() {
    for (const contact of this.performanceContacts.values()) contact.voices.forEach(voice => voice.release());
    this.performanceContacts.clear();
    if (this.performanceBus) {
      // Fade all performance sound, including percussion tails. A fresh
      // gesture gets a new channel, even if it arrives before this fade ends.
      const {master, pitched, percussion} = this.performanceBus;
      this.performanceBus = null;
      master.gain.setTargetAtTime(0, this.ctx.currentTime, .01);
      setTimeout(() => {
        pitched.disconnect();
        percussion.disconnect();
        master.disconnect();
      }, 100);
    }
  }

  playCircle(circle) {
    if (!this.liveEnabled || this.ctx?.state !== 'running' || !this.liveBus) return;
    synthCircle(this.ctx, this.liveBus, circle, this.ctx.currentTime + .012, this.read(), .85);
  }

  async start() {
    if (this.playing || this.starting) return;
    const version = ++this.playVersion;
    this.starting = true;
    try {
      await this.unlock();
      if (this.playVersion !== version) return;
      this.updateVolume();
      this.bus = this.ctx.createGain();
      this.bus.connect(this.output.input);
      this.playing = true;
      this.step = 0;
      this.previous.clear();
      this.next = this.ctx.currentTime + .06;
      this.events = [];
      this.tick();
      this.timer = setInterval(() => this.tick(), 25);
    } finally {
      if (this.playVersion === version) this.starting = false;
    }
  }

  tick() {
    if (!this.playing) return;
    const settings = this.read();
    this.updateVolume(settings.volume);
    // Resynchronize after a stalled or backgrounded tab.
    if (this.next < this.ctx.currentTime - .15) {
      this.next = this.ctx.currentTime + .03;
      this.previous.clear();
      this.events = [];
    }
    while (this.next < this.ctx.currentTime + .1) {
      this.scheduleStep(settings);
      if (this.step === 0) this.previous.clear();
    }
  }

  scheduleStep(settings) {
    const {step} = this;
    const notes = settings.layers?.[step] ?? (settings.notes?.[step] ? [settings.notes[step]] : []);
    const circles = settings.circles?.[step] ?? [];
    const duration = 60 / clamp(Number(settings.tempo) || 124, 50, 180) / 4;
    const level = layerLevel(notes.length + circles.length);
    const audibleNotes = new Map();
    for (const note of notes) audibleNotes.set(note.midi, note);
    for (const note of notes) {
      const lane = note.lane ?? 0;
      const previous = this.previous.get(lane);
      const glide = previous?.end === step && previous.stroke === note.stroke ? previous.midi : null;
      const pressure = .7 + .3 * (note.pressure ?? .5);
      if (audibleNotes.get(note.midi) === note) {
        synthNote(this.ctx, this.bus, note.midi, this.next, duration * note.length * .86, settings, glide,
          settings.accent && step % 4 === 0, level * pressure);
      }
      this.previous.set(lane, {midi: note.midi, end: step + note.length, stroke: note.stroke});
    }
    for (const circle of circles) synthCircle(this.ctx, this.bus, circle, this.next, settings, level * .76);
    if (settings.drumsOn) {
      for (const [kind, pattern] of Object.entries(settings.drums)) {
        if (pattern[step % 16]) drum(this.ctx, this.bus, kind, this.next);
      }
    }
    this.events.push({step, time: this.next});
    this.next += duration;
    this.step = (step + 1) % 32;
  }

  visualStep() {
    if (!this.playing) return null;
    let latest = null;
    while (this.events.length && this.events[0].time <= this.ctx.currentTime) latest = this.events.shift();
    if (latest) this.onStep(latest.step);
    return latest;
  }

  stop() {
    this.playing = false;
    this.starting = false;
    this.playVersion++;
    clearInterval(this.timer);
    this.events = [];
    if (this.bus) {
      const bus = this.bus;
      const now = this.ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0, now, .01);
      setTimeout(() => bus.disconnect(), 100);
      this.bus = null;
    }
    this.onStep(-1);
  }
}
