import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { texture, radialGlowTexture } from '../materials.js';
import { Collider } from '../physics.js';
import { clamp, lerp, rand, pick, TAU } from '../utils.js';

export const SHOCK_R = 3.3;
const RED = new THREE.Color('#ff2d3d');
const _o = new THREE.Object3D();
const _col = new THREE.Color();
const _v = new THREE.Vector3();

/** Round 2: survival on a tiled island that meteors smash apart while the edges crumble. */
export class MeteorMayhem extends Level {
  static title = 'Meteor Mayhem';
  static blurb = 'Meteors smash the island while its edges crumble away.';

  constructor(game) {
    super(game);
    this.name = MeteorMayhem.title;
    this.type = 'survival';
    this.desc = 'Meteors are smashing the island to bits and the edges are crumbling away. Stay on your feet!';
    this.killY = -6;
    this.timeLimit = 75;
    this.lighting = { sky: '#e6d8ff', ground: '#ff9e7a', hemi: 1.25, sun: '#ffd9b5', sunI: 2.4 };
    buildEnvironment(this, {
      top: '#1d1458',
      mid: '#8a5ad8',
      bottom: '#ffb08a',
      fog: '#9a72e0',
      fogNear: 80,
      fogFar: 420,
      goo: '#3ce0c8',
      gooY: -24,
      center: new THREE.Vector3(0, 0, 0),
      stars: true,
      decor: ['#ffd23f', '#ff8a3d', '#ff5fa2', '#3ce0c8'],
    });
    this.meteors = [];
    this.meteorSeq = 0;
    this.seenMeteors = new Set();
    this.netClient = false; // party member: meteors come from the host
    this.shockwaves = [];
    this.activeTiles = [];
    this.tileMap = new Map();
    this.meteorTimer = 2.5;
    this.shrinkTimes = [14, 26, 38, 50, 62];
    this.shrinkRadii = [14.2, 11.6, 9.2, 6.8, 4.6];
    this.shrinkIndex = 0;

    this.meteorGeo = new THREE.IcosahedronGeometry(1.1, 1);
    this.meteorMat = new THREE.MeshStandardMaterial({ color: '#5a3a33', emissive: '#ff4d00', emissiveIntensity: 0.55, flatShading: true, roughness: 0.8 });
    this.glowMat = new THREE.SpriteMaterial({ map: radialGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.indFillGeo = new THREE.CircleGeometry(SHOCK_R, 40);
    this.indRingGeo = new THREE.RingGeometry(SHOCK_R - 0.18, SHOCK_R, 48);
    this.indFillMat = new THREE.MeshBasicMaterial({ color: '#ff2d3d', transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.indRingMat = new THREE.MeshBasicMaterial({ color: '#ff2d3d', transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.shockGeo = new THREE.RingGeometry(0.8, 1, 48);

    this.buildIsland();

    this.spawns = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU;
      const r = k % 2 ? 6.5 : 10;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.spawns.push({ x, y: 0.6, z, facing: Math.atan2(-x, -z) });
    }
    this.introPath = [
      [new THREE.Vector3(32, 20, 0), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(0, 24, 32), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(-30, 16, 4), new THREE.Vector3(0, 0, 0)],
      [new THREE.Vector3(-6, 10, -24), new THREE.Vector3(0, 0, 0)],
    ];
  }

  buildIsland() {
    const list = [];
    for (let i = -8; i <= 8; i++) {
      for (let j = -8; j <= 8; j++) {
        const x = i * 2;
        const z = j * 2;
        const d = Math.hypot(x, z);
        if (d <= 16.4) list.push({ i, j, x, z, d });
      }
    }
    const geo = new THREE.BoxGeometry(1.9, 1, 1.9);
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', map: texture('tiles'), roughness: 0.55 });
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const palette = ['#ffd166', '#ff8fab', '#8ecae6', '#b9f6a8', '#cdb4ff', '#ffb38a', '#9ee6e0'];
    this.tiles = list.map((t, idx) => {
      const obj = new THREE.Object3D();
      obj.position.set(t.x, -0.5, t.z);
      obj.updateMatrix();
      const col = new Collider(obj, 'box', { half: new THREE.Vector3(0.95, 0.5, 0.95) });
      this.world.add(col);
      const base = new THREE.Color(palette[Math.floor(t.d / 2.4) % palette.length]);
      if ((t.i + t.j) & 1) base.offsetHSL(0, 0, -0.06);
      mesh.setMatrixAt(idx, obj.matrix);
      mesh.setColorAt(idx, base);
      const tile = { ...t, idx, col, base, state: 'solid', timer: 0, y: -0.5, vy: 0, rx: 0, rz: 0, spin: 0 };
      this.tileMap.set(`${t.i},${t.j}`, tile);
      return tile;
    });
    this.tileMesh = mesh;
    this.group.add(mesh);

    // decorative rim + underside glow
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(17.4, 0.35, 10, 80),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ff8a3d', emissiveIntensity: 0.6 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -1.6;
    this.group.add(rim);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialGlowTexture('rgba(255,180,120,0.6)', 'rgba(255,80,160,0)'), depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }),
    );
    glow.scale.set(70, 70, 1);
    glow.position.y = -14;
    this.group.add(glow);
  }

  tileAt(x, z) {
    const t = this.tileMap.get(`${Math.round(x / 2)},${Math.round(z / 2)}`);
    return t && t.state !== 'gone' ? t : null;
  }

  solidTiles() {
    if (this._solidFrame !== this.time) {
      this._solid = this.tiles.filter((t) => t.state === 'solid');
      this._solidFrame = this.time;
    }
    return this._solid;
  }

  meteorDanger(x, z) {
    let n = 0;
    for (const m of this.meteors) {
      const d = Math.hypot(m.target.x - x, m.target.z - z);
      if (d < SHOCK_R + 0.8) n++;
    }
    return n;
  }

  /** How bad a spot is for a bot to stand on. */
  pointDanger(x, z) {
    let d = this.meteorDanger(x, z);
    const t = this.tileAt(x, z);
    if (!t) d += 5;
    else if (t.state !== 'solid') d += 3;
    const next = this.shrinkRadii[this.shrinkIndex];
    const tNext = this.shrinkTimes[this.shrinkIndex];
    if (next !== undefined && this.started && tNext - (this.time - this.startTime) < 5 && Math.hypot(x, z) > next - 0.5) d += 1.5;
    return d;
  }

  crack(tile, delay) {
    if (tile.state !== 'solid') return;
    tile.state = 'cracking';
    tile.timer = delay;
    this.activeTiles.push(tile);
  }

  spawnMeteor(elapsed) {
    const solid = this.solidTiles();
    if (!solid.length) return;
    let tx;
    let tz;
    const alive = this.game.chars.filter((c) => c.active && !c.eliminated);
    if (alive.length && Math.random() < 0.42) {
      const c = pick(alive);
      tx = c.pos.x + rand(-2.5, 2.5);
      tz = c.pos.z + rand(-2.5, 2.5);
    } else {
      const t = pick(solid);
      tx = t.x + rand(-0.8, 0.8);
      tz = t.z + rand(-0.8, 0.8);
    }
    this.addMeteor(++this.meteorSeq, tx, tz, tx + rand(-16, 16), tz + rand(-16, 16), this.time, rand(1.5, 1.9) - Math.min(0.4, elapsed * 0.006));
  }

  /** One falling meteor (t0 = level time it started falling). */
  addMeteor(id, tx, tz, fx, fz, t0, dur) {
    this.seenMeteors.add(id);
    const m = {
      id,
      target: new THREE.Vector3(tx, 0, tz),
      from: new THREE.Vector3(fx, 44, fz),
      t: Math.max(0, this.time - t0),
      t0,
      dur,
    };
    m.mesh = new THREE.Mesh(this.meteorGeo, this.meteorMat);
    m.mesh.castShadow = true;
    m.mesh.position.copy(m.from);
    const glow = new THREE.Sprite(this.glowMat);
    glow.scale.set(5, 5, 1);
    m.mesh.add(glow);
    m.ind = new THREE.Group();
    m.ind.position.set(tx, 0.05, tz);
    const ring = new THREE.Mesh(this.indRingGeo, this.indRingMat);
    ring.rotation.x = -Math.PI / 2;
    m.fill = new THREE.Mesh(this.indFillGeo, this.indFillMat);
    m.fill.rotation.x = -Math.PI / 2;
    m.fill.scale.setScalar(0.01);
    m.ind.add(ring, m.fill);
    this.group.add(m.mesh, m.ind);
    this.meteors.push(m);
  }

  /** Party member: take the host's meteors ([id, tx, tz, fx, fz, t0, dur], x10 / x100). */
  syncMeteors(list) {
    if (!Array.isArray(list)) return;
    for (const a of list.slice(0, 40)) {
      if (!Array.isArray(a) || a.length < 7) continue;
      const n = a.map((v) => Number(v) || 0);
      const id = n[0];
      if (this.seenMeteors.has(id)) continue;
      const lim = (v) => clamp(v / 10, -60, 60);
      const t0 = n[5] / 100;
      const dur = clamp(n[6] / 100, 0.5, 3);
      // Already landed by our clock: the tile sync covers the damage.
      if (this.time - t0 > dur + 0.3) {
        this.seenMeteors.add(id);
        continue;
      }
      this.addMeteor(id, lim(n[1]), lim(n[2]), lim(n[3]), lim(n[4]), t0, dur);
    }
  }

  impact(m) {
    m.mesh.removeFromParent();
    m.ind.removeFromParent();
    const p = m.target;
    const game = this.game;
    game.particles.emit('puff', { x: p.x, y: 0.4, z: p.z }, 26, {
      speed: 9,
      up: 5,
      spread: 0.6,
      life: [0.5, 1.1],
      size: [0.6, 1.2],
      colors: ['#ffb347', '#ff6a3d', '#ffd166', '#7a6680'],
      gravity: -3,
      drag: 2.8,
      grow: 0.6,
    });
    game.particles.emit('spark', { x: p.x, y: 0.5, z: p.z }, 14, {
      speed: 12,
      up: 10,
      life: [0.4, 0.8],
      size: [0.15, 0.3],
      colors: ['#ffd23f', '#ff8a3d'],
      gravity: -20,
      drag: 1,
    });
    const sw = new THREE.Mesh(this.shockGeo, new THREE.MeshBasicMaterial({ color: '#fff1c2', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    sw.rotation.x = -Math.PI / 2;
    sw.position.set(p.x, 0.15, p.z);
    this.group.add(sw);
    this.shockwaves.push({ mesh: sw, t: 0 });
    game.onExplosion(p);

    for (const c of game.chars) {
      if (!c.active || c.eliminated) continue;
      const dx = c.pos.x - p.x;
      const dz = c.pos.z - p.z;
      const d = Math.hypot(dx, dz);
      const dy = c.pos.y - p.y;
      if (d < SHOCK_R && dy > -1 && dy < 3.5) {
        _v.set(dx, 0, dz);
        if (d < 0.05) _v.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        _v.normalize();
        c.knockback(_v, lerp(10, 4, d / SHOCK_R), 6.5, 0.9);
      }
    }
    for (const t of this.tiles) {
      if (t.state === 'solid' && Math.hypot(t.x - p.x, t.z - p.z) < 1.25) this.crack(t, rand(0.3, 0.55));
    }
  }

  physicsStep(dt) {
    if (!this.started) return;
    const el = this.time - this.startTime;
    while (this.shrinkIndex < this.shrinkTimes.length && el >= this.shrinkTimes[this.shrinkIndex]) {
      const R = this.shrinkRadii[this.shrinkIndex];
      for (const t of this.tiles) if (t.state === 'solid' && t.d > R) this.crack(t, 1.2 + this.rng() * 0.8);
      this.shrinkIndex++;
      this.game.announce('The edge is crumbling!');
    }
    this.meteorTimer -= dt;
    if (this.meteorTimer <= 0 && !this.netClient) {
      this.spawnMeteor(el);
      if (el > 35 && Math.random() < 0.35) this.spawnMeteor(el);
      this.meteorTimer = lerp(1.6, 0.55, clamp(el / 60, 0, 1)) * rand(0.75, 1.25);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t += dt;
      if (m.t >= m.dur) {
        this.impact(m);
        this.meteors.splice(i, 1);
      }
    }
    for (let k = this.activeTiles.length - 1; k >= 0; k--) {
      const t = this.activeTiles[k];
      if (t.state === 'cracking') {
        t.timer -= dt;
        if (t.timer <= 0) {
          t.state = 'falling';
          t.col.enabled = false;
          t.vy = rand(-1, 0);
          t.rx = rand(-1.5, 1.5);
          t.rz = rand(-1.5, 1.5);
        }
      } else if (t.state === 'falling') {
        t.vy -= 25 * dt;
        t.y += t.vy * dt;
        t.spin += dt;
        if (t.y < -45) t.state = 'gone';
      }
    }
  }

  update(dt) {
    const tNow = this.time;
    const mesh = this.tileMesh;
    let dirty = false;
    for (let k = this.activeTiles.length - 1; k >= 0; k--) {
      const t = this.activeTiles[k];
      _o.position.set(t.x, t.y, t.z);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(1, 1, 1);
      if (t.state === 'cracking') {
        _o.position.x += Math.sin(tNow * 47 + t.idx) * 0.05;
        _o.position.z += Math.cos(tNow * 53 + t.idx) * 0.05;
        const f = 0.5 + 0.5 * Math.sin(tNow * 24);
        mesh.setColorAt(t.idx, _col.copy(t.base).lerp(RED, 0.35 + 0.5 * f));
      } else if (t.state === 'falling') {
        _o.rotation.set(t.rx * t.spin, 0, t.rz * t.spin);
        mesh.setColorAt(t.idx, _col.copy(t.base).lerp(RED, 0.5).multiplyScalar(0.8));
      } else if (t.state === 'gone') {
        _o.scale.set(0, 0, 0);
        this.activeTiles.splice(k, 1);
      }
      _o.updateMatrix();
      mesh.setMatrixAt(t.idx, _o.matrix);
      dirty = true;
    }
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }

    for (const m of this.meteors) {
      const k = clamp(m.t / m.dur, 0, 1);
      const e = k * k;
      m.mesh.position.lerpVectors(m.from, m.target, e);
      m.mesh.rotation.x += dt * 3;
      m.mesh.rotation.y += dt * 2;
      m.fill.scale.setScalar(Math.max(0.01, k));
      if (Math.random() < 0.7) {
        this.game.particles.emit('puff', m.mesh.position, 1, {
          speed: 0.5,
          up: 0.5,
          spread: 0.5,
          life: [0.3, 0.6],
          size: [0.5, 0.9],
          colors: ['#ff8a3d', '#ffb347', '#8a7a90'],
          gravity: 1,
          drag: 2,
          grow: 0.5,
        });
      }
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.t += dt;
      const k = s.t / 0.45;
      s.mesh.scale.setScalar(0.5 + k * SHOCK_R * 1.3);
      s.mesh.material.opacity = Math.max(0, 0.9 * (1 - k));
      if (k >= 1) {
        s.mesh.removeFromParent();
        s.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
      }
    }
  }
}
