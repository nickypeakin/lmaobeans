import * as THREE from 'three';
import { clamp, damp } from './utils.js';
import { collideSphere } from './physics.js';

const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _look = new THREE.Vector3();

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
  }

  snap(pos, yaw = this.yaw) {
    this.yaw = yaw;
    this.target.copy(pos);
    this.curDist = this.dist;
    this.apply(0, null);
  }

  update(dt, pos, input, world = null) {
    if (input) {
      const look = input.consumeLook();
      this.yaw -= look.x * 0.0026;
      this.pitch = clamp(this.pitch + look.y * 0.002, -0.2, 1.15);
      if (input.keys.has('KeyQ')) this.yaw += 2.4 * dt;
      if (input.keys.has('KeyE')) this.yaw -= 2.4 * dt;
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

  apply(dt, world) {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const t = this.target;
    _look.set(t.x, t.y + 1.2, t.z);
    _dir.set(-fx * cp, sp, -fz * cp);
    let want = this.dist;
    if (world) want = this.probe(world, _look, _dir, this.dist);
    // Pull in instantly, ease back out.
    this.curDist = want < this.curDist || dt === 0 ? want : damp(this.curDist, want, 4, dt);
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
