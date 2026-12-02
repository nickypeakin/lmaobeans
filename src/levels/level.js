import * as THREE from 'three';
import { World, Collider } from '../physics.js';
import { mat, worldUV, signTexture } from '../materials.js';

/** Base class for a round: owns a scene group and a physics world. */
export class Level {
  constructor(game) {
    this.game = game;
    // Seeded in party matches so everyone's course plays out the same way.
    this.rng = game.levelRng || Math.random;
    this.group = new THREE.Group();
    this.world = new World();
    this.time = 0;
    this.started = false;
    this.startTime = Infinity;
    this.waypoints = [];
    this.checkpoints = [];
    this.spawns = [];
    this.balls = [];
    this.killY = -14;
    this.timeLimit = 150;
    this.type = 'race';
    this.introPath = null;
    this.camBlockers = []; // boxes the follow camera looks past (signs over the course)
    this.lighting = { sky: '#ffffff', ground: '#b9a6ff', hemi: 1.25, sun: '#fff3dd', sunI: 2.6 };
  }

  /** Adds a box mesh (optionally with collider). size = full extents. */
  box({
    size,
    pos,
    rot = null,
    color = '#ffffff',
    tex = null,
    tile = 2,
    material = null,
    collide = true,
    poseAt = null,
    castShadow = true,
    receiveShadow = true,
    ...colOpts
  }) {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    if (tex) worldUV(geo, tile);
    const mesh = new THREE.Mesh(geo, material || mat(color, { tex }));
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.group.add(mesh);
    if (poseAt) poseAt(0, mesh.position, mesh.quaternion);
    let col = null;
    if (collide) {
      col = new Collider(mesh, 'box', {
        half: new THREE.Vector3(size[0] / 2, size[1] / 2, size[2] / 2),
        poseAt,
        ...colOpts,
      });
      this.world.add(col);
    }
    return { mesh, col };
  }

  /** Adds a vertical cylinder (optionally with collider). */
  cyl({
    radius,
    height,
    pos,
    rot = null,
    color = '#ffffff',
    tex = null,
    material = null,
    segments = 32,
    collide = true,
    poseAt = null,
    castShadow = true,
    receiveShadow = true,
    ...colOpts
  }) {
    const geo = new THREE.CylinderGeometry(radius, radius, height, segments);
    if (tex) worldUV(geo, 2);
    const mesh = new THREE.Mesh(geo, material || mat(color, { tex }));
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.group.add(mesh);
    if (poseAt) poseAt(0, mesh.position, mesh.quaternion);
    let col = null;
    if (collide) {
      col = new Collider(mesh, 'cyl', { radius, halfHeight: height / 2, poseAt, ...colOpts });
      this.world.add(col);
    }
    return { mesh, col };
  }

  /** Decorative support pillar dropping into the goo. */
  pillar(x, z, topY, radius = 1.6, color = '#c9b8ff') {
    const bottom = (this.gooY ?? -22) - 2;
    const h = topY - bottom;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.15, h, 20), mat(color, { roughness: 0.7 }));
    mesh.position.set(x, bottom + h / 2, z);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** Archway with a text sign, spanning the course at z. */
  makeArch(x, z, baseY, width, color, text, textColor) {
    const h = 6.5;
    for (const s of [-1, 1]) {
      this.box({ size: [1.2, h, 1.2], pos: [x + s * (width / 2 - 0.6), baseY + h / 2, z], color });
      this.cyl({ radius: 0.9, height: 0.5, pos: [x + s * (width / 2 - 0.6), baseY + h + 0.25, z], color: '#ffd23f', collide: false });
    }
    const tex = signTexture(text, { bg: color, fg: textColor });
    const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    const plain = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(width * 0.55, 2.2, 0.5), [plain, plain, plain, plain, signMat, signMat]);
    sign.position.set(x, baseY + h - 1.75, z);
    sign.castShadow = true;
    this.group.add(sign);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.6, 0.6), plain);
    beam.position.set(x, baseY + h - 0.3, z);
    this.group.add(beam);
    // The sign and beam hang at about camera height: keep the camera from hiding behind them.
    this.camBlockers.push(new THREE.Box3(new THREE.Vector3(x - width / 2, baseY + h - 2.85, z - 0.3), new THREE.Vector3(x + width / 2, baseY + h, z + 0.3)));
  }

  /**
   * Strings of pennant flags hung between consecutive [x, y, z] points (visual only).
   * Each string sags a little in the middle.
   */
  bunting(points, colors = ['#ff5fa2', '#ffd23f', '#3ec6ff', '#4be3a1', '#7b5cff', '#ff8a3d'], spacing = 0.95) {
    const flags = [];
    const line = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, y0, z0] = points[i];
      const [x1, y1, z1] = points[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const sag = Math.min(1.2, len * 0.06);
      const n = Math.max(2, Math.round(len / spacing));
      const at = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - sag * 4 * u * (1 - u), z0 + (z1 - z0) * u];
      for (let k = 0; k <= 16; k++) line.push(...at(k / 16));
      const yaw = Math.atan2(-(z1 - z0), x1 - x0);
      for (let k = 1; k < n; k++) flags.push({ p: at(k / n), yaw });
    }
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.32, 0, 0, 0.32, 0, 0, 0, -0.62, 0], 3));
    tri.computeVertexNormals();
    const inst = new THREE.InstancedMesh(tri, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), flags.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    flags.forEach((f, i) => {
      q.setFromAxisAngle(up, f.yaw);
      m.compose(new THREE.Vector3(...f.p), q, one);
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, c.set(colors[i % colors.length]));
    });
    this.group.add(inst);
    // Each segment is its own polyline so strings don't join across gaps.
    const segs = [];
    for (let i = 0; i < line.length / 3 - 1; i++) {
      if ((i + 1) % 17 === 0) continue;
      segs.push(line[i * 3], line[i * 3 + 1], line[i * 3 + 2], line[i * 3 + 3], line[i * 3 + 4], line[i * 3 + 5]);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    this.group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff' })));
  }

  /** A bobbing bunch of balloons tied to a point (visual only). Call updateBalloons() each frame. */
  balloons(x, y, z, colors = ['#ff5fa2', '#ffd23f', '#3ec6ff', '#4be3a1', '#7b5cff']) {
    if (!this.balloonGeo) {
      this.balloonGeo = new THREE.SphereGeometry(0.55, 16, 12);
      this.balloonGeo.scale(1, 1.2, 1);
      this.balloonBunches = [];
    }
    const bunch = new THREE.Group();
    bunch.position.set(x, y, z);
    const lines = [];
    const n = colors.length;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.75;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      const by = 2.2 + (i === 0 ? 0.9 : (i % 2) * 0.45);
      const b = new THREE.Mesh(this.balloonGeo, mat(colors[i], { roughness: 0.25 }));
      b.position.set(bx, by, bz);
      b.castShadow = true;
      bunch.add(b);
      lines.push(0, 0, 0, bx, by - 0.66, bz);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    bunch.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff' })));
    this.group.add(bunch);
    this.balloonBunches.push({ g: bunch, ph: Math.random() * 6.28 });
  }

  updateBalloons() {
    if (!this.balloonBunches) return;
    const t = this.time;
    for (const b of this.balloonBunches) {
      b.g.rotation.z = Math.sin(t * 1.1 + b.ph) * 0.07;
      b.g.rotation.x = Math.cos(t * 0.9 + b.ph) * 0.07;
    }
  }

  start() {
    this.started = true;
    this.startTime = this.time;
  }

  /** Called every physics sub-step before kinematic colliders and characters move. */
  physicsStep(_dt) {}

  /** Called once per rendered frame for visuals. */
  update(_dt) {}

  isFinished(_char) {
    return false;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (m.userData.shared) continue;
          if (m.map && !m.map.userData.shared) m.map.dispose();
          m.dispose();
        }
      }
    });
    this.group.removeFromParent();
  }
}
