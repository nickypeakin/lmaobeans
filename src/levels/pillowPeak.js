import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, radialGlowTexture } from '../materials.js';
import { starGeometry } from './summitStar.js';
import { clamp } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const RISE = 3.2; // height between tiers
const BOUNCE = 15;
const T0_END = 34.5; // the first tier runs from z 8 to here
const T1 = { z0: T0_END + 2.5, z1: T0_END + 27 }; // the second tier
const WAVE = { z0: T1.z1 + 4.5, n: 8, depth: 2, amp: 0.9, w: 2.2, lag: 0.9 };
const Z3 = WAVE.z0 + WAVE.n * WAVE.depth + 2.5; // the top tier starts here
const STAR_Z = Z3 + 9;

/** A pillow filling a w x h x d box: full size in the middle, thinning out to the seams. */
function pillowGeometry(w, h, d) {
  const size = [w, h, d];
  const thin = size.indexOf(Math.min(w, h, d));
  const [a, b] = [0, 1, 2].filter((k) => k !== thin);
  const g = new THREE.BoxGeometry(w, h, d, 12, 12, 12);
  const pos = g.attributes.position;
  const v = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    v[0] = pos.getX(i);
    v[1] = pos.getY(i);
    v[2] = pos.getZ(i);
    const na = Math.abs(v[a]) / (size[a] / 2);
    const nb = Math.abs(v[b]) / (size[b] / 2);
    v[thin] *= 1 - 0.7 * Math.pow(Math.max(na, nb), 2.5);
    // Round the corners off a little.
    const c = Math.max(0, na + nb - 1.4);
    v[a] *= 1 - 0.12 * c;
    v[b] *= 1 - 0.12 * c;
    pos.setXYZ(i, v[0], v[1], v[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Unranked final: a pile of bedding up to the star. Swinging pillows, sliding pillow walls, a shaking duvet. */
export class PillowPeak extends Level {
  static title = 'Pillow Peak';
  static blurb = 'Swinging pillows, sliding pillow walls, a shaking duvet and trampolines up to the star.';

  constructor(game) {
    super(game);
    this.name = PillowPeak.title;
    this.type = 'final';
    this.desc = 'Duck the swinging pillows, slip between the sliding pillow walls, ride the shaking duvet and bounce up the trampolines. First to grab the Golden Star wins!';
    this.killY = -12;
    this.timeLimit = 200;
    this.starPos = new THREE.Vector3(0, RISE * 3 + 1.95, STAR_Z);
    this.lighting = { sky: '#f2eaff', ground: '#b9a8ff', hemi: 1.3, sun: '#fff2f8', sunI: 2.5 };
    buildEnvironment(this, {
      top: '#2b2a6b',
      mid: '#9d8cff',
      bottom: '#ffd6f0',
      fog: '#c9b8ff',
      fogNear: 110,
      fogFar: 460,
      goo: '#8f7bff',
      gooY: -22,
      stars: true,
      center: new THREE.Vector3(0, 0, 50),
      decor: ['#ffd23f', '#ffffff', '#ff8ad8', '#bfe6ff'],
    });
    this.build();
    this.introPath = [
      [new THREE.Vector3(14, 20, 108), new THREE.Vector3(0, 10, 93)],
      [new THREE.Vector3(-15, 14, 84), new THREE.Vector3(0, 6, 73)],
      [new THREE.Vector3(15, 12, 58), new THREE.Vector3(0, 3, 49)],
      [new THREE.Vector3(-13, 9, 26), new THREE.Vector3(0, 1, 18)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    const sheet = '#e9e2ff';
    const pink = '#ff8ad8';
    const wood = '#b07a4a';
    const pillowMat = (c) => mat(c, { tex: 'dots', roughness: 0.85 });

    // ---------------- Start pad
    this.box({ size: [16, 2, 20], pos: [0, -1, -2], color: sheet, tex: 'tiles' });
    this.box({ size: [18, 2, 1], pos: [0, 0.5, -12.5], color: '#5b4a9e', tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 8.5, 0.8, -2], color: pink });
    this.pillar(-4, 0, -2.1, 1.6, '#c9b8ff');
    this.pillar(4, 0, -2.1, 1.6, '#c9b8ff');
    this.gate = this.box({
      size: [16, 3, 0.5],
      pos: [0, 1.5, 7.8],
      color: '#5b4a9e',
      tex: 'stripes',
      tile: 1,
      poseAt: (t, p, q) => {
        const k = this.started ? clamp((t - this.startTime) / 0.5, 0, 1) : 0;
        p.set(0, 1.5 - k * 3.6, 7.8);
        q.identity();
      },
    });
    this.makeArch(0, 8.3, 0, 17.5, pink, 'FINAL!', '#ffffff');

    // ---------------- Bolster pillows along the sides of a tier (they keep you on).
    const bolsters = (z0, z1, top) => {
      for (const s of [-1, 1]) {
        const { mesh } = this.box({ size: [1.2, 1.2, z1 - z0], pos: [s * 7.6, top + 0.6, (z0 + z1) / 2], material: pillowMat('#ffffff') });
        mesh.geometry.dispose();
        mesh.geometry = new THREE.CylinderGeometry(0.6, 0.6, z1 - z0, 16);
        mesh.geometry.rotateX(Math.PI / 2);
      }
    };

    // ---------------- T0: pillows swinging from the bedposts.
    this.box({ size: [18, 2, T0_END - 8], pos: [0, -1, (T0_END + 8) / 2], color: sheet, tex: 'tiles' });
    this.pillar(0, (T0_END + 8) / 2, -2.1, 1.8, '#c9b8ff');
    bolsters(8, T0_END, 0);
    const PIVOT = 7.2;
    const ROPE = 6;
    this.swings = [];
    [
      [12, 1.7, 0],
      [16.5, -1.9, 1.3],
      [21, 1.8, 2.4],
      [25.5, -2.0, 0.6],
      [30, 1.6, 3.4],
    ].forEach(([z, w, ph], k) => {
      const angAt = (t) => 0.95 * Math.sin(w * t + ph);
      const { mesh } = this.box({
        size: [2.6, 1.6, 1.8],
        pos: [0, PIVOT - ROPE, z],
        material: pillowMat(['#ffd6f0', '#bfe6ff', '#fff3b0', '#c8fff0', '#ffd6f0'][k]),
        knock: 0.55,
        poseAt: (t, p, q) => {
          const a = angAt(t);
          p.set(ROPE * Math.sin(a), PIVOT - ROPE * Math.cos(a), z);
          q.setFromAxisAngle(Z, a);
        },
      });
      mesh.geometry.dispose();
      mesh.geometry = pillowGeometry(2.6, 1.6, 1.8);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, ROPE - 0.8, 6), mat('#ffffff'));
      rope.position.y = (ROPE - 0.8) / 2 + 0.8;
      mesh.add(rope);
      // Bedposts and the rail they hang from.
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, PIVOT + 0.6, 12), mat(wood));
        post.position.set(s * 8.4, (PIVOT + 0.6) / 2 - 0.3, z);
        this.group.add(post);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), mat('#ffd23f'));
        knob.position.set(s * 8.4, PIVOT + 0.6, z);
        this.group.add(knob);
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 16.8, 10), mat(wood));
      beam.rotation.z = Math.PI / 2;
      beam.position.set(0, PIVOT, z);
      this.group.add(beam);
      this.camBlockers.push(new THREE.Box3(new THREE.Vector3(-8.4, PIVOT - 0.25, z - 0.25), new THREE.Vector3(8.4, PIVOT + 0.25, z + 0.25)));
      this.swings.push({ z });
    });

    // ---------------- Trampolines between the tiers.
    const tramp = (z, top) => {
      this.box({ size: [14, 1, 2.5], pos: [0, top - 0.5, z], material: mat('#4be3a1', { tex: 'stripes' }), bounce: BOUNCE });
      for (const x of [-5, -1.7, 1.7, 5]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 8, 24), mat('#ffffff'));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, top + 0.02, z);
        this.group.add(ring);
      }
    };
    tramp(T0_END + 1.25, 0.5);

    // ---------------- T1: pillow walls sliding side to side. There's always a gap somewhere.
    const t1 = RISE;
    this.box({ size: [16, 2, T1.z1 - T1.z0], pos: [0, t1 - 1, (T1.z0 + T1.z1) / 2], color: sheet, tex: 'tiles' });
    this.pillar(0, (T1.z0 + T1.z1) / 2, t1 - 2.1, 1.8, '#c9b8ff');
    bolsters(T1.z0, T1.z1, t1);
    [
      [T1.z0 + 4.5, 1.3, 0],
      [T1.z0 + 9.5, -1.5, 1.2],
      [T1.z0 + 14.5, 1.7, 2.5],
      [T1.z0 + 19.5, -1.4, 0.7],
    ].forEach(([z, w, ph], k) => {
      for (const side of [-1, 1]) {
        const xAt = (t) => 3 * Math.sin(w * t + ph) + side * 3.8;
        const { mesh } = this.box({
          size: [4.6, 2, 1.2],
          pos: [xAt(0), t1 + 1, z],
          material: pillowMat(['#ffd6f0', '#bfe6ff', '#fff3b0', '#c8fff0'][k]),
          knock: 0.5,
          poseAt: (t, p, q) => {
            p.set(xAt(t), t1 + 1, z);
            q.identity();
          },
        });
        mesh.geometry.dispose();
        mesh.geometry = pillowGeometry(4.6, 2, 1.2);
      }
    });
    tramp(T1.z1 + 1.25, t1 + 0.5);

    // ---------------- T2: the duvet, shaken in waves.
    const t2 = RISE * 2;
    this.box({ size: [16, 2, 2], pos: [0, t2 - 1, WAVE.z0 - 1], color: sheet, tex: 'tiles' });
    this.waves = [];
    for (let k = 0; k < WAVE.n; k++) {
      const z = WAVE.z0 + WAVE.depth * (k + 0.5);
      const topAt = (t) => t2 + WAVE.amp * Math.sin(WAVE.w * t - k * WAVE.lag);
      this.box({
        size: [14, 3, WAVE.depth],
        pos: [0, topAt(0) - 1.5, z],
        material: mat(k % 2 ? '#7fb8ff' : '#a9d4ff', { tex: 'stripes', roughness: 0.8 }),
        poseAt: (t, p, q) => {
          p.set(0, topAt(t) - 1.5, z);
          q.identity();
        },
      });
    }
    const waveEnd = WAVE.z0 + WAVE.depth * WAVE.n;
    this.pillar(0, (WAVE.z0 + waveEnd) / 2, t2 - 4, 1.8, '#c9b8ff');
    tramp(waveEnd + 1.25, t2 + 0.5);

    // ---------------- T3: the top, with two pillows circling the star.
    const t3 = RISE * 3;
    const z3 = Z3;
    this.box({ size: [16, 2, 17], pos: [0, t3 - 1, z3 + 8.5], color: '#fff3b0', tex: 'tiles' });
    this.pillar(-5, z3 + 8, t3 - 2.1, 2, '#c9b8ff');
    this.pillar(5, z3 + 8, t3 - 2.1, 2, '#c9b8ff');
    bolsters(z3, z3 + 17, t3);
    // The headboard at the back.
    this.box({ size: [17.6, 4.5, 0.8], pos: [0, t3 + 2.25, z3 + 17.4], color: wood, tex: 'stripes' });
    for (const s of [-1, 1]) {
      const heart = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 12), mat('#ff5fa2'));
      heart.scale.set(1, 1, 0.4);
      heart.position.set(s * 4.5, t3 + 3, z3 + 16.9);
      this.group.add(heart);
    }
    this.cyl({ radius: 1.6, height: 1, pos: [0, t3 + 0.5, STAR_Z], material: pillowMat('#ffd6f0'), segments: 32 });
    this.orbit = [];
    for (const off of [0, Math.PI]) {
      const posAt = (t, p) => p.set(Math.cos(1.3 * t + off) * 3.6, t3 + 0.8, STAR_Z + Math.sin(1.3 * t + off) * 3.6);
      const { mesh } = this.box({
        size: [2.2, 1.6, 1.6],
        pos: [3.6, t3 + 0.8, STAR_Z],
        material: pillowMat('#bfe6ff'),
        knock: 0.6,
        poseAt: (t, p, q) => {
          posAt(t, p);
          q.setFromAxisAngle(Y, -(1.3 * t + off));
        },
      });
      mesh.geometry.dispose();
      mesh.geometry = pillowGeometry(2.2, 1.6, 1.6);
    }
    this.star = new THREE.Mesh(starGeometry(), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffae00', emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.25 }));
    this.star.position.copy(this.starPos);
    this.star.castShadow = true;
    this.group.add(this.star);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialGlowTexture('rgba(255,236,150,0.9)', 'rgba(255,200,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    glow.scale.set(5, 5, 1);
    this.star.add(glow);
    for (const s of [-1, 1]) {
      this.balloons(s * 7.2, t3, z3 + 2);
      this.balloons(s * 7.2, t3, z3 + 14);
    }
    // A sleepy crescent moon and some puffy clouds (decor).
    const moon = new THREE.Mesh(new THREE.TorusGeometry(9, 3, 16, 48, Math.PI * 1.2), mat('#fff3b0', { emissive: '#ffd23f', emissiveIntensity: 0.4 }));
    moon.position.set(-38, 34, 80);
    moon.rotation.set(0, 0.6, 2.2);
    this.group.add(moon);
    for (const [x, y, z, s] of [
      [32, 6, 20, 1.4],
      [-30, 2, 40, 1.8],
      [34, 12, 82, 1.6],
    ]) {
      const cloud = new THREE.Group();
      for (const [cx, cy, r] of [
        [0, 0, 3],
        [3, -0.5, 2.3],
        [-3, -0.6, 2.2],
        [1.2, 1.6, 2],
      ]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat('#ffffff', { roughness: 0.9 }));
        b.position.set(cx, cy, 0);
        cloud.add(b);
      }
      cloud.position.set(x, y, z);
      cloud.scale.setScalar(s);
      this.group.add(cloud);
    }

    // ---------------- Checkpoints, waypoints, spawns
    this.waypoints = [
      { x: 0, z: 8, w: 4 },
      { x: 0, z: T0_END - 0.4, w: 4 },
      { x: 0, z: T0_END + 1.5, w: 4 },
      { x: 0, z: T1.z1 - 0.4, w: 3 },
      { x: 0, z: T1.z1 + 1.5, w: 4 },
      { x: 0, z: waveEnd - 0.2, w: 3 },
      { x: 0, z: waveEnd + 1.5, w: 4 },
      { x: 0, z: STAR_Z, w: 0, reach: -999 },
    ];
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 2], w: 6, d: 3, wp: 0 },
      { z: T1.z0 + 0.3, spawn: [0, t1 + 1, T1.z0 + 1.5], w: 5, d: 0.6, wp: 3 },
      { z: WAVE.z0 - 1.9, spawn: [0, t2 + 1, WAVE.z0 - 1], w: 5, d: 0.3, wp: 5 },
      { z: z3 + 0.5, spawn: [0, t3 + 1, z3 + 2], w: 5, d: 0.6, wp: 7 },
    ];
    this.spawns = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) this.spawns.push({ x: -6.5 + k * 2.6, y: 0.6, z: 5 - r * 2, facing: 0 });
  }

  update(dt) {
    this.updateBalloons();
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
