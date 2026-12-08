import {clamp} from './music.js';

export const FINGERTIPS = [['thumb', 4], ['index', 8], ['middle', 12], ['ring', 16], ['pinky', 20]];

const validPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y);
const distance = (a, b, aspect = 1) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

function mapPoint(tip, {mirror = true, margin = .1}) {
  const span = 1 - 2 * margin;
  return {
    x: clamp(((mirror ? 1 - tip.x : tip.x) - margin) / span, 0, .9999),
    y: clamp((tip.y - margin) / span, 0, 1),
    pressure: .6,
  };
}

function smooth(previous, point) {
  if (!previous) return point;
  const weight = .42 + Math.min(.4, distance(previous, point) * 4);
  return {
    ...point,
    x: previous.x + (point.x - previous.x) * weight,
    y: previous.y + (point.y - previous.y) * weight,
  };
}

// Each hand has an independent open-to-arm pinch detector.
export class HandInput {
  constructor() { this.reset(); }

  reset() {
    this.down = false;
    this.armed = false;
    this.pending = 0;
    this.point = null;
  }

  next(hand, options = {}) {
    const {threshold = .25, aspect = 4 / 3} = options;
    const wasDown = this.down;
    const valid = hand && [0, 4, 8, 9].every(index => validPoint(hand[index]));
    const scale = valid ? distance(hand[0], hand[9], aspect) : 0;
    if (scale < .025) {
      this.reset();
      return {phase: wasDown ? 'end' : 'hover', down: false, point: null, cancelled: true};
    }

    const ratio = distance(hand[4], hand[8], aspect) / scale;
    if (ratio > threshold * 1.5) {
      this.armed = true;
      this.down = false;
      this.pending = 0;
    } else if (!this.down) {
      this.pending = this.armed && ratio < threshold ? this.pending + 1 : 0;
      if (this.pending >= 2) this.down = true;
    }

    const point = mapPoint(hand[8], options);
    this.point = this.down && wasDown ? smooth(this.point, point) : point;
    return {
      phase: this.down ? (wasDown ? 'move' : 'start') : (wasDown ? 'end' : 'hover'),
      down: this.down,
      point: this.point,
      armed: this.armed,
      cancelled: false,
    };
  }
}

function detections(result) {
  const handedness = result?.handedness ?? result?.handednesses;
  return (result?.landmarks ?? []).slice(0, 2).flatMap((landmarks, index) => {
    const wrist = landmarks?.[0];
    const middle = landmarks?.[9];
    if (!validPoint(wrist) || !validPoint(middle) || distance(wrist, middle) < .018) return [];
    const category = handedness?.[index]?.[0];
    return [{
      landmarks,
      side: (category?.categoryName || category?.displayName || '').toLowerCase(),
      palm: {x: (wrist.x + middle.x) / 2, y: (wrist.y + middle.y) / 2},
    }];
  });
}

function matchHands(hands, slots) {
  if (hands.length === 0) return [];

  // Compare both one-to-one assignments. Previous palm positions keep fingers
  // connected while detection order changes or a handedness label briefly flips.
  const cost = (hand, slot) => {
    if (!hand) return 0;
    const continuity = slot.palm ? distance(hand.palm, slot.palm) : .13;
    const mismatch = hand.side && hand.side !== slot.side ? (slot.palm ? .18 : .5) : 0;
    return continuity + mismatch;
  };
  const original = cost(hands[0], slots[0]) + cost(hands[1], slots[1]);
  const reverse = cost(hands[0], slots[1]) + cost(hands[1], slots[0]);
  return reverse < original ? [hands[1], hands[0]] : hands;
}

const terminate = (event, cancelled) => ({
  ...event,
  phase: event.down ? 'end' : 'hover',
  down: false,
  point: cancelled ? null : event.point,
  cancelled,
});

export class TwoHandInput {
  slots = ['left', 'right'].map((side, index) => ({
    side,
    offset: index * FINGERTIPS.length,
    palm: null,
    pinch: new HandInput(),
    fingers: new Map(),
  }));

  reset() {
    return this.slots.flatMap(slot => {
      const events = [...slot.fingers.values()].map(event => terminate(event, true));
      slot.fingers.clear();
      slot.pinch.reset();
      slot.palm = null;
      return events;
    });
  }

  lift() {
    return this.slots.flatMap(slot => [...slot.fingers.entries()].flatMap(([finger, event]) => {
      if (!event.down) return [];
      const end = terminate(event, false);
      slot.fingers.set(finger, end);
      return [end];
    }));
  }

  next(result, options = {}) {
    const matches = matchHands(detections(result), this.slots);
    const gestures = [];
    const hands = [];
    this.slots.forEach((slot, slotIndex) => {
      const hand = matches[slotIndex];
      const oldFingers = slot.fingers;
      const fingers = new Map();
      slot.fingers = fingers;
      slot.palm = hand?.palm ?? null;

      if (!hand || options.mode !== 'all') {
        const index = slot.pinch.next(hand?.landmarks, options);
        if (index.point) fingers.set('index', this.event(slot, 1, index));
      } else {
        FINGERTIPS.forEach(([name, index], i) => {
          const tip = hand.landmarks[index];
          if (!validPoint(tip)) return;
          const previous = oldFingers.get(name);
          const down = Boolean(options.inking);
          const point = mapPoint(tip, options);
          const phase = down ? (previous?.down ? 'move' : 'start') : (previous?.down ? 'end' : 'hover');
          fingers.set(name, this.event(slot, i, {
            phase,
            down,
            point: down && previous?.down ? smooth(previous.point, point) : point,
            cancelled: false,
          }));
        });
      }

      for (const [name, previous] of oldFingers) {
        if (!fingers.has(name)) gestures.push(terminate(previous, true));
      }
      gestures.push(...fingers.values());
      if (hand) {
        hands.push({
          landmarks: hand.landmarks,
          offset: slot.offset,
          active: FINGERTIPS.map(([name]) => Boolean(fingers.get(name)?.down)),
          armed: slot.pinch.armed,
        });
      }
    });
    return {gestures, hands};
  }

  event(slot, fingerIndex, event) {
    return {
      ...event,
      id: `camera-${slot.side}-${FINGERTIPS[fingerIndex][0]}`,
      colorIndex: slot.offset + fingerIndex,
    };
  }
}
