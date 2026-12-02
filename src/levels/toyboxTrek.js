import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat } from '../materials.js';
import { clamp, smooth } from '../utils.js';

const Y = new THREE.Vector3(0, 1, 0);
const frac = (x) => x - Math.floor(x);
const TOY = ['#ff4f4f', '#3e8bff', '#ffd23f', '#4be3a1', '#7b5cff', '#ff8a3d'];
// Xylophone keys, low to high (a major scale).
const NOTES = [262, 294, 330, 349, 392, 440, 494, 523];
const KEY_STEP = 2.4;
const GRID = { z0: 90, z1: 119, bridges: [-5, 0, 5], lanes: [94, 99, 104, 109, 114] }; // the marble run
const MARBLE_R = 0.95;
const ALLEY = { z0: 119, z1: 139, jacks: [122, 125.5, 129, 132.5, 136] }; // pop-up alley
const JACK_P = 2.2;
const TOWER_Z = 146; // the ring stacker
const RINGS = [6.5, 5.3, 4.1, 2.9]; // radii, each 0.9 higher than the last
const KEY0 = TOWER_Z + 3.9; // first key's z, just off the top ring
const KEY_TOP = 3.4; // first key's height; the scale steps down from there

/** Pop-up punch: 0 = tucked in its box, 1 = right across the path. u in [0,1). */
function jackOut(u) {
  if (u < 0.06) return smooth(u / 0.06);
  if (u < 0.3) return 1;
  if (u < 0.55) return 1 - smooth((u - 0.3) / 0.25);
  return 0;
}

/** Mallet timing: 0 = down on the key, 1 = up. u in [0,1). */
function malletLift(u) {
  if (u < 0.08) return 1 - smooth(u / 0.08);
  if (u < 0.22) return 0;
  if (u < 0.55) return smooth((u - 0.22) / 0.33);
  return 1;
}

/** Unranked race: a playroom course. Toy blocks, toy-car traffic, spinning tops, a marble run, pop-up alley, a ring stacker, a xylophone bridge, drums. */
export class ToyboxTrek extends Level {
  static title = 'Toybox Trek';
  static blurb = 'Toy blocks, toy-car traffic, spinning tops, a marble run, pop-up punches, a ring stacker and a xylophone that plays as you cross.';

  constructor(game) {
    super(game);
    this.name = ToyboxTrek.title;
    this.type = 'race';
    this.desc = 'Hop the toy blocks, cross the toy-car traffic, dodge the spinning tops, cross the marble run, time the pop-up punches, climb the turning ring stacker, play the xylophone down the scale (mind the mallets!) and bounce off the drums to the finish.';
    this.killY = -12;
    this.timeLimit = 180;
    this.lighting = { sky: '#fff7e8', ground: '#ffd9a8', hemi: 1.3, sun: '#fff1dc', sunI: 2.6 };
    buildEnvironment(this, {
      top: '#4aa8ff',
      mid: '#bfe8ff',
      bottom: '#fff2cc',
      fog: '#d2efff',
      goo: '#4be3a1',
      gooY: -20,
      center: new THREE.Vector3(0, 0, 92),
      decor: TOY,
    });
    this.lastKey = -1;
    this.build();
    this.introPath = [
      [new THREE.Vector3(16, 16, 185), new THREE.Vector3(0, 5, 170)],
      [new THREE.Vector3(-14, 10, 158), new THREE.Vector3(0, 2, 147)],
      [new THREE.Vector3(15, 9, 135), new THREE.Vector3(0, 0, 128)],
      [new THREE.Vector3(-15, 11, 112), new THREE.Vector3(0, 0, 102)],
      [new THREE.Vector3(15, 12, 84), new THREE.Vector3(0, 0, 75)],
      [new THREE.Vector3(-15, 11, 58), new THREE.Vector3(0, 0, 48)],
      [new THREE.Vector3(12, 9, 30), new THREE.Vector3(0, 0, 20)],
      [new THREE.Vector3(0, 5.5, -14), new THREE.Vector3(0, 1.5, 0)],
    ];
  }

  build() {
    const wood = '#ffe2b8';

    // ---------------- Start pad
    this.box({ size: [20, 2, 20], pos: [0, -1, -3], color: wood, tex: 'tiles' });
    this.box({ size: [22, 2, 1], pos: [0, 0.5, -13.5], color: '#3e8bff', tex: 'stripes' });
    for (const s of [-1, 1]) this.box({ size: [1, 1.6, 20], pos: [s * 10.5, 0.8, -3], color: '#ff4f4f' });
    this.pillar(-6, -2, -2.1, 1.6, '#ffc2dc');
    this.pillar(6, -2, -2.1, 1.6, '#ffc2dc');
    this.gate = this.box({
      size: [20, 3, 0.5],
      pos: [0, 1.5, 6.8],
      color: '#ffd23f',
      tex: 'stripes',
      tile: 1,
      poseAt: (t, p, q) => {
        const k = this.started ? clamp((t - this.startTime) / 0.5, 0, 1) : 0;
        p.set(0, 1.5 - k * 3.6, 6.8);
        q.identity();
      },
    });
    this.makeArch(0, 7.3, 0, 21, '#3e8bff', 'TOYBOX TREK', '#ffd23f');

    // ---------------- A: toy blocks to clamber over (none too tall to hop onto).
    this.box({ size: [18, 2, 27], pos: [0, -1, 20.5], color: wood, tex: 'tiles' });
    this.pillar(0, 20, -2.1, 1.6, '#ffc2dc');
    const blocks = [
      [-6, 11, 0.8],
      [-2, 12.5, 1.2],
      [3, 11.5, 0.6],
      [7, 13, 1],
      [-4.5, 16.5, 0.6],
      [0.5, 17, 1],
      [5, 18, 1.2],
      [-7, 21, 1.2],
      [-2.5, 22, 0.8],
      [2.5, 23, 0.6],
      [7, 23.5, 0.8],
      [-5, 27, 1],
      [0, 28, 1.2],
      [4.5, 28.5, 0.8],
      [-1.5, 30.5, 0.6],
    ];
    blocks.forEach(([x, z, h], i) => {
      this.box({ size: [2.2, h, 2.2], pos: [x, h / 2, z], rot: [0, (i % 3) * 0.3, 0], color: TOY[i % TOY.length], tex: 'dots', tile: 1.5 });
    });
    // A few stacked letter blocks round the edges (decor, out of the way).
    for (const [x, z, n] of [
      [-10.6, 12, 3],
      [10.6, 19, 2],
      [-10.6, 27, 2],
    ]) {
      for (let k = 0; k < n; k++) this.box({ size: [1.8, 1.8, 1.8], pos: [x, 0.9 + k * 1.8, z], rot: [0, k * 0.4, 0], color: TOY[(k + n) % TOY.length], tex: 'tiles', collide: false });
    }

    // ---------------- B: toy-car traffic. Six lanes, two cars each, zooming side to side.
    this.box({ size: [18, 2, 30], pos: [0, -1, 49], color: '#8f97b5', tex: 'tiles' });
    this.pillar(0, 49, -2.1, 1.6, '#ffc2dc');
    for (const z of [40.25, 44.75, 49.25, 53.75, 58.25]) this.box({ size: [17, 0.04, 0.3], pos: [0, 0.02, z], color: '#ffffff', collide: false, castShadow: false });
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16);
    const wheelMat = mat('#2b2840');
    this.cars = [];
    [
      [38, 0.95, 0],
      [42.5, -1.15, 0.8],
      [47, 1.3, 1.9],
      [51.5, -1.0, 2.6],
      [56, 1.2, 0.4],
      [60.5, -1.35, 1.4],
    ].forEach(([z, w, ph], lane) => {
      for (const off of [0, Math.PI]) {
        const xAt = (t) => 7.5 * Math.sin(w * t + ph + off);
        const color = TOY[(lane * 2 + (off ? 1 : 0)) % TOY.length];
        const { mesh } = this.box({
          size: [3.4, 1.1, 1.8],
          pos: [xAt(0), 0.75, z],
          color,
          knock: 0.7,
          poseAt: (t, p, q) => {
            p.set(xAt(t), 0.75, z);
            // Face the way it's driving.
            q.setFromAxisAngle(Y, Math.cos(w * t + ph + off) * w >= 0 ? 0 : Math.PI);
          },
        });
        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 1.5), mat('#ffffff', { roughness: 0.3 }));
        cab.position.set(-0.2, 0.85, 0);
        cab.castShadow = true;
        mesh.add(cab);
        for (const wx of [-1, 1]) {
          for (const wz of [-0.9, 0.9]) {
            const wh = new THREE.Mesh(wheelGeo, wheelMat);
            wh.rotation.x = Math.PI / 2;
            wh.position.set(wx, -0.45, wz);
            mesh.add(wh);
          }
        }
      }
    });

    // ---------------- C: spinning tops wandering in circles.
    this.box({ size: [18, 2, 26], pos: [0, -1, 77], color: wood, tex: 'tiles' });
    this.pillar(0, 77, -2.1, 1.6, '#ffc2dc');
    this.tops = [];
    [
      [-4, 69.5, 3.4, 1.1, 0],
      [4, 74.5, 3.4, -1.25, 1.5],
      [-3.5, 79.5, 3.2, 1.35, 3],
      [3.5, 84, 2.6, -1.5, 4.4],
    ].forEach(([cx, cz, r, w, ph], k) => {
      const { mesh } = this.cyl({
        radius: 1.3,
        height: 1.6,
        pos: [cx + r, 0.8, cz],
        color: TOY[(k * 2 + 1) % TOY.length],
        bumper: 9,
        hazard: true,
        poseAt: (t, p, q) => {
          const a = w * t + ph;
          p.set(cx + Math.cos(a) * r, 0.8, cz + Math.sin(a) * r);
          q.setFromAxisAngle(Y, t * 9);
        },
      });
      // Make it look like a top: a cone under a wide rim with a handle.
      mesh.geometry.dispose();
      mesh.geometry = new THREE.CylinderGeometry(1.5, 0.25, 1.6, 24);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.52, 0.25, 24), mat('#ffffff'));
      stripe.position.y = 0.55;
      mesh.add(stripe);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1, 10), mat(TOY[k % TOY.length]));
      handle.position.y = 1.3;
      mesh.add(handle);
    });

    // ---------------- D: the marble run. Three narrow walkways cross four marble tracks over the drop;
    // marbles roll side to side along the tracks and bowl peanuts into the holes.
    for (const x of GRID.bridges) this.box({ size: [1.6, 1, GRID.z1 - GRID.z0 - 2], pos: [x, -0.5, (GRID.z0 + GRID.z1) / 2 - 1], color: '#fff3b0', tex: 'tiles' });
    for (const z of GRID.lanes) {
      this.box({ size: [19.6, 1, 2], pos: [0, -0.51, z], color: '#8fd3ff', tex: 'stripes', tile: 2 });
      for (const s of [-1, 1]) this.box({ size: [0.6, 0.8, 2], pos: [s * 9.5, 0.4, z], color: '#ff4f8b' });
    }
    this.box({ size: [19.6, 1, 2], pos: [0, -0.5, GRID.z1 - 1], color: wood, tex: 'tiles' });
    for (const x of [-7.5, 7.5]) this.pillar(x, (GRID.z0 + GRID.z1) / 2, -1.1, 1, '#ffc2dc');
    this.marbles = [];
    const marbleGeo = new THREE.SphereGeometry(MARBLE_R, 24, 16);
    const swirlGeo = new THREE.TorusGeometry(MARBLE_R * 0.82, 0.16, 8, 28);
    [
      [94, 1.2, 0],
      [99, -1.45, 1.1],
      [104, 1.6, 2.3],
      [109, -1.35, 0.6],
      [114, 1.5, 1.7],
    ].forEach(([z, w, ph], lane) => {
      for (const off of [0, Math.PI]) {
        const xAt = (t) => 7.4 * Math.sin(w * t + ph + off);
        const color = TOY[(lane + (off ? 3 : 0)) % TOY.length];
        const { mesh } = this.cyl({
          radius: MARBLE_R,
          height: MARBLE_R * 2,
          pos: [xAt(0), MARBLE_R, z],
          material: mat(color, { roughness: 0.15 }),
          knock: 0.8,
          poseAt: (t, p, q) => {
            p.set(xAt(t), MARBLE_R, z);
            q.identity();
          },
        });
        mesh.geometry.dispose();
        mesh.geometry = marbleGeo;
        const swirl = new THREE.Mesh(swirlGeo, mat('#ffffff', { roughness: 0.2 }));
        mesh.add(swirl);
        this.marbles.push({ swirl, xAt });
      }
    });

    // ---------------- E: pop-up alley. A narrow path between jack-in-the-boxes that punch right across it.
    this.box({ size: [3, 1, ALLEY.z1 - ALLEY.z0], pos: [0, -0.5, (ALLEY.z0 + ALLEY.z1) / 2], color: wood, tex: 'tiles' });
    this.pillar(0, (ALLEY.z0 + ALLEY.z1) / 2, -1.1, 1.2, '#ffc2dc');
    this.jacks = [];
    ALLEY.jacks.forEach((z, i) => {
      const side = i % 2 ? -1 : 1;
      const ph = i * 0.45;
      const col = TOY[(i + 2) % TOY.length];
      // The box on its own little stand.
      this.box({ size: [2.8, 2.6, 2.8], pos: [side * 3.8, 0.8, z], color: col, tex: 'dots', tile: 1.5 });
      this.pillar(side * 3.8, z, -0.5, 1, '#ffc2dc');
      const lid = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.25, 2.8), mat(TOY[(i + 4) % TOY.length]));
      lid.position.set(side * 3.8 + side * 1.4, 2.2 + 1.3, z);
      lid.rotation.z = side * 1.25;
      this.group.add(lid);
      const xAt = (t) => side * (3.3 - 3.5 * jackOut(frac((t + ph) / JACK_P)));
      const { mesh } = this.box({
        size: [3.4, 1.2, 1.4],
        pos: [xAt(0), 0.75, z],
        color: '#ff4f4f',
        knock: 1,
        poseAt: (t, p, q) => {
          p.set(xAt(t), 0.75, z);
          q.identity();
        },
      });
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.85, 18, 12), mat('#ff4f4f'));
      fist.position.x = -side * 1.75;
      fist.scale.set(0.8, 1, 1);
      mesh.add(fist);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.3, 16), mat('#ffffff'));
      cuff.rotation.z = Math.PI / 2;
      cuff.position.x = -side * 0.9;
      mesh.add(cuff);
      this.jacks.push({ z, side, ph });
    });

    // ---------------- F: the ring stacker. Climb the rings (every other one turns) to the top.
    this.tower = [];
    RINGS.forEach((r, i) => {
      const top = 0.9 * (i + 1);
      const w = i % 2 ? -0.45 : 0.35;
      this.cyl({
        radius: r,
        height: top + 1,
        pos: [0, (top - 1) / 2, TOWER_Z],
        material: [mat(TOY[i], { tex: 'stripes' }), mat(TOY[i]), mat(TOY[i])],
        segments: 48,
        poseAt: (t, p, q) => {
          p.set(0, (top - 1) / 2, TOWER_Z);
          q.setFromAxisAngle(Y, w * t);
        },
      });
    });
    this.pillar(0, TOWER_Z, -1.1, 3, '#ffc2dc');

    // ---------------- G: the xylophone bridge, down the scale from the top of the tower.
    // Each key plays its note; mallets bonk down on some of them.
    this.keys = [];
    NOTES.slice()
      .reverse()
      .forEach((f, k) => {
      const top = KEY_TOP - 0.2 * k;
      const width = 5.4 - k * 0.2;
      const z = KEY0 + k * KEY_STEP;
      const { col } = this.box({ size: [width, 0.5, 2], pos: [0, top - 0.25, z], color: TOY[k % TOY.length] });
      col.note = f;
      this.keys.push({ z, top, col, f });
      // Bars underneath and pegs (decor).
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), mat('#ffffff'));
        p.position.set(s * (width / 2 - 0.5), top + 0.05, z);
        this.group.add(p);
      }
      });
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, KEY_STEP * 8), mat('#b07a4a'));
      rail.position.set(s * 1.6, KEY_TOP - 1.4, KEY0 + KEY_STEP * 3.5);
      rail.rotation.x = Math.atan2(1.4, KEY_STEP * 7);
      this.group.add(rail);
    }
    this.pillar(0, KEY0 + KEY_STEP * 3.5, KEY_TOP - 1.6, 1, '#ffc2dc');
    this.mallets = [];
    [
      [1, -1.1, 0],
      [3, 1.1, 0.7],
      [4, -1.0, 1.5],
      [6, 0.9, 1.1],
    ].forEach(([k, x, ph]) => {
      const key = this.keys[k];
      const P = 2.2;
      const yAt = (t) => key.top + 0.55 + 3.4 * malletLift(frac((t + ph) / P));
      const { mesh } = this.box({
        size: [1.8, 1.1, 1.8],
        pos: [x, yAt(0), key.z],
        color: '#ff4f8b',
        knock: 1,
        poseAt: (t, p, q) => {
          p.set(x, yAt(t), key.z);
          q.identity();
        },
      });
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 6, 10), mat('#b07a4a'));
      stick.position.y = 3.5;
      mesh.add(stick);
      this.mallets.push({ x, ph, P, key, wasDown: false });
    });

    // ---------------- H: drums to bounce up to the finish.
    const keyEnd = KEY0 + KEY_STEP * 7 + 1;
    const low = KEY_TOP - 1.4; // last key's height
    this.box({ size: [14, 2, 4], pos: [0, low - 1, keyEnd + 2], color: wood, tex: 'tiles' });
    this.pillar(0, keyEnd + 2, low - 2.1, 1.4, '#ffc2dc');
    const drumZ = keyEnd + 6.2;
    this.drumZ = drumZ;
    for (const x of [-4.5, 0, 4.5]) {
      this.cyl({ radius: 2.25, height: 1.6, pos: [x, low - 0.3, drumZ], material: [mat('#ff4f4f', { tex: 'stripes' }), mat('#fff8ea'), mat('#ff4f4f')], segments: 32, bounce: 17 });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.12, 8, 32), mat('#ffd23f'));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, low + 0.5, drumZ);
      this.group.add(rim);
    }
    this.box({ size: [14, 2.2, 4.5], pos: [0, low - 2.2, drumZ], color: '#ffc2dc', collide: false });

    // ---------------- Finish (raised)
    const fz = drumZ + 2.25;
    const fy = low + 4; // finish deck height
    this.finishY = fy;
    this.finishZ = fz + 2;
    this.finishArea = { x0: -8, x1: 8, z0: fz + 4, z1: fz + 14 };
    this.box({ size: [20, 2, 16], pos: [0, fy - 1, fz + 8], color: '#fff3b0', tex: 'tiles' });
    this.pillar(-6, fz + 8, fy - 2.1, 1.6, '#ffc2dc');
    this.pillar(6, fz + 8, fy - 2.1, 1.6, '#ffc2dc');
    for (const s of [-1, 1]) this.box({ size: [0.8, 1.6, 16], pos: [s * 10.4, fy + 0.8, fz + 8], color: '#3e8bff' });
    this.box({ size: [21.6, 3, 0.8], pos: [0, fy + 1.5, fz + 16.4], color: '#7b5cff', tex: 'stripes' });
    this.box({ size: [20, 0.06, 1.4], pos: [0, fy + 0.03, this.finishZ], material: mat('#ffffff', { tex: 'checker' }), collide: false, castShadow: false });
    this.makeArch(0, this.finishZ, fy, 21, '#ff5fa2', 'FINISH', '#ffffff');
    for (const s of [-1, 1]) {
      this.balloons(s * 9.6, fy, fz + 4);
      this.balloons(s * 9.6, fy, fz + 14);
    }
    this.balloons(-9.4, 0, 7.3);
    this.balloons(9.4, 0, 7.3);
    // Giant crayons leaning beside the course (decor).
    for (const [x, z, c, r] of [
      [-13, 30, '#ff4f4f', 0.35],
      [13.5, 52, '#3e8bff', -0.3],
      [-13, 78, '#4be3a1', 0.25],
      [13, 98, '#ffd23f', -0.35],
    ]) {
      const cr = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 14, 6), mat(c));
      cr.add(body);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.4, 6), mat(c));
      tip.position.y = 8.2;
      cr.add(tip);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.13, 1.13, 1.2, 6), mat('#ffffff'));
      band.position.y = 4;
      cr.add(band);
      cr.position.set(x, -2, z);
      cr.rotation.z = r;
      this.group.add(cr);
    }

    // ---------------- Checkpoints, waypoints, spawns
    this.checkpoints = [
      { z: -100, spawn: [0, 1, 1], w: 7, d: 3, wp: 0 },
      { z: 33.5, spawn: [0, 1, 35], w: 6, d: 0.6, wp: 2 },
      { z: 62.5, spawn: [0, 1, 63.6], w: 6, d: 0.3, wp: 3 },
      { z: 87, spawn: [0, 1, 88.6], w: 5, d: 0.4, wp: 3 },
      { z: GRID.z1 - 1.7, spawn: [0, 1, GRID.z1 - 1], w: 7, d: 0.2, wp: 5 },
      { z: ALLEY.z1 - 1.2, spawn: [0, 1, ALLEY.z1 - 0.6], w: 1, d: 0.1, wp: 6 },
      { z: KEY0 + 2 * KEY_STEP - 0.6, spawn: [0, KEY_TOP - 0.4 + 1, KEY0 + 2 * KEY_STEP], w: 1, d: 0.3, wp: 8 },
      { z: keyEnd + 0.5, spawn: [0, low + 1, keyEnd + 2], w: 5, d: 0.8, wp: 9 },
    ];
    // Through the marble run, stick to the nearest walkway.
    const walkway = (c) => GRID.bridges.reduce((a, b) => (Math.abs(b - c.pos.x) < Math.abs(a - c.pos.x) ? b : a));
    this.waypoints = [
      { x: 0, z: 7, w: 6 },
      { x: 0, z: 34, w: 6 },
      { x: 0, z: 63.5, w: 6 },
      { z: GRID.z0 + 0.5, dyn: walkway },
      { z: GRID.z1 - 1.2, dyn: walkway },
      { x: 0, z: ALLEY.z1, w: 0.5 },
      { x: 0, z: TOWER_Z, w: 1.5 },
      { x: 0, z: KEY0, w: 1 },
      { x: 0, z: keyEnd, w: 1.2 },
      { x: 0, z: drumZ, w: 4.5 },
      { x: 0, z: this.finishZ + 2, w: 6 },
      { x: 0, z: fz + 9, w: 7 },
    ];
    this.spawns = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) this.spawns.push({ x: -8.4 + k * 2.8, y: 0.6, z: 4 - r * 2, facing: 0 });
  }

  update() {
    this.updateBalloons();
    for (const m of this.marbles) m.swirl.rotation.z = -m.xAt(this.time) / MARBLE_R;
    const g = this.gate;
    if (g && g.col.enabled && this.started && this.time - this.startTime > 0.7) {
      g.col.enabled = false;
      g.mesh.visible = false;
    }
    const game = this.game;
    const snd = game.sound;
    if (!snd || !snd.ctx) return;
    // Your peanut plays the key it lands on.
    const pc = game.playerChar;
    const k = pc && pc.grounded && pc.groundCol ? pc.groundCol.note : undefined;
    if (k !== undefined && k !== this.lastKey) snd.note(k, 1);
    this.lastKey = k ?? (pc && pc.grounded ? -1 : this.lastKey);
    // Mallets play their key when they bonk it (if you're nearby).
    for (const m of this.mallets) {
      const down = malletLift(frac((this.time + m.ph) / m.P)) < 0.02;
      if (down && !m.wasDown && pc && Math.abs(pc.pos.z - m.key.z) < 18) snd.note(m.key.f / 2, 0.7);
      m.wasDown = down;
    }
  }

  isFinished(c) {
    return c.pos.z > this.finishZ && c.pos.y > this.finishY - 0.5;
  }
}
