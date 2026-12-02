import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { texture, mat } from '../materials.js';
import { Collider } from '../physics.js';
import { clamp, lerp, TAU } from '../utils.js';

const SPACING = 2.5;
const RINK_R = 15.2;
const PUCK_R = 1.5;
const RED = new THREE.Color('#ff2d3d');
const UP = new THREE.Vector3(0, 1, 0);
const _o = new THREE.Object3D();
const _col = new THREE.Color();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();

// The rink shrinks at these times (seconds into the round) to these radii.
const SHRINK = [
  { at: 22, r: 12.6 },
  { at: 36, r: 10.1 },
  { at: 50, r: 7.6 },
  { at: 62, r: 5.1 },
];
// How far out the pucks roam, by time.
const ROAM = [
  [0, 9.4],
  [22, 9.4],
  [24.5, 7.6],
  [36, 7.6],
  [38.5, 5.9],
  [50, 5.9],
  [52.5, 4.2],
  [62, 4.2],
  [64.5, 3.2],
];
const EDGE_WARN = 2.5;

function roamAt(el) {
  if (el <= ROAM[0][0]) return ROAM[0][1];
  for (let i = 1; i < ROAM.length; i++) {
    const [t1, a1] = ROAM[i];
    if (el <= t1) {
      const [t0, a0] = ROAM[i - 1];
      return lerp(a0, a1, (el - t0) / (t1 - t0));
    }
  }
  return ROAM[ROAM.length - 1][1];
}

const mod = (a, n) => ((a % n) + n) % n;
// Floor patterns. Each returns true for the tiles that drop. Whatever's left is always
// joined up edge to edge (no checkerboards), so you can walk to safety.
const PATTERNS = {
  rows: (t, k) => mod(t.j + k, 2) === 0,
  cols: (t, k) => mod(t.i + k, 2) === 0,
  rows3: (t, k) => mod(t.j + k, 3) === 0,
  cols3: (t, k) => mod(t.i + k, 3) === 0,
  half: (t, k) => (k % 2 ? t.i : t.j) * (k < 2 ? 1 : -1) > 0,
  quarters: (t, k) => t.i * t.j * (k % 2 ? 1 : -1) > 0,
  rings: (t, k) => Math.round(t.d / SPACING) % 2 === k % 2,
  star: (t) => t.i === 0 || t.j === 0 || Math.abs(t.i) === Math.abs(t.j),
};
const PATTERN_NAMES = Object.keys(PATTERNS);

/**
 * Survival: giant pucks slide round a rink while the floor drops away in flashing patterns
 * and the edge crumbles in. Everything is worked out from the round clock and the seeded
 * schedule, so party players all see the same rink without sending it over the network.
 */
export class PuckPanic extends Level {
  static title = 'Puck Panic';
  static blurb = 'Giant pucks slide round a rink whose floor drops out in patterns.';

  constructor(game) {
    super(game);
    this.name = PuckPanic.title;
    this.type = 'survival';
    this.desc = 'Giant pucks are sliding round the rink and the floor keeps dropping out in patterns. Get off the flashing tiles and stay on your feet!';
    this.killY = -6;
    this.timeLimit = 75;
    this.lighting = { sky: '#e8f7ff', ground: '#8fd3ff', hemi: 1.3, sun: '#f2fbff', sunI: 2.5 };
    buildEnvironment(this, {
      top: '#123a7a',
      mid: '#5ec8ff',
      bottom: '#e8f7ff',
      fog: '#a8dcff',
      fogNear: 80,
      fogFar: 420,
      goo: '#3e7bff',
      gooY: -24,
      center: new THREE.Vector3(0, 0, 0),
      decor: ['#ffffff', '#3ec6ff', '#ffd23f', '#ff5fa2'],
    });
    this.buildRink();
    this.buildPucks();
    this.buildSchedule();

    this.spawns = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU;
      const r = k % 2 ? 5.5 : 9.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.spawns.push({ x, y: 0.6, z, facing: Math.atan2(-x, -z) });
    }
    this.introPath = [
      [new THREE.Vector3(30, 18, 6), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(4, 26, 30), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(-28, 14, 6), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(-4, 10, -24), new THREE.Vector3(0, 0, 0)],
    ];
  }

  buildRink() {
    const list = [];
    const n = Math.floor(RINK_R / SPACING);
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const x = i * SPACING;
        const z = j * SPACING;
        const d = Math.hypot(x, z);
        if (d <= RINK_R) list.push({ i, j, x, z, d });
      }
    }
    const geo = new THREE.BoxGeometry(SPACING - 0.1, 1, SPACING - 0.1);
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', map: texture('tiles'), roughness: 0.35 });
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const palette = ['#e8f7ff', '#bfe6ff', '#d9ccff', '#c8fff0'];
    this.tileMap = new Map();
    this.tiles = list.map((t, idx) => {
      const obj = new THREE.Object3D();
      obj.position.set(t.x, -0.5, t.z);
      obj.updateMatrix();
      const col = new Collider(obj, 'box', { half: new THREE.Vector3((SPACING - 0.1) / 2, 0.5, (SPACING - 0.1) / 2) });
      this.world.add(col);
      const base = new THREE.Color(palette[Math.floor(t.d / 3.2) % palette.length]);
      if ((t.i + t.j) & 1) base.offsetHSL(0, 0, -0.05);
      mesh.setMatrixAt(idx, obj.matrix);
      mesh.setColorAt(idx, base);
      const tile = { ...t, idx, col, base, state: 'solid', windows: [], shown: '' };
      this.tileMap.set(`${t.i},${t.j}`, tile);
      return tile;
    });
    this.tileMesh = mesh;
    this.group.add(mesh);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(RINK_R + 1.3, 0.35, 10, 80),
      new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#3ec6ff', emissiveIntensity: 0.7 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -1.4;
    this.group.add(rim);
    // Ring of lamp posts (decor) round the rink.
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      const x = Math.cos(a) * (RINK_R + 3.5);
      const z = Math.sin(a) * (RINK_R + 3.5);
      this.pillar(x, z, 3, 0.35, '#ffffff');
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), mat(k % 2 ? '#ffd23f' : '#ff5fa2', { emissive: k % 2 ? '#ffb800' : '#ff2d8a', emissiveIntensity: 0.8 }));
      lamp.position.set(x, 3.4, z);
      this.group.add(lamp);
    }
  }

  buildPucks() {
    const topMat = mat('#ffd23f', { tex: 'dots', roughness: 0.35 });
    const sideMat = mat('#2b2140', { roughness: 0.5 });
    // The first three start in a little triangle in the middle, clear of everyone's spawn spot.
    const A0 = roamAt(0);
    const startAt = (a) => [Math.asin((2.2 * Math.cos(a)) / A0), Math.asin((2.2 * Math.sin(a)) / A0)];
    const [pa0, pb0] = startAt(0.5);
    const [pa1, pb1] = startAt(0.5 + TAU / 3);
    const [pa2, pb2] = startAt(0.5 + (2 * TAU) / 3);
    this.pucks = [
      { a: 0.43, b: 0.61, pa: pa0, pb: pb0, from: -Infinity, spin: 0.9 },
      { a: -0.57, b: 0.37, pa: pa1, pb: pb1, from: -Infinity, spin: -1.1 },
      { a: 0.33, b: -0.49, pa: pa2, pb: pb2, from: -Infinity, spin: 0.7 },
      { a: 0.51, b: 0.41, pa: 1.1, pb: 4.4, from: 30, spin: -0.8 },
    ];
    this.pucks.forEach((pk, k) => {
      pk.k = k;
      // Driven by the round clock, so they sit still until the round starts.
      pk.xzAt = (t, out) => {
        const el = Math.max(0, this.started ? t - this.startTime : 0);
        const A = roamAt(el);
        return out.set(A * Math.sin(pk.a * el + pk.pa), 0, A * Math.sin(pk.b * el + pk.pb));
      };
      pk.dropped = pk.from === -Infinity;
      const { mesh, col } = this.cyl({
        radius: PUCK_R,
        height: 1,
        pos: [0, 0.5, 0],
        material: [sideMat, topMat, topMat],
        segments: 36,
        bumper: 9,
        poseAt: (t, p, q) => {
          pk.xzAt(t, p);
          const el = this.started ? t - this.startTime : -1;
          // Late pucks drop in from the sky.
          const fall = pk.from - el;
          p.y = 0.5 + (fall > 0 ? Math.min(60, 26 * fall * fall) : 0);
          q.setFromAxisAngle(UP, pk.spin * Math.max(0, el));
        },
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(PUCK_R, 0.12, 8, 36), mat('#ffffff', { emissive: '#3ec6ff', emissiveIntensity: 0.9 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.5;
      mesh.add(ring);
      pk.col = col;
      if (!pk.dropped) {
        col.enabled = false;
        // Where it'll land, shown just before it does.
        const ind = new THREE.Mesh(
          new THREE.RingGeometry(PUCK_R - 0.2, PUCK_R + 0.1, 40),
          new THREE.MeshBasicMaterial({ color: '#ff2d3d', transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
        );
        ind.rotation.x = -Math.PI / 2;
        ind.visible = false;
        this.group.add(ind);
        pk.ind = ind;
      }
    });
  }

  /** Works out, from the seeded random numbers, when every tile drops and comes back. */
  buildSchedule() {
    const rng = this.rng;
    // Permanent drops as the edge crumbles in.
    for (const t of this.tiles) {
      t.gone = Infinity; // when the crumbling edge takes it
      for (const s of SHRINK) {
        if (t.d > s.r) {
          t.gone = s.at + rng() * 0.6;
          break;
        }
      }
      t.end = t.gone; // when it drops for good
    }
    // Pattern waves, getting quicker as the round goes on.
    this.waves = [];
    let at = 8;
    let last = '';
    while (at < this.timeLimit - 4) {
      const p = at / this.timeLimit;
      const first = !this.waves.length;
      // The first wave is gentle: every third row, so safe floor is always a step away.
      let name = first ? 'rows3' : PATTERN_NAMES[Math.floor(rng() * PATTERN_NAMES.length)];
      if (name === last) name = PATTERN_NAMES[(PATTERN_NAMES.indexOf(name) + 1) % PATTERN_NAMES.length];
      last = name;
      const k = Math.floor(rng() * 4);
      const warn = first ? 2.8 : lerp(2.2, 1.5, p);
      const down = lerp(3.4, 2.6, p);
      this.waves.push({ at, name, warn });
      for (const t of this.tiles) {
        if (!PATTERNS[name](t, k)) continue;
        const w = { warn: at - warn, down: at, up: at + down };
        if (w.warn >= t.end - EDGE_WARN) continue; // already on its way out
        if (w.up + 0.5 > t.end - EDGE_WARN) {
          // It would barely come back before the edge takes it: just keep it gone.
          w.up = Infinity;
          t.end = w.down;
          t.gone = Infinity;
        }
        t.windows.push(w);
      }
      at += lerp(8, 5.2, p) + rng() * 1.2;
    }
    for (const t of this.tiles) {
      if (t.gone < Infinity) t.windows.push({ warn: t.gone - EDGE_WARN, down: t.gone, up: Infinity });
      t.windows.sort((a, b) => a.warn - b.warn);
    }
    this.nextChange = -Infinity;
    this.lastEl = -Infinity;
    this.waveIndex = 0;
    this.shrinkIndex = 0;
  }

  elapsed(t = this.time) {
    return this.started ? t - this.startTime : -1;
  }

  /** A tile's state at a moment in the round, plus when that state next changes. */
  stateOf(tile, el) {
    for (const w of tile.windows) {
      if (el < w.warn) return { state: 'solid', until: w.warn };
      if (el < w.down) return { state: 'cracking', until: w.down, w };
      if (el < w.down + 0.9) return { state: 'falling', until: w.down + 0.9, w };
      if (el < w.up - 0.6) return { state: 'gone', until: w.up - 0.6, w };
      if (el < w.up) return { state: 'rising', until: w.up, w };
    }
    return { state: 'solid', until: Infinity };
  }

  refreshTiles(el) {
    let next = Infinity;
    for (const t of this.tiles) {
      const s = this.stateOf(t, el);
      t.state = s.state;
      t.w = s.w || null;
      t.col.enabled = s.state === 'solid' || s.state === 'cracking';
      if (s.until < next) next = s.until;
    }
    this.nextChange = next;
  }

  tileAt(x, z) {
    const t = this.tileMap.get(`${Math.round(x / SPACING)},${Math.round(z / SPACING)}`);
    return t && t.state !== 'gone' ? t : null;
  }

  solidTiles() {
    if (this._solidFrame !== this.time) {
      this._solid = this.tiles.filter((t) => t.state === 'solid');
      this._solidFrame = this.time;
    }
    return this._solid;
  }

  /** How many pucks will pass near (x, z) in the next second or so. (The bots' name for it.) */
  meteorDanger(x, z) {
    let n = 0;
    for (const pk of this.pucks) {
      if (!pk.dropped && this.elapsed() < pk.from - 1.5) continue;
      for (const dt of [0, 0.35, 0.7, 1.05]) {
        pk.xzAt(this.time + dt, _p);
        if (Math.hypot(_p.x - x, _p.z - z) < PUCK_R + 1.3) {
          n++;
          break;
        }
      }
    }
    return n;
  }

  /** How bad a spot is for a bot to stand on. */
  pointDanger(x, z) {
    let d = this.meteorDanger(x, z);
    const t = this.tileAt(x, z);
    if (!t) d += 5;
    else if (t.state !== 'solid') d += 3;
    else if (t.gone - this.elapsed() < 5) d += 1.5;
    return d;
  }

  physicsStep() {
    const el = this.elapsed();
    if (el >= this.nextChange || el < this.lastEl - 0.05) this.refreshTiles(el);
    this.lastEl = el;
    if (!this.started) return;
    while (this.shrinkIndex < SHRINK.length && el >= SHRINK[this.shrinkIndex].at - EDGE_WARN) {
      this.shrinkIndex++;
      this.game.announce('The rink is shrinking!');
    }
    while (this.waveIndex < this.waves.length && el >= this.waves[this.waveIndex].at - this.waves[this.waveIndex].warn) {
      if (this.waveIndex === 0) this.game.announce('Get off the flashing tiles!');
      this.waveIndex++;
    }
    for (const pk of this.pucks) {
      if (pk.dropped || el < pk.from) continue;
      pk.dropped = true;
      pk.col.enabled = true;
      this.landPuck(pk);
    }
  }

  landPuck(pk) {
    const game = this.game;
    pk.xzAt(this.time, _p);
    game.particles.emit('puff', { x: _p.x, y: 0.3, z: _p.z }, 24, {
      speed: 8,
      up: 3,
      spread: 0.6,
      life: [0.4, 0.9],
      size: [0.5, 1],
      colors: ['#ffffff', '#bfe6ff', '#ffd23f'],
      gravity: -2,
      drag: 3,
      grow: 0.6,
    });
    game.onExplosion(_p);
    game.announce('Another puck dropped in!');
    for (const c of game.chars) {
      if (!c.active || c.eliminated) continue;
      _v.set(c.pos.x - _p.x, 0, c.pos.z - _p.z);
      const d = _v.length();
      if (d > PUCK_R + 1.6 || Math.abs(c.pos.y - 0.6) > 2.5) continue;
      if (d < 0.05) _v.set(1, 0, 0);
      c.knockback(_v.normalize(), 7, 5, 0.7);
    }
  }

  update() {
    const el = this.elapsed();
    const mesh = this.tileMesh;
    let dirty = false;
    for (const t of this.tiles) {
      const s = t.state;
      if (s === 'solid' && t.shown === 'solid') continue;
      _o.position.set(t.x, -0.5, t.z);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(1, 1, 1);
      _col.copy(t.base);
      const w = t.w;
      if (s === 'cracking') {
        // Flash faster as the drop gets closer.
        const left = w ? w.down - el : 1;
        const f = 0.5 + 0.5 * Math.sin(el * lerp(30, 12, clamp(left / 2, 0, 1)));
        _o.position.x += Math.sin(el * 47 + t.idx) * 0.04;
        _o.position.z += Math.cos(el * 53 + t.idx) * 0.04;
        _col.lerp(RED, 0.35 + 0.55 * f);
      } else if (s === 'falling') {
        const k = w ? el - w.down : 0;
        _o.position.y -= 14 * k * k;
        _o.rotation.set(k * ((t.idx % 3) - 1), 0, k * ((t.idx % 5) - 2) * 0.5);
        _col.lerp(RED, 0.5).multiplyScalar(0.8);
      } else if (s === 'gone') {
        _o.scale.set(0.001, 0.001, 0.001);
      } else if (s === 'rising') {
        const k = w ? clamp((w.up - el) / 0.6, 0, 1) : 0;
        _o.position.y -= 7 * k * k;
      }
      _o.updateMatrix();
      mesh.setMatrixAt(t.idx, _o.matrix);
      mesh.setColorAt(t.idx, _col);
      t.shown = s;
      dirty = true;
    }
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    for (const pk of this.pucks) {
      if (!pk.ind) continue;
      const show = this.started && el > pk.from - 2.2 && el < pk.from;
      pk.ind.visible = show;
      if (show) {
        pk.xzAt(this.time, _p);
        pk.ind.position.set(_p.x, 0.06, _p.z);
        pk.ind.material.opacity = 0.5 + 0.4 * Math.sin(el * 18);
      }
    }
  }
}
