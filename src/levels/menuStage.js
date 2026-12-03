import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, signTexture } from '../materials.js';
import { addPremiumHat } from '../cosmetics.js';

const BULB_ON = ['#fff2a8', '#ffd23f', '#ff9fd0', '#9fe8ff'];
const WHITE = new THREE.Color('#ffffff');
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false }); // colliders with nothing to draw
HIDDEN.userData.shared = true;
const _o = new THREE.Object3D();

/** Sets an instance from [x, y, z, rx, ry, rz, sx, sy, sz] (rotations and scales optional). */
function poseInstance(mesh, i, p) {
  _o.position.set(p[0], p[1], p[2]);
  _o.rotation.set(p[3] || 0, p[4] || 0, p[5] || 0);
  const sx = p[6] ?? 1;
  _o.scale.set(sx, p[7] ?? sx, p[8] ?? sx);
  _o.updateMatrix();
  mesh.setMatrixAt(i, _o.matrix);
}
const PALETTE = ['#ff5fa2', '#ffd23f', '#3ec6ff', '#4be3a1', '#7b5cff', '#ff8a3d'];

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Vertical stripes, for tents and awnings. */
function stripeTex(a, b, n) {
  return canvasTex(256, 16, (g, w, h) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? b : a;
      g.fillRect((i * w) / n, 0, w / n + 1, h);
    }
  });
}

/** A five-pointed star path. */
function star(g, x, y, r, inner = 0.45) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

/**
 * The main menu: a fairground on a floating island at sunset. Your peanut stands on a
 * light-up turntable; behind it the other peanuts mill about between a Ferris wheel,
 * the Bean Shop stall and a big top, while searchlights sweep the sky.
 */
export class MenuStage extends Level {
  constructor(game) {
    super(game);
    this.type = 'menu';
    this.name = 'Menu';
    this.killY = -40;
    this.lighting = { sky: '#fff0f6', ground: '#9a7bff', hemi: 1.25, sun: '#ffd8b0', sunI: 2.5 };
    buildEnvironment(this, {
      top: '#3b30a8',
      mid: '#ff92c2',
      bottom: '#ffd29a',
      fog: '#ffb8d2',
      fogNear: 120,
      fogFar: 460,
      goo: '#7b5cff',
      center: new THREE.Vector3(0, 0, -10),
      clouds: 26,
      gooY: -26,
      decor: ['#ff5fa2', '#3ec6ff', '#ffffff', '#4be3a1'],
    });
    this.gooY = -26;
    this.strips = []; // bulb strings that chase: { mesh, colors, step, n }
    this.lite = !!game.lowGfx;
    this.buildGround();
    this.buildTurntable();
    this.buildWheel(-8.6, -21);
    this.buildShop(6.3, -6.7);
    this.buildBigTop(10.5, -25);
    this.buildLights();
    this.buildSearchlights();
    this.balloons(-7.3, 0, -6.6, ['#ff5fa2', '#ffd23f', '#3ec6ff', '#7b5cff']);
    this.balloons(3.4, 0, -8.6, ['#4be3a1', '#ff8a3d', '#ffd23f']);
  }

  /** Many copies of one shape in a single draw call. colors: one per copy (cycled). */
  inst(geo, material, poses, { colors = null, parent = this.group, shadow = false } = {}) {
    const m = new THREE.InstancedMesh(geo, material, poses.length);
    poses.forEach((p, i) => {
      poseInstance(m, i, p);
      if (colors) m.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // ------------------------------------------------------------------ ground

  buildGround() {
    // The plaza: a big sunburst floor, ringed in pink and purple.
    const floor = canvasTex(1024, 1024, (g, s) => {
      const c = s / 2;
      g.fillStyle = '#fff1dc';
      g.fillRect(0, 0, s, s);
      const rays = 28;
      for (let i = 0; i < rays; i++) {
        const a0 = (i / rays) * Math.PI * 2;
        const a1 = ((i + 1) / rays) * Math.PI * 2;
        g.fillStyle = i % 2 ? '#ffe0b8' : '#fff4e2';
        g.beginPath();
        g.moveTo(c, c);
        g.arc(c, c, c * 0.86, a0, a1);
        g.closePath();
        g.fill();
      }
      g.lineWidth = s * 0.012;
      g.strokeStyle = '#ffffff';
      g.beginPath();
      g.arc(c, c, c * 0.45, 0, Math.PI * 2);
      g.stroke();
      // Pink band with little stars, then a purple rim.
      g.fillStyle = '#ff7eb6';
      g.beginPath();
      g.arc(c, c, c * 0.93, 0, Math.PI * 2);
      g.arc(c, c, c * 0.86, 0, Math.PI * 2, true);
      g.fill();
      g.fillStyle = '#ffe36e';
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        star(g, c + Math.cos(a) * c * 0.895, c + Math.sin(a) * c * 0.895, s * 0.011);
        g.fill();
      }
      g.fillStyle = '#7b5cff';
      g.beginPath();
      g.arc(c, c, c, 0, Math.PI * 2);
      g.arc(c, c, c * 0.93, 0, Math.PI * 2, true);
      g.fill();
    });
    const R = 10;
    const top = [mat('#7b5cff', { roughness: 0.7 }), new THREE.MeshStandardMaterial({ map: floor, roughness: 0.8 }), mat('#7b5cff')];
    this.cyl({ radius: R, height: 2, pos: [0, -1, 0], material: top, segments: 72 });
    this.cyl({ radius: R + 0.6, height: 1.2, pos: [0, -1.8, 0], color: '#ff6fb5', segments: 72, collide: false });
    this.pillar(0, 0, -2.4, 5, '#c9b8ff');

    // The fairground behind: a lower meadow deck, with a boardwalk joining it to the plaza.
    const grass = [mat('#5fc98f', { roughness: 0.9 }), mat('#8fe3a6', { roughness: 0.95 }), mat('#5fc98f')];
    this.cyl({ radius: 17, height: 2, pos: [0, -1.6, -25], material: grass, segments: 64, collide: false });
    this.cyl({ radius: 17.6, height: 1, pos: [0, -2.9, -25], color: '#ff6fb5', segments: 64, collide: false });
    this.pillar(0, -25, -3, 7, '#c9b8ff');
    this.pillar(-9, -30, -3, 3, '#ffb3d6');
    this.pillar(10, -20, -3, 3, '#ffb3d6');
    this.box({ size: [5, 0.3, 6], pos: [0, -0.45, -10.5], color: '#c58b52', tex: 'tiles', tile: 1.2, collide: false });

    // Glowing bollards round the plaza edge (they keep wanderers on the island).
    const pos = [];
    const posts = [];
    for (let i = 0; i < 26; i++) {
      const a = ((i + 0.5) / 26) * Math.PI * 2;
      const x = Math.cos(a) * 9.55;
      const z = Math.sin(a) * 9.55;
      if (z < -8.3 && Math.abs(x) < 3) continue; // the gap onto the boardwalk
      this.cyl({ radius: 0.2, height: 0.9, pos: [x, 0.45, z], material: HIDDEN, castShadow: false, receiveShadow: false });
      posts.push([x, 0.45, z]);
      pos.push([x, 1.02, z]);
    }
    this.inst(new THREE.CylinderGeometry(0.2, 0.2, 0.9, 10), mat('#ffffff', { roughness: 0.5 }), posts, { colors: ['#ffffff', '#ff5fa2'], shadow: true });
    this.bulbStrip(pos, 0.15, ['#fff2a8', '#ffb3e0'], 2);
  }

  /** Your peanut's stage: a gold turntable with chasing lights. */
  buildTurntable() {
    const topTex = canvasTex(512, 512, (g, s) => {
      const c = s / 2;
      g.fillStyle = '#ffd23f';
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 16; i++) {
        g.fillStyle = i % 2 ? '#ffc21a' : '#ffe066';
        g.beginPath();
        g.moveTo(c, c);
        g.arc(c, c, c, (i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2);
        g.closePath();
        g.fill();
      }
      g.lineWidth = 14;
      g.strokeStyle = '#ffffff';
      g.beginPath();
      g.arc(c, c, c * 0.9, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#ff5fa2';
      star(g, c, c, c * 0.5, 0.48);
      g.fill();
      g.lineWidth = 10;
      g.stroke();
    });
    this.cyl({ radius: 1.9, height: 0.22, pos: [0, 0.11, 0], color: '#7b5cff', segments: 48 });
    const side = mat('#ffb21c', { roughness: 0.35, metalness: 0.3 });
    this.cyl({ radius: 1.55, height: 0.5, pos: [0, 0.25, 0], material: [side, new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.5 }), side], segments: 48 });
    const ring = [];
    const n = this.lite ? 24 : 36;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ring.push([Math.cos(a) * 1.72, 0.27, Math.sin(a) * 1.72]);
    }
    this.bulbStrip(ring, 0.07, ['#fff2a8', '#ff5fa2', '#3ec6ff'], 3, 12);
  }

  // ------------------------------------------------------------------ rides

  buildWheel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, -0.6, z);
    g.rotation.y = 0.32;
    this.group.add(g);
    const H = 7.6;
    const R = 6.1;
    const white = mat('#ffffff', { roughness: 0.5 });
    const pink = mat('#ff5fa2', { roughness: 0.45 });
    // Legs: an A-frame each side.
    const legs = [];
    const len = Math.hypot(3.4, H);
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) legs.push([sx * 1.7, H / 2, sz * 1.0, 0, 0, Math.atan2(sx * 3.4, H)]);
    this.inst(new THREE.BoxGeometry(0.32, len, 0.32), white, legs, { parent: g });
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.4, 20), mat('#ffd23f', { roughness: 0.35, metalness: 0.3 }));
    hub.rotation.x = Math.PI / 2;
    hub.position.y = H;
    g.add(hub);
    const wheel = new THREE.Group();
    wheel.position.y = H;
    g.add(wheel);
    const spokes = 12;
    const rimGeo = new THREE.TorusGeometry(R, 0.14, 8, 72);
    const innerGeo = new THREE.TorusGeometry(R * 0.55, 0.08, 6, 48);
    const spokeGeo = new THREE.BoxGeometry(R, 0.1, 0.1);
    spokeGeo.translate(R / 2, 0, 0);
    const spokePoses = [];
    for (const sz of [-0.6, 0.6]) {
      const rim = new THREE.Mesh(rimGeo, pink);
      rim.position.z = sz;
      const inner = new THREE.Mesh(innerGeo, white);
      inner.position.z = sz;
      wheel.add(rim, inner);
      for (let i = 0; i < spokes; i++) spokePoses.push([0, 0, sz, 0, 0, (i / spokes) * Math.PI * 2]);
    }
    this.inst(spokeGeo, white, spokePoses, { parent: wheel });
    const bars = [];
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      bars.push([Math.cos(a) * R, Math.sin(a) * R, 0, Math.PI / 2]);
    }
    this.inst(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 6), white, bars, { parent: wheel });
    // Lights round both rims.
    const pts = [];
    const nb = this.lite ? 24 : 40;
    for (const sz of [-0.75, 0.75]) {
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * Math.PI * 2;
        pts.push([Math.cos(a) * R, Math.sin(a) * R, sz]);
      }
    }
    this.bulbStrip(pts, 0.13, BULB_ON, 4, 10, wheel);
    // Gondolas hang level as the wheel turns (cups, roofs and rods: one draw call each).
    const none = Array.from({ length: spokes }, () => [0, 0, 0]);
    const cupGeo = new THREE.CylinderGeometry(0.62, 0.5, 0.8, 16);
    cupGeo.translate(0, -1.0, 0);
    const roofGeo = new THREE.ConeGeometry(0.78, 0.45, 16);
    roofGeo.translate(0, -0.18, 0);
    const rodGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6);
    rodGeo.translate(0, -0.3, 0);
    this.gondolas = [
      this.inst(cupGeo, mat('#ffffff', { roughness: 0.45 }), none, { parent: g, colors: PALETTE }),
      this.inst(roofGeo, white, none, { parent: g }),
      this.inst(rodGeo, white, none, { parent: g }),
    ];
    for (const m of this.gondolas) m.frustumCulled = false;
    this.wheel = { g, wheel, H, R, spokes };
  }

  buildBigTop(x, z) {
    const g = new THREE.Group();
    g.position.set(x, -0.6, z);
    this.group.add(g);
    const stripes = stripeTex('#ff4f6e', '#fff4e6', 24);
    const roofTex = stripeTex('#ff4f6e', '#fff4e6', 24);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 3.2, 40, 1, true), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.75, side: THREE.DoubleSide }));
    wall.position.y = 1.6;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.3, 4.4, 40, 1, true), new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.7, side: THREE.DoubleSide }));
    roof.position.y = 3.2 + 2.2;
    const trim = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.16, 8, 48), mat('#ffd23f', { roughness: 0.4 }));
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 3.25;
    g.add(wall, roof, trim);
    // A dark doorway towards the plaza.
    const face = Math.atan2(-x, -z + 2);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.5), mat('#3a1f4d', { roughness: 1 }));
    door.position.set(Math.sin(face) * 4.62, 1.25, Math.cos(face) * 4.62);
    door.rotation.y = face;
    g.add(door);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 6), mat('#ffffff'));
    pole.position.y = 7.9;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 4), mat('#ffd23f'));
    flag.rotation.z = -Math.PI / 2;
    flag.position.set(0.55, 8.4, 0);
    g.add(pole, flag);
    this.flag = flag;
    // Lights down from the peak.
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a = face + ((k - 2.5) / 6) * 2.4;
      for (let i = 1; i <= 7; i++) {
        const t = i / 7;
        pts.push([Math.sin(a) * 5.1 * t, 7.5 - t * 4.25, Math.cos(a) * 5.1 * t]);
      }
    }
    this.bulbStrip(pts, 0.1, ['#fff2a8', '#ffd23f'], 2, 5, g);
  }

  /** The Bean Shop stall: where your Beans go. */
  buildShop(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-x, 4.4 - z); // faces the camera
    this.group.add(g);
    const add = (geo, m, px, py, pz, shadow = false) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(px, py, pz);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    const pink = mat('#ff5fa2', { roughness: 0.5 });
    const cream = mat('#fff4e2', { roughness: 0.6 });
    const white = mat('#ffffff', { roughness: 0.5 });
    add(new THREE.BoxGeometry(3.2, 1.0, 0.9), pink, 0, 0.5, 0.35, true);
    add(new THREE.BoxGeometry(3.35, 0.14, 1.05), cream, 0, 1.07, 0.35);
    add(new THREE.BoxGeometry(3.2, 2.9, 0.16), mat('#ffe3a3', { roughness: 0.7 }), 0, 1.45, -0.55, true);
    this.inst(new THREE.CylinderGeometry(0.08, 0.08, 2.9, 8), white, [[-1.55, 1.45, 0.85], [1.55, 1.45, 0.85], [-1.55, 1.45, -0.5], [1.55, 1.45, -0.5]], { parent: g });
    // The counter keeps wandering peanuts out (an invisible block where it stands).
    const c = Math.cos(g.rotation.y);
    const s = Math.sin(g.rotation.y);
    this.box({ size: [3.3, 1.2, 1.6], pos: [x + s * 0.1, 0.6, z + c * 0.1], rot: [0, g.rotation.y, 0], material: new THREE.MeshBasicMaterial({ visible: false }), castShadow: false });
    // Striped awning with a scalloped edge.
    const awn = add(new THREE.BoxGeometry(3.6, 0.08, 1.7), new THREE.MeshStandardMaterial({ map: stripeTex('#ff5fa2', '#ffffff', 10), roughness: 0.6 }), 0, 2.85, 0.25, true);
    awn.rotation.x = 0.3;
    const scallop = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    this.inst(scallop, mat('#ffffff', { roughness: 0.5 }), Array.from({ length: 9 }, (_, i) => [-1.6 + i * 0.4, 2.62, 1.06]), { parent: g, colors: ['#ff5fa2', '#ffffff'] });
    // The sign.
    const signMat = new THREE.MeshStandardMaterial({ map: signTexture('BEAN SHOP', { bg: '#7b5cff', fg: '#ffd23f' }), roughness: 0.5 });
    const plain = mat('#7b5cff', { roughness: 0.5 });
    add(new THREE.BoxGeometry(2.9, 0.72, 0.14), [plain, plain, plain, plain, signMat, plain], 0, 3.45, -0.35);
    // A giant golden bean spinning on top.
    const beanGeo = new THREE.SphereGeometry(0.42, 24, 16);
    beanGeo.scale(0.8, 1.15, 0.6);
    this.bean = add(beanGeo, mat('#e39a4c', { roughness: 0.3, metalness: 0.2, emissive: '#7a3a00', emissiveIntensity: 0.35 }), 0, 4.45, -0.35);
    this.bean.rotation.z = 0.45;
    // Hats on display stands along the counter.
    const stand = new THREE.CylinderGeometry(0.13, 0.17, 0.22, 12);
    const head = new THREE.SphereGeometry(0.386, 16, 12);
    [
      ['wizard', -1.0],
      ['crown', 0],
      ['cowboy', 1.0],
    ].forEach(([hat, px]) => {
      add(stand, white, px, 1.25, 0.35, false);
      const sc = 0.5;
      const h = new THREE.Group();
      h.position.set(px, 1.36 + 0.252 * sc, 0.35);
      h.scale.setScalar(sc);
      const ball = new THREE.Mesh(head, mat('#d9a668', { roughness: 0.6 }));
      ball.position.y = 0.134;
      h.add(ball);
      addPremiumHat(h, hat, '#ff5fa2');
      h.rotation.y = px * 0.25;
      h.traverse((o) => (o.castShadow = false));
      g.add(h);
    });
  }

  // ------------------------------------------------------------------ lights

  /**
   * A string of light bulbs (one instanced mesh). They chase: every `step`th bulb
   * goes dim in turn. Pass a parent to hang them on something that moves.
   */
  bulbStrip(points, size, colors, step = 3, speed = 6, parent = this.group) {
    const geo = new THREE.SphereGeometry(size, 8, 6);
    const m = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const inst = new THREE.InstancedMesh(geo, m, points.length);
    const mx = new THREE.Matrix4();
    points.forEach((p, i) => {
      mx.makeTranslation(p[0], p[1], p[2]);
      inst.setMatrixAt(i, mx);
      inst.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    });
    inst.frustumCulled = false;
    parent.add(inst);
    this.strips.push({ inst, colors: colors.map((c) => new THREE.Color(c)), step, speed, n: points.length, last: -1 });
    return inst;
  }

  buildLights() {
    // Strings of party lights between tall poles along the back of the plaza.
    const poles = [];
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (1.08 + (i / 6) * 0.84);
      const x = Math.cos(a) * 9.75;
      const z = Math.sin(a) * 9.75;
      poles.push([x, 4.05, z]);
    }
    this.inst(new THREE.CylinderGeometry(0.12, 0.12, 4.2, 8), mat('#ffffff', { roughness: 0.5 }), poles.map(([x, , z]) => [x, 2.1, z]), { shadow: true });
    this.inst(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 10), mat('#ffd23f', { roughness: 0.4 }), poles.map(([x, , z]) => [x, 4.25, z]));
    const pts = [];
    for (let i = 0; i < poles.length - 1; i++) {
      const [x0, y0, z0] = poles[i];
      const [x1, y1, z1] = poles[i + 1];
      const n = 9;
      for (let k = 0; k < n; k++) {
        const u = k / n;
        pts.push([x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - 0.9 * 4 * u * (1 - u), z0 + (z1 - z0) * u]);
      }
    }
    pts.push(poles[poles.length - 1]);
    this.bulbStrip(pts, 0.11, BULB_ON, 4, 5);
    const wire = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
    this.group.add(new THREE.Line(wire, new THREE.LineBasicMaterial({ color: '#4a3a7a' })));
  }

  buildSearchlights() {
    this.beams = [];
    const beamGeo = new THREE.ConeGeometry(3.2, 46, 24, 1, true);
    beamGeo.rotateX(Math.PI); // narrow end down
    beamGeo.translate(0, 23, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fff0c4',
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    [
      [-3.5, -16.5, 0],
      [4.5, -18.5, 2.2],
    ].forEach(([x, z, ph]) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.7, 16), mat('#4a3a7a', { roughness: 0.6 }));
      base.position.set(x, -0.25, z);
      this.group.add(base);
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.2, z);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.renderOrder = 2;
      pivot.add(beam);
      this.group.add(pivot);
      this.beams.push({ pivot, ph });
    });
  }

  // ------------------------------------------------------------------ every frame

  update(dt) {
    const t = this.time;
    const W = this.wheel;
    if (W) {
      W.wheel.rotation.z += dt * 0.16;
      const pose = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < W.spokes; i++) {
        const a = W.wheel.rotation.z + (i / W.spokes) * Math.PI * 2;
        pose[0] = Math.cos(a) * W.R;
        pose[1] = W.H + Math.sin(a) * W.R;
        pose[5] = Math.sin(t * 1.3 + i) * 0.06;
        for (const m of this.gondolas) poseInstance(m, i, pose);
      }
      for (const m of this.gondolas) m.instanceMatrix.needsUpdate = true;
    }
    if (this.bean) this.bean.rotation.y += dt * 1.6;
    if (this.flag) this.flag.scale.y = 1 + Math.sin(t * 6) * 0.08;
    for (const b of this.beams) {
      b.pivot.rotation.set(-0.42 - Math.sin(t * 0.37 + b.ph) * 0.18, Math.sin(t * 0.23 + b.ph) * 0.9, 0, 'YXZ');
    }
    for (const s of this.strips) {
      const k = Math.floor(t * s.speed);
      if (k === s.last) continue;
      s.last = k;
      const c = new THREE.Color();
      for (let i = 0; i < s.n; i++) {
        c.copy(s.colors[i % s.colors.length]);
        if ((i + k) % s.step === 0) c.lerp(WHITE, 0.75); // the chasing flash
        s.inst.setColorAt(i, c);
      }
      s.inst.instanceColor.needsUpdate = true;
    }
    this.updateBalloons();
  }
}
