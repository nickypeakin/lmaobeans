/** Keyboard + mouse input. Mouse look uses pointer lock, with click-and-drag as a fallback. */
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
      } else if (this.dragging) {
        this.lookX += (e.clientX - this.dragX) * 1.2;
        this.lookY += (e.clientY - this.dragY) * 1.2;
        this.dragX = e.clientX;
        this.dragY = e.clientY;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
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
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    return { x, y };
  }

  jumpPressed() {
    return this.down.has('Space');
  }

  divePressed() {
    const d = this.down;
    return d.has('ShiftLeft') || d.has('ShiftRight') || d.has('Mouse0');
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
