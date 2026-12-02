import * as THREE from 'three';
import { rand, pick, TAU } from './utils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

class System {
  constructor(scene, geometry, material, n) {
    this.n = n;
    this.mesh = new THREE.InstancedMesh(geometry, material, n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.rot = new Float32Array(n * 3);
    this.rv = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.size = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.cursor = 0;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, _m);
      this.mesh.setColorAt(i, _c.set('#ffffff'));
    }
    scene.add(this.mesh);
  }

  spawn(x, y, z, vx, vy, vz, life, size, color, grav, drag, grow, spin) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    const k = i * 3;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = z;
    this.vel[k] = vx;
    this.vel[k + 1] = vy;
    this.vel[k + 2] = vz;
    this.rot[k] = rand(0, TAU);
    this.rot[k + 1] = rand(0, TAU);
    this.rot[k + 2] = rand(0, TAU);
    this.rv[k] = rand(-spin, spin);
    this.rv[k + 1] = rand(-spin, spin);
    this.rv[k + 2] = rand(-spin, spin);
    this.life[i] = life;
    this.max[i] = life;
    this.size[i] = size;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.grow[i] = grow;
    this.mesh.setColorAt(i, _c.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.max[i] > 0) {
          this.max[i] = 0;
          _m.makeScale(0, 0, 0);
          this.mesh.setMatrixAt(i, _m);
          dirty = true;
        }
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3;
      const dk = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= dk;
      this.vel[k + 1] = this.vel[k + 1] * dk + this.grav[i] * dt;
      this.vel[k + 2] *= dk;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      this.rot[k] += this.rv[k] * dt;
      this.rot[k + 1] += this.rv[k + 1] * dt;
      this.rot[k + 2] += this.rv[k + 2] * dt;
      const f = Math.max(0, this.life[i] / this.max[i]);
      const s = this.size[i] * Math.min(1, f / 0.3) * (1 + this.grow[i] * (1 - f));
      _p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
      _q.setFromEuler(_e.set(this.rot[k], this.rot[k + 1], this.rot[k + 2]));
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.max.fill(1);
    this.update(0);
  }
}

export class Particles {
  constructor(scene) {
    this.puff = new System(scene, new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 500);
    this.confetti = new System(
      scene,
      new THREE.PlaneGeometry(0.26, 0.15),
      new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }),
      700,
    );
    this.spark = new System(
      scene,
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: '#ffcc33', emissiveIntensity: 0.6 }),
      200,
    );
  }

  emit(type, p, count, o = {}) {
    const sys = this[type];
    const {
      speed = 3,
      up = 2,
      spread = 0.3,
      life = [0.5, 1],
      size = [0.2, 0.4],
      colors = ['#ffffff'],
      gravity = -6,
      drag = 1.5,
      grow = 0,
      spin = 6,
    } = o;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * TAU;
      const r = Math.random() * speed;
      sys.spawn(
        p.x + rand(-spread, spread),
        p.y + rand(-spread, spread),
        p.z + rand(-spread, spread),
        Math.cos(a) * r,
        up * rand(0.4, 1.2),
        Math.sin(a) * r,
        rand(life[0], life[1]),
        rand(size[0], size[1]),
        pick(colors),
        gravity,
        drag,
        grow,
        spin,
      );
    }
  }

  confettiBurst(p, count = 60) {
    this.emit('confetti', p, count, {
      speed: 6,
      up: 9,
      spread: 0.4,
      life: [1.4, 2.6],
      size: [0.8, 1.2],
      colors: ['#ff5fa2', '#ffd23f', '#3ec6ff', '#7b5cff', '#4be3a1', '#ff8a3d', '#ffffff'],
      gravity: -7,
      drag: 1.4,
      spin: 10,
    });
  }

  update(dt) {
    this.puff.update(dt);
    this.confetti.update(dt);
    this.spark.update(dt);
  }

  clear() {
    this.puff.clear();
    this.confetti.clear();
    this.spark.clear();
  }
}
