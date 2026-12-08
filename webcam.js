import {INK_COLORS} from './drawing.js';
import {FINGERTIPS, TwoHandInput} from './hand-input.js';
import {PERFORMANCE_ROLES} from './performance.js';

const $ = id => document.getElementById(id);
const OFF_MESSAGE = 'Camera off. Mouse, touch, and keyboard still work.';
const MODE_HELP = {
  pinch: 'Pinch thumb and index on either hand to draw. Release the pinch to lift.',
  all: 'Move both hands inside the frame to draw. Pause drawing or use Alt+I (Option+I on Mac) to lift all fingers.',
  performance: 'Curl and extend a finger to play its sound. Curl it again to release. Toggle performance with Alt+I (Option+I on Mac).',
};

export function setupWebcam({onGesture, canDraw, onPerformanceStart, onPerformanceStop}) {
  const input = new TwoHandInput();
  const video = $('camera-video'), overlay = $('camera-overlay'), ctx = overlay.getContext('2d');
  const startButton = $('camera-start'), stopButton = $('camera-stop'), inkButton = $('camera-ink');
  const mode = $('camera-mode'), preview = $('camera-preview'), statusText = $('camera-status');
  const modeHelp = $('camera-mode-help'), performancePanel = $('camera-performance');
  const roleItems = PERFORMANCE_ROLES.map((role, index) => {
    const item = document.createElement('li');
    const dot = document.createElement('span');
    const finger = document.createElement('span');
    const displayLabel = role.label.replace(/ melody$/, '');
    const abbreviated = displayLabel !== role.label;
    const sound = document.createElement(abbreviated ? 'abbr' : 'span');
    item.className = 'performance-role';
    item.dataset.role = role.id;
    item.style.setProperty('--finger-color', INK_COLORS[index]);
    dot.className = 'performance-dot';
    dot.setAttribute('aria-hidden', 'true');
    finger.className = 'performance-finger';
    const name = FINGERTIPS[index % FINGERTIPS.length][0];
    finger.textContent = name[0].toUpperCase() + name.slice(1);
    sound.className = 'performance-sound';
    sound.textContent = displayLabel;
    if (abbreviated) sound.title = role.label;
    item.append(dot, finger, sound);
    $(index < FINGERTIPS.length ? 'performance-left' : 'performance-right').append(item);
    return item;
  });
  let generation = 0, stream = null, tracker = null, raf = 0, lastTime = -1, lastFrame = 0;
  let busy = false, running = false, waitingForFrames = false;
  let inkRequest = 0, activeMode = null, armingPerformance = false, performanceError = '';

  function status(text) {
    if (statusText.textContent !== text) statusText.textContent = text;
  }

  function updateInkButton() {
    const performanceMode = mode.value === 'performance';
    const hasToggle = mode.value === 'all' || performanceMode;
    modeHelp.textContent = MODE_HELP[mode.value];
    performancePanel.hidden = !performanceMode;
    inkButton.hidden = !hasToggle;
    inkButton.disabled = !running || !hasToggle;
    inkButton.setAttribute('aria-pressed', String(activeMode !== null));
    if (performanceMode) {
      inkButton.textContent = armingPerformance ? 'Cancel performance' : (activeMode ? 'Stop performing' : 'Start performing');
    } else {
      inkButton.textContent = activeMode ? 'Pause drawing' : 'Resume drawing';
    }
  }

  function paintPerformance(hands) {
    const states = roleItems.map(() => 'idle');
    for (const {offset, active, ready} of hands) {
      active.forEach((playing, i) => {
        states[offset + i] = playing ? 'playing' : (ready[i] ? 'ready' : 'idle');
      });
    }
    roleItems.forEach((item, index) => {
      if (item.dataset.state !== states[index]) item.dataset.state = states[index];
    });
  }

  function endInking(resetTracking) {
    inkRequest++;
    armingPerformance = false;
    performanceError = '';
    const wasPerforming = activeMode === 'performance';
    activeMode = null;
    const events = resetTracking ? input.reset() : input.lift();
    events.forEach(onGesture);
    if (wasPerforming) onPerformanceStop?.();
    paintPerformance([]);
    updateInkButton();
  }

  function reset() {
    endInking(true);
  }

  async function toggleInk() {
    if (!running || mode.value === 'pinch') return;
    if (activeMode || armingPerformance) {
      endInking(false);
      return;
    }
    if (!canDraw()) return;
    if (mode.value === 'all') {
      activeMode = 'all';
      updateInkButton();
      return;
    }

    const request = ++inkRequest;
    const isCurrent = () => request === inkRequest && running && !document.hidden && mode.value === 'performance' && canDraw();
    armingPerformance = true;
    performanceError = '';
    updateInkButton();
    try {
      await onPerformanceStart?.(isCurrent);
      if (isCurrent()) activeMode = 'performance';
    } catch (error) {
      if (isCurrent()) performanceError = error?.message || 'Could not start audio. Try Start performing again.';
    } finally {
      if (request === inkRequest) {
        armingPerformance = false;
        updateInkButton();
      }
    }
  }

  function stop(message = OFF_MESSAGE) {
    generation++;
    busy = false;
    running = false;
    cancelAnimationFrame(raf);
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
    }
    video.pause();
    video.srcObject = null;
    const activeTracker = tracker;
    tracker = null;
    try {
      activeTracker?.close();
    } catch (error) {
      console.warn('The hand tracker could not close cleanly.', error);
    }
    reset();
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    preview.hidden = true;
    startButton.disabled = false;
    stopButton.disabled = true;
    status(message);
  }

  // Browser permission dialogs and pending model loads can return after a stop.
  // The generation token disposes their results without attaching them.
  async function wait(promise, milliseconds = 30000) {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Startup timed out. Check camera permission and your connection, then retry.')), milliseconds);
      })]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function start() {
    if (busy || running) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      status('Camera unavailable. Use HTTPS or localhost, or continue drawing manually.');
      return;
    }
    const token = ++generation;
    busy = true;
    startButton.disabled = true;
    stopButton.disabled = false;
    status('Loading the hand model from jsDelivr and Google. Camera frames stay in this browser.');
    try {
      const loading = import('./hand-tracker.js').then(module => module.createHandTracker()).then(result => {
        if (token === generation) return result;
        result.close();
        return null;
      });
      const model = await wait(loading);
      if (token !== generation) return;
      tracker = model;
      status('Allow camera permission in your browser. The microphone stays off.');
      const acquiring = navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}, frameRate: {ideal: 24, max: 30}},
      }).then(result => {
        if (token === generation) return result;
        result.getTracks().forEach(track => track.stop());
        return null;
      });
      const acquired = await wait(acquiring);
      if (token !== generation) return;
      stream = acquired;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (token === generation) stop('Camera disconnected. Restart the camera or continue drawing manually.');
        }, {once: true});
        track.addEventListener('mute', () => {
          if (token === generation) stop('Camera interrupted. Restart the camera when available.');
        }, {once: true});
      }
      video.srcObject = stream;
      await wait(video.play(), 15000);
      if (token !== generation) return;
      overlay.width = video.videoWidth || 640;
      overlay.height = video.videoHeight || 480;
      preview.style.aspectRatio = `${overlay.width} / ${overlay.height}`;
      preview.hidden = false;
      busy = false;
      running = true;
      lastTime = -1;
      lastFrame = performance.now();
      waitingForFrames = false;
      reset();
      if (mode.value === 'all') {
        activeMode = 'all';
        updateInkButton();
      }
      status('Camera on · Hold your hands in the preview.');
      raf = requestAnimationFrame(frame);
    } catch (error) {
      if (token !== generation) return;
      const messages = {
        NotAllowedError: 'Camera permission denied. Allow camera access in browser settings or draw manually.',
        NotFoundError: 'No camera found. Mouse, touch, and keyboard still work.',
        NotReadableError: 'Camera busy or unavailable. Close other camera apps and retry.',
      };
      stop(messages[error.name] ?? `Camera failure: ${error.message}. Mouse, touch, and keyboard still work.`);
    }
  }

  function drawOverlay(hands, {mirror, margin, mode: cameraMode}) {
    const width = overlay.width, height = overlay.height;
    const scale = Math.max(.55, width / 640);
    video.style.transform = mirror ? 'scaleX(-1)' : 'none';
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(230, 245, 255, .55)';
    ctx.lineWidth = 1.5 * scale;
    ctx.setLineDash([7 * scale, 6 * scale]);
    ctx.strokeRect(margin * width, margin * height, (1 - 2 * margin) * width, (1 - 2 * margin) * height);
    ctx.setLineDash([]);
    for (const {landmarks, offset, active, ready} of hands) {
      const locate = index => {
        const tip = landmarks[index];
        return Number.isFinite(tip?.x) && Number.isFinite(tip?.y)
          ? {x: (mirror ? 1 - tip.x : tip.x) * width, y: tip.y * height}
          : null;
      };
      const thumb = locate(4), index = locate(8);
      if (cameraMode === 'pinch' && thumb && index) {
        ctx.strokeStyle = active[1] ? INK_COLORS[offset + 1] : 'rgba(230, 245, 255, .5)';
        ctx.lineWidth = 1.5 * scale;
        ctx.beginPath();
        ctx.moveTo(thumb.x, thumb.y);
        ctx.lineTo(index.x, index.y);
        ctx.stroke();
      }
      FINGERTIPS.forEach(([, landmark], finger) => {
        const tip = locate(landmark);
        if (!tip) return;
        ctx.strokeStyle = INK_COLORS[offset + finger];
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = (active[finger] ? 2.5 : 1.5) * scale;
        const idle = cameraMode === 'performance' && !ready[finger];
        ctx.globalAlpha = active[finger] ? 1 : (idle ? .38 : .76);
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, (active[finger] ? 9 : 5.5) * scale, 0, Math.PI * 2);
        if (active[finger]) ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
    }
  }

  function frame(now) {
    if (!running) return;
    try {
      const frameInterval = mode.value === 'performance' ? 30 : 50;
      if (video.readyState >= 2 && video.currentTime !== lastTime && now - lastFrame >= frameInterval) {
        lastTime = video.currentTime;
        lastFrame = now;
        waitingForFrames = false;
        const allowed = canDraw();
        const options = {
          mirror: $('camera-mirror').checked,
          margin: Number($('camera-margin').value),
          threshold: Number($('camera-pinch').value),
          aspect: overlay.width / overlay.height,
          mode: mode.value,
          inking: activeMode === mode.value,
        };
        const result = tracker.detectForVideo(video, now);
        if (!allowed) reset();
        const {gestures, hands} = input.next(result, allowed ? options : {...options, inking: false});
        if (allowed) gestures.forEach(onGesture);
        else input.reset();
        drawOverlay(hands, options);
        if (options.mode === 'performance') paintPerformance(allowed ? hands : []);
        if (!allowed) status('Camera on · Manual drawing has priority.');
        else if (mode.value === 'performance' && performanceError) status(`Camera on · ${performanceError}`);
        else if (armingPerformance) status('Camera on · Starting performance audio…');
        else if (!hands.length) status('Camera on · No hands detected. Hold your hands in the frame.');
        else if (mode.value === 'performance') {
          status(activeMode ? 'Camera on · Performing. Curl and extend a finger to play.' : 'Camera on · Choose Start performing to play drums and synths.');
        } else if (mode.value === 'all') {
          const tracked = hands.length === 2 ? 'Both hands tracked.' : 'One hand tracked. Bring your other hand into the frame.';
          status(activeMode ? `Camera on · Drawing. ${tracked}` : `Camera on · Drawing paused. ${tracked}`);
        } else if (hands.some(hand => hand.active[1])) status('Camera on · Drawing. Open the pinch to lift.');
        else if (hands.some(hand => hand.armed)) status('Camera on · Pinch thumb and index together to draw.');
        else status('Camera on · Open thumb and index to arm the pinch.');
      } else if (!waitingForFrames && now - lastFrame > 700) {
        waitingForFrames = true;
        reset();
        ctx.clearRect(0, 0, overlay.width, overlay.height);
        status('Camera on · Waiting for video. Restart the camera if the preview stays frozen.');
      }
      raf = requestAnimationFrame(frame);
    } catch (error) {
      stop(`Camera failure: ${error.message}. Mouse, touch, and keyboard still work.`);
    }
  }

  startButton.addEventListener('click', start);
  stopButton.addEventListener('click', () => stop());
  inkButton.addEventListener('click', toggleInk);
  inkButton.setAttribute('aria-keyshortcuts', 'Alt+I');
  mode.addEventListener('change', () => {
    reset();
    if (running && mode.value === 'all' && canDraw()) {
      activeMode = 'all';
      updateInkButton();
    }
  });
  for (const id of ['camera-mirror', 'camera-margin', 'camera-pinch']) {
    $(id).addEventListener('change', () => {
      const wasDrawing = activeMode === 'all';
      reset();
      if (wasDrawing) {
        activeMode = 'all';
        updateInkButton();
      }
    });
  }
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.code !== 'KeyI' || !event.altKey) return;
    if (event.ctrlKey || event.metaKey || event.target.closest?.('input, select, textarea, [contenteditable]')) return;
    if (running && mode.value !== 'pinch') {
      event.preventDefault();
      toggleInk();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (running || busy)) stop('Camera off while the tab is hidden. Press Start camera to resume.');
  });
  window.addEventListener('pagehide', () => { if (running || busy) stop(); });
  updateInkButton();
  return {reset, stop};
}
