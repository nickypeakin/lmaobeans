/** Tiny WebAudio synth: every sound effect and the music are generated on the fly. */
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.bpm = 132;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = 0.2;
    this.music.connect(this.master);
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  toneAt(t0, f0, f1, dur, { type = 'sine', vol = 0.2, attack = 0.005, dest = null } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest || this.sfx);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  tone(f0, f1, dur, opts = {}) {
    if (!this.ctx) return;
    this.toneAt(this.ctx.currentTime + (opts.delay || 0), f0, f1, dur, opts);
  }

  noiseAt(t0, dur, { vol = 0.2, f0 = 1000, f1 = 1000, type = 'lowpass', q = 1, dest = null } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(dest || this.sfx);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  noise(dur, opts = {}) {
    if (!this.ctx) return;
    this.noiseAt(this.ctx.currentTime + (opts.delay || 0), dur, opts);
  }

  jump(v = 1) {
    this.tone(330, 720, 0.14, { type: 'triangle', vol: 0.16 * v });
  }
  land(v = 1) {
    this.noise(0.1, { vol: 0.14 * v, f0: 500, f1: 120 });
  }
  dive(v = 1) {
    this.noise(0.28, { vol: 0.16 * v, f0: 400, f1: 2600, type: 'bandpass', q: 2 });
  }
  bonk(v = 1) {
    this.tone(240, 70, 0.22, { type: 'square', vol: 0.09 * v });
    this.noise(0.12, { vol: 0.18 * v, f0: 1800, f1: 200 });
  }
  boing(v = 1) {
    this.tone(150, 540, 0.24, { type: 'sine', vol: 0.22 * v });
    this.tone(230, 800, 0.2, { type: 'triangle', vol: 0.07 * v, delay: 0.03 });
  }
  boom(v = 1) {
    this.noise(1.0, { vol: 0.55 * v, f0: 1100, f1: 40 });
    this.tone(95, 28, 0.7, { type: 'sine', vol: 0.45 * v });
  }
  pop(v = 1) {
    this.tone(500, 1300, 0.09, { type: 'sine', vol: 0.15 * v });
  }
  splash(v = 1) {
    this.noise(0.5, { vol: 0.25 * v, f0: 3000, f1: 300, type: 'bandpass', q: 0.8 });
  }
  beep(hi) {
    const f = hi ? 1046 : 523;
    this.tone(f, f, hi ? 0.55 : 0.2, { type: 'square', vol: 0.09 });
  }
  flop(v = 1) {
    this.tone(520, 260, 0.22, { type: 'triangle', vol: 0.12 * v });
  }
  splat(v = 1) {
    this.noise(0.2, { vol: 0.4 * v, f0: 1400, f1: 180, type: 'lowpass', q: 0.9 });
    this.tone(150, 55, 0.22, { type: 'sine', vol: 0.32 * v });
  }
  /** A xylophone-ish note (Toybox Trek's keys). */
  note(freq, v = 1) {
    this.tone(freq, freq, 0.35, { type: 'triangle', vol: 0.16 * v });
    this.tone(freq * 2, freq * 2, 0.12, { type: 'sine', vol: 0.05 * v });
  }

  checkpoint() {
    this.tone(784, 784, 0.12, { type: 'triangle', vol: 0.14 });
    this.tone(1175, 1175, 0.22, { type: 'triangle', vol: 0.14, delay: 0.08 });
  }
  qualify() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.25, { type: 'triangle', vol: 0.18, delay: i * 0.09 }));
    this.tone(1318, 1318, 0.5, { type: 'triangle', vol: 0.12, delay: 0.36 });
  }
  /** Beans: a bright ka-ching. */
  coins() {
    [1318, 1760, 2093].forEach((f, i) => this.tone(f, f, 0.14, { type: 'square', vol: 0.05, delay: i * 0.07 }));
    this.tone(2637, 2637, 0.35, { type: 'triangle', vol: 0.08, delay: 0.2 });
  }
  /** Bought something in the Shop. */
  buy() {
    this.coins();
    [659, 880, 1175].forEach((f, i) => this.tone(f, f, 0.22, { type: 'triangle', vol: 0.15, delay: 0.28 + i * 0.08 }));
  }
  /** Not enough Beans. */
  nope() {
    this.tone(330, 220, 0.18, { type: 'triangle', vol: 0.12 });
  }
  eliminated() {
    [392, 370, 349, 262].forEach((f, i) =>
      this.tone(f, f * (i === 3 ? 0.9 : 0.98), i === 3 ? 0.8 : 0.32, { type: 'sawtooth', vol: 0.06, delay: i * 0.3 }),
    );
  }
  win() {
    const notes = [523, 659, 784, 1046, 784, 1046, 1318];
    notes.forEach((f, i) => this.tone(f, f, i === notes.length - 1 ? 0.9 : 0.2, { type: 'triangle', vol: 0.18, delay: i * 0.12 }));
    notes.forEach((f, i) => this.tone(f / 2, f / 2, 0.2, { type: 'square', vol: 0.05, delay: i * 0.12 }));
  }

  // ------------------------------------------------------------- music

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.schedule(), 25);
  }

  stopMusic() {
    clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  schedule() {
    const spb = 60 / this.bpm / 2; // eighth notes
    while (this.nextNote < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextNote);
      this.nextNote += spb;
      this.step++;
    }
  }

  playStep(i, t) {
    const prog = [
      [0, 4, 7],
      [5, 9, 12],
      [7, 11, 14],
      [5, 9, 12],
      [0, 4, 7],
      [9, 12, 16],
      [5, 9, 12],
      [7, 11, 14],
    ];
    const bar = Math.floor(i / 8) % prog.length;
    const s = i % 8;
    const chord = prog[bar];
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const dest = this.music;
    // kick
    if (s === 0 || s === 4) this.toneAt(t, 130, 45, 0.18, { type: 'sine', vol: 0.5, dest });
    // hats
    this.noiseAt(t, 0.04, { vol: s % 2 ? 0.05 : 0.09, f0: 8000, f1: 6000, type: 'highpass', dest });
    // bouncy bass
    if (s % 2 === 0) {
      const n = 36 + chord[0] + (s % 4 === 2 ? 12 : 0);
      this.toneAt(t, midi(n), midi(n), 0.2, { type: 'triangle', vol: 0.35, dest });
    }
    // plucky melody
    const pattern = [2, null, 1, 2, null, 0, 1, null];
    const pat2 = [0, 1, 2, null, 2, 1, null, 0];
    const idx = (Math.floor(i / 32) % 2 ? pat2 : pattern)[s];
    if (idx !== null) {
      const n = 60 + chord[idx] + (bar % 4 === 3 && s > 4 ? 12 : 0);
      this.toneAt(t, midi(n), midi(n), 0.16, { type: 'square', vol: 0.06, dest });
      this.toneAt(t, midi(n + 12), midi(n + 12), 0.1, { type: 'sine', vol: 0.05, dest });
    }
  }
}
