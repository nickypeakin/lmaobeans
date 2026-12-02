import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat } from '../materials.js';
import { clamp, lerp, smooth, TAU } from '../utils.js';

const SPACING = 3; // between stack centres (hex grid)
const STACK_R = 1.62; // a touch over half the spacing, so neighbours meet with no holes
const ARENA_R = 13.2;
const TIER = 0.6; // height step between stacks
const BASE = -3; // where the stacks stand, under the syrup
const SAFE = 0.5; // the syrup gets you this far above its surface
// The syrup rises at these times (seconds into the round) to these heights.
const RISES = [
  { at: 12, to: 0.9 },
  { at: 23, to: 1.5 },
  { at: 34, to: 2.1 },
  { at: 44, to: 2.7 },
  { at: 53, to: 3.3 },
];
const START_LEVEL = -0.4;
const RISE_TIME = 2.2;
const WARN = 4;
const FLIP_WARN = 1.3;
const _p = new THREE.Vector3();
const HOT = new THREE.Color('#ff4f3d');

/**
 * Ranked survival: pancake stacks of different heights stand in a plate that keeps
 * flooding with syrup. Climb as it rises. Now and then a stack's top pancake flips and
 * flings whoever's on it. Everything runs off the round clock and the seeded schedule,
 * so party players all see the same plate without sending it over the network.
 */
export class SyrupSurge extends Level {
  static title = 'Syrup Surge';
  static blurb = 'Climb the pancake stacks as the syrup floods in. Flipping pancakes fling you.';

  constructor(game) {
    super(game);
    this.name = SyrupSurge.title;
    this.type = 'survival';
    this.desc = 'The plate keeps flooding with syrup! Climb the pancake stacks as it rises, and get off any pancake that starts to wobble before it flips you into the goo.';
    this.timeLimit = 80;
    this.steps = true; // bots hop up from stack to stack
    this.level = START_LEVEL;
    this.killY = START_LEVEL + SAFE;
    this.lighting = { sky: '#fff1dc', ground: '#e0a96a', hemi: 1.3, sun: '#ffe2b8', sunI: 2.7 };
    buildEnvironment(this, {
      top: '#ff9a5c',
      mid: '#ffd3a1',
      bottom: '#fff4e2',
      fog: '#ffe0bd',
      goo: '#a0561f',
      gooY: -24,
      center: new THREE.Vector3(0, 0, 0),
      decor: ['#ffd23f', '#ff5fa2', '#ffffff', '#ff8a3d'],
    });
    this.buildStacks();
    this.buildPlate();
    this.buildFlips();
    this.spawns = this.pickSpawns();
    this.introPath = [
      [new THREE.Vector3(26, 15, 10), new THREE.Vector3(0, 1, 0)],
      [new THREE.Vector3(2, 24, 26), new THREE.Vector3(0, 1, 0)],
      [new THREE.Vector3(-24, 12, 8), new THREE.Vector3(0, 1, 0)],
      [new THREE.Vector3(-4, 9, -22), new THREE.Vector3(0, 1, 0)],
    ];
  }

  buildStacks() {
    const rng = this.rng;
    const p1 = rng() * TAU;
    const p2 = rng() * TAU;
    const p3 = rng() * TAU;
    const list = [];
    const rowH = (SPACING * Math.sqrt(3)) / 2;
    const n = Math.ceil(ARENA_R / rowH) + 1;
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const x = (i + (j & 1 ? 0.5 : 0)) * SPACING;
        const z = j * rowH;
        const d = Math.hypot(x, z);
        if (d > ARENA_R) continue;
        // Rolling hills of pancakes: neighbours are mostly within a tier of each other.
        const f = 2.2 + 1.5 * Math.sin(x * 0.33 + p1) * Math.cos(z * 0.31 + p2) + 1.1 * Math.sin((x - z) * 0.21 + p3);
        list.push({ x, z, d, tier: clamp(Math.round(f), 0, 4) });
      }
    }
    // A few tall stacks, spread round the plate, for the end.
    const tall = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + p1;
      const r = k === 0 ? 0 : 7.5;
      let best = null;
      for (const t of list) {
        const dd = Math.hypot(t.x - Math.cos(a) * r, t.z - Math.sin(a) * r);
        if (!best || dd < best.dd) best = { t, dd };
      }
      best.t.tier = 5;
      tall.push(best.t);
    }
    // Round them off so you can always climb from one tier to the next.
    for (const t of tall) {
      for (const u of list) {
        const dd = Math.hypot(u.x - t.x, u.z - t.z);
        if (dd > 0.1 && dd < SPACING * 1.1) u.tier = Math.max(u.tier, 3);
      }
    }
    const sideMats = ['#e8a95b', '#d9934a', '#f0b86c'].map((c) => mat(c, { roughness: 0.75 }));
    const topMat = mat('#f6cd86', { tex: 'pie', roughness: 0.6 });
    const butter = mat('#fff3a6', { roughness: 0.35 });
    this.stacks = list.map((t, idx) => {
      const top = TIER * (t.tier + 1);
      const h = top - BASE;
      const { mesh, col } = this.cyl({
        radius: STACK_R,
        height: h,
        pos: [t.x, BASE + h / 2, t.z],
        material: [sideMats[idx % 3], topMat, topMat],
        segments: 28,
      });
      // Pancake layers (decor rings) down the side.
      for (let y = top - 0.3; y > -0.4; y -= TIER) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(STACK_R - 0.02, 0.09, 6, 28), mat('#b9733a'));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, y - (BASE + h / 2), 0);
        mesh.add(ring);
      }
      // The top pancake: this is the one that flips.
      const cake = new THREE.Group();
      cake.position.set(t.x, top, t.z);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(STACK_R * 0.96, STACK_R * 0.96, 0.22, 28), [sideMats[(idx + 1) % 3], topMat, topMat]);
      disc.position.y = 0.11;
      disc.castShadow = true;
      cake.add(disc);
      if (t.tier === 5) {
        const pat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.8), butter);
        pat.position.y = 0.33;
        pat.rotation.y = 0.4;
        cake.add(pat);
      }
      this.group.add(cake);
      return { ...t, idx, top, col, mesh, cake, disc, state: 'solid', flips: [] };
    });
  }

  buildPlate() {
    // The plate the syrup pools in, and the syrup itself.
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R + 4.2, ARENA_R + 3.4, 1.2, 64), mat('#ffffff', { roughness: 0.3 }));
    plate.position.y = BASE - 0.6;
    plate.receiveShadow = true;
    this.group.add(plate);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 4, 0.55, 12, 80), mat('#ffffff', { roughness: 0.3 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 4.2;
    this.group.add(rim);
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_R + 4, ARENA_R + 3.6, 7.2, 64, 1, true),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, side: THREE.DoubleSide }),
    );
    wall.position.y = 0.6;
    this.group.add(wall);
    const syrup = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_R + 3.9, ARENA_R + 3.9, 0.2, 64),
      mat('#b8641e', { roughness: 0.12, emissive: '#6b2f08', emissiveIntensity: 0.25, opacity: 0.93 }),
    );
    syrup.receiveShadow = true;
    this.group.add(syrup);
    this.syrup = syrup;
    this.placeSyrup();
    // Giant fork and knife beside the plate (decor).
    const silver = mat('#e6e8f2', { metalness: 0.6, roughness: 0.25 });
    const knife = new THREE.Mesh(new THREE.BoxGeometry(2, 0.3, 26), silver);
    knife.position.set(ARENA_R + 7.5, 1, 2);
    knife.rotation.y = 0.12;
    this.group.add(knife);
    const fork = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, 18), silver);
    handle.position.z = 4;
    fork.add(handle);
    for (let k = -1.5; k <= 1.5; k += 1) {
      const tine = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 7), silver);
      tine.position.set(k * 0.9, 0, -8);
      fork.add(tine);
    }
    fork.position.set(-ARENA_R - 7.5, 1, -1);
    fork.rotation.y = -0.15;
    this.group.add(fork);
  }

  /** Which stacks flip when: a stack wobbles for FLIP_WARN seconds, then flips. */
  buildFlips() {
    const rng = this.rng;
    this.flipEvents = [];
    let at = 6;
    while (at < this.timeLimit - 2) {
      const p = at / this.timeLimit;
      const n = 1 + Math.floor(rng() * (1 + p * 3));
      for (let k = 0; k < n; k++) {
        const s = this.stacks[Math.floor(rng() * this.stacks.length)];
        // Not one that's flooded by then.
        if (s.top < this.levelAt(at + 0.5) + 0.05) continue;
        if (s.flips.some((f) => Math.abs(f - at) < 3)) continue;
        s.flips.push(at);
        this.flipEvents.push({ at, s });
      }
      at += lerp(3, 1.1, p) + rng() * 1.2;
    }
    // After the last rise the tall stacks are islands, and they keep flipping:
    // jump just as yours flips to stay on.
    const last = RISES[RISES.length - 1].at + RISE_TIME;
    this.stacks
      .filter((s) => s.tier === 5)
      .forEach((s, k) => {
        for (let at = last + 1 + k * 0.9 + rng() * 0.6; at < this.timeLimit - 0.5; at += 3 + rng() * 1.4) {
          if (s.flips.some((f) => Math.abs(f - at) < 1.6)) continue;
          s.flips.push(at);
          this.flipEvents.push({ at, s });
        }
      });
    for (const s of this.stacks) s.flips.sort((a, b) => a - b);
    this.flipEvents.sort((a, b) => a.at - b.at);
    this.flipIndex = 0;
  }

  elapsed(t = this.time) {
    return this.started ? t - this.startTime : -1;
  }

  /** Syrup height at a moment of the round. */
  levelAt(el) {
    let y = START_LEVEL;
    for (const r of RISES) {
      if (el < r.at) break;
      y = lerp(y, r.to, smooth(clamp((el - r.at) / RISE_TIME, 0, 1)));
    }
    return y;
  }

  /** The height the syrup is heading for next (once its warning is up). */
  nextLevel(el) {
    for (const r of RISES) if (el < r.at + RISE_TIME && el >= r.at - WARN) return r.to;
    return this.levelAt(el);
  }

  placeSyrup() {
    this.syrup.position.y = this.level - 0.1;
  }

  /** Is a stack about to flip (within `ahead` seconds), or flipping now? */
  flipSoon(s, el, ahead = FLIP_WARN) {
    for (const f of s.flips) if (el > f - ahead && el < f + 0.6) return true;
    return false;
  }

  stateOf(s, el) {
    if (s.top < this.level + 0.05) return 'gone';
    if (s.top < this.nextLevel(el) + 0.05 || this.flipSoon(s, el)) return 'cracking';
    return 'solid';
  }

  refresh(el) {
    for (const s of this.stacks) s.state = this.stateOf(s, el);
  }

  tileAt(x, z) {
    let best = null;
    let bd = 2.2;
    for (const s of this.stacks) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best && best.state !== 'gone' ? best : null;
  }

  solidTiles() {
    if (this._solidFrame !== this.time) {
      this._solid = this.stacks.filter((s) => s.state === 'solid');
      // Late on, the higher the better.
      this._solidFrame = this.time;
    }
    return this._solid;
  }

  /** Flips about to happen near (x, z). (The bots' name for moving dangers.) */
  meteorDanger(x, z) {
    const el = this.elapsed();
    let n = 0;
    for (const s of this.stacks) {
      if (!s.flips.length || Math.hypot(s.x - x, s.z - z) > STACK_R + 0.3) continue;
      if (this.flipSoon(s, el, FLIP_WARN + 0.4)) n++;
    }
    return n;
  }

  pointDanger(x, z) {
    let d = this.meteorDanger(x, z);
    const s = this.tileAt(x, z);
    if (!s) return d + 5;
    if (s.state !== 'solid') d += 3;
    // Lower stacks flood sooner.
    d += clamp((this.nextLevel(this.elapsed()) + 1.8 - s.top) * 0.5, 0, 1.5);
    return d;
  }

  physicsStep() {
    const el = this.elapsed();
    this.level = this.started ? this.levelAt(el) : START_LEVEL;
    this.killY = this.level + SAFE;
    this.refresh(el);
    if (!this.started) return;
    if (!this.riseIndex) this.riseIndex = 0;
    while (this.riseIndex < RISES.length && el >= RISES[this.riseIndex].at - WARN) {
      this.game.announce(this.riseIndex === RISES.length - 1 ? 'Last rise! Get up high!' : 'The syrup is rising!');
      this.riseIndex++;
    }
    while (this.flipIndex < this.flipEvents.length && el >= this.flipEvents[this.flipIndex].at) {
      this.flip(this.flipEvents[this.flipIndex].s, this.flipEvents[this.flipIndex].at);
      this.flipIndex++;
    }
  }

  /** The top pancake flips: anyone on it goes flying. */
  flip(s, at) {
    const game = this.game;
    for (const c of game.chars) {
      if (!c.active || c.eliminated) continue;
      const d = Math.hypot(c.pos.x - s.x, c.pos.z - s.z);
      const up = c.pos.y - c.radius - s.top;
      if (d > STACK_R + 0.2 || up < -0.3 || up > 0.6) continue;
      // Thrown outwards (away from the middle of the plate) more often than not. The spread comes
      // from the stack and the flip time, not the random stream, so it's the same for everyone.
      const h = Math.sin(s.idx * 12.9898 + at * 78.233 + c.pos.x * 0.1) * 43758.5453;
      const a = Math.atan2(s.z, s.x) + (h - Math.floor(h) - 0.5) * 2.4;
      _p.set(Math.cos(a), 0, Math.sin(a));
      c.knockback(_p, 4.5, 12.5, 0.6);
    }
    _p.set(s.x, s.top + 0.4, s.z);
    game.particles.emit('puff', _p, 14, {
      speed: 5,
      up: 4,
      spread: 0.5,
      life: [0.4, 0.8],
      size: [0.4, 0.8],
      colors: ['#f6cd86', '#fff3a6', '#ffffff'],
      gravity: 2,
      drag: 3,
      grow: 0.5,
    });
    game.sfx('boing', { pos: _p.clone(), isPlayer: false });
  }

  update() {
    const el = this.elapsed();
    this.placeSyrup();
    for (const s of this.stacks) {
      const cake = s.cake;
      let rx = 0;
      let y = s.top;
      let wob = 0;
      for (const f of s.flips) {
        const u = el - f;
        if (u > -FLIP_WARN && u < 0) wob = 1 + u / FLIP_WARN;
        if (u >= 0 && u < 0.6) {
          rx = (u / 0.6) * TAU;
          y = s.top + Math.sin((u / 0.6) * Math.PI) * 2.2;
        }
      }
      cake.position.y = y;
      cake.rotation.x = rx + Math.sin(el * 30) * 0.08 * wob;
      cake.rotation.z = Math.cos(el * 27) * 0.08 * wob;
      const flooding = s.state === 'cracking' && !this.flipSoon(s, el);
      const k = Math.max(wob, flooding ? 0.5 + 0.5 * Math.sin(el * 12) : 0);
      if (k > 0 || s.shown) {
        // Glow red while it wobbles (about to flip) or while the syrup is coming for it.
        if (!s.ownMat) {
          s.ownMat = s.disc.material.map((m) => {
            const c = m.clone();
            c.userData = {};
            return c;
          });
          s.ownBase = s.ownMat.map((m) => m.color.clone());
          s.disc.material = s.ownMat;
        }
        s.ownMat.forEach((m, i) => m.color.copy(s.ownBase[i]).lerp(HOT, k * 0.6));
        s.shown = k > 0;
      }
      cake.visible = s.top > this.level - 0.2;
    }
  }

  pickSpawns() {
    // One per stack, highest first, then round the plate.
    const order = [...this.stacks].sort((a, b) => b.top - a.top || a.d - b.d);
    const spawns = [];
    for (const s of order) {
      if (spawns.length >= 24) break;
      spawns.push({ x: s.x, y: s.top + 0.7, z: s.z, facing: Math.atan2(-s.x, -s.z) });
    }
    return spawns;
  }
}
