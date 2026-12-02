/**
 * Makes sure the 3D view really shows up. If the browser's 3D graphics crash, the
 * game keeps hitting an error, frames come out blank, or something on the page hides
 * the view, say so on screen with enough detail to sort it out, instead of leaving a
 * bare blue background behind the menu.
 *
 * Add ?diag to the address to show the details even when everything works.
 */

const CHECK_AFTER = 2500; // ms after start: sample the picture once things are drawn

export class Health {
  constructor(game, canvas) {
    this.g = game;
    this.canvas = canvas;
    this.bootAt = performance.now();
    this.frames = 0;
    this.errors = []; // unique messages
    this.errorCount = 0;
    this.lost = false;
    this.lostCount = 0;
    this.pixels = null;
    this.checked = false;
    this.el = null;
    this.dismissed = false;
    this.force = new URLSearchParams(location.search).has('diag');
    canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
      this.lostCount++;
      this.show();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      setTimeout(() => this.refresh(), 1500);
    });
    // In case nothing ever gets drawn, look anyway.
    setTimeout(() => this.check(), CHECK_AFTER + 2500);
  }

  /** The game loop caught an error. */
  error(where, err) {
    this.errorCount++;
    const msg = `${where}: ${(err && err.message) || err}`;
    if (!this.errors.includes(msg)) {
      console.error(err);
      if (this.errors.length < 4) this.errors.push(msg);
    }
    // One stray error isn't worth a warning; one that keeps happening is.
    if (this.checked && this.errorCount >= 5) this.show();
  }

  /** Called right after each frame is drawn. */
  afterRender() {
    this.frames++;
    if (this.pixels || performance.now() - this.bootAt < CHECK_AFTER) return;
    this.pixels = this.samplePixels();
    this.check();
  }

  samplePixels() {
    try {
      const gl = this.g.renderer.getContext();
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const buf = new Uint8Array(4);
      const out = [];
      // Middle, sky, ground (y counts up from the bottom here).
      for (const [fx, fy] of [
        [0.5, 0.5],
        [0.5, 0.92],
        [0.15, 0.25],
      ]) {
        gl.readPixels(Math.floor(w * fx), Math.floor(h * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        out.push([buf[0], buf[1], buf[2], buf[3]]);
      }
      return out;
    } catch {
      return [];
    }
  }

  // ------------------------------------------------------------------ diagnosis

  /** What's wrong, as [{ gfx, text }]. gfx: low graphics might fix it. */
  problems() {
    const out = [];
    const add = (gfx, text) => out.push({ gfx, text });
    if (this.lost) add(true, "Your browser's 3D graphics crashed while showing the game.");
    if (this.errorCount) add(true, `The game hit an error${this.errorCount > 1 ? ` (${this.errorCount} times)` : ''}: ${this.errors[0]}`);
    if (!this.frames) add(true, "The game isn't drawing anything.");
    else if (this.pixels && this.pixels.length && this.pixels.every((p) => p[3] === 0 || p[0] + p[1] + p[2] < 6))
      add(true, 'The 3D view comes out blank on this device.');
    const hidden = this.hiddenBy();
    if (hidden) add(false, `Something on this page is hiding the 3D view (${hidden}). A browser extension usually does this: switch it off for this site.`);
    return out;
  }

  /** Why the canvas can't be seen, if it can't. */
  hiddenBy() {
    const c = this.canvas;
    const up = (el) => el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
    for (let el = c; el && el.nodeType === 1; el = up(el)) {
      const s = getComputedStyle(el);
      const who = el === c ? 'the 3D view' : describe(el);
      if (s.display === 'none') return `${who} is set to display: none`;
      if (s.visibility === 'hidden') return `${who} is set to visibility: hidden`;
      if (parseFloat(s.opacity) < 0.05) return `${who} is see-through (opacity ${s.opacity})`;
    }
    const r = c.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return `the 3D view is only ${Math.round(r.width)}×${Math.round(r.height)} pixels`;
    // What sits on top of the middle of the screen? Our own menus are fine.
    const x = Math.round(r.left + r.width / 2);
    const y = Math.round(r.top + r.height / 2);
    const top = document.elementFromPoint(x, y);
    if (!top || top === c || top === c.getRootNode().host) return '';
    if (top.closest('#menu, #hud, .screen, #toasts, .gfx-notice, .fatal')) return '';
    if (top === document.body || top === document.documentElement) return 'the 3D view is not where it should be';
    return `it is covered by ${describe(top)}`;
  }

  details() {
    const parts = [];
    try {
      const gl = this.g.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (gpu) parts.push(`Graphics: ${String(gpu).slice(0, 120)}`);
      parts.push(`${gl.drawingBufferWidth}×${gl.drawingBufferHeight}`);
    } catch {
      parts.push('Graphics: unknown');
    }
    parts.push(this.g.lowGfx ? 'low graphics' : 'high graphics');
    parts.push(`${this.frames} frames`);
    if (this.lostCount) parts.push(`crashed ${this.lostCount}×`);
    if (this.pixels && this.pixels.length) parts.push('pixels ' + this.pixels.map((p) => p.join(',')).join(' / '));
    parts.push(browserName());
    return parts.join(' · ');
  }

  // ------------------------------------------------------------------ notice

  check() {
    if (this.checked) return;
    this.checked = true;
    if (this.problems().length || this.force) this.show();
  }

  /** Look again (after a crash recovers): hide the notice if all is well now. */
  refresh() {
    if (!this.el) return;
    if (this.problems().length || this.force) this.show();
    else this.close();
  }

  show() {
    if (this.dismissed && !this.force) return;
    const probs = this.problems();
    if (!probs.length && !this.force) return;
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.className = 'gfx-notice';
      this.el.setAttribute('role', 'alert');
      document.body.appendChild(this.el);
    }
    const el = this.el;
    el.textContent = '';
    const h = document.createElement('h3');
    h.textContent = probs.length ? "The 3D view isn't working" : 'The 3D view is working';
    el.appendChild(h);
    for (const p of probs) {
      const d = document.createElement('p');
      d.textContent = p.text;
      el.appendChild(d);
    }
    const gfxMayHelp = probs.some((p) => p.gfx);
    if (gfxMayHelp && !this.g.lowGfx) {
      const d = document.createElement('p');
      d.textContent = 'Low graphics often fixes this on school and older computers.';
      el.appendChild(d);
    }
    const small = document.createElement('p');
    small.className = 'gfx-detail';
    small.textContent = this.details();
    el.appendChild(small);
    const row = document.createElement('div');
    row.className = 'gfx-btns';
    const btn = (label, cls, fn) => {
      const b = document.createElement('button');
      b.className = 'btn ' + cls;
      b.textContent = label;
      b.addEventListener('click', fn);
      row.appendChild(b);
    };
    if (gfxMayHelp && !this.g.lowGfx) btn('Use low graphics', 'primary', () => this.g.setGraphics('low'));
    btn('Reload', gfxMayHelp && !this.g.lowGfx ? '' : 'primary', () => location.reload());
    btn('Close', '', () => {
      this.dismissed = true;
      this.close();
    });
    el.appendChild(row);
  }

  close() {
    if (this.el) this.el.remove();
    this.el = null;
  }
}

function describe(el) {
  let s = el.tagName.toLowerCase();
  if (el.id) s += '#' + el.id;
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
  if (cls.length) s += '.' + cls.join('.');
  return s.slice(0, 80);
}

function browserName() {
  const ua = navigator.userAgent;
  for (const [name, re] of [
    ['Edge', /Edg\/(\d+)/],
    ['Firefox', /Firefox\/(\d+)/],
    ['Chrome', /Chrome\/(\d+)/],
    ['Safari', /Version\/(\d+(\.\d+)?).*Safari/],
  ]) {
    const m = ua.match(re);
    if (m) return `${name} ${m[1]}${/CrOS/.test(ua) ? ' on a Chromebook' : ''}`;
  }
  return 'unknown browser';
}
