import * as THREE from 'three';
import { clamp, damp } from './utils.js';
import { collideSphere } from './physics.js';

const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _look = new THREE.Vector3();
const _bd = new THREE.Vector3();
const AXES = ['x', 'y', 'z'];
const DODGES = [0.08, -0.08, 0.16, -0.14, 0.26, -0.2, 0.38, 0.52, 0.68, 0.85];

/** Does the segment from o along unit d, between 0.6 and maxT, pass through box b (grown by pad)? */
function segHitsBox(o, d, maxT, b, pad = 0.35) {
  let t0 = 0.6;
  let t1 = maxT;
  for (const a of AXES) {
    const lo = b.min[a] - pad;
    const hi = b.max[a] + pad;
    if (Math.abs(d[a]) < 1e-8) {
      if (o[a] < lo || o[a] > hi) return false;
      continue;
    }
    let ta = (lo - o[a]) / d[a];
    let tb = (hi - o[a]) / d[a];
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

/** Third-person orbit camera that trails a target. Yaw 0 looks down +Z. */
export class FollowCamera {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.3;
    this.dist = 9.5;
    this.curDist = 9.5;
    this.target = new THREE.Vector3();
    this.shake = 0;
    this.dodge = 0; // extra pitch to see over (or under) a sign
    this.blockers = null;
  }

  snap(pos, yaw = this.yaw) {
    this.yaw = yaw;
    this.target.copy(pos);
    this.curDist = this.dist;
    this.apply(0, null);
  }

  update(dt, pos, input, world = null, blockers = null) {
    this.blockers = blockers;
    if (input) {
      const look = input.consumeLook();
      this.yaw -= look.x * 0.0026;
      this.pitch = clamp(this.pitch + look.y * 0.002, -0.2, 1.15);
      this.yaw += input.turn() * 2.4 * dt;
    }
    // Big jumps (respawns) snap instead of swooping across the map.
    if (this.target.distanceToSquared(pos) > 30 * 30) this.target.copy(pos);
    this.target.x = damp(this.target.x, pos.x, 12, dt);
    this.target.z = damp(this.target.z, pos.z, 12, dt);
    this.target.y = damp(this.target.y, pos.y, 7, dt);
    this.apply(dt, world);
  }

  /** Distance along the boom before it would poke into level geometry. */
  probe(world, origin, dir, maxD) {
    const steps = 14;
    const cols = world.colliders;
    for (let s = 2; s <= steps; s++) {
      const t = (s / steps) * maxD;
      _p.copy(origin).addScaledVector(dir, t);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c.enabled || c.dynamic || c.hazard || c.bumper) continue;
        const dx = c.center.x - _p.x;
        const dy = c.center.y - _p.y;
        const dz = c.center.z - _p.z;
        const b = c.bound + 0.4;
        if (dx * dx + dy * dy + dz * dz > b * b) continue;
        if (collideSphere(_p, 0.4, c, _n) > 0) return Math.max(2, ((s - 1) / steps) * maxD);
      }
    }
    return maxD;
  }

  /** Would the boom at this pitch pass through a sign? */
  blocked(pitch) {
    const cp = Math.cos(pitch);
    _bd.set(-Math.sin(this.yaw) * cp, Math.sin(pitch), -Math.cos(this.yaw) * cp);
    for (const b of this.blockers) if (segHitsBox(_look, _bd, this.dist, b)) return true;
    return false;
  }

  apply(dt, world) {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const t = this.target;
    _look.set(t.x, t.y + 1.2, t.z);
    // A sign between us and the peanut: swing up over it (or dip under), as little as needed.
    let want = 0;
    if (this.blockers && this.blockers.length && this.blocked(this.pitch)) {
      want = this.dodge;
      const order = [...DODGES].sort((a, b) => Math.abs(a - this.dodge) - Math.abs(b - this.dodge));
      for (const off of order) {
        const p = this.pitch + off;
        if (p < -0.18 || p > 1.4) continue;
        if (!this.blocked(p)) {
          want = off;
          break;
        }
      }
    }
    this.dodge = dt === 0 ? want : damp(this.dodge, want, 7, dt);
    const pitch = clamp(this.pitch + this.dodge, -0.18, 1.4);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    _dir.set(-fx * cp, sp, -fz * cp);
    let reach = this.dist;
    if (world) reach = this.probe(world, _look, _dir, this.dist);
    // Pull in instantly, ease back out.
    this.curDist = reach < this.curDist || dt === 0 ? reach : damp(this.curDist, reach, 4, dt);
    const c = this.camera;
    c.position.copy(_look).addScaledVector(_dir, this.curDist);
    if (this.shake > 0) {
      const s = this.shake * 0.6;
      c.position.x += (Math.random() - 0.5) * s;
      c.position.y += (Math.random() - 0.5) * s;
      c.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    c.lookAt(_look);
  }
}
