import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, radialGlowTexture } from '../materials.js';
import { starGeometry } from './summitStar.js';
import { clamp, smooth } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const frac = (x) => x - Math.floor(x);
const COMET_R = 1.2;
const COMET_P = 2.8; // seconds between drops on a spot

/** Ranked final: bob across the moons, dodge the comet shower, slip through the asteroid belt and bounce up to the star. */
export class CometCauseway extends Level {
  static title = 'Comet Causeway';
  static blurb = 'Bobbing moons, a comet shower, sliding asteroids and gravity pads up to the star.';

  constructor(game) {
    super(game);
    this.name = CometCauseway.title;
    this.type = 'final';
    this.desc = 'Hop the bobbing moons, dodge the comet shower, slip through the asteroid belt and ride the gravity pads up. First to grab the Golden Star wins!';
    this.killY = -12;
    this.timeLimit = 200;
    this.starPos = new THREE.Vector3(0, 8.75, 118);
    this.lighting = { sky: '#ece4ff', ground: '#7b5cff', hemi: 1.25, sun: '#fff0f8', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#0d0b33',
      mid: '#43308f',
      bottom: '#ff8ad8',
      fog: '#3a2a80',
      fogNear: 110,
      fogFar: 460,
      goo: '#2a1f6e',
      gooY: -22,
      stars: true,
      center: new THREE.Vector3(0, 0, 60),
      decor: ['#ffd23f', '#3ec6ff', '#ff5fa2', '#ffffff', '#4be3a1'],
    });
    this.build();
    this.introPath = [
      [new THREE.Vector3(14, 18, 132), new THREE.Vector3(0, 8, 118)],
      [new THREE.Vector3(-16, 14, 102), new THREE.Vector3(0, 4, 96)],
      [new THREE.Vector3(15, 10, 80), new THREE.Vector3(0, 1, 74)],
      [new THREE.Vector3(-14, 12, 56), new THREE.Vector3(0, 1, 50)],
      [new THREE.Vector3(12, 8, 30), new THREE.Vector3(0, 1, 22)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    const deck = '#d9ccff';
    const pink = '#ff5fa2';
    const navy = '#2b2160';

    // ---------------- Start pad
    this.box({ size: [16, 2, 20], pos: [0, -1, -2], color: deck, tex: 'tiles' });
    this.box({ size: [18, 2, 1], pos: [0, 0.5, -12.5], color: navy, tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 8.5, 0.8, -2], color: pink });
    this.pillar(-4, 0, -2.1, 1.6, '#8f7bff');
    this.pillar(4, 0, -2.1, 1.6, '#8f7bff');
    this.gate = this.box({
      size: [16, 3, 0.5],
      pos: [0, 1.5, 7.8],
      color: navy,
      tex: 'stripes',
      tile: 1,
      poseAt: (t, p, q) => {
        const k = this.started ? clamp((t - this.startTime) / 0.5, 0, 1) : 0;
        p.set(0, 1.5 - k * 3.6, 7.8);
        q.identity();
      },
    });
    this.makeArch(0, 8.3, 0, 17.5, pink, 'FINAL!', '#ffd23f');

    // ---------------- A: bobbing moons
    this.box({ size: [12, 2, 3], pos: [0, -1, 9.5], color: deck, tex: 'tiles' });
    const moonTop = [mat('#b9b6d9'), mat('#ecebff', { tex: 'dots' }), mat('#b9b6d9')];
    this.moons = [];
    [-2.2, 2.2, -2.2, 2.2, -2.2, 2.2].forEach((x, k) => {
      const z = 14 + k * 4.5;
      const topAt = (t) => 0.4 + 0.85 * Math.sin(1.6 * t + k * 1.15);
      this.cyl({
        radius: 2,
        height: 1.2,
        pos: [x, topAt(0) - 0.6, z],
        material: moonTop,
        segments: 36,
        poseAt: (t, p, q) => {
          p.set(x, topAt(t) - 0.6, z);
          q.setFromAxisAngle(Y, 0.3 * t + k);
        },
      });
      this.moons.push({ x, z });
    });

    // ---------------- B: the comet shower. Comets drop on marked spots, sit a moment, then sink away.
    this.box({ size: [12, 2, 24], pos: [0, -0.6, 51], color: deck, tex: 'tiles' });
    this.pillar(-3, 45, -1.7, 1.4, '#8f7bff');
    this.pillar(3, 57, -1.7, 1.4, '#8f7bff');
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.2, 24], pos: [s * 6.4, 1, 51], color: pink });
    const cometMat = mat('#ffb347', { emissive: '#ff7a00', emissiveIntensity: 0.55, roughness: 0.35 });
    const glowMat = new THREE.SpriteMaterial({ map: radialGlowTexture('rgba(255,200,120,0.85)', 'rgba(255,90,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ff2d3d', transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const ringGeo = new THREE.RingGeometry(COMET_R - 0.15, COMET_R + 0.2, 32);
    this.comets = [];
    [
      [-3.2, 43, 0],
      [3.2, 45.5, 1.4],
      [0, 48.5, 0.6],
      [-3.2, 52, 2.1],
      [3.2, 54.5, 0.2],
      [0, 57.5, 1.7],
      [-3.2, 60, 1.0],
    ].forEach(([x, z, ph]) => {
      // u: 0-0.22 falling, 0.22-0.5 sitting on the deck, 0.5-0.6 sinking, then gone.
      const yAt = (t) => {
        const u = frac((t + ph) / COMET_P);
        if (u < 0.22) return 0.4 + COMET_R + 24 * (1 - smooth(u / 0.22)) ** 1.6;
        if (u < 0.5) return 0.4 + COMET_R;
        if (u < 0.6) return 0.4 + COMET_R - ((u - 0.5) / 0.1) * 4;
        return -30;
      };
      const { mesh, col } = this.cyl({
        radius: COMET_R,
        height: COMET_R * 2,
        pos: [x, yAt(0), z],
        material: cometMat,
        segments: 20,
        knock: 0.9,
        poseAt: (t, p, q) => {
          p.set(x, yAt(t), z);
          q.setFromAxisAngle(Y, t * 2);
        },
      });
      // The collider's a cylinder; show a ball.
      mesh.geometry.dispose();
      mesh.geometry = new THREE.SphereGeometry(COMET_R, 20, 14);
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(4, 4, 1);
      mesh.add(glow);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.43, z);
      this.group.add(ring);
      this.comets.push({ x, z, ph, ring, col });
    });

    // ---------------- C: the asteroid belt. A narrow bridge with rocks sliding across it.
    this.box({ size: [6, 1, 24], pos: [0, -0.1, 75], color: '#9fd8ff', tex: 'tiles' });
    this.pillar(0, 70, -0.7, 1, '#8f7bff');
    this.pillar(0, 80, -0.7, 1, '#8f7bff');
    const rockMat = mat('#8a7a9e', { tex: 'dots', roughness: 0.8 });
    [
      [67, 1.3, 0],
      [72, -1.55, 1.2],
      [77, 1.8, 2.3],
      [82, -1.4, 0.7],
    ].forEach(([z, w, ph]) => {
      this.box({
        size: [2.2, 1.8, 1.8],
        pos: [0, 1.3, z],
        material: rockMat,
        knock: 0.65,
        poseAt: (t, p, q) => {
          p.set(5 * Math.sin(w * t + ph), 1.3, z);
          q.setFromAxisAngle(Y, Math.sin(w * t + ph) * 0.4);
        },
      });
    });

    // ---------------- D: gravity pads up two decks.
    this.box({ size: [12, 2, 6], pos: [0, -0.6, 90], color: deck, tex: 'tiles' });
    this.pillar(0, 90, -1.7, 1.4, '#8f7bff');
    const padTex = mat('#4be3a1', { tex: 'stripes' });
    this.box({ size: [12, 1, 2.5], pos: [0, 0.4, 94.25], material: padTex, bounce: 15 });
    this.box({ size: [12, 2, 8.25], pos: [0, 2.6, 99.625], color: deck, tex: 'tiles' });
    this.pillar(0, 99.6, 1.5, 1.4, '#8f7bff');
    this.box({ size: [12, 1, 2.5], pos: [0, 3.6, 105], material: padTex, bounce: 15 });
    for (const [z, y] of [
      [94.25, 0.92],
      [105, 4.12],
    ]) {
      for (const x of [-4.5, -1.5, 1.5, 4.5]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 8, 24), mat('#ffffff'));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, y, z);
        this.group.add(ring);
      }
    }

    // ---------------- E: the star platform, with a low beam sweeping round the star.
    this.box({ size: [16, 2, 18.5], pos: [0, 5.8, 115.5], color: '#fff3b0', tex: 'tiles' });
    this.pillar(-5, 115, 4.7, 2, '#8f7bff');
    this.pillar(5, 115, 4.7, 2, '#8f7bff');
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.4, 18.5], pos: [s * 8.4, 7.5, 115.5], color: pink });
    this.box({ size: [17.6, 3, 0.8], pos: [0, 8.3, 125.1], color: navy, tex: 'stripes' });
    this.cyl({ radius: 1.6, height: 1, pos: [0, 7.3, 118], color: '#ffd23f', segments: 36 });
    this.cyl({ radius: 1.9, height: 0.2, pos: [0, 6.9, 118], color: '#ff8a3d', segments: 36, collide: false });
    this.box({
      size: [11, 0.5, 0.5],
      pos: [0, 7.25, 118],
      color: '#3ec6ff',
      tex: 'stripes',
      tile: 1,
      knock: 0.7,
      poseAt: (t, p, q) => {
        p.set(0, 7.25, 118);
        q.setFromAxisAngle(Y, 1.5 * t);
      },
    });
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
      this.balloons(s * 7.2, 6.8, 108.5);
      this.balloons(s * 7.2, 6.8, 123);
    }
    // Ringed planets out in space (decor).
    for (const [x, y, z, r, c] of [
      [-40, 30, 70, 9, '#ff8ad8'],
      [46, 18, 120, 6, '#3ec6ff'],
      [30, 42, 20, 5, '#ffd23f'],
    ]) {
      const planet = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), mat(c, { roughness: 0.6 }));
      planet.position.set(x, y, z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.7, r * 0.12, 8, 64), mat('#ffffff', { roughness: 0.4 }));
      ring.rotation.x = Math.PI / 2.4;
      planet.add(ring);
      this.group.add(planet);
    }

    // ---------------- Checkpoints, waypoints, spawns
    this.waypoints = [
      { x: 0, z: 8, w: 4 },
      ...this.moons.map((m) => ({ x: m.x, z: m.z, w: 0.6, reach: 0.4 })),
      { x: 0, z: 40, w: 4 },
      { x: 0, z: 63, w: 2 },
      { x: 0, z: 87, w: 1.5 },
      { x: 0, z: 94.5, w: 4 },
      { x: 0, z: 104.8, w: 4 },
      { x: 0, z: 118, w: 0, reach: -999 },
    ];
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 2], w: 6, d: 3, wp: 0 },
      { z: 39.5, spawn: [0, 1.4, 40.6], w: 5, d: 0.5, wp: 7 },
      { z: 62, spawn: [0, 1.4, 62.2], w: 2.2, d: 0.2, wp: 8 },
      { z: 87.5, spawn: [0, 1.4, 90], w: 5, d: 1, wp: 10 },
      { z: 96.5, spawn: [0, 4.6, 99.6], w: 5, d: 1.5, wp: 11 },
      { z: 107, spawn: [0, 7.8, 108.6], w: 6, d: 0.8, wp: 12 },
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
    // Warning rings under the comets that are about to land.
    for (const c of this.comets) {
      const u = frac((this.time + c.ph) / COMET_P);
      const show = u > 0.8 || u < 0.22;
      c.ring.visible = show;
      if (show) c.ring.material.opacity = 0.45 + 0.35 * Math.sin(this.time * 16);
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
