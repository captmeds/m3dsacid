import assert from 'node:assert/strict';
import test from 'node:test';
import {registration, registrationStyle} from '../deploy/registration.js';

test('the signed-out illustration leaves Google and the privacy notice available without scripts', () => {
  assert.match(registration, /href="\/auth\/google"/);
  assert.match(registration, /href="https:\/\/m3dsai\.com\/privacy-policy\/"/);
  assert.match(registration, /does not subscribe you to marketing/);
  assert.match(registration, /camera stays off/);
  assert.doesNotMatch(registration, /<(?:audio|video|script|iframe)\b|\bsrc=/i);
  assert.doesNotMatch(registrationStyle, /@import|url\(/);
});

test('one keyboard control pauses the vinyl and both banks of equalizer bars', () => {
  assert.match(registration, /id="pause-vinyl" type="checkbox" aria-label="Pause animation"/);
  assert.equal(registration.match(/class="vinyl"/g)?.length, 1);
  assert.equal(registration.match(/class="equalizer-bar"/g)?.length, 52);
  assert.match(registrationStyle, /prefers-reduced-motion: no-preference/);
  assert.match(registrationStyle, /#pause-vinyl:checked ~ svg :is\(\.vinyl, \.equalizer-bar\) \{ animation-play-state: paused;/);
});
