import * as THREE from 'three';
import { clamp } from './utils.js';

const _l = new THREE.Vector3();
const _c = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _mi = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);

/**
 * A collision shape attached to an Object3D. The object must be a direct child of an
 * un-transformed group (so its local matrix is its world matrix) and must not be scaled.
 *
 * shape: 'box' (half extents), 'cyl' (vertical cylinder: radius + halfHeight) or 'sphere'.
 * poseAt(t, pos, quat): makes the collider kinematic, driven purely by time. Because it is
 * a pure function, bots can ask where an obstacle will be in the future.
 */
export class Collider {
  constructor(object, shape, opts = {}) {
    this.object = object;
    this.shape = shape;
    this.half = new THREE.Vector3().copy(opts.half || new THREE.Vector3(0.5, 0.5, 0.5));
    this.radius = opts.radius ?? 0.5;
    this.halfHeight = opts.halfHeight ?? 0.5;
    this.poseAt = opts.poseAt || null;
    this.dynamic = !!opts.dynamic;
    this.velocity = new THREE.Vector3();
    this.knock = opts.knock ?? 0; // knockback multiplier when it hits a character
    this.bumper = opts.bumper ?? 0; // bouncy obstacle: launch speed
    this.bounce = opts.bounce ?? 0; // bounce pad: upward launch speed
    this.hazard = opts.hazard ?? this.knock > 0; // bots try to avoid / jump it
    this.ground = opts.ground ?? true; // can be found by ground probes
    this.enabled = true;
    this.tag = opts.tag ?? null;
    this.matrix = new THREE.Matrix4();
    this.inv = new THREE.Matrix4();
    this.prev = new THREE.Matrix4();
    this.prevInv = new THREE.Matrix4();
    this.center = new THREE.Vector3();
    this.bound =
      shape === 'box' ? this.half.length() : shape === 'cyl' ? Math.hypot(this.radius, this.halfHeight) : this.radius;
    this.sync();
    this.savePrev();
  }

  get moving() {
    return this.poseAt !== null || this.dynamic;
  }

  sync() {
    this.object.updateMatrixWorld(true);
    this.matrix.copy(this.object.matrixWorld);
    this.inv.copy(this.matrix).invert();
    this.center.setFromMatrixPosition(this.matrix);
  }

  savePrev() {
    this.prev.copy(this.matrix);
    this.prevInv.copy(this.inv);
  }

  /** Velocity of the material point currently at p. */
  pointVelocity(p, dt, out) {
    if (this.dynamic) return out.copy(this.velocity);
    if (!this.poseAt || dt <= 0) return out.set(0, 0, 0);
    out.copy(p).applyMatrix4(this.inv).applyMatrix4(this.prev);
    return out.subVectors(p, out).divideScalar(dt);
  }

  /** Moves p rigidly along with this collider's motion over the last step. */
  carry(p) {
    p.applyMatrix4(this.prevInv).applyMatrix4(this.matrix);
  }

  matrixAt(t, out) {
    if (!this.poseAt) return out.copy(this.matrix);
    this.poseAt(t, _pos, _quat);
    return out.compose(_pos, _quat, _one);
  }
}

/**
 * Sphere vs collider. Returns penetration depth (> 0 on contact) and writes the
 * push-out normal (world space) into outN.
 */
export function collideSphere(p, r, col, outN) {
  if (col.shape === 'sphere') {
    _l.subVectors(p, col.center);
    const d = _l.length();
    const R = col.radius + r;
    if (d >= R) return 0;
    if (d < 1e-6) outN.set(0, 1, 0);
    else outN.copy(_l).divideScalar(d);
    return R - d;
  }
  _l.copy(p).applyMatrix4(col.inv);
  if (col.shape === 'box') {
    const h = col.half;
    _c.set(clamp(_l.x, -h.x, h.x), clamp(_l.y, -h.y, h.y), clamp(_l.z, -h.z, h.z));
    _c.subVectors(_l, _c);
    const d2 = _c.lengthSq();
    if (d2 > r * r) return 0;
    let depth;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      _c.divideScalar(d);
      depth = r - d;
    } else {
      const px = h.x - Math.abs(_l.x);
      const py = h.y - Math.abs(_l.y);
      const pz = h.z - Math.abs(_l.z);
      if (py <= px && py <= pz) {
        _c.set(0, Math.sign(_l.y) || 1, 0);
        depth = py + r;
      } else if (px <= pz) {
        _c.set(Math.sign(_l.x) || 1, 0, 0);
        depth = px + r;
      } else {
        _c.set(0, 0, Math.sign(_l.z) || 1);
        depth = pz + r;
      }
    }
    outN.copy(_c).transformDirection(col.matrix);
    return depth;
  }
  if (col.shape === 'cyl') {
    const R = col.radius;
    const hh = col.halfHeight;
    const rl = Math.hypot(_l.x, _l.z);
    const cy = clamp(_l.y, -hh, hh);
    let cx = _l.x;
    let cz = _l.z;
    if (rl > R) {
      cx *= R / rl;
      cz *= R / rl;
    }
    _c.set(_l.x - cx, _l.y - cy, _l.z - cz);
    const d2 = _c.lengthSq();
    if (d2 > r * r) return 0;
    let depth;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      _c.divideScalar(d);
      depth = r - d;
    } else {
      const ps = R - rl;
      const pv = hh - Math.abs(_l.y);
      if (pv <= ps) {
        _c.set(0, Math.sign(_l.y) || 1, 0);
        depth = pv + r;
      } else {
        if (rl > 1e-6) _c.set(_l.x / rl, 0, _l.z / rl);
        else _c.set(1, 0, 0);
        depth = ps + r;
      }
    }
    outN.copy(_c).transformDirection(col.matrix);
    return depth;
  }
  return 0;
}

/** Downward ray against one collider using the given matrices. Returns hit height or null. */
function rayDown(c, M, I, x, y, z) {
  _o.set(x, y, z).applyMatrix4(I);
  _d.set(0, -1, 0).transformDirection(I);
  if (c.shape === 'box') {
    const h = c.half;
    let tmin = -Infinity;
    let tmax = Infinity;
    for (const a of ['x', 'y', 'z']) {
      const o = _o[a];
      const d = _d[a];
      const hh = h[a];
      if (Math.abs(d) < 1e-8) {
        if (o < -hh || o > hh) return null;
      } else {
        let t1 = (-hh - o) / d;
        let t2 = (hh - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return null;
      }
    }
    if (tmax < 0 || tmin < 0) return null;
    return y - tmin;
  }
  if (c.shape === 'cyl') {
    if (_d.y > -0.9) return null;
    if (_o.x * _o.x + _o.z * _o.z > c.radius * c.radius) return null;
    const t = (_o.y - c.halfHeight) / -_d.y;
    if (t < 0) return null;
    return y - t;
  }
  return null;
}

const ghost = {
  shape: 'box',
  half: null,
  radius: 0,
  halfHeight: 0,
  matrix: new THREE.Matrix4(),
  inv: new THREE.Matrix4(),
  center: new THREE.Vector3(),
};

function topOf(g) {
  const e = g.matrix.elements;
  if (g.shape === 'box') {
    return g.center.y + Math.abs(e[1]) * g.half.x + Math.abs(e[5]) * g.half.y + Math.abs(e[9]) * g.half.z;
  }
  if (g.shape === 'cyl') return g.center.y + Math.abs(e[5]) * g.halfHeight + Math.hypot(e[1], e[9]) * g.radius;
  return g.center.y + g.radius;
}

export class World {
  constructor() {
    this.colliders = [];
    this.moving = [];
  }

  add(c) {
    this.colliders.push(c);
    if (c.moving) this.moving.push(c);
    return c;
  }

  remove(c) {
    let i = this.colliders.indexOf(c);
    if (i >= 0) this.colliders.splice(i, 1);
    i = this.moving.indexOf(c);
    if (i >= 0) this.moving.splice(i, 1);
  }

  /** Advance kinematic colliders to time t (remembering where they were for carrying). */
  step(t) {
    for (const c of this.moving) {
      c.savePrev();
      if (c.poseAt) c.poseAt(t, c.object.position, c.object.quaternion);
      c.sync();
    }
  }

  /**
   * Highest walkable surface below (x, y, z) within maxDist. Pass t to sample
   * kinematic colliders at a future time.
   */
  groundAt(x, y, z, maxDist, t = null) {
    let best = null;
    let bestY = -Infinity;
    for (const c of this.colliders) {
      if (!c.enabled || !c.ground || c.shape === 'sphere') continue;
      const margin = c.poseAt ? 7 : 0.1;
      const dx = c.center.x - x;
      const dz = c.center.z - z;
      const b = c.bound + margin;
      if (dx * dx + dz * dz > b * b) continue;
      let M = c.matrix;
      let I = c.inv;
      if (t !== null && c.poseAt) {
        c.matrixAt(t, _m);
        M = _m;
        I = _mi.copy(_m).invert();
      }
      const hy = rayDown(c, M, I, x, y, z);
      if (hy !== null && y - hy <= maxDist && hy > bestY) {
        bestY = hy;
        best = c;
      }
    }
    return best ? { y: bestY, collider: best } : null;
  }

  /** Will a sphere at p overlap a hazardous kinematic obstacle at time t? */
  hazardAt(p, r, t) {
    for (const c of this.moving) {
      if (!c.enabled || !c.hazard || !c.poseAt) continue;
      const dx = c.center.x - p.x;
      const dz = c.center.z - p.z;
      const b = c.bound + r + 4;
      if (dx * dx + dz * dz > b * b) continue;
      ghost.shape = c.shape;
      ghost.half = c.half;
      ghost.radius = c.radius;
      ghost.halfHeight = c.halfHeight;
      c.matrixAt(t, ghost.matrix);
      ghost.inv.copy(ghost.matrix).invert();
      ghost.center.setFromMatrixPosition(ghost.matrix);
      if (collideSphere(p, r, ghost, _n) > 0) return { collider: c, top: topOf(ghost) };
    }
    return null;
  }
}
