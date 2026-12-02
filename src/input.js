/**
 * Keyboard + mouse, game controller and touch input, all feeding the same controls.
 *
 * Mouse look uses pointer lock, with click-and-drag as a fallback. Controllers use the
 * browser's standard layout: left stick moves, right stick looks, A jumps, B or X dives,
 * Y starts the lobby early, Start pauses. On a touchscreen, the left thumb steers an
 * on-screen stick, the right thumb drags to look, and buttons jump and dive.
 *
 * `mode` says which one you used last ('kbm', 'pad' or 'touch'), so the game can show
 * the right hints and controls.
 */
const DEAD = 0.2; // stick dead zone
const STICK_R = 56; // how far (px) the touch stick goes
const PAD_LOOK = 950; // right stick: "pixels" of mouse look per second at full tilt

export class Input {
  constructor(canvas, touchEl = null) {
    this.canvas = canvas;
    this.keys = new Set();
    this.down = new Set(); // pressed this frame
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.wantLock = false;
    this.clicked = false;
    this.onUnlock = null;
    this.onMode = null;
    this.lastUnlock = 0;
    this.dragging = false;
    this.dragX = 0;
    this.dragY = 0;
    // Phones and tablets with no mouse start out in touch mode.
    let coarse = false;
    try {
      coarse = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    } catch {
      /* matchMedia unavailable */
    }
    this.mode = coarse && touchEl ? 'touch' : 'kbm';
    this.padMove = { x: 0, y: 0 };
    this.padPrev = [];
    this.touchMove = { x: 0, y: 0 };

    addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!this.keys.has(e.code)) this.down.add(e.code);
      this.keys.add(e.code);
      this.setMode('kbm');
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    // Whichever pointer you last used decides whether the touch controls show.
    addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' || e.pointerType === 'pen') this.setMode('touch');
        else if (e.pointerType === 'mouse') this.setMode('kbm');
      },
      true,
    );

    canvas.addEventListener('mousedown', (e) => {
      this.clicked = true;
      if (this.locked) {
        if (e.button === 0) this.down.add('Mouse0');
        return;
      }
      if (this.wantLock && this.mode !== 'touch' && canvas.requestPointerLock) {
        try {
          const r = canvas.requestPointerLock();
          if (r && r.catch) r.catch(() => {});
        } catch {
          /* pointer lock unavailable: fall back to drag-look */
        }
      }
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
    });
    addEventListener('mouseup', () => (this.dragging = false));
    addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.lookX += e.movementX;
        this.lookY += e.movementY;
      } else if (this.dragging) {
        this.lookX += (e.clientX - this.dragX) * 1.2;
        this.lookY += (e.clientY - this.dragY) * 1.2;
        this.dragX = e.clientX;
        this.dragY = e.clientY;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // A tap on the 3D view (say, during a round's intro) counts as a click.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') this.clicked = true;
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      // The canvas may live in a shadow root (see viewguard.js), where the document only sees its host.
      const root = canvas.getRootNode();
      this.locked = (root.pointerLockElement || document.pointerLockElement) === canvas;
      if (this.locked) this.dragging = false;
      if (was && !this.locked) {
        this.lastUnlock = performance.now();
        if (this.onUnlock) this.onUnlock();
      }
    });
    if (touchEl) this.setupTouch(touchEl);
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode !== 'touch') this.resetTouch();
    if (this.onMode) this.onMode(mode);
  }

  // ------------------------------------------------------------------ touch

  setupTouch(el) {
    this.touchEl = el;
    const stick = el.querySelector('.t-stick');
    const knob = stick.querySelector('i');
    this.stickEl = stick;
    this.knobEl = knob;
    this.stickId = null;
    this.looks = new Map(); // pointerId -> { x, y, t, moved }
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    // Buttons: a press counts once, like a key going down.
    const press = (sel, code) => {
      const b = el.querySelector(sel);
      if (!b) return;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.setMode('touch');
        this.down.add(code);
        b.classList.add('held');
      });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => b.classList.remove('held'));
    };
    press('.t-jump', 'Space');
    press('.t-dive', 'TouchDive');
    press('.t-start', 'Enter');

    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.t-btn')) return;
      e.preventDefault();
      if (e.pointerType === 'mouse') return; // a mouse: hide these and use the normal controls
      this.setMode('touch');
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* capture unsupported: moves outside still mostly arrive */
      }
      const r = el.getBoundingClientRect();
      if (this.stickId === null && e.clientX - r.left < r.width * 0.45) {
        // Left side: an analog stick appears under your thumb.
        this.stickId = e.pointerId;
        this.stickX = e.clientX;
        this.stickY = e.clientY;
        stick.style.left = `${e.clientX - r.left}px`;
        stick.style.top = `${e.clientY - r.top}px`;
        stick.classList.add('on');
        knob.style.transform = 'translate(-50%, -50%)';
      } else {
        this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) {
        let dx = e.clientX - this.stickX;
        let dy = e.clientY - this.stickY;
        const d = Math.hypot(dx, dy);
        if (d > STICK_R) {
          dx *= STICK_R / d;
          dy *= STICK_R / d;
        }
        this.touchMove.x = dx / STICK_R;
        this.touchMove.y = -dy / STICK_R;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        return;
      }
      const l = this.looks.get(e.pointerId);
      if (!l) return;
      const dx = e.clientX - l.x;
      const dy = e.clientY - l.y;
      this.lookX += dx * 1.5;
      this.lookY += dy * 1.5;
      l.moved += Math.abs(dx) + Math.abs(dy);
      l.x = e.clientX;
      l.y = e.clientY;
    });
    const end = (e) => {
      if (e.pointerId === this.stickId) {
        this.resetTouch();
        return;
      }
      const l = this.looks.get(e.pointerId);
      if (!l) return;
      this.looks.delete(e.pointerId);
      // A quick tap (not a look-drag) works like a click: skip the intro, switch who you watch.
      if (e.type === 'pointerup' && l.moved < 12 && performance.now() - l.t < 300) this.clicked = true;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  resetTouch() {
    this.touchMove.x = this.touchMove.y = 0;
    this.stickId = null;
    if (this.looks) this.looks.clear();
    if (this.stickEl) {
      // Back to its resting spot, so you can see where the stick lives.
      this.stickEl.classList.remove('on');
      this.stickEl.style.left = this.stickEl.style.top = '';
      this.knobEl.style.transform = '';
    }
  }

  // ------------------------------------------------------------------ controller

  /** Reads the controller once per frame. */
  poll(dt) {
    let gp = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (p && p.connected) {
          gp = p;
          break;
        }
      }
    } catch {
      /* gamepads blocked (e.g. by a permissions policy) */
    }
    this.padMove.x = this.padMove.y = 0;
    if (!gp) {
      this.padPrev = [];
      return;
    }
    const ax = (i) => {
      const v = gp.axes[i] || 0;
      return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD);
    };
    const now = gp.buttons.map((b) => !!(b && (b.pressed || b.value > 0.5)));
    const hit = (i) => now[i] && !this.padPrev[i];
    const mx = ax(0);
    const my = ax(1);
    const lx = ax(2);
    const ly = ax(3);
    const active = mx || my || lx || ly || now.some((b, i) => b && !this.padPrev[i]);
    if (active) this.setMode('pad');
    this.padMove.x = mx;
    this.padMove.y = -my;
    this.lookX += lx * PAD_LOOK * dt;
    this.lookY += ly * PAD_LOOK * 0.65 * dt;
    if (hit(0)) {
      this.down.add('Space'); // A: jump (and skip the intro, switch who you watch)
      this.down.add('PadA'); // ...and press Play, Resume or the results screen's main button
      this.clicked = true;
    }
    if (hit(1) || hit(2) || hit(7)) this.down.add('PadDive'); // B, X or right trigger: dive
    if (hit(3)) this.down.add('Enter'); // Y: start the lobby now
    if (hit(9)) this.down.add('KeyP'); // Start: pause
    if (hit(8)) this.down.add('KeyM'); // Back / Select: mute
    this.padTurn = (now[4] ? 1 : 0) - (now[5] ? 1 : 0); // shoulder buttons turn the camera
    this.padPrev = now;
  }

  // ------------------------------------------------------------------ queries

  pressed(code) {
    return this.down.has(code);
  }

  moveVector() {
    const k = this.keys;
    let x = this.padMove.x + this.touchMove.x;
    let y = this.padMove.y + this.touchMove.y;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    return { x, y };
  }

  /** -1..1: Q / E or the controller's shoulder buttons turning the camera. */
  turn() {
    const k = this.keys;
    return (k.has('KeyQ') ? 1 : 0) - (k.has('KeyE') ? 1 : 0) + (this.padTurn || 0);
  }

  jumpPressed() {
    return this.down.has('Space');
  }

  divePressed() {
    const d = this.down;
    return d.has('ShiftLeft') || d.has('ShiftRight') || d.has('Mouse0') || d.has('PadDive') || d.has('TouchDive');
  }

  consumeLook() {
    const r = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return r;
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  endFrame() {
    this.down.clear();
    this.lookX = 0;
    this.lookY = 0;
    this.clicked = false;
  }
}
