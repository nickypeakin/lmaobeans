import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { texture, mat } from '../materials.js';
import { Collider } from '../physics.js';
import { clamp, lerp, TAU } from '../utils.js';

const SPACING = 2.5;
const PAN_R = 13.4;
const GONE = 4.2; // how long a popped spot stays open
const RISE = 0.6;
const EDGE_WARN = 2.5;
// The pan's edge burns away at these times (seconds into the round), leaving this radius.
const EDGE = [
  { at: 20, r: 11 },
  { at: 34, r: 8.6 },
  { at: 48, r: 6.2 },
  { at: 62, r: 3.8 },
];
const HOT = new THREE.Color('#ff7a1a');
const SCORCH = new THREE.Color('#2a1408');
const KERNEL = new THREE.Color('#ffd23f');
const _o = new THREE.Object3D();
const _col = new THREE.Color();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * Unranked survival: a giant frying pan full of kernels. A patch of kernels heats up and
 * glows, then pops: anyone standing there gets flung up in the air, and the spot is open
 * to the burner for a few seconds. The edge of the pan burns away as the round goes on.
 * Everything runs off the round clock and the seeded schedule, so party players all see
 * the same pan without sending it over the network.
 */
export class PopcornPan extends Level {
  static title = 'Popcorn Pan';
  static blurb = 'Kernels heat up and pop, flinging you skyward. The pan edge burns away.';

  constructor(game) {
    super(game);
    this.name = PopcornPan.title;
    this.type = 'survival';
    this.desc = 'The pan is heating up! Get off the glowing kernels before they pop and fling you, mind the holes they leave, and keep away from the burning edge.';
    this.killY = -3;
    this.timeLimit = 75;
    this.lighting = { sky: '#fff2e0', ground: '#ffb36b', hemi: 1.3, sun: '#fff0d6', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#ff6f61',
      mid: '#ffc48a',
      bottom: '#fff1d6',
      fog: '#ffd9b0',
      goo: '#ff7a1a',
      gooY: -24,
      center: new THREE.Vector3(0, 0, 0),
      decor: ['#ffd23f', '#ffffff', '#ff5fa2', '#ff8a3d'],
    });
    this.buildPan();
    this.buildSchedule();
    this.buildPopcorn();
    this.spawns = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU + 0.13;
      const r = k % 2 ? 4.5 : 8.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.spawns.push({ x, y: 0.6, z, facing: Math.atan2(-x, -z) });
    }
    this.introPath = [
      [new THREE.Vector3(28, 16, 8), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(-2, 26, 28), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(-27, 13, 6), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(4, 10, -24), new THREE.Vector3(0, 0, 0)],
    ];
  }

  buildPan() {
    const list = [];
    const n = Math.floor(PAN_R / SPACING);
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const x = i * SPACING;
        const z = j * SPACING;
        const d = Math.hypot(x, z);
        if (d <= PAN_R) list.push({ i, j, x, z, d });
      }
    }
    const geo = new THREE.BoxGeometry(SPACING - 0.1, 1, SPACING - 0.1);
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', map: texture('tiles'), roughness: 0.45 });
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // A kernel sitting on every tile.
    const kgeo = new THREE.SphereGeometry(0.5, 14, 10);
    const kernels = new THREE.InstancedMesh(kgeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }), list.length);
    kernels.castShadow = true;
    kernels.frustumCulled = false;
    kernels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const palette = ['#5b4a6e', '#4c3d5e'];
    this.tileMap = new Map();
    this.tiles = list.map((t, idx) => {
      const obj = new THREE.Object3D();
      obj.position.set(t.x, -0.5, t.z);
      obj.updateMatrix();
      const col = new Collider(obj, 'box', { half: new THREE.Vector3((SPACING - 0.1) / 2, 0.5, (SPACING - 0.1) / 2) });
      this.world.add(col);
      const base = new THREE.Color(palette[(t.i + t.j) & 1]);
      mesh.setMatrixAt(idx, obj.matrix);
      mesh.setColorAt(idx, base);
      // Kernels sit off-centre a little so the pan doesn't look like a grid of eggs.
      const kx = Math.sin(idx * 12.9898) * 0.45;
      const kz = Math.cos(idx * 78.233) * 0.45;
      const kr = (idx * 2.399) % TAU;
      const tile = { ...t, idx, col, base, kx, kz, kr, state: 'solid', windows: [], shown: '' };
      this.placeKernel(kernels, tile, 1, 0, 0);
      kernels.setColorAt(idx, KERNEL);
      this.tileMap.set(`${t.i},${t.j}`, tile);
      return tile;
    });
    this.tileMesh = mesh;
    this.kernelMesh = kernels;
    this.group.add(mesh);
    this.group.add(kernels);

    // The pan: a dark rim, a long handle, and the burner glowing underneath.
    const panMat = mat('#2e2638', { metalness: 0.4, roughness: 0.4 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(PAN_R + 1.6, 0.6, 12, 90), panMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.2;
    this.group.add(rim);
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(PAN_R + 1.6, PAN_R + 1.2, 2.6, 80, 1, true),
      new THREE.MeshStandardMaterial({ color: '#2e2638', metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide }),
    );
    wall.position.y = -1.1;
    this.group.add(wall);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 16), panMat);
    handle.position.set(0, 0.4, -(PAN_R + 9));
    handle.rotation.x = -0.12;
    this.group.add(handle);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 7), mat('#ff5fa2', { roughness: 0.6 }));
    grip.position.set(0, 1.2, -(PAN_R + 14));
    grip.rotation.x = -0.12;
    this.group.add(grip);
    const burner = new THREE.Mesh(
      new THREE.CylinderGeometry(PAN_R + 1, PAN_R + 1, 0.3, 64),
      mat('#ff7a1a', { emissive: '#ff4a00', emissiveIntensity: 0.9, roughness: 0.6 }),
    );
    burner.position.y = -4.2;
    this.group.add(burner);
    for (const r of [4, 8, 12]) {
      const flame = new THREE.Mesh(new THREE.TorusGeometry(r, 0.35, 8, 60), mat('#3ec6ff', { emissive: '#1f8bff', emissiveIntensity: 1 }));
      flame.rotation.x = Math.PI / 2;
      flame.position.y = -3.9;
      this.group.add(flame);
    }
    // A box of popcorn and a salt shaker beside the pan (decor).
    const box = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.4, 7, 8, 1, true), mat('#ff4f4f', { tex: 'stripes', roughness: 0.6 }));
    box.material.side = THREE.DoubleSide;
    box.position.set(PAN_R + 9, 1, 6);
    this.group.add(box);
    for (let k = 0; k < 14; k++) {
      const puff = this.makePopcorn();
      const a = k * 2.399;
      puff.position.set(PAN_R + 9 + Math.cos(a) * 1.8 * Math.sqrt(k / 14), 4.4 + (k % 3) * 0.35, 6 + Math.sin(a) * 1.8 * Math.sqrt(k / 14));
      puff.scale.setScalar(1.2);
      this.group.add(puff);
    }
    const shaker = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 6, 20), mat('#ffffff', { roughness: 0.3 }));
    shaker.position.set(-(PAN_R + 8), 0.5, 4);
    this.group.add(shaker);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 10, 0, TAU, 0, Math.PI / 2), mat('#c9cde0', { metalness: 0.5, roughness: 0.3 }));
    cap.position.set(-(PAN_R + 8), 3.5, 4);
    this.group.add(cap);
  }

  /** A fluffy popped kernel: a few cream blobs. */
  makePopcorn() {
    const g = new THREE.Group();
    const m = mat('#fff6dc', { roughness: 0.8 });
    for (const [x, y, z, r] of [
      [0, 0, 0, 0.55],
      [0.4, 0.2, 0.1, 0.42],
      [-0.35, 0.25, -0.15, 0.45],
      [0.05, 0.45, 0.3, 0.38],
      [0.1, -0.1, -0.4, 0.36],
    ]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m);
      b.position.set(x, y, z);
      g.add(b);
    }
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat('#ffb347'));
    hull.position.set(0, -0.35, 0.2);
    g.add(hull);
    return g;
  }

  placeKernel(mesh, t, s, jx, jz, lift = 0) {
    _o.position.set(t.x + t.kx + jx, 0.12 + lift, t.z + t.kz + jz);
    _o.rotation.set(0, t.kr, 0);
    _o.scale.set(0.8 * s, 0.6 * s, 0.65 * s);
    _o.updateMatrix();
    mesh.setMatrixAt(t.idx, _o.matrix);
  }

  /** Works out, from the seeded random numbers, when every kernel pops and the edge burns. */
  buildSchedule() {
    const rng = this.rng;
    for (const t of this.tiles) {
      t.end = Infinity; // when the burning edge takes it
      for (const e of EDGE) {
        if (t.d > e.r) {
          t.end = e.at + rng() * 0.8;
          break;
        }
      }
    }
    this.pops = [];
    this.bursts = [];
    let at = 6;
    while (at < this.timeLimit - 3) {
      const p = at / this.timeLimit;
      const first = !this.bursts.length;
      const clusters = first ? 2 : 1 + Math.floor(rng() * (2 + p * 3));
      const warn = first ? 2.6 : lerp(1.9, 1.3, p);
      for (let k = 0; k < clusters; k++) {
        const alive = this.tiles.filter((t) => t.end > at + 2);
        if (!alive.length) break;
        const c = alive[Math.floor(rng() * alive.length)];
        const R = SPACING * (first ? 1.1 : 1.2 + rng() * 1.3 + p * 0.8);
        this.bursts.push({ at: at - warn });
        for (const t of alive) {
          const dd = Math.hypot(t.x - c.x, t.z - c.z);
          if (dd > R) continue;
          // Kernels in a patch pop one after another, like real popcorn.
          const pop = at + rng() * 0.8 + dd * 0.06;
          const w = { warn: pop - warn, down: pop, up: pop + GONE, pop: true };
          if (t.windows.some((o) => w.warn < o.up + 0.8 && o.warn < w.up + 0.8)) continue;
          if (w.warn >= t.end - EDGE_WARN) continue;
          if (w.up + 0.5 > t.end - EDGE_WARN) {
            // It would barely come back before the edge burns it: just keep it gone.
            w.up = Infinity;
            t.end = w.down;
          }
          t.windows.push(w);
          this.pops.push({ at: pop, t });
        }
      }
      at += lerp(3.6, 2, p) + rng() * 1;
    }
    for (const t of this.tiles) {
      if (t.end < Infinity && !t.windows.some((w) => w.up === Infinity)) t.windows.push({ warn: t.end - EDGE_WARN, down: t.end, up: Infinity, pop: false });
      t.windows.sort((a, b) => a.warn - b.warn);
    }
    this.pops.sort((a, b) => a.at - b.at);
    this.popIndex = 0;
    this.burstIndex = 0;
    this.edgeIndex = 0;
    this.nextChange = -Infinity;
    this.lastEl = -Infinity;
  }

  buildPopcorn() {
    // A pool of popped kernels that fly up out of the pan.
    this.flying = [];
    for (let k = 0; k < 40; k++) {
      const g = this.makePopcorn();
      g.visible = false;
      this.group.add(g);
      this.flying.push({ g, at: -Infinity, x: 0, z: 0, vx: 0, vz: 0, spin: 0 });
    }
    this.flyNext = 0;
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
      if (el < w.up - RISE) return { state: 'gone', until: w.up - RISE, w };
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

  /** Is a kernel near (x, z) about to pop? (The bots' name for moving dangers.) */
  meteorDanger(x, z) {
    const el = this.elapsed();
    const t = this.tileMap.get(`${Math.round(x / SPACING)},${Math.round(z / SPACING)}`);
    if (!t) return 0;
    for (const w of t.windows) if (w.pop && el > w.warn - 0.8 && el < w.down + 0.2) return 1;
    return 0;
  }

  /** How bad a spot is for a bot to stand on. */
  pointDanger(x, z) {
    let d = this.meteorDanger(x, z);
    const t = this.tileAt(x, z);
    if (!t) d += 5;
    else if (t.state !== 'solid') d += 3;
    else if (t.end - this.elapsed() < 5) d += 1.5;
    return d;
  }

  physicsStep() {
    const el = this.elapsed();
    if (el >= this.nextChange || el < this.lastEl - 0.05) this.refreshTiles(el);
    this.lastEl = el;
    if (!this.started) return;
    while (this.edgeIndex < EDGE.length && el >= EDGE[this.edgeIndex].at - EDGE_WARN) {
      this.edgeIndex++;
      this.game.announce('The edge of the pan is burning!');
    }
    while (this.burstIndex < this.bursts.length && el >= this.bursts[this.burstIndex].at) {
      if (this.burstIndex === 0) this.game.announce('Kernels are heating up! Get off the glowing ones!');
      this.burstIndex++;
    }
    while (this.popIndex < this.pops.length && el >= this.pops[this.popIndex].at) {
      this.pop(this.pops[this.popIndex].t, this.pops[this.popIndex].at);
      this.popIndex++;
    }
  }

  /** A kernel pops: anyone standing on it is flung into the air. */
  pop(t, at) {
    const game = this.game;
    const half = SPACING / 2 + 0.25;
    let hit = false;
    for (const c of game.chars) {
      if (!c.active || c.eliminated) continue;
      if (Math.abs(c.pos.x - t.x) > half || Math.abs(c.pos.z - t.z) > half) continue;
      const up = c.pos.y - c.radius;
      if (up < -0.3 || up > 0.8) continue;
      // Away from the middle of the tile; straight off a hash if you're dead centre.
      _v.set(c.pos.x - t.x, 0, c.pos.z - t.z);
      if (_v.lengthSq() < 0.04) {
        const a = t.idx * 2.399 + at * 1.7;
        _v.set(Math.cos(a), 0, Math.sin(a));
      }
      c.knockback(_v.normalize(), 2.5, 12.5, 0.5);
      hit = true;
    }
    // A popped kernel flies off.
    const f = this.flying[this.flyNext];
    this.flyNext = (this.flyNext + 1) % this.flying.length;
    const a = t.idx * 1.37 + at * 3.1;
    Object.assign(f, { at, x: t.x + t.kx, z: t.z + t.kz, vx: Math.cos(a) * 2.2, vz: Math.sin(a) * 2.2, spin: 3 + (t.idx % 5) });
    _p.set(t.x, 0.4, t.z);
    game.particles.emit('puff', _p, 8, {
      speed: 4,
      up: 3,
      spread: 0.6,
      life: [0.3, 0.6],
      size: [0.35, 0.7],
      colors: ['#fff6dc', '#ffffff', '#ffd23f'],
      gravity: 2,
      drag: 3,
      grow: 0.5,
    });
    const pc = game.playerChar;
    if (hit || (pc && Math.hypot(pc.pos.x - t.x, pc.pos.z - t.z) < 9)) game.sfx('pop', { pos: _p.clone(), isPlayer: false });
  }

  update() {
    const el = this.elapsed();
    const mesh = this.tileMesh;
    const kern = this.kernelMesh;
    let dirty = false;
    for (const t of this.tiles) {
      const s = t.state;
      if (s === 'solid' && t.shown === 'solid') continue;
      _o.position.set(t.x, -0.5, t.z);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(1, 1, 1);
      _col.copy(t.base);
      const w = t.w;
      let ks = 1;
      let jx = 0;
      let jz = 0;
      let lift = 0;
      const kc = _p.set(KERNEL.r, KERNEL.g, KERNEL.b);
      if (s === 'cracking') {
        const left = w ? w.down - el : 1;
        const f = 0.5 + 0.5 * Math.sin(el * lerp(34, 12, clamp(left / 2, 0, 1)));
        if (w && w.pop) {
          // Heating up: the tile glows, the kernel jiggles and swells.
          const heat = 1 - clamp(left / 2.2, 0, 1);
          _col.lerp(HOT, 0.4 + 0.5 * f);
          jx = Math.sin(el * 51 + t.idx) * 0.08 * (0.3 + heat);
          jz = Math.cos(el * 47 + t.idx) * 0.08 * (0.3 + heat);
          lift = Math.abs(Math.sin(el * 23 + t.idx)) * 0.12 * heat;
          ks = 1 + heat * 0.35;
          kc.set(1, lerp(0.82, 0.45, heat), lerp(0.25, 0.1, heat));
        } else {
          // The edge scorching.
          _col.lerp(SCORCH, 0.4 + 0.5 * f);
          _o.position.x += Math.sin(el * 47 + t.idx) * 0.03;
          kc.set(0.35, 0.22, 0.12);
        }
      } else if (s === 'falling') {
        const k = w ? el - w.down : 0;
        _o.position.y -= 14 * k * k;
        _col.lerp(w && w.pop ? HOT : SCORCH, 0.6);
        ks = 0;
      } else if (s === 'gone') {
        _o.scale.set(0.001, 0.001, 0.001);
        ks = 0;
      } else if (s === 'rising') {
        const k = w ? clamp((w.up - el) / RISE, 0, 1) : 0;
        _o.position.y -= 5 * k * k;
        ks = 1 - k;
        lift = -5 * k * k;
      }
      _o.updateMatrix();
      mesh.setMatrixAt(t.idx, _o.matrix);
      mesh.setColorAt(t.idx, _col);
      this.placeKernel(kern, t, Math.max(ks, 0.001), jx, jz, lift);
      kern.setColorAt(t.idx, _col.setRGB(kc.x, kc.y, kc.z));
      t.shown = s;
      dirty = true;
    }
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      kern.instanceMatrix.needsUpdate = true;
      kern.instanceColor.needsUpdate = true;
    }
    for (const f of this.flying) {
      const u = el - f.at;
      const show = u >= 0 && u < 2.2;
      f.g.visible = show;
      if (!show) continue;
      f.g.position.set(f.x + f.vx * u, 0.4 + 13 * u - 9 * u * u, f.z + f.vz * u);
      f.g.rotation.set(u * f.spin, u * f.spin * 0.7, 0);
      f.g.scale.setScalar(0.5 + Math.min(1, u * 5) * 0.9);
    }
  }
}
