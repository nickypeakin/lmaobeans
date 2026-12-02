import * as THREE from 'three';
import { clamp, damp } from './utils.js';

/** Third-person orbit camera that trails a target. Yaw 0 looks down +Z. */
export class FollowCamera {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.3;
    this.dist = 9.5;
    this.target = new THREE.Vector3();
    this.shake = 0;
  }

  snap(pos, yaw = this.yaw) {
    this.yaw = yaw;
    this.target.copy(pos);
    this.apply(0);
  }

  update(dt, pos, input) {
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
    this.apply(dt);
  }

  apply(dt) {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const c = this.camera;
    const t = this.target;
    c.position.set(t.x - fx * cp * this.dist, t.y + 1.2 + sp * this.dist, t.z - fz * cp * this.dist);
    if (this.shake > 0) {
      const s = this.shake * 0.6;
      c.position.x += (Math.random() - 0.5) * s;
      c.position.y += (Math.random() - 0.5) * s;
      c.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    c.lookAt(t.x, t.y + 1.2, t.z);
  }
}
