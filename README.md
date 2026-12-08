# m3dsacid

An original browser draw-to-sound instrument. Draw a phrase, bend the filter, edit a beat — now with **optional webcam hand drawing**. Static HTML, CSS and JavaScript ES modules, no framework, accounts, analytics, paid services, samples or remote fonts. Audio and hand inference run locally. The optional camera mode downloads pinned MediaPipe assets, as disclosed below.

## Run locally

Requires Python 3 (only for serving files). From this directory:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open **http://localhost:8080** in a modern browser. Alternatively `npm start`. Do not use `file://`: ES modules require HTTP. This is a loopback-only preview, not public hosting. Camera requires a secure context (localhost/127.0.0.1 or HTTPS). Click Play to unlock browser audio. Start quietly, especially with headphones.

## Play

- **X = time; Y = pitch.** Two bars, 32 sixteenth-note steps. Draw with mouse, pen, or touch. Lift your pointer to create a rest. A short tap adds one note. Notes snap to root, scale, and the selected 1/16, 1/8, or 1/4 grid.
- Strokes layer; the latest stroke wins where notes overlap. Undo removes the latest stroke. Clear removes melody only; Load sketch restores the original example.
- Choose **Acid bass** or **Soft piano** for the melody. Piano is a decaying additive/harmonic synthesis voice, **not a sampled grand piano**. Acid uses sawtooth oscillator, resonant low-pass filter, envelope, optional downbeat accents, and pitch glide between adjacent notes in the same stroke. The synth controls disable in piano mode.
- The **TB-303 is a bass synthesizer; the TR-808 is a drum machine**, not the other way around. These are references to sonic roles only. This instrument uses original synthesis, no logos, sampled recordings, copied assets, or claims of accurate emulation or manufacturer affiliation.
- Four original synthesized drums: pitch-swept sine kick, noise/triangle snare, high-pass noise hat, and multi-envelope noise clap. Edit all 16 steps per track. Drums repeat once per bar while the melody spans two bars. Toggle drums separately or change master volume.
- Tempo is 50–180 BPM. Controls affect future scheduled notes; Web Audio look-ahead is approximately 100 ms. Stop fades the active output immediately; release tails are disconnected. Restart begins at step 1. Playback stops when the tab is hidden, avoiding background bursts.
- Keyboard: Tab reaches controls and drum steps. Enter/Space toggles a focused step. On the canvas, arrows move an orange cursor, Enter places a note, Backspace undoes. Space toggles transport outside form controls. Reduced-motion preference disables decorative control transitions; the musical playhead remains a functional timing indicator.

## Webcam hand drawing

1. Optionally Clear notes for a blank score. Under the score, choose **Start camera**. This is the only way to start; there is no automatic permission prompt or background camera.
2. Wait for the model/runtime download, then explicitly allow the browser's camera permission. No microphone permission is requested. Use Stop camera to cancel a pending start.
3. Show **one hand** in good light. Open your thumb and index finger first to arm the pen. **Pinch thumb and index together** for two consecutive tracked frames to start a stroke, then move your index fingertip. Left → right is time, up is higher pitch. This writes into the same stroke/quantization model as pointer drawing.
4. **Release the pinch to lift the pen.** Move to a new location, then pinch again. Unpinched travel is never connected to the next stroke, preserving rests. Tracking loss immediately lifts/disarms the pen; open your hand before pinching again. Orange cursor = pen up, green = drawing, both on the preview and score.
5. Default preview/coordinates are mirrored. **Mirror camera** can be disabled. The dashed working area maps onto the entire score; choose Full frame / 10% / 20% inset to adjust reach. Pinch tolerance adjusts for different hands/camera distances; distances are palm-relative and aspect-corrected, with separate pinch/release thresholds to reduce jitter. In-stroke coordinates are exponentially smoothed. Calibration changes end the current stroke and require re-arming.
6. Click **Play loop** to hear your pattern. Camera drawing does not automatically start audio. Undo, Clear, Load sketch, synths and drums work as before. Mouse/touch drawing takes priority while pressed; editing/keyboard input ends the active hand stroke.
7. **Stop camera** stops all tracks, detaches the video, clears the overlay, closes the tracker and cancels its inference loop. Hidden tab, page exit, camera disconnect/interruption and inference error also stop it. Returning requires another explicit Start. Audio Stop and Camera Stop are separate controls.

If permission is denied, hardware unavailable/busy, downloads blocked, startup times out or tracking fails, the status explains the issue; **mouse, touch, pen and keyboard remain usable**. The browser may retain a pending permission dialog after Stop: dismiss it; any late stream is immediately stopped. In-flight network/model initialization cannot be forcibly aborted by the MediaPipe API; cancelled late model results are closed and never used. Runtime module/browser HTTP caches may remain, but no camera frames or drawing data are persisted.

### Downloads, costs and privacy

No paid services, cloud inference, frame uploads, recording or microphone capture. No third-party requests occur merely from opening the app. After Start camera, the browser downloads:

- MediaPipe Tasks Vision **0.10.21** ESM: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs`
- Its version-matched WASM loader/binary from `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm/` (the resolver selects SIMD or non-SIMD files for the browser).
- Google's Hand Landmarker float16 **version 1** model: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`

These are remote runtime dependencies, not bundled assets; the first load needs internet, and offline use depends on browser caching. Requests disclose ordinary connection metadata (e.g. IP/user agent) to the asset providers. **Camera frames stay in browser memory and are only passed to local WASM inference.** The code has no frame-upload endpoint or telemetry. Runtime uses CPU inference, one hand, at most 20 inference calls/sec with no duplicate video-frame processing. It runs synchronously on the main thread, so slower devices may affect animation/audio UI responsiveness. There is no claim of medical/accessibility-grade tracking or hardware-specific performance. Do not expose the private app publicly without approval.

## Tests and evidence

```sh
npm test
# Python browser test dependency (development only):
python3 -m pip install playwright
# Uses installed Google Chrome, headless; ephemeral loopback servers are torn down:
npm run test:browser
npm run test:webcam
# Optional network-dependent REAL runtime/model load + blank-canvas inference, NO camera:
npm run test:model
```

- Node unit tests cover the original music model plus gesture arming, pinch confirmation, release/loss, invalid landmarks, mirrored/calibrated/clamped/smoothed coordinates and rests between camera strokes.
- Original browser suite remains: real pointer strokes/rests, keyboard placement/undo, tempo/root/scale/quantization, both voices, accent/glide/drums, actual AudioContext startup/restart, independent OfflineAudioContext synth/drum finite/nonzero/sub-clipping signals, silence control, and page overflow at 1440/1024/768/390/320 px.
- **`test:webcam` is explicitly a simulation:** mocked getUserMedia supplies a generated canvas stream; mocked tracker supplies landmark fixtures. It checks opt-in, pinch strokes/rests, resource cleanup, permission denial, model/inference failure, cancellation during model load/permission, disconnect, hidden-tab/page-exit lifecycle and manual fallback. It checks active preview layout at 390/320 px. It never accesses physical camera hardware. Screenshots labeled `*-simulation.png` display a synthetic camera, not a person or actual hand-tracking evidence.
- **`test:model` uses the real pinned remote runtime, WASM and model**, runs inference on a blank canvas, expects no hands and closes the model. `artifacts/model-load-results.json` records URLs/statuses. This verifies asset compatibility and inference initialization, **not real hand recognition**.
- Screenshots and machine-readable results live in `artifacts/`; `camera-panel-simulation.png` and `camera-panel-mobile-simulation.png` focus on the webcam UI.

**No physical webcam/real-hand session was performed.** Chrome was automated; Safari, Firefox, iOS and actual touch devices are not manually verified. Browser tests prove signal generation, not subjective fidelity or physical speaker output. Hand tracking depends on lighting, framing, occlusion and performance; keep manual input available. Nothing is saved: reload resets sketches and edits.

## Files

- `music.js`: pure pitch mapping, scale/grid quantization, per-stroke compilation, example pattern.
- `audio.js`: synthesis, noise generation, protected master bus, audio-clock transport (unchanged by webcam feature).
- `app.js`: score rendering, pointer/keyboard/camera stroke integration, sequencer and transport UI.
- `hand-input.js`: pure gesture/coordinate state with no camera access.
- `hand-tracker.js`: opt-in pinned MediaPipe loader/configuration.
- `webcam.js`: permission, preview/overlay, inference loop, lifecycle and cleanup.
- `index.html`, `style.css`: responsive accessible interface.
- `tests/music.test.js`, `tests/hand-input.test.js`: Node built-in tests (no packages).
- `tests/browser.py`, `tests/webcam.py`, `tests/model_load.py`: Playwright acceptance checks described above.

No external assets or samples are bundled. This project has no license granting public redistribution; keep it private unless the owner decides otherwise. `package.json` marks it private to prevent accidental npm publication. The canonical URL intentionally remains local; no public deployment is included.
