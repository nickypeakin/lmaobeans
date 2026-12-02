import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat } from '../materials.js';
import { clamp, smooth } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** 0 while a peg is sunk in the floor, 1 while it's popped up. u in [0,1). */
function popCurve(u) {
  if (u < 0.4) return 0;
  if (u < 0.48) return smooth((u - 0.4) / 0.08);
  if (u < 0.85) return 1;
  if (u < 0.93) return 1 - smooth((u - 0.85) / 0.08);
  return 0;
}

/** Race: slide through the wafer walls, pick a path at the split, bounce up the ladder and cross the rocking bridge. */
export class SundaeSplit extends Level {
  static title = 'Sundae Split';
  static blurb = 'Sliding wafer walls, a split path, a bounce ladder, a rocking bridge and pop-up pegs.';

  constructor(game) {
    super(game);
    this.name = SundaeSplit.title;
    this.type = 'race';
    this.desc = 'Squeeze through the sliding wafer walls, pick a path at the split, bounce up the ladder, cross the rocking bridge and dodge the pop-up pegs to the finish.';
    this.killY = -14;
    this.timeLimit = 160;
    this.finishZ = 179;
    this.finishArea = { x0: -9, x1: 9, z0: 182, z1: 195 };
    this.lighting = { sky: '#fff4e8', ground: '#d9a6ff', hemi: 1.25, sun: '#fff0d6', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#7a5cff',
      mid: '#ffc2e0',
      bottom: '#fff4d6',
      fog: '#ffd9ec',
      goo: '#7a4a32',
      gooY: -22,
      center: new THREE.Vector3(0, 0, 80),
      decor: ['#ffd23f', '#ff5fa2', '#7a4a32', '#ffffff', '#4be3a1'],
    });
    this.build();
    this.introPath = [
      [new THREE.Vector3(16, 24, 204), new THREE.Vector3(0, 9, 180)],
      [new THREE.Vector3(-14, 18, 170), new THREE.Vector3(0, 9, 162)],
      [new THREE.Vector3(-18, 20, 132), new THREE.Vector3(0, 7, 120)],
      [new THREE.Vector3(18, 14, 96), new THREE.Vector3(0, 2, 104)],
      [new THREE.Vector3(-16, 12, 60), new THREE.Vector3(0, 0, 70)],
      [new THREE.Vector3(14, 10, 24), new THREE.Vector3(0, 0, 25)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    // ---------------- Start pad
    this.box({ size: [20, 2, 20], pos: [0, -1, -3], color: '#fff3d6', tex: 'tiles' });
    this.box({ size: [22, 2, 1], pos: [0, 0.5, -13.5], color: '#ff5fa2', tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 10.5, 0.8, -3], color: '#ffd23f' });
    this.pillar(-5, -2, -2.1, 1.6, '#ffd9b0');
    this.pillar(5, -2, -2.1, 1.6, '#ffd9b0');
    this.gate = this.box({
      size: [20, 3, 0.5],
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
    this.makeArch(0, 7.3, 0, 21, '#ffd23f', 'SUNDAE SPLIT', '#7a4a32');

    // ---------------- Section A: wafer walls with a sliding gap
    this.box({ size: [18, 2, 38], pos: [0, -1, 26], color: '#ffe9a8', tex: 'tiles' });
    this.pillar(0, 17, -2.1, 1.8, '#ffd9b0');
    this.pillar(0, 35, -2.1, 1.8, '#ffd9b0');
    const GAP = 1.75; // half the gap
    const walls = [
      { z: 15, w: 0.9, ph: 0 },
      { z: 25, w: -1.1, ph: 1.7 },
      { z: 35, w: 1.3, ph: 3.1 },
    ];
    const frameMat = mat('#7a4a32', { roughness: 0.6 });
    for (const wall of walls) {
      wall.gapAt = (t) => 4.4 * Math.sin(wall.w * t + wall.ph);
      for (const s of [-1, 1]) {
        this.box({
          size: [14, 3.2, 1],
          pos: [s * (GAP + 7), 1.6, wall.z],
          color: '#ffd23f',
          tex: 'stripes',
          tile: 1.5,
          poseAt: (t, p, q) => {
            p.set(wall.gapAt(t) + s * (GAP + 7), 1.6, wall.z);
            q.identity();
          },
        });
        // Posts the walls slide through, just off the edge of the floor.
        this.box({ size: [0.8, 4.4, 1.6], pos: [s * 9.6, 1.2, wall.z], material: frameMat });
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(20, 0.5, 0.8), frameMat);
      beam.position.set(0, 3.65, wall.z);
      beam.castShadow = true;
      this.group.add(beam);
    }
    this.bunting([[-9.6, 3.9, 15], [-9.6, 3.9, 25], [-9.6, 3.9, 35]]);
    this.bunting([[9.6, 3.9, 15], [9.6, 3.9, 25], [9.6, 3.9, 35]]);

    // ---------------- Section B: the split
    this.box({ size: [20, 2, 5], pos: [0, -1, 47.5], color: '#fff3d6', tex: 'tiles' });
    this.pillar(-6, 47.5, -2.1, 1.3, '#ffd9b0');
    this.pillar(6, 47.5, -2.1, 1.3, '#ffd9b0');
    this.makeArch(0, 46, 0, 21, '#ff5fa2', 'PICK A PATH', '#ffffff');
    // Left: bobbing scoops to hop across.
    const scoopColors = ['#ff9ad5', '#fff3d6', '#9a6a4a', '#b9f6a8'];
    this.stones = [];
    for (let k = 0; k < 9; k++) {
      const z = 52.5 + k * 4.5;
      const x = -6 + (k % 2 ? -0.8 : 0.8);
      const ph = k * 0.9;
      this.box({
        size: [3.4, 1, 3.4],
        pos: [x, -0.5, z],
        color: scoopColors[k % scoopColors.length],
        tex: 'dots',
        poseAt: (t, p, q) => {
          p.set(x, -0.5 + 0.7 * Math.sin(1.6 * t + ph), z);
          q.identity();
        },
      });
      this.stones.push({ x, z });
    }
    // Right: a beam with low spinners to jump.
    this.box({ size: [5, 1, 42], pos: [6, -0.5, 71], color: '#a6f0c6', tex: 'tiles' });
    this.pillar(6, 62, -1.1, 1.2, '#7ee0c3');
    this.pillar(6, 80, -1.1, 1.2, '#7ee0c3');
    for (const [z, w, ph] of [
      [57, 1.6, 0],
      [66, -1.9, 1.1],
      [75, 2.2, 2.3],
      [84, -1.7, 0.6],
    ]) {
      this.cyl({ radius: 0.35, height: 1.2, pos: [6, 0.6, z], color: '#7a4a32' });
      this.cyl({ radius: 0.5, height: 0.2, pos: [6, 1.3, z], color: '#ffd23f', collide: false });
      this.box({
        size: [6.6, 0.5, 0.5],
        pos: [6, 0.5, z],
        color: '#ff4f8b',
        tex: 'stripes',
        tile: 1,
        knock: 0.7,
        poseAt: (t, p, q) => {
          p.set(6, 0.5, z);
          q.setFromAxisAngle(Y, w * t + ph);
        },
      });
    }

    // ---------------- Section C: bounce ladder (three steps up)
    this.box({ size: [20, 2, 6], pos: [0, -1, 94], color: '#fff3d6', tex: 'tiles' });
    this.pillar(0, 94, -2.1, 1.8, '#ffd9b0');
    const padMat = mat('#4be3a1', { tex: 'stripes' });
    const ringMat = mat('#ffffff');
    const tiers = [
      { y: 0, pad: 98.25, z0: 99.5, z1: 105 },
      { y: 3, pad: 106.25, z0: 107.5, z1: 113 },
      { y: 6, pad: 114.25, z0: 115.5, z1: 124 },
    ];
    this.sliders = [];
    tiers.forEach((tier, i) => {
      // Bounce pad, flush with the floor, at the foot of the next step.
      this.box({ size: [16, 1, 2.5], pos: [0, tier.y - 0.5, tier.pad], material: padMat, bounce: 16 });
      for (const x of [-5, 0, 5]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.15, 8, 24), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, tier.y + 0.06, tier.pad);
        this.group.add(ring);
      }
      const top = tier.y + 3;
      const depth = tier.z1 - tier.z0;
      this.box({ size: [16, top + 2, depth], pos: [0, (top - 2) / 2, (tier.z0 + tier.z1) / 2], color: i === 2 ? '#fff3d6' : '#ffc2e0', tex: 'tiles' });
      for (const s of [-1, 1]) this.box({ size: [0.8, 1.4, depth], pos: [s * 8.4, top + 0.7, (tier.z0 + tier.z1) / 2], color: '#7a4a32' });
      if (i < 2) {
        // A jelly block sliding across each of the first two steps.
        const z = (tier.z0 + tier.z1) / 2 - 0.6;
        const w = i ? -1.4 : 1.2;
        this.box({
          size: [3, 1.6, 2],
          pos: [0, top + 0.8, z],
          color: i ? '#3ec6ff' : '#ff8a3d',
          tex: 'dots',
          knock: 0.35,
          poseAt: (t, p, q) => {
            p.set(5 * Math.sin(w * t + i * 2), top + 0.8, z);
            q.identity();
          },
        });
      }
    });
    this.balloons(-7.6, 9, 122);
    this.balloons(7.6, 9, 122);

    // ---------------- Section D: rocking bridge
    this.rockers = [];
    const rockColors = ['#ffd23f', '#ff9ad5', '#b9f6a8', '#9b8cff'];
    for (let k = 0; k < 4; k++) {
      const z = 127.95 + k * 6.7;
      const axis = k % 2 ? X : Z;
      const amp = k % 2 ? 0.2 : 0.3;
      const w = 1.2 + k * 0.15;
      const ph = k * 1.3;
      this.box({
        size: [8, 1, 5.5],
        pos: [0, 8.5, z],
        color: rockColors[k],
        tex: 'stripes',
        tile: 2,
        poseAt: (t, p, q) => {
          p.set(0, 8.5, z);
          q.setFromAxisAngle(axis, amp * Math.sin(w * t + ph));
        },
      });
      this.pillar(0, z, 7.6, 0.9, '#ffd9b0');
      this.rockers.push(z);
    }

    // ---------------- Section E: pop-up pegs
    this.box({ size: [14, 2, 24], pos: [0, 8, 164], color: '#ffe9a8', tex: 'tiles' });
    this.pillar(0, 158, 6.9, 1.8, '#ffd9b0');
    this.pillar(0, 170, 6.9, 1.8, '#ffd9b0');
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.4, 24], pos: [s * 7.4, 9.7, 164], color: '#7a4a32' });
    const pegColors = ['#ff5fa2', '#ffd23f', '#4be3a1', '#3ec6ff'];
    [157.5, 162.5, 167.5, 172.5].forEach((z, row) => {
      [-4.5, -1.5, 1.5, 4.5].forEach((x, col) => {
        const ph = (row * 0.37 + col * 0.21 + (row % 2) * 0.5) % 1;
        // Sunk, the peg hides inside the floor; popped up, it stands 2.2 tall.
        this.box({
          size: [2.6, 2.6, 2.6],
          pos: [x, 7.2, z],
          color: pegColors[(row + col) % pegColors.length],
          tex: 'stripes',
          tile: 1.3,
          hazard: true,
          poseAt: (t, p, q) => {
            p.set(x, 7.2 + 2.7 * popCurve((((t / 3.2 + ph) % 1) + 1) % 1), z);
            q.identity();
          },
        });
      });
    });

    // ---------------- Finish
    this.box({ size: [22, 2, 22], pos: [0, 8, 187], color: '#fff3d6', tex: 'tiles' });
    this.pillar(-7, 187, 6.9);
    this.pillar(7, 187, 6.9);
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.6, 22], pos: [s * 11.4, 9.8, 187], color: '#ff5fa2' });
    this.box({ size: [23.6, 3, 0.8], pos: [0, 10.5, 198.4], color: '#7a4a32', tex: 'stripes' });
    this.box({ size: [22, 0.06, 1.4], pos: [0, 9.03, 179], material: mat('#ffffff', { tex: 'checker' }), collide: false, castShadow: false });
    this.makeArch(0, 179, 9, 23, '#ff5fa2', 'FINISH', '#ffffff');
    for (const s of [-1, 1]) {
      this.balloons(s * 10.8, 9, 181);
      this.balloons(s * 10.8, 9, 196);
      this.bunting([[s * 11.4, 13.2, 179], [s * 11.4, 12.4, 198]]);
    }
    this.balloons(-9.4, 0, 7.3);
    this.balloons(9.4, 0, 7.3);

    // ---------------- Checkpoints, waypoints, spawns
    const gapWp = (wall) => ({ z: wall.z, dyn: (c, t) => wall.gapAt(t), reach: -0.9 });
    // Bots keep to whichever side of the split they ended up on.
    const splitWp = (k) => ({ z: this.stones[k].z, dyn: (c) => (c.pos.x < 0 ? this.stones[k].x : 7.3), reach: 0.4 });
    this.waypoints = [
      { x: 0, z: 7, w: 6 },
      gapWp(walls[0]),
      gapWp(walls[1]),
      gapWp(walls[2]),
      { x: 0, z: 47, w: 6.5 },
      ...this.stones.map((_, k) => splitWp(k)),
      { x: 0, z: 94, w: 5 },
      { x: 0, z: 101, w: 5 },
      { x: 0, z: 109, w: 5 },
      { x: 0, z: 118, w: 5 },
      ...this.rockers.map((z) => ({ x: 0, z, w: 1.5 })),
      { x: 0, z: 154, w: 5 },
      { x: 0, z: 177, w: 5 },
      { x: 0, z: 181, w: 8 },
      { x: 0, z: 190, w: 8 },
    ];
    const merge = 5 + this.stones.length;
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 1], w: 7, d: 3, wp: 0 },
      { z: 16.5, spawn: [0, 1, 20], w: 5, d: 1, wp: 2 },
      { z: 26.5, spawn: [0, 1, 30], w: 5, d: 1, wp: 3 },
      { z: 45.5, spawn: [0, 1, 47.5], w: 6, d: 1, wp: 4 },
      // Halfway along the split (either path), back on the beam between two spinners.
      { z: 70, spawn: [6, 1, 70.5], w: 0.8, d: 0.4, wp: 5 + this.stones.findIndex((s) => s.z > 70.5) },
      { z: 91.5, spawn: [0, 1, 94], w: 6, d: 1.5, wp: merge },
      { z: 103.5, spawn: [0, 4, 104], w: 5, d: 0.4, wp: merge + 2 },
      { z: 111.5, spawn: [0, 7, 112], w: 5, d: 0.4, wp: merge + 3 },
      { z: 116, spawn: [0, 10, 120], w: 5, d: 1.5, wp: merge + 3 },
      { z: 152.5, spawn: [0, 10, 154], w: 5, d: 0.8, wp: merge + 4 + this.rockers.length },
    ];
    this.spawns = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) this.spawns.push({ x: -8.1 + k * 2.7, y: 0.6, z: 4 - r * 2, facing: 0 });
  }

  update() {
    this.updateBalloons();
    const g = this.gate;
    if (g && g.col.enabled && this.started && this.time - this.startTime > 0.7) {
      g.col.enabled = false;
      g.mesh.visible = false;
    }
  }

  isFinished(c) {
    return c.pos.z > this.finishZ && c.pos.y > 8.5;
  }
}
