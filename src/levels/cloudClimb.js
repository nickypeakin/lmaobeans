import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, radialGlowTexture } from '../materials.js';
import { starGeometry } from './summitStar.js';
import { clamp, smooth } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);

/** 0 at the bottom, 1 at the top: waits, rises, waits, comes back down. u in [0,1). */
function liftCurve(u) {
  if (u < 0.25) return 0;
  if (u < 0.5) return smooth((u - 0.25) / 0.25);
  if (u < 0.75) return 1;
  return 1 - smooth((u - 0.75) / 0.25);
}

/** 0 while the bridge piece is in place, 1 while it's pulled out of the way. u in [0,1). */
function snapCurve(u) {
  if (u < 0.55) return 0;
  if (u < 0.63) return smooth((u - 0.55) / 0.08);
  if (u < 0.85) return 1;
  if (u < 0.93) return 1 - smooth((u - 0.85) / 0.08);
  return 0;
}

const frac = (x) => x - Math.floor(x);

/** Final round: jump the rolling bars, ride the lifts up, cross the snap bridge and grab the star. */
export class CloudClimb extends Level {
  static title = 'Cloud Climb';
  static blurb = 'Rolling bars, lifts, a snap bridge and orbiting bumpers on the way up.';

  constructor(game) {
    super(game);
    this.name = CloudClimb.title;
    this.type = 'final';
    this.desc = 'Jump the rolling bars, ride the lifts up three floors, time the snap bridge and get past the orbiting bumpers. First to grab the Golden Star wins!';
    this.killY = -12;
    this.timeLimit = 210;
    this.starPos = new THREE.Vector3(0, 13.95, 103);
    this.lighting = { sky: '#fff0e8', ground: '#c9a6ff', hemi: 1.3, sun: '#ffe6c4', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#5b3cc4',
      mid: '#ff9ecf',
      bottom: '#ffe3c2',
      fog: '#ffc7d9',
      goo: '#ffcf3f',
      gooY: -22,
      center: new THREE.Vector3(0, 0, 55),
      decor: ['#ffd23f', '#ff5fa2', '#ffffff', '#7b5cff', '#3ec6ff'],
    });
    this.build();
    this.introPath = [
      [new THREE.Vector3(12, 22, 120), new THREE.Vector3(0, 13, 103)],
      [new THREE.Vector3(-15, 19, 84), new THREE.Vector3(0, 12, 78)],
      [new THREE.Vector3(16, 14, 56), new THREE.Vector3(0, 6, 50)],
      [new THREE.Vector3(-12, 9, 26), new THREE.Vector3(0, 1, 22)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    // ---------------- Start pad
    this.box({ size: [16, 2, 20], pos: [0, -1, -2], color: '#ffe3c2', tex: 'tiles' });
    this.box({ size: [18, 2, 1], pos: [0, 0.5, -12.5], color: '#7b5cff', tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 8.5, 0.8, -2], color: '#ff5fa2' });
    this.pillar(-4, 0, -2.1);
    this.pillar(4, 0, -2.1);
    this.gate = this.box({
      size: [16, 3, 0.5],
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
    this.makeArch(0, 8.3, 0, 17.5, '#ff5fa2', 'FINAL!', '#ffd23f');

    // ---------------- Section A: rolling bars (jump them as they come)
    this.box({ size: [14, 2, 30], pos: [0, -1, 23], color: '#fff3d6', tex: 'tiles' });
    this.pillar(0, 16, -2.1, 1.8);
    this.pillar(0, 30, -2.1, 1.8);
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.4, 30], pos: [s * 7.4, 0.7, 23], color: '#7b5cff' });
    for (const [z, w, ph] of [
      [14, 1.3, 0],
      [21, -1.5, 1.4],
      [28, 1.7, 2.8],
    ]) {
      this.box({
        size: [14.4, 0.6, 0.6],
        pos: [0, 0.45, z],
        color: '#ff4f8b',
        tex: 'hazard',
        tile: 1,
        knock: 0.6,
        poseAt: (t, p, q) => {
          p.set(0, 0.45, z + 2.8 * Math.sin(w * t + ph));
          q.identity();
        },
      });
    }
    this.bunting([[-7.4, 3.6, 8.5], [-7.4, 3.6, 23], [-7.4, 3.6, 37.5]]);
    this.bunting([[7.4, 3.6, 8.5], [7.4, 3.6, 23], [7.4, 3.6, 37.5]]);
    for (const [x, z] of [[-7.4, 8.5], [-7.4, 23], [-7.4, 37.5], [7.4, 8.5], [7.4, 23], [7.4, 37.5]]) {
      this.cyl({ radius: 0.14, height: 3.8, pos: [x, 1.9, z], color: '#ffffff', collide: false });
    }

    // ---------------- Section B: three floors of lifts
    const ledgeColors = ['#ffc2e0', '#c8fff0', '#d9ccff'];
    const ledges = [
      { z0: 42, z1: 47, top: 4 },
      { z0: 51, z1: 56, top: 8 },
      { z0: 60, z1: 66, top: 12 },
    ];
    ledges.forEach((l, i) => {
      const h = l.top + 3;
      this.box({ size: [12, h, l.z1 - l.z0], pos: [0, l.top - h / 2, (l.z0 + l.z1) / 2], color: ledgeColors[i], tex: 'tiles' });
      for (const s of [-1, 1]) this.box({ size: [0.8, 1.2, l.z1 - l.z0], pos: [s * 6.4, l.top + 0.6, (l.z0 + l.z1) / 2], color: '#ff5fa2' });
    });
    this.liftPairs = [];
    const liftMat = mat('#ffd23f', { tex: 'stripes' });
    [40, 49, 58].forEach((z, i) => {
      const base = i * 4;
      const pair = [-1, 1].map((s) => {
        const ph = s > 0 ? 0.5 : 0;
        const topAt = (t) => base + 4 * liftCurve(frac(t / 6 + ph + i * 0.17));
        const x = s * 3.2;
        const { mesh } = this.box({
          size: [5, 1, 3.5],
          pos: [x, base - 0.5, z],
          material: liftMat,
          poseAt: (t, p, q) => {
            p.set(x, topAt(t) - 0.5, z);
            q.identity();
          },
        });
        // A rail post each side so the lifts read as lifts.
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 10), mat('#ffffff'));
        rod.position.set(s * 2.3, -3.3, 0);
        mesh.add(rod);
        this.cyl({ radius: 0.25, height: base + 7, pos: [x + s * 2.9, (base + 7) / 2 - 2, z], color: '#7b5cff' });
        return { x, topAt };
      });
      this.liftPairs.push({ z, pair });
    });
    this.balloons(-5.6, 12, 64.5);
    this.balloons(5.6, 12, 64.5);

    // ---------------- Section C: snap bridge
    this.snaps = [];
    const snapColors = ['#ff9ad5', '#ffd23f', '#7ee0c3', '#9b8cff', '#ff8a3d', '#3ec6ff'];
    for (let k = 0; k < 6; k++) {
      const z = 68 + k * 4;
      const side = k % 2 ? 1 : -1;
      const ph = k * 0.13;
      this.box({
        size: [5, 1, 4],
        pos: [0, 11.5, z],
        color: snapColors[k],
        tex: 'dots',
        poseAt: (t, p, q) => {
          p.set(side * 6 * snapCurve(frac(t / 5 + ph)), 11.5, z);
          q.identity();
        },
      });
      this.snaps.push(z);
    }
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 24), mat('#ffffff'));
      rail.position.set(s * 9, 11.2, 78);
      this.group.add(rail);
    }
    this.pillar(-9, 70, 11, 0.6);
    this.pillar(9, 86, 11, 0.6);

    // ---------------- Summit
    this.box({ size: [18, 2, 20], pos: [0, 11, 100], color: '#fff3b0', tex: 'tiles' });
    this.pillar(-5, 100, 9.9, 2);
    this.pillar(5, 100, 9.9, 2);
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.4, 20], pos: [s * 9.4, 12.7, 100], color: '#7b5cff' });
    this.box({ size: [19.6, 3, 0.8], pos: [0, 13.5, 110.4], color: '#ff5fa2', tex: 'stripes' });
    this.cyl({ radius: 1.6, height: 1, pos: [0, 12.5, 103], color: '#ffd23f', segments: 36 });
    this.cyl({ radius: 1.9, height: 0.2, pos: [0, 12.1, 103], color: '#ff8a3d', segments: 36, collide: false });
    const bumperMat = mat('#3ec6ff', { roughness: 0.3 });
    for (let k = 0; k < 3; k++) {
      const b = this.cyl({
        radius: 0.8,
        height: 2,
        pos: [4.4, 13, 103],
        material: bumperMat,
        segments: 24,
        bumper: 10,
        hazard: true,
        poseAt: (t, p, q) => {
          const a = 0.9 * t + (k * Math.PI * 2) / 3;
          p.set(Math.cos(a) * 4.4, 13, 103 + Math.sin(a) * 4.4);
          q.setFromAxisAngle(Y, a);
        },
      });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ffd23f'));
      cap.position.y = 1;
      b.mesh.add(cap);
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
      this.balloons(s * 8.2, 12, 92);
      this.balloons(s * 8.2, 12, 108.5);
    }

    // ---------------- Checkpoints, waypoints, spawns
    // Head for whichever lift of the pair is closest to our height (the one we can step onto).
    const liftWp = (lp) => ({
      z: lp.z,
      reach: 0.4,
      dyn: (c, t) => {
        const feet = c.pos.y - c.radius;
        let best = lp.pair[0];
        for (const l of lp.pair) if (Math.abs(l.topAt(t) - feet) < Math.abs(best.topAt(t) - feet)) best = l;
        return best.x;
      },
    });
    // Off a lift, go straight on to the ledge in front.
    const ahead = (z) => ({ z, dyn: (c) => clamp(c.pos.x, -4, 4) });
    this.waypoints = [
      { x: 0, z: 8, w: 4 },
      { x: 0, z: 35, w: 4 },
      liftWp(this.liftPairs[0]),
      ahead(44.5),
      liftWp(this.liftPairs[1]),
      ahead(53.5),
      liftWp(this.liftPairs[2]),
      ahead(63),
      ...this.snaps.map((z) => ({ x: 0, z, w: 0.5 })),
      { x: 0, z: 93, w: 3 },
      { x: 0, z: 103, w: 0, reach: -999 },
    ];
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 2], w: 6, d: 3, wp: 0 },
      { z: 34.5, spawn: [0, 1, 36], w: 5, d: 1, wp: 1 },
      { z: 42.5, spawn: [0, 5, 44.5], w: 4, d: 1, wp: 3 },
      { z: 51.5, spawn: [0, 9, 53.5], w: 4, d: 1, wp: 5 },
      { z: 60.5, spawn: [0, 13, 63], w: 4, d: 1, wp: 7 },
      { z: 90.5, spawn: [0, 13, 93], w: 6, d: 1, wp: 8 + this.snaps.length },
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
