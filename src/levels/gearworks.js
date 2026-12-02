import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, texture } from '../materials.js';
import { clamp } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const DECK = 3.6; // height of the middle of the course

/** A ring of teeth round a gear-shaped mesh (visual only). */
function addTeeth(mesh, r, n, size, color, axis = 'y') {
  const m = mat(color);
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const t = new THREE.Mesh(geo, m);
    if (axis === 'y') {
      t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      t.rotation.y = -a;
    } else {
      t.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      t.rotation.z = a;
    }
    t.castShadow = true;
    mesh.add(t);
  }
}

/** Ranked race: a clockwork factory. Cog steps, a backwards belt under swinging hammers, windmills, gondolas. */
export class Gearworks extends Level {
  static title = 'Gearworks';
  static blurb = 'Cog steps, a backwards belt under hammers, windmills and swinging gondolas.';

  constructor(game) {
    super(game);
    this.name = Gearworks.title;
    this.type = 'race';
    this.desc = 'Climb the spinning cogs, run the backwards belt under the swinging hammers, slip past the windmills and time your hops across the swinging gondolas.';
    this.killY = -10;
    this.timeLimit = 150;
    this.finishZ = 145;
    this.finishArea = { x0: -8, x1: 8, z0: 147.5, z1: 157 };
    this.lighting = { sky: '#fff4e0', ground: '#7fc8d6', hemi: 1.25, sun: '#ffe9c9', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#22307a',
      mid: '#58b8ff',
      bottom: '#ffe3b0',
      fog: '#b9dcff',
      goo: '#2fd1c5',
      gooY: -20,
      center: new THREE.Vector3(0, 0, 75),
      decor: ['#ffbf47', '#ff8a3d', '#2fd1c5', '#ffffff', '#7b5cff'],
    });
    this.beltSpeed = -3.4;
    this.build();
    this.introPath = [
      [new THREE.Vector3(16, 20, 162), new THREE.Vector3(0, 8, 146)],
      [new THREE.Vector3(-16, 14, 128), new THREE.Vector3(0, 5, 116)],
      [new THREE.Vector3(14, 12, 96), new THREE.Vector3(0, 5, 88)],
      [new THREE.Vector3(-15, 13, 66), new THREE.Vector3(0, 4, 55)],
      [new THREE.Vector3(12, 9, 34), new THREE.Vector3(0, 1.5, 22)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    const brass = '#ffbf47';
    const copper = '#ff8a3d';
    const teal = '#2fd1c5';
    const navy = '#2b2a6b';

    // ---------------- Start pad
    this.box({ size: [20, 2, 20], pos: [0, -1, -3], color: '#fff1d6', tex: 'tiles' });
    this.box({ size: [22, 2, 1], pos: [0, 0.5, -13.5], color: navy, tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 10.5, 0.8, -3], color: copper });
    this.pillar(-6, -2, -2.1, 1.6, '#9fe6dd');
    this.pillar(6, -2, -2.1, 1.6, '#9fe6dd');
    this.gate = this.box({
      size: [20, 3, 0.5],
      pos: [0, 1.5, 6.8],
      color: copper,
      tex: 'stripes',
      tile: 1,
      poseAt: (t, p, q) => {
        const k = this.started ? clamp((t - this.startTime) / 0.5, 0, 1) : 0;
        p.set(0, 1.5 - k * 3.6, 6.8);
        q.identity();
      },
    });
    this.makeArch(0, 7.3, 0, 21, navy, 'GEARWORKS', brass);

    // ---------------- A: cog steps. Four spinning cogs, each a little higher.
    this.box({ size: [14, 2, 6], pos: [0, -1, 10], color: '#fff1d6', tex: 'tiles' });
    this.cogs = [];
    const cogTop = [mat(brass), mat('#fff0c2', { tex: 'pie' }), mat(brass)];
    [
      [-2.6, 16.4, 0.9, 0.8],
      [2.6, 21.4, 1.8, -0.95],
      [-2.6, 26.4, 2.7, 1.1],
      [2.6, 31.4, 3.6, -1.25],
    ].forEach(([x, z, top, w]) => {
      const { mesh } = this.cyl({
        radius: 3.2,
        height: 1,
        pos: [x, top - 0.5, z],
        material: cogTop,
        segments: 40,
        poseAt: (t, p, q) => {
          p.set(x, top - 0.5, z);
          q.setFromAxisAngle(Y, w * t);
        },
      });
      addTeeth(mesh, 3.35, 14, [0.55, 0.9, 0.6], copper);
      this.pillar(x, z, top - 1, 0.8, '#9fe6dd');
      this.cogs.push({ x, z });
    });

    // ---------------- B: the belt. It runs backwards under five swinging hammers.
    this.box({ size: [16, 2, 5], pos: [0, DECK - 1, 37.3], color: '#fff1d6', tex: 'tiles' });
    this.pillar(0, 37.3, DECK - 2.1, 1.4, '#9fe6dd');
    const beltTex = texture('stripes').clone();
    beltTex.needsUpdate = true;
    beltTex.userData = {};
    beltTex.repeat.set(3, 14);
    this.beltTex = beltTex;
    const beltMat = new THREE.MeshStandardMaterial({ color: '#4a4f7a', map: beltTex, roughness: 0.75 });
    const belt = this.box({ size: [10, 1, 32], pos: [0, DECK - 0.5, 56], material: beltMat });
    this.beltCol = belt.col;
    this.beltLen = 32;
    for (const s of [-1, 1]) {
      this.box({ size: [1, 1.6, 32], pos: [s * 5.5, DECK + 0.3, 56], color: copper });
      // Rollers at each end of the belt (decor).
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 10, 20), mat('#c9c9d9', { metalness: 0.4, roughness: 0.4 }));
      roller.rotation.z = Math.PI / 2;
      roller.position.set(0, DECK - 0.55, s > 0 ? 72 : 40);
      this.group.add(roller);
    }
    this.pillar(-2.5, 48, DECK - 1.1, 1.1, '#9fe6dd');
    this.pillar(2.5, 64, DECK - 1.1, 1.1, '#9fe6dd');
    const ARM = 6;
    const pivotY = DECK + 0.9 + ARM;
    this.arm = ARM;
    this.pivotY = pivotY;
    this.hammers = [];
    [
      [44, 0],
      [50, 1.9],
      [56, 3.8],
      [62, 0.9],
      [68, 2.8],
    ].forEach(([z, ph]) => {
      const angle = (t) => 1.0 * Math.sin(2.3 * t + ph);
      this.box({
        size: [1.4, 1.8, 2.2],
        pos: [0, DECK + 0.9, z],
        color: '#ffffff',
        tex: 'hazard',
        tile: 1,
        knock: 0.9,
        poseAt: (t, p, q) => {
          const a = angle(t);
          p.set(Math.sin(a) * ARM, pivotY - Math.cos(a) * ARM, z);
          q.setFromAxisAngle(Z, a);
        },
      });
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.25, ARM - 0.9, 0.25), mat('#c9c9d9', { metalness: 0.4, roughness: 0.4 }));
      this.group.add(arm);
      this.hammers.push({ z, angle, arm });
      // Frame: posts on the walls and a beam across.
      for (const s of [-1, 1]) this.cyl({ radius: 0.22, height: pivotY - DECK, pos: [s * 5.5, DECK + 1.1 + (pivotY - DECK - 1.1) / 2, z], color: navy, collide: false });
      this.box({ size: [11.4, 0.5, 0.5], pos: [0, pivotY + 0.2, z], color: navy, collide: false });
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 16), mat(brass));
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, pivotY, z);
      this.group.add(hub);
    });
    this.updateHammers(0);

    // ---------------- C: windmill bridge. A narrow bridge with three windmills turning across it.
    this.box({ size: [14, 2, 6], pos: [0, DECK - 1, 75], color: '#fff1d6', tex: 'tiles' });
    this.pillar(0, 75, DECK - 2.1, 1.4, '#9fe6dd');
    this.box({ size: [3.4, 1, 22], pos: [0, DECK - 0.5, 89], color: teal, tex: 'tiles' });
    this.pillar(0, 86, DECK - 1.1, 0.8, '#9fe6dd');
    this.pillar(0, 92, DECK - 1.1, 0.8, '#9fe6dd');
    const HUB = DECK + 3.0;
    this.windmills = [];
    [
      [83, 1.25, 0],
      [89, -1.4, 0.6],
      [95, 1.55, 1.3],
    ].forEach(([z, w, ph]) => {
      // A tower beside the bridge holds the axle.
      this.box({ size: [0.6, HUB + 9, 0.6], pos: [4.6, HUB - (HUB + 9) / 2 + 0.4, z], color: '#c9c9d9', collide: false });
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 4.6, 10), mat('#c9c9d9', { metalness: 0.4 }));
      axle.rotation.z = Math.PI / 2;
      axle.position.set(2.3, HUB, z);
      this.group.add(axle);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.9, 20), mat(brass));
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, HUB, z);
      this.group.add(hub);
      for (let k = 0; k < 3; k++) {
        this.box({
          size: [0.55, 3.4, 0.6],
          pos: [0, HUB - 2.1, z],
          color: k === 0 ? '#ff4f8b' : '#ffffff',
          tex: 'stripes',
          tile: 1,
          knock: 0.8,
          poseAt: (t, p, q) => {
            const a = w * t + ph + (k * Math.PI * 2) / 3;
            p.set(Math.sin(a) * 2.1, HUB - Math.cos(a) * 2.1, z);
            q.setFromAxisAngle(Z, a);
          },
        });
      }
      this.windmills.push(z);
    });

    // ---------------- D: swinging gondolas over the goo. Each swings side to side on two
    // chains (so it stays level); neighbours swing opposite ways, lining up twice a swing.
    this.box({ size: [12, 2, 5], pos: [0, DECK - 1, 103.1], color: '#fff1d6', tex: 'tiles' });
    this.pillar(0, 103, DECK - 2.1, 1.3, '#9fe6dd');
    const ROPE = 7;
    const gPivotY = DECK - 0.3 + ROPE;
    this.gPivotY = gPivotY;
    this.rope = ROPE;
    this.gondolas = [];
    const chainMat = mat('#c9c9d9', { metalness: 0.4, roughness: 0.4 });
    [
      [108, 1, 0],
      [112.6, -1, 0],
      [117.2, 1, 0.5],
      [121.8, -1, 0.5],
    ].forEach(([z, sgn, ph]) => {
      const angle = (t) => sgn * 0.68 * Math.sin(1.45 * t + ph);
      const xAt = (t) => Math.sin(angle(t)) * ROPE;
      this.box({
        size: [4.5, 0.6, 3.4],
        pos: [0, DECK - 0.3, z],
        color: sgn > 0 ? brass : copper,
        tex: 'stripes',
        tile: 1,
        poseAt: (t, p, q) => {
          const a = angle(t);
          p.set(Math.sin(a) * ROPE, gPivotY - Math.cos(a) * ROPE, z);
          q.identity();
        },
      });
      const chains = [-1.9, 1.9].map((x) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, ROPE, 0.12), chainMat);
        m.userData.x = x;
        m.position.z = z;
        this.group.add(m);
        return m;
      });
      this.gondolas.push({ z, angle, xAt, chains });
    });
    // Overhead rails the chains hang from, held up by gantries at each end.
    const steel = '#c9c9d9';
    for (const x of [-1.9, 1.9]) this.box({ size: [0.35, 0.35, 16], pos: [x, gPivotY + 0.2, 114.9], color: steel, collide: false });
    for (const z of [106, 123.9]) {
      this.box({ size: [15.4, 0.4, 0.4], pos: [0, gPivotY + 0.5, z], color: steel, collide: false });
      for (const sx of [-1, 1]) this.box({ size: [0.35, gPivotY + 10, 0.35], pos: [sx * 7.5, gPivotY + 0.5 - (gPivotY + 10) / 2, z], color: steel, collide: false });
      this.camBlockers.push(new THREE.Box3(new THREE.Vector3(-7.7, gPivotY, z - 0.3), new THREE.Vector3(7.7, gPivotY + 0.8, z + 0.3)));
    }
    this.updateGondolas(0);

    // ---------------- E: a clock on the last deck. The long hand sweeps low (jump it);
    // the short hand sweeps higher the other way (don't jump into it). There's a safe strip at the front.
    const CLOCK_Z = 131;
    const face = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.06, 48), mat('#fffaf0'));
    face.position.set(0, DECK + 0.03, CLOCK_Z);
    face.receiveShadow = true;
    this.group.add(face);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const mark = new THREE.Mesh(new THREE.BoxGeometry(k % 3 ? 0.25 : 0.4, 0.08, k % 3 ? 0.7 : 1.1), mat(navy));
      mark.position.set(Math.sin(a) * 4.8, DECK + 0.07, CLOCK_Z + Math.cos(a) * 4.8);
      mark.rotation.y = a;
      this.group.add(mark);
    }
    for (const [len, y, w, ph, color] of [
      [10, 0.45, 1.6, 0, '#ff4f8b'],
      [7.4, 1.6, -0.85, 1.4, navy],
    ]) {
      this.box({
        size: [len, 0.5, 0.5],
        pos: [0, DECK + y, CLOCK_Z],
        color,
        tex: 'stripes',
        tile: 1,
        knock: 0.7,
        poseAt: (t, p, q) => {
          p.set(0, DECK + y, CLOCK_Z);
          q.setFromAxisAngle(Y, w * t + ph);
        },
      });
    }
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.9, 16), mat(brass));
    pin.position.set(0, DECK + 0.95, CLOCK_Z);
    this.group.add(pin);

    // ---------------- F: gear stairs up to the finish.
    this.box({ size: [14, 2, 12.2], pos: [0, DECK - 1, 130.3], color: '#fff1d6', tex: 'tiles' });
    this.pillar(0, 128, DECK - 2.1, 1.4, '#9fe6dd');
    this.pillar(0, 134, DECK - 2.1, 1.4, '#9fe6dd');
    [4.8, 6.0, 7.2].forEach((top, i) => {
      const h = top - (DECK - 1);
      this.box({ size: [12, h, 2], pos: [0, DECK - 1 + h / 2, 137.4 + i * 2], color: i % 2 ? copper : brass, tex: 'stripes', tile: 1 });
    });

    // ---------------- Finish (raised)
    this.box({ size: [20, 2, 16], pos: [0, 6.2, 150.4], color: '#fff1d6', tex: 'tiles' });
    this.pillar(-6, 150, 5.1, 1.6, '#9fe6dd');
    this.pillar(6, 150, 5.1, 1.6, '#9fe6dd');
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.6, 16], pos: [s * 10.4, 8, 150.4], color: copper });
    this.box({ size: [21.6, 3, 0.8], pos: [0, 8.7, 158.8], color: navy, tex: 'stripes' });
    this.box({ size: [20, 0.06, 1.4], pos: [0, 7.23, 145], material: mat('#ffffff', { tex: 'checker' }), collide: false, castShadow: false });
    this.makeArch(0, 145, 7.2, 21, '#ff5fa2', 'FINISH', '#ffffff');
    for (const s of [-1, 1]) {
      this.balloons(s * 9.6, 7.2, 147);
      this.balloons(s * 9.6, 7.2, 156.5);
    }
    this.balloons(-9.4, 0, 7.3);
    this.balloons(9.4, 0, 7.3);

    // Big gears turning beside the course (decor).
    this.bigGears = [];
    for (const [x, y, z, r, w] of [
      [-15, 6, 30, 5, 0.25],
      [15, 9, 60, 6.5, -0.2],
      [-16, 10, 98, 6, 0.3],
      [15, 12, 128, 5, -0.28],
      [-14, 16, 150, 4.5, 0.35],
    ]) {
      const g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.9, 32), mat(w > 0 ? brass : copper, { roughness: 0.45, metalness: 0.2 }));
      g.rotation.x = Math.PI / 2;
      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      holder.rotation.y = Math.PI / 2;
      holder.add(g);
      const face = new THREE.Group();
      holder.add(face);
      addTeeth(face, r + 0.25, Math.round(r * 3.2), [0.8, 0.9, 0.9], w > 0 ? brass : copper, 'z');
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 1.1, 20), mat(navy));
      cap.rotation.x = Math.PI / 2;
      face.add(cap);
      this.group.add(holder);
      this.bigGears.push({ face, w });
    }

    // ---------------- Checkpoints, waypoints, spawns
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 1], w: 7, d: 3, wp: 0 },
      { z: 35.5, spawn: [0, DECK + 1, 37.6], w: 6, d: 1.2, wp: 5 },
      { z: 72.5, spawn: [0, DECK + 1, 75.2], w: 4, d: 1, wp: 7 },
      // On the bridge, between the first two windmills.
      { z: 85.5, spawn: [0, DECK + 1, 86], w: 0.5, d: 0.5, wp: 8 },
      { z: 100.8, spawn: [0, DECK + 1, 103], w: 4, d: 0.8, wp: 9 },
      { z: 124.4, spawn: [0, DECK + 1, 124.8], w: 5, d: 0.3, wp: 14 },
    ];
    this.waypoints = [
      { x: 0, z: 7, w: 5 },
      ...this.cogs.map((c) => ({ x: c.x, z: c.z, w: 0.8, reach: 0.5 })),
      { x: 0, z: 38, w: 3.5 },
      { x: 0, z: 72, w: 3.5 },
      { x: 0, z: 79, w: 0.8 },
      { x: 0, z: 100, w: 0.8 },
      { x: 0, z: 105.4, w: 1.2 },
      ...this.gondolas.map((g) => ({ z: g.z, reach: 0.4, dyn: (c, t) => g.xAt(t) })),
      { x: 0, z: 126, w: 4 },
      { x: 0, z: 143, w: 4 },
      { x: 0, z: 151, w: 7 },
    ];
    this.spawns = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) this.spawns.push({ x: -8.4 + k * 2.8, y: 0.6, z: 4 - r * 2, facing: 0 });
  }

  updateHammers(t) {
    for (const h of this.hammers) {
      const a = h.angle(t);
      const r = (this.arm - 0.9) / 2;
      h.arm.position.set(Math.sin(a) * r, this.pivotY - Math.cos(a) * r, h.z);
      h.arm.rotation.z = a;
    }
  }

  updateGondolas(t) {
    for (const g of this.gondolas) {
      const a = g.angle(t);
      for (const c of g.chains) {
        c.position.x = c.userData.x + (Math.sin(a) * this.rope) / 2;
        c.position.y = this.gPivotY - (Math.cos(a) * this.rope) / 2;
        c.rotation.z = a;
      }
    }
  }

  /** The belt pushes anyone standing on it backwards. */
  physicsStep(dt) {
    const belt = this.beltCol;
    for (const c of this.game.chars) {
      if (!c.active || c.puppet || !c.grounded || c.groundCol !== belt) continue;
      c.pos.z += this.beltSpeed * dt;
    }
  }

  update(dt) {
    this.updateBalloons();
    const g = this.gate;
    if (g && g.col.enabled && this.started && this.time - this.startTime > 0.7) {
      g.col.enabled = false;
      g.mesh.visible = false;
    }
    this.beltTex.offset.y -= (-this.beltSpeed * this.beltTex.repeat.y * dt) / this.beltLen;
    this.updateHammers(this.time);
    this.updateGondolas(this.time);
    for (const b of this.bigGears) b.face.rotation.z += b.w * dt;
  }

  isFinished(c) {
    return c.pos.z > this.finishZ && c.pos.y > 6.8;
  }
}
