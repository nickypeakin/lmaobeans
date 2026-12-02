/** Keyboard + mouse (pointer lock), touch (virtual stick & buttons) and gamepad input. */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.down = new Set(); // pressed this frame
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.wantLock = false;
    this.clicked = false;
    this.onUnlock = null;
    this.lastUnlock = 0;
    this.isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.stick = { id: null, x: 0, y: 0, cx: 0, cy: 0 };
    this.lookTouch = { id: null, x: 0, y: 0 };
    this.pad = { x: 0, y: 0, jumpPrev: false, divePrev: false, startPrev: false };
    this.dragging = false;
    this.dragX = 0;
    this.dragY = 0;

    addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!this.keys.has(e.code)) this.down.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      this.clicked = true;
      if (this.isTouch) return;
      if (this.locked) {
        if (e.button === 0) this.down.add('Mouse0');
        return;
      }
      if (this.wantLock && canvas.requestPointerLock) {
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
      } else if (this.dragging && !this.isTouch) {
        this.lookX += (e.clientX - this.dragX) * 1.2;
        this.lookY += (e.clientY - this.dragY) * 1.2;
        this.dragX = e.clientX;
        this.dragY = e.clientY;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.dragging = false;
      if (was && !this.locked) {
        this.lastUnlock = performance.now();
        if (this.onUnlock) this.onUnlock();
      }
    });
    this.setupTouch();
  }

  setupTouch() {
    if (!this.isTouch) return;
    const stick = document.getElementById('stick');
    const knob = document.getElementById('knob');
    if (!stick || !knob) return;
    const R = 50;
    const update = (t) => {
      let dx = t.clientX - this.stick.cx;
      let dy = t.clientY - this.stick.cy;
      const l = Math.hypot(dx, dy);
      if (l > R) {
        dx *= R / l;
        dy *= R / l;
      }
      this.stick.x = dx / R;
      this.stick.y = -dy / R;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    stick.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        this.stick.id = t.identifier;
        const r = stick.getBoundingClientRect();
        this.stick.cx = r.left + r.width / 2;
        this.stick.cy = r.top + r.height / 2;
        update(t);
      },
      { passive: false },
    );
    stick.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) if (t.identifier === this.stick.id) update(t);
      },
      { passive: false },
    );
    const endStick = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          this.stick.id = null;
          this.stick.x = 0;
          this.stick.y = 0;
          knob.style.transform = 'translate(-50%, -50%)';
        }
      }
    };
    stick.addEventListener('touchend', endStick);
    stick.addEventListener('touchcancel', endStick);

    const button = (id, key) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          this.down.add(key);
          b.classList.add('on');
        },
        { passive: false },
      );
      const off = (e) => {
        e.preventDefault();
        b.classList.remove('on');
      };
      b.addEventListener('touchend', off, { passive: false });
      b.addEventListener('touchcancel', off, { passive: false });
    };
    button('t-jump', 'TouchJump');
    button('t-dive', 'TouchDive');

    const c = this.canvas;
    c.addEventListener(
      'touchstart',
      (e) => {
        this.clicked = true;
        for (const t of e.changedTouches) {
          if (this.lookTouch.id === null) {
            this.lookTouch.id = t.identifier;
            this.lookTouch.x = t.clientX;
            this.lookTouch.y = t.clientY;
          }
        }
      },
      { passive: true },
    );
    c.addEventListener(
      'touchmove',
      (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouch.id) {
            this.lookX += (t.clientX - this.lookTouch.x) * 2.2;
            this.lookY += (t.clientY - this.lookTouch.y) * 2.2;
            this.lookTouch.x = t.clientX;
            this.lookTouch.y = t.clientY;
          }
        }
      },
      { passive: true },
    );
    const endLook = (e) => {
      for (const t of e.changedTouches) if (t.identifier === this.lookTouch.id) this.lookTouch.id = null;
    };
    c.addEventListener('touchend', endLook);
    c.addEventListener('touchcancel', endLook);
  }

  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) gp = gp || p;
    const pad = this.pad;
    if (!gp) {
      pad.x = pad.y = 0;
      return;
    }
    const dead = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    pad.x = dead(gp.axes[0] || 0);
    pad.y = -dead(gp.axes[1] || 0);
    this.lookX += dead(gp.axes[2] || 0) * 14;
    this.lookY += dead(gp.axes[3] || 0) * 10;
    const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const j = b(0);
    const d = b(1) || b(2) || b(7);
    const s = b(9);
    if (j && !pad.jumpPrev) this.down.add('PadJump');
    if (d && !pad.divePrev) this.down.add('PadDive');
    if (s && !pad.startPrev) this.down.add('PadStart');
    pad.jumpPrev = j;
    pad.divePrev = d;
    pad.startPrev = s;
  }

  pressed(code) {
    return this.down.has(code);
  }

  moveVector() {
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    x += this.stick.x + this.pad.x;
    y += this.stick.y + this.pad.y;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    return { x, y };
  }

  jumpPressed() {
    return this.down.has('Space') || this.down.has('TouchJump') || this.down.has('PadJump');
  }

  divePressed() {
    const d = this.down;
    return d.has('ShiftLeft') || d.has('ShiftRight') || d.has('Mouse0') || d.has('TouchDive') || d.has('PadDive');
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
