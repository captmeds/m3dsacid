# m3dsacid — Gesture-to-sound studio

Draw a melody, close an **O** to create an arpeggio, and loop your score over a beat. The browser synthesizes all sound. The local studio uses static HTML, CSS and JavaScript and can be played without an account. The hosted studio uses Google sign-in.

## Start the studio

With Python 3 installed, run `npm start` or:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [http://localhost:8080](http://localhost:8080) in a modern browser. Don't use `file://`. Camera input needs localhost or HTTPS. Start with low master volume, especially with headphones.

## Make music

1. **Draw a line** with a mouse, pen, or up to ten simultaneous touches on supported touchscreens. Left to right is time; up and down is pitch. Lift between strokes to leave a rest. A tap adds one note. Pressure controls depth where the device reports it.
2. **Draw an O** in one continuous stroke, returning near its starting point before lifting. A successful O turns violet and adds a four-note, scale-aware arpeggio at that place in the loop. Trace clockwise for rising notes or counterclockwise for descending notes. **Try an O** adds a ready-made example that you can undo.
3. **Enable live sound** to hear each finger and each finished O as you draw. **Play loop** plays your two-bar score and drum pattern. These controls are independent.
4. Shape the sound. Change root, scale, snap grid, tempo, or instrument; use **Undo**, **Clear**, or **Load sketch** to edit. Concurrent fingers have independent musical layers; the latest stroke in a layer takes priority at the same step.

The two voices are a resonant, 303-inspired acid bass and a harmonically synthesized soft piano. The drum machine has synthesized kick, snare, hat, and clap; toggle beats by clicking any of their 16 steps. Each drum bar repeats twice across the melody. These are original synthesized voices, not sampled instruments or manufacturer emulations.

### Webcam: pinch to draw or use all ten fingers

1. Choose **Start camera** in **Air drawing**, then allow video permission. No microphone is requested. Keep hands inside the dashed frame in even light, with fingertips visible and the two hands separated.
2. **Pinch · precision:** Open thumb and index to arm either hand. Pinch them together, move your index finger, then open the pinch again to lift. This mode is the easiest way to trace a clean O in the air.
3. **Two-hand drawing:** This is the default camera mode. Starting the camera starts drawing with every visible fingertip. Keep both palms and all fingertips inside the preview. Choose **Pause drawing** (or press **Alt+I**, **Option+I** on Mac) to lift all fingers. Hollow dots show hovering fingertips; filled dots are drawing.
4. Use **Tracking settings** to mirror the image, adjust the working margin, or change pinch sensitivity. **Stop** under Air drawing completely releases the camera. Mouse, touch, pen, and keyboard remain available if the model or camera cannot load.

Direct drawing takes priority over camera drawing. Camera tracking uses CPU inference at up to 20 frames per second; lower-powered devices and occluded fingertips can affect tracking. If a hand disappears or the stream stalls, affected notes release rather than sustaining. Switching tabs stops both the camera and transport. Camera start is always explicit.

### Play with both hands

In **Air drawing**, select **Live instrument**, start the camera, then choose **Start performing**. Face your palms toward the camera. Curl one finger and straighten it to play. Curl it again to release it or prepare the next drum hit. Tuck and spread your thumb to play its sound. Move a held finger up or down to change pitched notes. Colors in the preview match the finger guide.

| Hand | Thumb | Index | Middle | Ring | Pinky |
| --- | --- | --- | --- | --- | --- |
| Left | Bass | Kick | Snare | Hi-hat | Clap |
| Right | Low melody | Lead | High melody | Triad | Octave |

Use **Play loop** for backing while you perform. Your live playing leaves the score and drum pattern intact. **Stop performing** releases the instrument. **Alt+I** (Option+I on Mac) can also start and stop it while the camera is on.

### Keyboard

Tab through controls. On the score, arrow keys move the cursor, Enter places a note, and Backspace undoes. Space toggles playback when not operating a control. Enter or Space toggles a focused drum step. Alt+I toggles all-finger inking when the camera is active in Two-hand drawing mode and focus is outside an editable control.

## Camera privacy

No frames are uploaded, captured to disk, or used for cloud inference. Starting the camera downloads pinned [MediaPipe Tasks Vision 0.10.21 and its WASM runtime](https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/) from jsDelivr and [Hand Landmarker float16 v1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) from Google. These downloads require an internet connection unless cached and reveal ordinary connection metadata to the asset hosts. The video frames and gesture processing stay in the browser. Reloading resets the sketch and drum edits.

## Contribute

See [Contributing](CONTRIBUTING.md) for development and pull requests, and [Security](SECURITY.md) to report a vulnerability.

## Tests

```sh
npm test
# Browser tests use installed Google Chrome and Python Playwright:
python3 -m pip install -r requirements-dev.txt
npm run test:browser
npm run test:webcam
npm run test:model
```

- **Unit tests** cover circle recognition and rejection, musical layers, note pressure, musical direction of arpeggios, and two-hand tracking state.
- **Browser tests** cover mouse strokes, rests, closed O detection, ten simultaneous touch contacts via Chrome's input API, live audio, transport, instrument settings, keyboard navigation, responsive layout (320–1440 px), and offline sound rendering.
- **Webcam tests** use generated landmarks and a synthetic video stream. They cover pinched Os, ten lanes, performance pitch and drum triggering, hand loss, lane continuity, permission handling, and resource cleanup.
- **Model smoke test** loads the real runtime/model and runs inference on a blank frame without requesting a camera.

Browser test screenshots and JSON go to `artifacts/current/` by default, or to `M3DSACID_ARTIFACTS`. Hardware accuracy, physical touchscreens, cross-browser behavior and subjective listening are not established by these tests.

## Licensing

The original m3dsacid project and source code are owned by **[M3DS AI (www.m3dsai.com)](https://www.m3dsai.com/)**. It is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). Keep the [attribution notice](NOTICE) with every redistributed copy or modification. Third-party components keep their own licenses.

A separate commercial license is available for a one-time fee of **USD $19.95**. [Contact M3DS AI](https://m3dsai.com/contact/) for terms. The public studio is available at [acid.m3dsai.com](https://acid.m3dsai.com/).

## Hosted Google registration

The studio can require a Google account on the hosted service. The first successful sign-in registers the session against the Google account ID. Music Acid sends the verified Google email address to the M3DS AI CRM to record the registration. It does not store Google access tokens or subscribe people to marketing.

Create a Google OAuth Web application with the redirect URI `https://acid.m3dsai.com/auth/google/callback`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and a randomly generated `SESSION_SECRET` of at least 32 characters as Cloudflare Worker secrets. The hosted studio enables the sign-in screen when those three secrets, a scoped CRM contacts-write key (`CRM_API_KEY`), and the target CRM workspace ID (`CRM_BUSINESS_ID`) are configured. The hosted Worker requires authentication and returns a service error if required configuration is missing. Local development does not require any secrets.

Build with `npm run build`, then deploy with `wrangler deploy --config deploy/wrangler.jsonc`.

### Hosted sign-in animation

The signed-out Worker inserts the registration section and scoped style from `deploy/registration.js` without loading the studio scripts. Its vinyl record and mirrored equalizer use CSS only. The bars are decorative and do not sample audio. The checkbox in the lower corner pauses both animations, including when activated with Space. A reduced-motion preference shows the static record and hides the control.

Use `npm run check` and `npm test` before a release. To check the sign-in page locally, run Wrangler with `dev --local --config deploy/wrangler.jsonc` and test-only values for the five required settings listed above. Open the root with no session. Check that the record and bars still move after several seconds, pause and resume together, and remain still with reduced motion. Check the Google link target without completing registration. The normal local static server opens the instrument instead.
