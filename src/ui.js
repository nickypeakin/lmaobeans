import { COLORS, HATS } from './names.js';

const HAT_LABELS = {
  none: 'None',
  party: 'Party',
  propeller: 'Propeller',
  tophat: 'Top hat',
  leaf: 'Sprout',
  horns: 'Horns',
  bow: 'Bow',
  antenna: 'Antenna',
};

/** All DOM overlays: menu, HUD, intro cards, results and pause. */
export class UI {
  constructor(game) {
    this.g = game;
    this.$ = (id) => document.getElementById(id);
    this.top = { round: '', status: '', timer: '' };
    this.bigTimer = 0;
    this.feedItems = [];
    this.autoBtn = null;
    this.autoLabel = '';
  }

  show(id) {
    this.$(id).classList.remove('hidden');
  }
  hide(id) {
    this.$(id).classList.add('hidden');
  }
  toggle(id, on) {
    this.$(id).classList.toggle('hidden', !on);
  }

  buildMenu(settings, { onChange, onPlay }) {
    // No mouse at all (phones, tablets): say up front what the game needs.
    try {
      if (!matchMedia('(any-pointer: fine)').matches) this.toggle('kbm-note', true);
    } catch {
      /* matchMedia unavailable: skip the note */
    }
    const name = this.$('name-input');
    name.value = settings.name;
    name.addEventListener('input', () => {
      settings.name = name.value.trim().slice(0, 12) || 'You';
      onChange(settings);
    });
    const sw = this.$('color-swatches');
    sw.innerHTML = '';
    for (const c of COLORS) {
      const b = document.createElement('button');
      b.className = 'swatch' + (c === settings.color ? ' on' : '');
      b.style.background = c;
      b.setAttribute('aria-label', `Color ${c}`);
      b.addEventListener('click', () => {
        settings.color = c;
        sw.querySelectorAll('.swatch').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        onChange(settings);
      });
      sw.appendChild(b);
    }
    const hats = this.$('hat-buttons');
    hats.innerHTML = '';
    for (const h of HATS) {
      const b = document.createElement('button');
      b.className = 'chip' + (h === settings.hat ? ' on' : '');
      b.textContent = HAT_LABELS[h] || h;
      b.addEventListener('click', () => {
        settings.hat = h;
        hats.querySelectorAll('.chip').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        onChange(settings);
      });
      hats.appendChild(b);
    }
    this.$('play-btn').addEventListener('click', onPlay);
    this.$('resume-btn').addEventListener('click', () => this.g.togglePause());
    this.$('quit-btn').addEventListener('click', () => {
      this.g.togglePause();
      this.g.enterMenu();
    });
    this.$('sound-btn').addEventListener('click', () => this.g.toggleMute());
    this.$('mute-btn').addEventListener('click', () => this.g.toggleMute());
    this.$('pause-btn').addEventListener('click', () => this.g.togglePause());
    this.setMuted(settings.muted);
  }

  setMuted(m) {
    this.$('sound-btn').textContent = `Sound: ${m ? 'Off' : 'On'}`;
    this.$('mute-btn').textContent = m ? '🔇' : '🔊';
  }

  setHud(on) {
    this.toggle('hud', on);
  }

  setTop(round, status, timer) {
    if (round !== this.top.round) this.$('round-label').textContent = this.top.round = round;
    if (status !== this.top.status) this.$('status').textContent = this.top.status = status;
    if (timer !== this.top.timer) this.$('timer').textContent = this.top.timer = timer;
  }

  big(text, { cls = '', dur = 1.6, sub = '' } = {}) {
    const el = this.$('big');
    el.className = '';
    void el.offsetWidth; // restart the animation
    el.textContent = text;
    el.className = `show ${cls}`;
    this.$('sub').textContent = sub;
    this.bigTimer = dur;
  }

  feed(text, color, cls = '') {
    const el = document.createElement('div');
    el.className = `feed-item ${cls}`;
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = color;
    el.appendChild(dot);
    el.appendChild(document.createTextNode(text));
    const box = this.$('feed');
    box.prepend(el);
    this.feedItems.push({ el, t: 4.5 });
    while (box.children.length > 6) box.lastChild.remove();
  }

  lobbyMsg(text) {
    const el = this.$('lobby-msg');
    el.classList.toggle('hidden', !text);
    if (text) el.textContent = text;
  }

  hint(on) {
    this.$('hint').classList.toggle('fade', !on);
  }

  spectate(name, note = '') {
    const el = this.$('spectate');
    if (!name) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = '';
    if (note) {
      const n = document.createElement('span');
      n.className = 'spec-note';
      n.textContent = note;
      el.append(n, ' ');
    }
    const b = document.createElement('b');
    b.textContent = name;
    el.append('Spectating ', b, ' · click or Space to switch');
  }

  showIntro({ round, total, name, desc, goal, spectating }) {
    this.$('intro-round').textContent = round === total ? `Final round` : `Round ${round} of ${total}`;
    this.$('intro-name').textContent = name;
    this.$('intro-desc').textContent = desc;
    this.$('intro-goal').textContent = spectating ? `${goal} · You're spectating` : goal;
    const el = this.$('intro');
    el.classList.remove('hidden');
    el.classList.remove('animate');
    void el.offsetWidth;
    el.classList.add('animate');
  }

  hideIntro() {
    this.hide('intro');
  }

  results({ title, cls = '', sub = '', list = [], buttons = [] }) {
    this.hide('pause');
    const t = this.$('res-title');
    t.textContent = title;
    t.className = cls;
    this.$('res-sub').textContent = sub;
    const l = this.$('res-list');
    l.innerHTML = '';
    for (const p of list) {
      const chip = document.createElement('span');
      chip.className = 'name-chip' + (p.isPlayer ? ' me' : '');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = p.color;
      chip.append(dot, p.name);
      l.appendChild(chip);
    }
    const bb = this.$('res-buttons');
    bb.innerHTML = '';
    this.autoBtn = null;
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'btn' + (b.primary ? ' primary' : '');
      el.textContent = b.label;
      el.addEventListener('click', b.action);
      bb.appendChild(el);
      if (b.auto) {
        this.autoBtn = el;
        this.autoLabel = b.label;
      }
    }
    this.show('results');
  }

  setAuto(secs) {
    if (this.autoBtn) this.autoBtn.textContent = `${this.autoLabel} (${secs})`;
  }

  update(dt) {
    if (this.bigTimer > 0) {
      this.bigTimer -= dt;
      if (this.bigTimer <= 0) {
        this.$('big').className = 'hide';
        this.$('sub').textContent = '';
      }
    }
    for (let i = this.feedItems.length - 1; i >= 0; i--) {
      const f = this.feedItems[i];
      f.t -= dt;
      if (f.t < 0.6) f.el.classList.add('out');
      if (f.t <= 0) {
        f.el.remove();
        this.feedItems.splice(i, 1);
      }
    }
  }

  clearFeed() {
    this.$('feed').innerHTML = '';
    this.feedItems = [];
    this.$('big').className = 'hide';
    this.$('sub').textContent = '';
    this.bigTimer = 0;
  }
}
