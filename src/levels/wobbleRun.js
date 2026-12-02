import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat } from '../materials.js';
import { Collider, collideSphere } from '../physics.js';
import { clamp, rand, pick, smooth } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();
const _axis = new THREE.Vector3();

/** Punch timing: shoot out fast, hold, retract, rest. u in [0,1). */
function punch(u) {
  if (u < 0.12) return smooth(u / 0.12);
  if (u < 0.4) return 1;
  if (u < 0.7) return 1 - smooth((u - 0.4) / 0.3);
  return 0;
}

/** Round 1: an obstacle-course race. Top ~65% qualify. */
export class WobbleRun extends Level {
  static title = 'Wobble Run';

  constructor(game) {
    super(game);
    this.name = WobbleRun.title;
    this.type = 'race';
    this.desc = 'Hop the sweepers, survive the punch bridge, ride the sliding platforms and climb Boulder Hill.';
    this.killY = -14;
    this.timeLimit = 150;
    this.finishZ = 172;
    this.finishArea = { x0: -10, x1: 10, z0: 176, z1: 188 };
    buildEnvironment(this, {
      top: '#2f9bff',
      mid: '#9ad8ff',
      bottom: '#ffd9ec',
      fog: '#bfe6ff',
      goo: '#ff5fa2',
      gooY: -22,
      center: new THREE.Vector3(0, 0, 90),
    });
    this.ballTimer = 1;
    this.ballGeo = new THREE.SphereGeometry(1.2, 24, 16);
    this.ballMat = mat('#7b5cff', { tex: 'dots', roughness: 0.4 });
    this.build();
    this.introPath = [
      [new THREE.Vector3(18, 24, 196), new THREE.Vector3(0, 6, 172)],
      [new THREE.Vector3(20, 20, 140), new THREE.Vector3(0, 5, 120)],
      [new THREE.Vector3(-18, 16, 92), new THREE.Vector3(0, 0, 80)],
      [new THREE.Vector3(16, 12, 40), new THREE.Vector3(0, 0, 25)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    // ---------------- Start pad
    this.box({ size: [22, 2, 16], pos: [0, -1, -1], color: '#b8e6ff', tex: 'tiles' });
    this.box({ size: [24, 4, 1], pos: [0, 1, -9.5], color: '#7b5cff', tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 16], pos: [s * 11.5, 0.8, -1], color: '#ff6fb5' });
    this.pillar(-6, -1, -2.1);
    this.pillar(6, -1, -2.1);
    this.gate = this.box({
      size: [22, 3, 0.5],
      pos: [0, 1.5, 6.8],
      color: '#ff5fa2',
      tex: 'stripes',
      tile: 1,
      poseAt: (t, p, q) => {
        const k = this.started ? clamp((t - this.startTime) / 0.5, 0, 1) : 0;
        p.set(0, 1.5 - k * 3.6, 6.8);
        q.identity();
      },
    });
    this.makeArch(0, 7.3, 0, 23, '#7b5cff', 'WOBBLE RUN', '#ffd23f');

    // ---------------- Section A: sweepers
    this.box({ size: [18, 2, 34], pos: [0, -1, 24], color: '#ffe680', tex: 'tiles' });
    this.pillar(0, 16, -2.1);
    this.pillar(0, 32, -2.1);
    const sweepers = [
      [14, 1.35, 0],
      [24, -1.7, 1.2],
      [34, 2.0, 2.5],
    ];
    for (const [z, w, ph] of sweepers) {
      this.cyl({ radius: 0.9, height: 1.8, pos: [0, 0.9, z], color: '#7b5cff' });
      this.cyl({ radius: 1.1, height: 0.3, pos: [0, 1.95, z], color: '#ffd23f', collide: false });
      this.box({
        size: [16.8, 0.6, 0.6],
        pos: [0, 0.5, z],
        color: '#ff4f8b',
        tex: 'stripes',
        tile: 1,
        knock: 0.7,
        poseAt: (t, p, q) => {
          p.set(0, 0.5, z);
          q.setFromAxisAngle(Y, t * w + ph);
        },
      });
    }

    // ---------------- Section B: punch bridge
    this.box({ size: [10, 2, 30], pos: [0, -1, 56], color: '#a6f0c6', tex: 'tiles' });
    this.pillar(0, 50, -2.1, 1.4);
    this.pillar(0, 63, -2.1, 1.4);
    const pushers = [
      [46, 1, 0],
      [46, -1, 1.3],
      [52.5, -1, 0.4],
      [52.5, 1, 1.7],
      [59, 1, 0.9],
      [59, -1, 2.2],
      [65.5, -1, 0.2],
      [65.5, 1, 1.5],
    ];
    const P = 2.6;
    for (const [z, side, ph] of pushers) {
      this.box({ size: [3.2, 2.8, 3.2], pos: [side * 10.6, 0.8, z], color: '#6c63ff', tex: 'tiles' });
      this.pillar(side * 10.6, z, -0.6, 1.1, '#9d8cff');
      this.box({
        size: [5, 1.8, 2.4],
        pos: [side * 7.8, 0.9, z],
        color: '#ffffff',
        tex: 'hazard',
        tile: 1.5,
        knock: 0.25,
        poseAt: (t, p, q) => {
          const u = (((t + ph) % P) + P) % P / P;
          p.set(side * (7.8 - 5.5 * punch(u)), 0.9, z);
          q.identity();
        },
      });
    }

    // ---------------- Section C: sliding platforms over the goo
    this.rows = [];
    const rows = [
      { z: 76, w: 1.3, ph: 0 },
      { z: 84, w: -1.6, ph: 1 },
      { z: 92, w: 1.9, ph: 2.2 },
    ];
    for (const row of rows) {
      const plats = [];
      for (const cx of [-3.75, 3.75]) {
        const xAt = (t) => cx + 2.5 * Math.sin(row.w * t + row.ph);
        this.box({
          size: [5.2, 1, 4.4],
          pos: [cx, -0.5, row.z],
          color: '#ff9ad5',
          tex: 'dots',
          poseAt: (t, p, q) => {
            p.set(xAt(t), -0.5, row.z);
            q.identity();
          },
        });
        plats.push({ xAt });
      }
      this.rows.push({ z: row.z, plats });
    }
    const rowTarget = (row) => (c, t) => {
      let best = 0;
      let bd = Infinity;
      for (const p of row.plats) {
        const x = p.xAt(t);
        const d = Math.abs(x - c.pos.x);
        if (d < bd) {
          bd = d;
          best = x;
        }
      }
      return best;
    };

    // ---------------- Section D: Boulder Hill
    this.box({ size: [18, 2, 6], pos: [0, -1, 100], color: '#ffe680', tex: 'tiles' });
    this.pillar(0, 100, -2.1);
    const len = 28;
    const rise = 6;
    const th = Math.atan2(rise, len);
    const L = Math.hypot(len, rise);
    const nrm = new THREE.Vector3(0, Math.cos(th), -Math.sin(th));
    const mid = new THREE.Vector3(0, rise / 2, 103 + len / 2);
    const rc = mid.clone().addScaledVector(nrm, -0.5);
    this.box({ size: [16, 1, L], pos: [rc.x, rc.y, rc.z], rot: [-th, 0, 0], color: '#c7b3ff', tex: 'stripes', tile: 3 });
    for (const s of [-1, 1]) {
      const c = mid.clone().addScaledVector(nrm, 0.3);
      this.box({ size: [0.8, 1.8, L], pos: [s * 8.4, c.y, c.z], rot: [-th, 0, 0], color: '#7b5cff' });
    }
    this.pillar(-5, 117, 1.8, 1.3);
    this.pillar(5, 117, 1.8, 1.3);
    this.box({ size: [18, 2, 10], pos: [0, 5, 136], color: '#b8e6ff', tex: 'tiles' });
    this.pillar(0, 136, 3.9);
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.6, 10], pos: [s * 9.4, 6.8, 136], color: '#ff6fb5' });
    // Boulder chutes (decor)
    for (const x of [-5, 0, 5]) {
      const chute = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 1.6, 4, 24, 1, true),
        new THREE.MeshStandardMaterial({ color: '#ff8a3d', roughness: 0.5, side: THREE.DoubleSide }),
      );
      chute.rotation.x = Math.PI / 2;
      chute.position.set(x, 9.4, 135.5);
      chute.castShadow = true;
      this.group.add(chute);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.25, 10, 24), mat('#ffd23f'));
      ring.position.set(x, 9.4, 133.5);
      this.group.add(ring);
    }
    this.box({ size: [18, 0.6, 1], pos: [0, 11.4, 136], color: '#7b5cff', collide: false });
    for (const s of [-1, 1]) this.box({ size: [0.8, 5.4, 0.8], pos: [s * 8.6, 8.7, 136], color: '#7b5cff' });

    // ---------------- Section E: turntables
    const disks = [
      [-1.5, 145.4, 0.7, false],
      [1.8, 154.0, -0.9, true],
      [-0.5, 162.6, 1.1, true],
    ];
    const diskTop = [mat('#7ee0c3'), mat('#d6fff2', { tex: 'pie' }), mat('#7ee0c3')];
    for (const [x, z, w, bar] of disks) {
      this.cyl({
        radius: 4.2,
        height: 1,
        pos: [x, 5.5, z],
        material: diskTop,
        segments: 48,
        poseAt: (t, p, q) => {
          p.set(x, 5.5, z);
          q.setFromAxisAngle(Y, w * t);
        },
      });
      this.pillar(x, z, 4.9, 0.9, '#a6f0c6');
      if (bar) {
        const bw = -w * 1.7;
        this.box({
          size: [7.6, 0.5, 0.5],
          pos: [x, 6.35, z],
          color: '#ff4f8b',
          tex: 'stripes',
          tile: 1,
          knock: 0.6,
          poseAt: (t, p, q) => {
            p.set(x, 6.35, z);
            q.setFromAxisAngle(Y, bw * t);
          },
        });
      }
    }

    // ---------------- Finish
    this.box({ size: [24, 2, 23], pos: [0, 5, 178.5], color: '#fff3b0', tex: 'tiles' });
    this.pillar(-7, 178, 3.9);
    this.pillar(7, 178, 3.9);
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.6, 23], pos: [s * 12.4, 6.8, 178.5], color: '#ff6fb5' });
    this.box({ size: [25.6, 3, 0.8], pos: [0, 7.5, 190.4], color: '#7b5cff', tex: 'stripes' });
    this.box({ size: [24, 0.06, 1.4], pos: [0, 6.03, 172], material: mat('#ffffff', { tex: 'checker' }), collide: false, castShadow: false });
    this.makeArch(0, 172, 6, 25, '#ff5fa2', 'FINISH', '#ffffff');

    // ---------------- Checkpoints, waypoints, spawns
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 1], w: 7, d: 3, wp: 0 },
      { z: 41.5, spawn: [0, 1, 44], w: 3.5, d: 1.5, wp: 1 },
      { z: 97.5, spawn: [0, 1, 99.5], w: 6, d: 1.5, wp: 6 },
      { z: 131.5, spawn: [0, 7, 139], w: 6, d: 0.8, wp: 8 },
    ];
    this.waypoints = [
      { x: 0, z: 7, w: 7 },
      { x: 0, z: 41, w: 7 },
      { x: 0, z: 70, w: 3 },
      { z: 76, dyn: rowTarget(this.rows[0]) },
      { z: 84, dyn: rowTarget(this.rows[1]) },
      { z: 92, dyn: rowTarget(this.rows[2]) },
      { x: 0, z: 99, w: 6 },
      { x: 0, z: 131, w: 6 },
      { x: 0, z: 140.5, w: 2.5 },
      { x: -1.5, z: 145.4, w: 1, reach: 0.5 },
      { x: 1.8, z: 154, w: 1, reach: 0.5 },
      { x: -0.5, z: 162.6, w: 1, reach: 0.5 },
      { x: 0, z: 173, w: 8 },
      { x: 0, z: 184, w: 9 },
    ];
    this.spawns = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) this.spawns.push({ x: -9 + k * 3, y: 0.6, z: -1.5 - r * 2, facing: 0 });
  }

  spawnBall() {
    const x = pick([-5, 0, 5]) + rand(-0.4, 0.4);
    const obj = new THREE.Object3D();
    obj.position.set(x, 9.4, 133.2);
    const mesh = new THREE.Mesh(this.ballGeo, this.ballMat);
    mesh.castShadow = true;
    obj.add(mesh);
    this.group.add(obj);
    const col = new Collider(obj, 'sphere', { radius: 1.2, dynamic: true, knock: 1.0, ground: false, hazard: false });
    col.isBall = true;
    this.world.add(col);
    this.balls.push({ obj, mesh, col, pos: obj.position, vel: new THREE.Vector3(rand(-0.6, 0.6), 0, -5), r: 1.2 });
  }

  physicsStep(dt) {
    if (this.started) {
      this.ballTimer -= dt;
      if (this.ballTimer <= 0) {
        this.spawnBall();
        this.ballTimer = rand(1.0, 1.9);
      }
    }
    const cols = this.world.colliders;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.vel.y -= 27 * dt;
      b.pos.addScaledVector(b.vel, dt);
      for (const c of cols) {
        if (c.isBall || !c.enabled) continue;
        const dx = c.center.x - b.pos.x;
        const dy = c.center.y - b.pos.y;
        const dz = c.center.z - b.pos.z;
        const rr = c.bound + b.r;
        if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
        const depth = collideSphere(b.pos, b.r, c, _n);
        if (depth > 0) {
          b.pos.addScaledVector(_n, depth);
          const vn = b.vel.dot(_n);
          if (vn < 0) b.vel.addScaledVector(_n, -vn * 1.2);
        }
      }
      const sp = b.vel.length();
      if (sp > 15) b.vel.multiplyScalar(15 / sp);
      b.col.velocity.copy(b.vel);
      const hs = Math.hypot(b.vel.x, b.vel.z);
      if (hs > 0.01) {
        _axis.set(b.vel.z, 0, -b.vel.x).divideScalar(hs);
        b.mesh.rotateOnWorldAxis(_axis, (hs * dt) / b.r);
      }
      if (b.pos.y < this.killY - 10) {
        this.world.remove(b.col);
        b.obj.removeFromParent();
        this.balls.splice(i, 1);
      }
    }
  }

  update() {
    const g = this.gate;
    if (g && g.col.enabled && this.started && this.time - this.startTime > 0.7) {
      g.col.enabled = false;
      g.mesh.visible = false;
    }
  }

  isFinished(c) {
    return c.pos.z > this.finishZ && c.pos.y > 4;
  }
}
