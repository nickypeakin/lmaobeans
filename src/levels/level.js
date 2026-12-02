import * as THREE from 'three';
import { World, Collider } from '../physics.js';
import { mat, worldUV, signTexture } from '../materials.js';

/** Base class for a round: owns a scene group and a physics world. */
export class Level {
  constructor(game) {
    this.game = game;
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
