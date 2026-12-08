# m3dsacid

An original, local-only draw-to-sound instrument. Draw a phrase, bend the filter, edit a beat. Static HTML, CSS, and JavaScript ES modules; no runtime dependencies, samples, remote fonts, analytics, accounts, paid services, or network APIs.

## Run locally

Requires Python 3 (only for serving files). From this directory:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open **http://localhost:8080** in a modern Chrome, Safari, Edge, or Firefox browser. Alternatively `npm start`. Do not open `index.html` through `file://` because ES modules require HTTP. This is a loopback-only preview, not public hosting. Click Play to unlock browser audio. Start quietly, especially with headphones.

## Play

- **X = time; Y = pitch.** Two bars, 32 sixteenth-note steps. Draw with mouse, pen, or touch. Lift your pointer to create a rest. A short tap adds one note. Notes snap to root, scale, and the selected 1/16, 1/8, or 1/4 grid.
- Strokes layer; the latest stroke wins where notes overlap. Undo removes the latest stroke. Clear removes melody only; Load sketch restores the original example.
- Choose **Acid bass** or **Soft piano** for the melody. Piano is a decaying additive/harmonic synthesis voice, **not a sampled grand piano**. Acid uses sawtooth oscillator, resonant low-pass filter, envelope, optional downbeat accents, and pitch glide between adjacent notes in the same stroke. The synth controls disable in piano mode.
- The **TB-303 is a bass synthesizer; the TR-808 is a drum machine**, not the other way around. These are references to sonic roles only. This instrument uses original synthesis, no logos, sampled recordings, copied assets, or claims of accurate emulation or manufacturer affiliation.
- Four original synthesized drums: pitch-swept sine kick, noise/triangle snare, high-pass noise hat, and multi-envelope noise clap. Edit all 16 steps per track. Drums repeat once per bar while the melody spans two bars. Toggle drums separately or change master volume.
- Tempo is 50–180 BPM. Controls affect future scheduled notes; Web Audio look-ahead is approximately 100 ms. Stop fades the active output immediately; release tails are disconnected. Restart begins at step 1. Playback stops when the tab is hidden, avoiding background bursts.
- Keyboard: Tab reaches controls and drum steps. Enter/Space toggles a focused step. On the canvas, arrows move an orange cursor, Enter places a note, Backspace undoes. Space toggles transport outside form controls. Reduced-motion preference disables decorative control transitions; the musical playhead remains a functional timing indicator.

## Tests and evidence

```sh
npm test
# Python browser test dependency (development only):
python3 -m pip install playwright
# Uses installed Google Chrome, headless. No persistent server is left running:
npm run test:browser
```

The browser suite starts an ephemeral loopback server, exercises real pointer drawing, pen-up rests, keyboard note placement, undo, tempo/root/scale/quantization, both voices, accent/glide/drum controls, individual drum steps, actual AudioContext startup and transport restart. It renders each synth/drum independently through **OfflineAudioContext**, measures finite, nonzero RMS and sub-clipping peak, and verifies a silence control. It checks page overflow at 1440, 1024, 768, 390, and 320 px. Screenshots and machine-readable measurements are in `artifacts/`.

The tests prove signal generation, not subjective fidelity or physical speaker output. Chrome is automated; Safari/Firefox/iOS are not yet manually verified. Browser audio timing may vary under heavy CPU load. Touch uses Pointer Events; an actual touch-device session has not been performed.

## Scope / privacy

Everything is synthesized in your browser. No microphone, camera, uploads, or permission prompts. No persistence: a reload resets the sketch and drum edits. Stage one is direct drawing; no camera tracking, recording, file export, or public deployment is included. Keep the repository private. `package.json` also marks the package private to prevent accidental npm publication. The canonical URL is intentionally the local preview address; change it only if a future deployment is explicitly approved.

## Files

- `music.js`: pure pitch mapping, scale/grid quantization, per-stroke compilation, example pattern.
- `audio.js`: synthesis, noise generation, protected master bus, audio-clock transport.
- `app.js`: canvas rendering and pointer/keyboard controls, sequencer and transport UI.
- `index.html`, `style.css`: self-contained responsive accessible interface.
- `tests/music.test.js`: Node built-in unit tests (no packages).
- `tests/browser.py`: Playwright integration/audio/responsive checks.

No external assets or samples are bundled. This project has no license granting public redistribution; keep it private unless the owner decides otherwise.
