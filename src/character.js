import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, rand } from './utils.js';
import { collideSphere } from './physics.js';
import { mat } from './materials.js';

export const GRAVITY = 27;
export const JUMP_SPEED = 9.6; // apex ~1.7m
export const CHAR_RADIUS = 0.55;
const DIVE_SPEED = 11.5;

const geoCache = new Map();
function geo(key, make) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

const WHITE = new THREE.Color('#ffffff');

function addHat(parent, hat, accent) {
  const acc = mat(accent, { roughness: 0.45 });
  switch (hat) {
    case 'party': {
      const cone = new THREE.Mesh(geo('cone', () => new THREE.ConeGeometry(0.2, 0.46, 18)), acc);
      cone.position.set(0.07, 0.74, 0);
      cone.rotation.z = -0.22;
      cone.castShadow = true;
      const pom = new THREE.Mesh(geo('pom', () => new THREE.SphereGeometry(0.075, 10, 8)), mat('#ffffff'));
      pom.position.set(0, 0.25, 0);
      cone.add(pom);
      parent.add(cone);
      return null;
    }
    case 'leaf': {
      const stem = new THREE.Mesh(geo('stem', () => new THREE.CylinderGeometry(0.025, 0.03, 0.24, 6)), mat('#5b8c3a'));
      stem.position.set(0, 0.62, 0);
      const leaf = new THREE.Mesh(geo('leaf', () => new THREE.SphereGeometry(0.17, 12, 8)), mat('#6fdc5b', { roughness: 0.5 }));
      leaf.scale.set(1, 0.25, 0.55);
      leaf.position.set(0.14, 0.11, 0);
      leaf.rotation.z = 0.5;
      stem.add(leaf);
      parent.add(stem);
      return null;
    }
    case 'tophat': {
      const g = new THREE.Group();
      g.position.set(0, 0.55, 0);
      g.rotation.z = 0.12;
      const dark = mat('#26243a', { roughness: 0.4 });
      const brim = new THREE.Mesh(geo('brim', () => new THREE.CylinderGeometry(0.34, 0.34, 0.04, 24)), dark);
      const crown = new THREE.Mesh(geo('crownhat', () => new THREE.CylinderGeometry(0.21, 0.23, 0.36, 24)), dark);
      crown.position.y = 0.19;
      const band = new THREE.Mesh(geo('band', () => new THREE.CylinderGeometry(0.236, 0.236, 0.07, 24)), acc);
      band.position.y = 0.06;
      g.add(brim, crown, band);
      g.traverse((o) => (o.castShadow = true));
      parent.add(g);
      return null;
    }
    case 'horns': {
      for (const s of [-1, 1]) {
        const h = new THREE.Mesh(geo('horn', () => new THREE.ConeGeometry(0.08, 0.27, 10)), mat('#fff1d0', { roughness: 0.5 }));
        h.position.set(s * 0.25, 0.54, 0.04);
        h.rotation.z = -s * 0.5;
        parent.add(h);
      }
      return null;
    }
    case 'bow': {
      const g = new THREE.Group();
      g.position.set(0.24, 0.48, 0.1);
      g.rotation.z = -0.45;
      for (const s of [-1, 1]) {
        const lobe = new THREE.Mesh(geo('lobe', () => new THREE.SphereGeometry(0.13, 10, 8)), acc);
        lobe.scale.set(1.1, 0.75, 0.45);
        lobe.position.x = s * 0.13;
        g.add(lobe);
      }
      g.add(new THREE.Mesh(geo('knot', () => new THREE.SphereGeometry(0.065, 8, 6)), acc));
      parent.add(g);
      return null;
    }
    case 'propeller': {
      const cap = new THREE.Mesh(
        geo('cap', () => new THREE.SphereGeometry(0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
        acc,
      );
      cap.position.y = 0.42;
      cap.scale.set(1, 0.55, 1);
      const prop = new THREE.Group();
      prop.position.y = 0.62;
      const stick = new THREE.Mesh(geo('pstick', () => new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6)), mat('#444455'));
      stick.position.y = -0.04;
      prop.add(stick);
      for (const s of [0, 1]) {
        const blade = new THREE.Mesh(geo('blade', () => new THREE.BoxGeometry(0.42, 0.015, 0.09)), mat(s ? '#ffd23f' : '#3ec6ff'));
        blade.rotation.y = s * Math.PI * 0.5;
        prop.add(blade);
      }
      parent.add(cap, prop);
      return prop;
    }
    case 'antenna': {
      const stem = new THREE.Mesh(geo('ant', () => new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6)), mat('#444455'));
      stem.position.set(0, 0.66, 0);
      const ball = new THREE.Mesh(
        geo('antball', () => new THREE.SphereGeometry(0.08, 12, 8)),
        mat(accent, { emissive: accent, emissiveIntensity: 0.6 }),
      );
      ball.position.y = 0.17;
      stem.add(ball);
      parent.add(stem);
      return null;
    }
    default:
      return null;
  }
}

// ---- Banana body shape (squash-group space; origin = centre of the physics sphere) ----
const BAN_Y0 = -0.4; // bottom tip
const BAN_Y1 = 0.92; // top, where the stem starts
const BAN_R = 0.25; // widest radius
const BAN_BEND = 0.24; // how far the ends curve to one side
const banU = (y) => (y - BAN_Y0) / (BAN_Y1 - BAN_Y0);
const banR = (u) => BAN_R * Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.45);
const banX = (u) => -BAN_BEND * (2 * u - 1) ** 2 + BAN_BEND / 3;
/** Lean of the banana's centreline at u (radians about Z). */
const banLean = (u) => Math.atan((4 * BAN_BEND * (2 * u - 1)) / (BAN_Y1 - BAN_Y0));

function bananaGeometry() {
  const pts = [new THREE.Vector2(0, BAN_Y0)];
  const rows = 26;
  for (let i = 1; i < rows; i++) {
    const u = i / rows;
    pts.push(new THREE.Vector2(banR(u), BAN_Y0 + u * (BAN_Y1 - BAN_Y0)));
  }
  pts.push(new THREE.Vector2(0, BAN_Y1));
  const segs = 40;
  const g = new THREE.LatheGeometry(pts, segs);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Five soft ridges along the peel, then bend the whole thing into a curve.
    const th = Math.atan2(z, x);
    const k = 1 + 0.05 * Math.cos(5 * (th - Math.PI / 2));
    pos.setXYZ(i, x * k + banX(banU(y)), y, z * k);
  }
  g.computeVertexNormals();
  // Lathe duplicates the seam column; average its normals so no crease shows.
  const nrm = g.attributes.normal;
  const n = pts.length;
  for (let j = 0; j < n; j++) {
    const a = j;
    const b = segs * n + j;
    const nx = nrm.getX(a) + nrm.getX(b);
    const ny = nrm.getY(a) + nrm.getY(b);
    const nz = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nz / l);
    nrm.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

/** A point on the front of the banana: lx = sideways offset from the centreline, at height y. */
function bananaFront(lx, y, out = 1) {
  const u = banU(y);
  const r = banR(u);
  const z = Math.sqrt(Math.max(0.0001, r * r - lx * lx));
  return new THREE.Vector3(banX(u) + lx, y, z * out);
}

/** Builds a banana character with arms and legs. Origin = centre of the physics sphere. */
export function buildWobbler(color, hat = 'none', accent = '#ffffff') {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const squash = new THREE.Group();
  tilt.add(squash);

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.48 });
  const body = new THREE.Mesh(geo('banana', bananaGeometry), bodyMat);
  body.castShadow = true;
  squash.add(body);

  // Dark ends: a little tip at the bottom and a stem at the top.
  const brown = mat('#5a3d1e', { roughness: 0.7 });
  const tip = new THREE.Mesh(geo('bantip', () => new THREE.SphereGeometry(0.055, 10, 8)), brown);
  tip.position.set(banX(0.02), BAN_Y0 + 0.03, 0);
  squash.add(tip);
  const stem = new THREE.Group();
  const lean = banLean(1);
  stem.position.set(banX(0.985), BAN_Y1 - 0.03, 0);
  stem.rotation.z = lean;
  const stalk = new THREE.Mesh(geo('banstem', () => new THREE.CylinderGeometry(0.04, 0.06, 0.18, 8)), mat('#8a6a32', { roughness: 0.7 }));
  stalk.position.y = 0.09;
  const cap = new THREE.Mesh(geo('bancap', () => new THREE.CylinderGeometry(0.05, 0.045, 0.04, 8)), brown);
  cap.position.y = 0.19;
  stem.add(stalk, cap);
  squash.add(stem);

  const eyeWhite = mat('#ffffff', { roughness: 0.25 });
  const dark = mat('#1d1b2e', { roughness: 0.3 });
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    const p = bananaFront(s * 0.1, 0.42);
    eye.position.copy(p).setZ(p.z - 0.02);
    eye.rotation.y = Math.atan2(s * 0.1, p.z) * 0.8;
    eye.scale.setScalar(0.72);
    const w = new THREE.Mesh(geo('eyeW', () => new THREE.SphereGeometry(0.14, 16, 12)), eyeWhite);
    w.scale.set(1, 1.2, 0.75);
    const pu = new THREE.Mesh(geo('pupil', () => new THREE.SphereGeometry(0.072, 12, 10)), dark);
    pu.position.set(0, 0.0, 0.085);
    pu.scale.set(1, 1.15, 0.6);
    const shine = new THREE.Mesh(geo('shine', () => new THREE.SphereGeometry(0.024, 8, 6)), eyeWhite);
    shine.position.set(0.025, 0.04, 0.125);
    eye.add(w, pu, shine);
    squash.add(eye);
    eyes.push(eye);
  }

  const smile = new THREE.Mesh(geo('smile', () => new THREE.TorusGeometry(0.075, 0.022, 6, 14, Math.PI)), dark);
  smile.rotation.z = Math.PI;
  smile.position.copy(bananaFront(0, 0.25)).add(new THREE.Vector3(0, 0, -0.005));
  smile.scale.setScalar(0.8);
  squash.add(smile);

  const cheekMat = mat('#ff8fb1', { roughness: 0.6 });
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(geo('cheek', () => new THREE.SphereGeometry(0.075, 10, 8)), cheekMat);
    cheek.scale.set(0.85, 0.55, 0.35);
    const p = bananaFront(s * 0.165, 0.3);
    cheek.position.copy(p);
    cheek.rotation.y = Math.atan2(s * 0.2, p.z);
    squash.add(cheek);
  }

  const limbMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.82), roughness: 0.45 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), roughness: 0.5 });
  const glove = mat('#ffffff', { roughness: 0.4 });

  // Legs pivot at the hips; each is a stubby capsule ending in a round shoe.
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(banX(banU(-0.25)) + s * 0.12, -0.25, 0);
    const leg = new THREE.Mesh(geo('leg', () => new THREE.CapsuleGeometry(0.075, 0.12, 4, 10)), limbMat);
    leg.position.y = -0.11;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(geo('shoe', () => new THREE.SphereGeometry(0.13, 14, 10)), shoeMat);
    shoe.scale.set(1, 0.62, 1.4);
    shoe.position.set(0, -0.225, 0.05);
    shoe.castShadow = true;
    hip.add(leg, shoe);
    tilt.add(hip);
    legs.push(hip);
  }

  // Arms pivot at the shoulders; each is a capsule with a white mitten.
  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    const su = banU(0.15);
    shoulder.position.set(banX(su) + s * (banR(su) + 0.03), 0.15, 0);
    const arm = new THREE.Mesh(geo('arm', () => new THREE.CapsuleGeometry(0.062, 0.17, 4, 10)), limbMat);
    arm.position.y = -0.13;
    arm.castShadow = true;
    const hand = new THREE.Mesh(geo('hand', () => new THREE.SphereGeometry(0.095, 14, 10)), glove);
    hand.position.y = -0.29;
    hand.castShadow = true;
    shoulder.add(arm, hand);
    shoulder.rotation.z = s * 0.35;
    squash.add(shoulder);
    arms.push(shoulder);
  }

  // Hats were designed for a ball-topped head; shrink them and perch them on the tip.
  const hu = banU(0.86);
  const hatPivot = new THREE.Group();
  hatPivot.position.set(banX(hu), 0.86, 0);
  hatPivot.rotation.z = banLean(hu) * 0.8;
  squash.add(hatPivot);
  const hatGroup = new THREE.Group();
  hatGroup.position.y = -0.54 * 0.62;
  hatGroup.scale.setScalar(0.62);
  hatPivot.add(hatGroup);
  const prop = addHat(hatGroup, hat, accent);
  return { root, tilt, squash, body, eyes, legs, arms, prop };
}

function makeNameTag(name, isPlayer) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 34px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 7;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(25,20,50,0.85)';
  g.strokeText(name, 128, 34);
  g.fillStyle = isPlayer ? '#ffe14d' : '#ffffff';
  g.fillText(name, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  sp.scale.set(1.9, 0.475, 1);
  sp.renderOrder = 5;
  return sp;
}

const _n = new THREE.Vector3();
const _cv = new THREE.Vector3();
const _gv = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _h = new THREE.Vector3();
const _old = new THREE.Vector3();

function moveToward2D(v, tx, tz, maxDelta) {
  const dx = tx - v.x;
  const dz = tz - v.z;
  const d = Math.hypot(dx, dz);
  if (d <= maxDelta || d < 1e-6) {
    v.x = tx;
    v.z = tz;
  } else {
    v.x += (dx / d) * maxDelta;
    v.z += (dz / d) * maxDelta;
  }
}

export class Character {
  constructor(game, participant) {
    this.game = game;
    this.participant = participant;
    this.name = participant.name;
    this.color = participant.color;
    this.isPlayer = !!participant.isPlayer;
    this.mesh = buildWobbler(participant.color, participant.hat, participant.accent);
    this.root = this.mesh.root;
    this.tag = makeNameTag(participant.name, this.isPlayer);
    this.tag.position.y = 1.65;
    this.root.add(this.tag);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.radius = CHAR_RADIUS;
    this.speed = participant.speed ?? 7.6;
    this.facing = 0;
    this.move = new THREE.Vector3();

    this.state = 'normal';
    this.stateTime = 0;
    this.stun = 0;
    this.grounded = false;
    this.wasGrounded = false;
    this.groundCol = null;
    this.groundNormal = new THREE.Vector3(0, 1, 0);
    this.groundVel = new THREE.Vector3();
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.diveBuffer = 0;
    this.diveCooldown = 0;
    this.knockCooldown = 0;
    this.invuln = 0;
    this.airTime = 0;

    this.frozen = false;
    this.active = true;
    this.finished = false;
    this.eliminated = false;
    this.checkpoint = 0;
    this.brain = null;

    // animation
    this.sq = 0;
    this.sqV = 0;
    this.walk = 0;
    this.tumble = 0;
    this.tumbleX = 1;
    this.tumbleZ = 0;
    this.blinkT = rand(1, 4);
  }

  place(x, y, z, facing = 0) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.facing = facing;
    this.state = 'normal';
    this.stun = 0;
    this.groundCol = null;
    this.grounded = false;
    this.airTime = 0;
    this.root.position.copy(this.pos);
    this.root.rotation.y = facing;
  }

  jump() {
    this.jumpBuffer = 0.15;
  }

  dive() {
    this.diveBuffer = 0.12;
  }

  setState(s) {
    this.state = s;
    this.stateTime = 0;
  }

  step(dt, world) {
    if (!this.active) return;
    this.stateTime += dt;
    this.jumpBuffer -= dt;
    this.diveBuffer -= dt;
    this.diveCooldown -= dt;
    this.knockCooldown -= dt;
    this.invuln -= dt;
    this.stun -= dt;
    this.coyote -= dt;
    if (this.frozen) {
      this.jumpBuffer = 0;
      this.diveBuffer = 0;
    }

    // Ride moving platforms.
    this.groundVel.set(0, 0, 0);
    if (this.groundCol && this.groundCol.moving && this.groundCol.enabled) {
      _old.copy(this.pos);
      this.groundCol.carry(this.pos);
      this.groundVel.subVectors(this.pos, _old).divideScalar(dt);
    }

    const v = this.vel;
    const mv = this.frozen || this.eliminated ? _h.set(0, 0, 0) : this.move;
    switch (this.state) {
      case 'normal': {
        const accel = this.grounded ? 60 : 16;
        moveToward2D(v, mv.x * this.speed, mv.z * this.speed, accel * dt);
        if (mv.x * mv.x + mv.z * mv.z > 0.01) this.facing = dampAngle(this.facing, Math.atan2(mv.x, mv.z), 16, dt);
        if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) this.doJump(mv);
        else if (this.diveBuffer > 0 && this.diveCooldown <= 0) this.doDive(mv);
        break;
      }
      case 'dive': {
        if (this.grounded && this.stateTime > 0.1) {
          this.setState('slide');
          this.sqV -= 3;
        }
        break;
      }
      case 'slide': {
        const k = Math.exp(-(this.grounded ? 6 : 0.5) * dt);
        v.x *= k;
        v.z *= k;
        if (this.jumpBuffer > 0 && this.grounded && this.stateTime > 0.15) {
          this.setState('normal');
          this.doJump(mv);
        } else if (this.stateTime > 0.42) this.setState('normal');
        break;
      }
      case 'stun': {
        const k = Math.exp(-(this.grounded ? 3.5 : 0.3) * dt);
        v.x *= k;
        v.z *= k;
        if (this.stun <= 0 && this.grounded) {
          this.setState('normal');
          this.sqV -= 3;
        }
        break;
      }
    }

    v.y -= GRAVITY * dt;
    if (v.y < -34) v.y = -34;
    const fallSpeed = -v.y;
    this.pos.addScaledVector(v, dt);
    this.collide(world, dt);
    if (this.grounded) {
      this.coyote = 0.12;
      if (!this.wasGrounded && this.airTime > 0.12) this.onLand(fallSpeed);
      this.airTime = 0;
    } else {
      this.airTime += dt;
    }
  }

  doJump(mv) {
    const v = this.vel;
    v.y = JUMP_SPEED;
    // A little forward commitment so standing jumps still cover ground.
    const ml = Math.hypot(mv.x, mv.z);
    if (ml > 0.1) {
      const along = (v.x * mv.x + v.z * mv.z) / ml;
      const want = 0.8 * this.speed * Math.min(1, ml);
      if (along < want) {
        v.x += (mv.x / ml) * (want - along);
        v.z += (mv.z / ml) * (want - along);
      }
    }
    this.grounded = false;
    this.groundCol = null;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.sqV += 5;
    this.game.sfx('jump', this);
  }

  doDive(mv) {
    let dx = mv.x;
    let dz = mv.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.1) {
      dx = Math.sin(this.facing);
      dz = Math.cos(this.facing);
    } else {
      dx /= l;
      dz /= l;
    }
    this.vel.x = dx * DIVE_SPEED;
    this.vel.z = dz * DIVE_SPEED;
    this.vel.y = this.grounded ? 4.2 : Math.max(this.vel.y, 2.2);
    this.facing = Math.atan2(dx, dz);
    this.setState('dive');
    this.diveCooldown = 0.9;
    this.diveBuffer = 0;
    this.grounded = false;
    this.groundCol = null;
    this.game.sfx('dive', this);
  }

  onLand(speed) {
    if (speed > 4) this.sqV -= Math.min(speed, 20) * 0.32;
    if (speed > 9) {
      this.game.particles.emit('puff', { x: this.pos.x, y: this.pos.y - 0.45, z: this.pos.z }, 6, {
        speed: 2.2,
        up: 0.6,
        life: [0.3, 0.55],
        size: [0.25, 0.4],
        colors: ['#ffffff', '#f2eefc'],
        gravity: 0,
        drag: 4,
      });
      this.game.sfx('land', this);
    }
  }

  knockback(n, s, up = 4.5, stunTime = 1.0) {
    // Another player's banana (or, on their screen, the host's bots) only moves when its owner says so.
    if (this.puppet || this.invuln > 0 || this.knockCooldown > 0 || !this.active) return;
    _h.set(n.x, 0, n.z);
    if (_h.lengthSq() < 1e-4) _h.set(-Math.sin(this.facing), 0, -Math.cos(this.facing));
    _h.normalize();
    const sp = clamp(s + 3, 5, 13);
    this.vel.x = _h.x * sp;
    this.vel.z = _h.z * sp;
    this.vel.y = Math.max(this.vel.y, up);
    this.setState('stun');
    this.stun = stunTime;
    this.knockCooldown = 0.35;
    this.grounded = false;
    this.groundCol = null;
    const a = Math.random() * Math.PI * 2;
    this.tumbleX = Math.cos(a);
    this.tumbleZ = Math.sin(a);
    this.game.onCharHit(this, sp);
  }

  bump(n, power) {
    if (this.knockCooldown > 0) return;
    _h.set(n.x, 0, n.z);
    if (_h.lengthSq() < 1e-4) return;
    _h.normalize();
    this.vel.x = _h.x * power;
    this.vel.z = _h.z * power;
    this.vel.y = Math.max(this.vel.y, 3.5);
    this.setState('stun');
    this.stun = 0.3;
    this.knockCooldown = 0.25;
    const a = Math.random() * Math.PI * 2;
    this.tumbleX = Math.cos(a);
    this.tumbleZ = Math.sin(a);
    this.game.sfx('boing', this);
  }

  collide(world, dt) {
    this.wasGrounded = this.grounded;
    this.grounded = false;
    let gc = null;
    let bestNy = 0.55;
    const p = this.pos;
    const v = this.vel;
    const r = this.radius;
    const cols = world.colliders;
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c.enabled) continue;
        const dx = c.center.x - p.x;
        const dy = c.center.y - p.y;
        const dz = c.center.z - p.z;
        const b = c.bound + r;
        if (dx * dx + dy * dy + dz * dz > b * b) continue;
        const depth = collideSphere(p, r, c, _n);
        if (depth <= 0) continue;
        p.addScaledVector(_n, depth);
        if (_n.y > 0.55) {
          if (c.bounce > 0) {
            v.y = c.bounce;
            if (this.state === 'stun' || this.state === 'slide') this.setState('normal');
            if (it === 0) this.game.sfx('boing', this);
            continue;
          }
          const vn = v.dot(_n);
          if (vn < 0) v.addScaledVector(_n, -vn);
          if (_n.y > bestNy) {
            bestNy = _n.y;
            gc = c;
            this.groundNormal.copy(_n);
          }
        } else {
          c.pointVelocity(p, dt, _cv);
          _rel.subVectors(v, _cv);
          const vn = _rel.dot(_n);
          if (vn < 0) v.addScaledVector(_n, -vn);
          if (it === 0) {
            if (c.bumper > 0) this.bump(_n, c.bumper);
            else if (c.knock > 0) {
              // Closing speed relative to whatever we're standing on.
              _gv.subVectors(_cv, this.groundVel);
              const s = _gv.dot(_n);
              if (s > 1.5) this.knockback(_n, s * c.knock);
            }
          }
        }
      }
    }
    if (gc) this.grounded = true;
    this.groundCol = gc;
  }

  animate(dt, time) {
    const m = this.mesh;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;

    // Squash & stretch spring.
    this.sqV += (-this.sq * 170 - this.sqV * 12) * dt;
    this.sq = clamp(this.sq + this.sqV * dt, -0.4, 0.4);
    const air = this.grounded ? 0 : clamp(this.vel.y * 0.018, -0.12, 0.16);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const walking = this.grounded && this.state === 'normal' && hs > 0.4;
    let bob = 0;
    if (walking) {
      this.walk += dt * (6 + hs * 1.3);
      bob = Math.abs(Math.sin(this.walk)) * 0.07 * Math.min(1, hs / 6);
    }
    const s = this.sq + air;
    m.squash.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);
    m.squash.position.y = bob + Math.min(0, s) * 0.3;

    // Limb poses: [left arm splay, left arm swing, right splay, right swing, left leg, right leg].
    const st = this.state;
    const k = Math.min(1, hs / 6);
    const sinW = Math.sin(this.walk);
    let aS = 0.35;
    let aL = 0;
    let aR = 0;
    let lL = 0;
    let lR = 0;
    let rate = 14;
    if (st === 'stun') {
      const f = time * 19;
      aS = 1.3 + Math.sin(f) * 0.7;
      aL = Math.sin(f * 1.3) * 1.2;
      aR = -Math.sin(f * 1.1) * 1.2;
      lL = Math.sin(f) * 0.9;
      lR = -Math.sin(f) * 0.9;
      rate = 30;
    } else if (st === 'dive' || st === 'slide') {
      aS = 0.25;
      aL = aR = -2.85;
      lL = 0.25;
      lR = 0.45;
    } else if (!this.grounded) {
      aS = 2.2;
      aL = aR = -0.25;
      lL = -0.55;
      lR = 0.35;
      rate = 10;
    } else if (walking) {
      aS = 0.3;
      aL = sinW * 0.95 * k;
      aR = -sinW * 0.95 * k;
      lL = -sinW * 0.75 * k;
      lR = sinW * 0.75 * k;
      rate = 30;
    } else {
      aS = 0.35 + Math.sin(time * 2.1 + this.walk) * 0.06;
    }
    const [armL, armR] = m.arms;
    const [legL, legR] = m.legs;
    armL.rotation.z = damp(armL.rotation.z, -aS, rate, dt);
    armR.rotation.z = damp(armR.rotation.z, aS, rate, dt);
    armL.rotation.x = damp(armL.rotation.x, aL, rate, dt);
    armR.rotation.x = damp(armR.rotation.x, aR, rate, dt);
    legL.rotation.x = damp(legL.rotation.x, lL, rate, dt);
    legR.rotation.x = damp(legR.rotation.x, lR, rate, dt);
    // Lift the trailing foot a touch so steps read clearly.
    legL.position.y = -0.25 + (walking ? Math.max(0, Math.cos(this.walk)) * 0.05 : 0);
    legR.position.y = -0.25 + (walking ? Math.max(0, -Math.cos(this.walk)) * 0.05 : 0);

    if (this.state === 'stun') {
      this.tumble += dt * (this.grounded ? 7 : 13);
      m.tilt.rotation.x = this.tumble * this.tumbleX;
      m.tilt.rotation.z = this.tumble * this.tumbleZ;
    } else {
      this.tumble = 0;
      let target = 0;
      if (this.state === 'dive' || this.state === 'slide') target = 1.35;
      else target = clamp(hs * 0.025, 0, 0.18);
      m.tilt.rotation.x = damp(wrapAngle(m.tilt.rotation.x), target, 12, dt);
      m.tilt.rotation.z = damp(wrapAngle(m.tilt.rotation.z), 0, 12, dt);
    }

    this.blinkT -= dt;
    const blink = this.blinkT < 0.12 ? 0.12 : 1;
    if (this.blinkT < 0) this.blinkT = rand(2, 5);
    m.eyes[0].scale.y = blink;
    m.eyes[1].scale.y = blink;

    if (m.prop) m.prop.rotation.y += dt * (this.grounded ? 6 : 26);

    if (this.active) this.root.visible = this.invuln > 0 ? Math.floor(time * 16) % 2 === 0 : true;
  }
}

const _d = new THREE.Vector3();
const _nn = new THREE.Vector3();

/** A dive that connects. Puppets belong to someone else: tell their owner instead. */
function tackle(att, vic, n) {
  if (att.puppet) return; // their own game reports their dives
  if (vic.puppet) att.game.netHit(vic, n, 2.5, 3.5, 0.6);
  else vic.knockback(n, 2.5, 3.5, 0.6);
}

/**
 * Simple sphere-sphere pushing between characters, with dive tackles and head-stomping.
 * In party matches, "puppets" (bananas run by another player's game) are immovable here:
 * only the locally simulated one gets pushed.
 */
export function collideCharacters(chars) {
  const n = chars.length;
  for (let i = 0; i < n; i++) {
    const a = chars[i];
    if (!a.active || a.invuln > 0 || a.eliminated) continue;
    for (let j = i + 1; j < n; j++) {
      const b = chars[j];
      if (!b.active || b.invuln > 0 || b.eliminated || (a.puppet && b.puppet)) continue;
      _d.subVectors(b.pos, a.pos);
      const R = a.radius + b.radius;
      const d2 = _d.lengthSq();
      if (d2 >= R * R) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-5) {
        _d.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        d = _d.length();
      }
      _d.divideScalar(d);
      const overlap = R - d;
      if (_d.y > 0.65) {
        if (b.puppet) continue;
        b.pos.addScaledVector(_d, overlap);
        if (b.vel.y < a.vel.y) b.vel.y = a.vel.y;
        b.grounded = true;
        b.groundCol = null;
        b.coyote = 0.1;
      } else if (_d.y < -0.65) {
        if (a.puppet) continue;
        a.pos.addScaledVector(_d, -overlap);
        if (a.vel.y < b.vel.y) a.vel.y = b.vel.y;
        a.grounded = true;
        a.groundCol = null;
        a.coyote = 0.1;
      } else {
        const ka = a.puppet ? 0 : b.puppet ? 1 : 0.5;
        const kb = 1 - ka;
        a.pos.addScaledVector(_d, -overlap * ka);
        b.pos.addScaledVector(_d, overlap * kb);
        const vrel = (b.vel.x - a.vel.x) * _d.x + (b.vel.y - a.vel.y) * _d.y + (b.vel.z - a.vel.z) * _d.z;
        if (vrel < 0) {
          const jimp = -vrel * 1.2;
          a.vel.addScaledVector(_d, -jimp * ka);
          b.vel.addScaledVector(_d, jimp * kb);
        }
        if (a.state === 'dive' && b.state !== 'stun') tackle(a, b, _d);
        else if (b.state === 'dive' && a.state !== 'stun') tackle(b, a, _nn.copy(_d).negate());
      }
    }
  }
}
