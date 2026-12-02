import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, radialGlowTexture } from '../materials.js';
import { clamp, rand } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function starGeometry() {
  const s = new THREE.Shape();
  const n = 5;
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? 0.48 : 1.1;
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 3 });
  g.center();
  return g;
}

/** Final round: bumper slope, hammer bridge, floating steps, and a star at the summit. */
export class SummitStar extends Level {
  static title = 'Summit Star';
  static blurb = 'A bumper slope, swinging hammers and a climb to the Golden Star.';

  constructor(game) {
    super(game);
    this.name = SummitStar.title;
    this.type = 'final';
    this.desc = 'Bounce up the bumper slope, dodge the swinging hammers and climb to the summit. First to grab the Golden Star wins!';
    this.killY = -12;
    this.timeLimit = 240;
    this.starPos = new THREE.Vector3(0, 12.95, 116);
    this.lighting = { sky: '#fff0dc', ground: '#ffb4a2', hemi: 1.3, sun: '#ffe2b0', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#ff7eb6',
      mid: '#ffc59e',
      bottom: '#fff1c9',
      fog: '#ffd6c0',
      goo: '#7b5cff',
      gooY: -22,
      center: new THREE.Vector3(0, 0, 60),
      decor: ['#ffd23f', '#ff5fa2', '#7b5cff', '#ffffff', '#3ec6ff'],
    });
    this.build();
    this.introPath = [
      [new THREE.Vector3(14, 22, 132), new THREE.Vector3(0, 12, 116)],
      [new THREE.Vector3(-16, 18, 96), new THREE.Vector3(0, 8, 88)],
      [new THREE.Vector3(14, 16, 64), new THREE.Vector3(0, 6, 58)],
      [new THREE.Vector3(-12, 12, 28), new THREE.Vector3(0, 2, 22)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    // ---------------- Start pad
    this.box({ size: [18, 2, 20], pos: [0, -1, -2], color: '#ffd6a5', tex: 'tiles' });
    this.box({ size: [20, 2, 1], pos: [0, 0.5, -12.5], color: '#ff5fa2', tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 9.5, 0.8, -2], color: '#7b5cff' });
    this.pillar(-5, 0, -2.1);
    this.pillar(5, 0, -2.1);
    this.gate = this.box({
      size: [18, 3, 0.5],
      pos: [0, 1.5, 7.8],
      color: '#7b5cff',
      tex: 'stripes',
      tile: 1,
      poseAt: (t, p, q) => {
        const k = this.started ? clamp((t - this.startTime) / 0.5, 0, 1) : 0;
        p.set(0, 1.5 - k * 3.6, 7.8);
        q.identity();
      },
    });
    this.makeArch(0, 8.3, 0, 19.5, '#ff5fa2', 'FINAL!', '#ffd23f');

    // ---------------- Bumper slope (z 8..40, rises 5)
    const len = 32;
    const rise = 5;
    const th = Math.atan2(rise, len);
    const L = Math.hypot(len, rise);
    const nrm = new THREE.Vector3(0, Math.cos(th), -Math.sin(th));
    const mid = new THREE.Vector3(0, rise / 2, 8 + len / 2);
    const rc = mid.clone().addScaledVector(nrm, -0.5);
    this.box({ size: [14, 1, L], pos: [rc.x, rc.y, rc.z], rot: [-th, 0, 0], color: '#ffe680', tex: 'stripes', tile: 3 });
    for (const s of [-1, 1]) {
      const c = mid.clone().addScaledVector(nrm, 0.3);
      this.box({ size: [0.8, 1.8, L], pos: [s * 7.4, c.y, c.z], rot: [-th, 0, 0], color: '#ff5fa2' });
    }
    this.pillar(0, 24, 1.6, 1.8);
    const surfaceY = (z) => ((z - 8) * rise) / len;
    const bumperRows = [
      [14, [-4.5, 0, 4.5], false],
      [19.5, [-2.25, 2.25], true],
      [25, [-4.5, 0, 4.5], false],
      [30.5, [-2.25, 2.25], true],
      [36, [-4.5, 0, 4.5], false],
    ];
    const bumperMat = mat('#3ec6ff', { roughness: 0.3 });
    const ringMat = mat('#ffffff', { emissive: '#ffd23f', emissiveIntensity: 0.8 });
    bumperRows.forEach(([z, xs, moving], ri) => {
      xs.forEach((bx, k) => {
        const y = surfaceY(z) + 0.75;
        const ph = ri * 1.3 + k * 2.1;
        const poseAt = moving
          ? (t, p, q) => {
              p.set(bx + 1.6 * Math.sin(1.3 * t + ph), y, z);
              q.identity();
            }
          : null;
        const b = this.cyl({ radius: 0.75, height: 2, pos: [bx, y, z], material: bumperMat, segments: 24, bumper: 10, poseAt });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.12, 8, 24), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.55;
        b.mesh.add(ring);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ffd23f'));
        cap.position.y = 1;
        b.mesh.add(cap);
      });
    });

    // ---------------- Landing + hammer bridge
    this.box({ size: [14, 1.5, 4], pos: [0, 4.25, 42], color: '#ffd6a5', tex: 'tiles' });
    this.box({ size: [7, 1.5, 32], pos: [0, 4.25, 60], color: '#b8e6ff', tex: 'tiles' });
    this.pillar(0, 42, 3.4, 1.6);
    this.pillar(0, 60, 3.4, 1.4);
    const pivotY = 12.05;
    const armL = 6.2;
    const hammers = [
      [49, 1.9, 0],
      [55.5, 2.1, 1.6],
      [62, 1.7, 0.8],
      [68.5, 2.3, 2.4],
    ];
    const frameMat = mat('#7b5cff');
    for (const [z, w, ph] of hammers) {
      const thetaAt = (t) => 1.05 * Math.sin(w * t + ph);
      const head = this.box({
        size: [1.2, 1.5, 2.6],
        pos: [0, pivotY - armL, z],
        color: '#ff4f8b',
        tex: 'hazard',
        tile: 1.2,
        knock: 0.55,
        poseAt: (t, p, q) => {
          const a = thetaAt(t);
          p.set(armL * Math.sin(a), pivotY - armL * Math.cos(a), z);
          q.setFromAxisAngle(Z, a);
        },
      });
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, armL, 0.28), mat('#d9d9e6', { metalness: 0.4, roughness: 0.35 }));
      arm.position.y = armL / 2;
      arm.castShadow = true;
      head.mesh.add(arm);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.9, 20), mat('#ff4f8b', { roughness: 0.4 }));
      barrel.rotation.x = Math.PI / 2;
      barrel.castShadow = true;
      head.mesh.add(barrel);
      // overhead frame
      const beam = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.6, 0.6), frameMat);
      beam.position.set(0, pivotY + 0.3, z);
      beam.castShadow = true;
      this.group.add(beam);
      for (const s of [-1, 1]) {
        this.box({ size: [0.7, pivotY + 1, 0.7], pos: [s * 6.6, (pivotY + 1) / 2 - 0.5, z], material: frameMat });
      }
    }

    // ---------------- Floating steps
    this.box({ size: [8, 1.5, 3], pos: [0, 4.25, 77.5], color: '#ffd6a5', tex: 'tiles' });
    const blocks = [
      [81, 6, (t) => 0],
      [85.6, 7, (t) => 2.2 * Math.sin(1.1 * t)],
      [90.2, 8, (t) => -1.2],
      [94.8, 9, (t) => 2.4 * Math.sin(1.4 * t + 1)],
      [99.4, 10, (t) => 0],
    ];
    const blockColors = ['#ff9ad5', '#ffd23f', '#7ee0c3', '#9b8cff', '#ff8a3d'];
    this.blockDefs = blocks;
    blocks.forEach(([z, top, xAt], i) => {
      const moving = i === 1 || i === 3;
      this.box({
        size: [4.4, 1.2, 3.6],
        pos: [xAt(0), top - 0.6, z],
        color: blockColors[i],
        tex: 'dots',
        poseAt: moving
          ? (t, p, q) => {
              p.set(xAt(t), top - 0.6, z);
              q.identity();
            }
          : null,
      });
    });

    // ---------------- Summit plaza
    this.box({ size: [20, 2, 23.8], pos: [0, 10, 113.1], color: '#fff3b0', tex: 'tiles' });
    this.pillar(-6, 113, 8.9, 2);
    this.pillar(6, 113, 8.9, 2);
    this.cyl({ radius: 1.3, height: 1, pos: [0, 11.5, 116], color: '#ffd23f', segments: 36 });
    this.cyl({ radius: 1.55, height: 0.2, pos: [0, 11.1, 116], color: '#ff8a3d', segments: 36, collide: false });
    for (let k = 0; k < 2; k++) {
      this.box({
        size: [6.2, 0.5, 0.5],
        pos: [4.6, 11.35, 116],
        color: '#7b5cff',
        tex: 'stripes',
        tile: 1,
        knock: 0.6,
        poseAt: (t, p, q) => {
          const a = 1.25 * t + k * Math.PI;
          p.set(Math.cos(a) * 4.6, 11.35, 116 + Math.sin(a) * 4.6);
          q.setFromAxisAngle(Y, -a);
        },
      });
    }
    // The Golden Star
    this.star = new THREE.Mesh(starGeometry(), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffae00', emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.25 }));
    this.star.position.copy(this.starPos);
    this.star.castShadow = true;
    this.group.add(this.star);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialGlowTexture('rgba(255,236,150,0.9)', 'rgba(255,200,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    glow.scale.set(5, 5, 1);
    this.star.add(glow);

    // ---------------- Checkpoints, waypoints, spawns
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 2], w: 6, d: 3, wp: 0 },
      { z: 22, spawn: [0, 3.4, 22.5], w: 4, d: 0.4, wp: 1 },
      { z: 44.5, spawn: [0, 6, 45.5], w: 2, d: 0.8, wp: 2 },
      { z: 58.5, spawn: [0, 6, 58.75], w: 1.5, d: 0.4, wp: 3 },
      { z: 76.5, spawn: [0, 6, 77.5], w: 2.5, d: 0.6, wp: 3 },
      { z: 89, spawn: [-1.2, 9, 90.2], w: 1, d: 0.5, wp: 7 },
      { z: 101.5, spawn: [0, 12, 104], w: 6, d: 1, wp: 9 },
    ];
    const blockWp = (i) => ({ z: blocks[i][0], dyn: (c, t) => blocks[i][2](t), reach: 0.6 });
    this.waypoints = [
      { x: 0, z: 8, w: 5 },
      { x: 0, z: 40, w: 5 },
      { x: 0, z: 44, w: 1.5 },
      { x: 0, z: 76, w: 1.5 },
      blockWp(0),
      blockWp(1),
      blockWp(2),
      blockWp(3),
      blockWp(4),
      { x: 0, z: 103, w: 4 },
      { x: 0, z: 116, w: 0, reach: -999 },
    ];
    this.spawns = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) this.spawns.push({ x: -6.5 + k * 2.6, y: 0.6, z: 5 - r * 2, facing: 0 });
  }

  update(dt) {
    const g = this.gate;
    if (g && g.col.enabled && this.started && this.time - this.startTime > 0.7) {
      g.col.enabled = false;
      g.mesh.visible = false;
    }
    this.star.rotation.y += dt * 1.6;
    this.star.position.y = this.starPos.y + Math.sin(this.time * 2.2) * 0.12;
    if (Math.random() < dt * 6) {
      this.game.particles.emit('spark', this.starPos, 1, {
        speed: 1.2,
        up: 1.5,
        spread: 0.8,
        life: [0.6, 1.1],
        size: [0.08, 0.16],
        colors: ['#fff6a8', '#ffd23f'],
        gravity: -1,
        drag: 1,
      });
    }
  }

  isFinished(c) {
    return c.pos.distanceTo(this.starPos) < 1.6;
  }
}
