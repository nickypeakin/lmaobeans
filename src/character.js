import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, rand } from './utils.js';
import { collideSphere } from './physics.js';
import { mat } from './materials.js';
import { FREE_HATS, addPremiumHat, addFace, addBack, skinFor, TRAILS, cleanLook } from './cosmetics.js';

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

// ---- Peanut body shape (squash-group space; origin = centre of the physics sphere) ----
// Two lobes with a pinched waist: the lower lobe is the tummy, the upper one the head.
const NUT_Y0 = -0.4; // bottom of the shell
const NUT_Y1 = 0.92; // top of the head
const NUT_H = NUT_Y1 - NUT_Y0;
const LOBES = [
  { c: 0.285, h: 0.27, r: 0.29 }, // tummy: centre and half-height (as fractions of NUT_H), radius
  { c: 0.725, h: 0.27, r: 0.27 }, // head
];
const HEAD_Y = NUT_Y0 + LOBES[1].c * NUT_H;
const nutU = (y) => (y - NUT_Y0) / NUT_H;
/** Shell radius at u (0 = bottom, 1 = top): the two lobes blended smoothly, which pinches the waist. */
function nutR(u) {
  let sum = 0;
  for (const L of LOBES) {
    const d = (u - L.c) / L.h;
    if (Math.abs(d) < 1) sum += (L.r * Math.sqrt(1 - d * d)) ** 8;
  }
  return sum ** (1 / 8);
}

function peanutGeometry() {
  // More rows near the ends keep the domes round.
  const rows = 44;
  const pts = [];
  for (let i = 0; i <= rows; i++) {
    const u = (1 - Math.cos((Math.PI * i) / rows)) / 2;
    pts.push(new THREE.Vector2(i === 0 || i === rows ? 0 : nutR(u), NUT_Y0 + u * NUT_H));
  }
  const segs = 48;
  const g = new THREE.LatheGeometry(pts, segs);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Ten soft ribs running down the shell.
    const k = 1 + 0.022 * Math.cos(10 * Math.atan2(z, x));
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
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

let shellTex = null;
/** A tiling bump map of the netted pattern on a peanut shell: little cells with grooves between. */
function shellBump() {
  if (shellTex) return shellTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  let seed = 9;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pts = [];
  for (let i = 0; i < 22; i++) pts.push([rnd() * S, rnd() * S]);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        // Distances wrap around the edges, so the pattern tiles without seams.
        let dx = Math.abs(x - px);
        let dy = Math.abs(y - py);
        dx = Math.min(dx, S - dx);
        dy = Math.min(dy, S - dy);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
      const e = Math.min(1, (d2 - d1) / 6); // 0 on a groove, 1 in the middle of a cell
      const v = Math.round(255 * (0.3 + 0.7 * e * e * (3 - 2 * e)));
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  shellTex = new THREE.CanvasTexture(c);
  shellTex.wrapS = shellTex.wrapT = THREE.RepeatWrapping;
  shellTex.repeat.set(3, 2);
  shellTex.userData.shared = true;
  return shellTex;
}

/** A point on the front of the shell: lx = sideways offset from the middle, at height y. */
function nutFront(lx, y, out = 1) {
  const r = nutR(nutU(y));
  const z = Math.sqrt(Math.max(0.0001, r * r - lx * lx));
  return new THREE.Vector3(lx, y, z * out);
}

/** Builds a peanut character with arms and legs. Origin = centre of the physics sphere. */
export function buildWobbler(color, hat = 'none', accent = '#ffffff', lookIn = null) {
  const look = cleanLook(lookIn);
  const skin = skinFor(look.skin, color);
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const squash = new THREE.Group();
  tilt.add(squash);

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.62, bumpMap: shellBump(), bumpScale: 1.4 });
  if (skin) {
    bodyMat.color.set('#ffffff');
    bodyMat.map = skin.map;
    if (skin.metal) {
      bodyMat.metalness = 0.55;
      bodyMat.roughness = 0.28;
      bodyMat.emissive.set('#5a3d00');
      bodyMat.emissiveIntensity = 0.3;
      bodyMat.bumpScale = 0.6;
    }
    if (skin.glow) {
      bodyMat.emissive.set('#ffffff');
      bodyMat.emissiveMap = skin.emissiveMap;
      bodyMat.emissiveIntensity = skin.glow;
    }
  }
  const body = new THREE.Mesh(geo('peanut', peanutGeometry), bodyMat);
  body.castShadow = true;
  squash.add(body);

  const eyeWhite = mat('#ffffff', { roughness: 0.25 });
  const dark = mat('#1d1b2e', { roughness: 0.3 });
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    const p = nutFront(s * 0.1, 0.6);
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
  smile.position.copy(nutFront(0, 0.43)).add(new THREE.Vector3(0, 0, -0.005));
  smile.scale.setScalar(0.8);
  squash.add(smile);

  const cheekMat = mat('#ff8fb1', { roughness: 0.6 });
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(geo('cheek', () => new THREE.SphereGeometry(0.075, 10, 8)), cheekMat);
    cheek.scale.set(0.85, 0.55, 0.35);
    const p = nutFront(s * 0.165, 0.47);
    cheek.position.copy(p);
    cheek.rotation.y = Math.atan2(s * 0.2, p.z);
    squash.add(cheek);
  }

  const limbMat = new THREE.MeshStandardMaterial({ color: skin && skin.limb ? skin.limb : new THREE.Color(color).multiplyScalar(0.82), roughness: 0.45 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: skin && skin.shoe ? skin.shoe : new THREE.Color(color).multiplyScalar(0.55), roughness: 0.5 });
  const glove = mat('#ffffff', { roughness: 0.4 });

  // Legs pivot at the hips; each is a stubby capsule ending in a round shoe.
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.12, -0.25, 0);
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

  // Arms pivot at the shoulders, at the top of the tummy; each is a capsule with a white mitten.
  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * (nutR(nutU(0.12)) + 0.03), 0.12, 0);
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

  // Hats were designed for a bigger ball-shaped head: shrink them onto the peanut's head lobe.
  const hatGroup = new THREE.Group();
  hatGroup.position.y = HEAD_Y;
  hatGroup.scale.setScalar(0.7);
  squash.add(hatGroup);
  let prop = null;
  let hatParts = {};
  if (FREE_HATS.includes(hat)) prop = addHat(hatGroup, hat, accent);
  else hatParts = addPremiumHat(hatGroup, hat, accent) || {};
  const faceParts = addFace(squash, look.face, accent);
  const backParts = addBack(squash, look.back, accent);
  return { root, tilt, squash, body, eyes, legs, arms, prop, hatParts, faceParts, backParts, look };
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
    this.mesh = buildWobbler(participant.color, participant.hat, participant.accent, participant.look);
    this.trail = TRAILS[this.mesh.look.trail] || null;
    this.trailT = 0;
    this.showcase = false; // the menu's try-on: show the trail off while standing still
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
    this.flopBuffer = 0; // a jump press in mid-air: bellyflop
    this.flopUsed = false;
    this.getUp = false;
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

  /** Press jump. `canFlop`: a press in mid-air bellyflops (the player, and lobby bots for fun). */
  jump(canFlop = false) {
    this.jumpBuffer = 0.15;
    if (canFlop && !this.grounded) this.flopBuffer = 0.15;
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
    this.flopBuffer -= dt;
    this.diveBuffer -= dt;
    this.diveCooldown -= dt;
    this.knockCooldown -= dt;
    this.invuln -= dt;
    this.stun -= dt;
    this.coyote -= dt;
    if (this.frozen) {
      this.jumpBuffer = 0;
      this.flopBuffer = 0;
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
        else if (this.flopBuffer > 0 && !this.grounded && !this.flopUsed && this.airTime > 0.1 && v.y > -7) this.doFlop(mv);
        else if (this.diveBuffer > 0 && this.diveCooldown <= 0) this.doDive(mv);
        break;
      }
      case 'flop': {
        // Belly first, arms and legs out, until we hit something.
        const k = Math.exp(-0.4 * dt);
        v.x *= k;
        v.z *= k;
        if (this.grounded && this.stateTime > 0.05) {
          this.setState('splat');
          this.sqV -= 9;
          v.x *= 0.35;
          v.z *= 0.35;
          this.game.onSplat(this);
        }
        break;
      }
      case 'splat': {
        // Flat on the floor for a moment; jump to get up early.
        const k = Math.exp(-(this.grounded ? 9 : 0.5) * dt);
        v.x *= k;
        v.z *= k;
        if (this.jumpBuffer > 0) this.getUp = true; // an early press still counts
        if (this.getUp && this.grounded && this.stateTime > 0.3) {
          this.getUp = false;
          this.setState('normal');
          this.doJump(mv);
        } else if (this.stateTime > 0.65) {
          this.getUp = false;
          this.setState('normal');
        }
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
      this.flopUsed = false;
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

  /** Bellyflop: a little hop, then down belly-first. The splat bumps anyone right next to you. */
  doFlop(mv) {
    const v = this.vel;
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
    const hs = Math.max(4.5, Math.min(8, Math.hypot(v.x, v.z)));
    v.x = dx * hs;
    v.z = dz * hs;
    v.y = Math.max(v.y, 3.2);
    this.facing = Math.atan2(dx, dz);
    this.setState('flop');
    this.flopUsed = true;
    this.flopBuffer = 0;
    this.jumpBuffer = 0;
    this.sqV += 4;
    this.game.sfx('flop', this);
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
    if (speed > 9) this.game.sfx('land', this);
  }

  knockback(n, s, up = 4.5, stunTime = 1.0) {
    // Another player's peanut (or, on their screen, the host's bots) only moves when its owner says so.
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
            if (this.state === 'stun' || this.state === 'slide' || this.state === 'flop' || this.state === 'splat') this.setState('normal');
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
    } else if (st === 'flop' || st === 'splat') {
      // Starfish: arms out wide, legs apart.
      const flap = st === 'flop' ? Math.sin(time * 26) * 0.25 : 0;
      aS = 1.5 + flap;
      aL = aR = -0.35;
      lL = 0.7;
      lR = -0.7;
      rate = st === 'flop' ? 24 : 12;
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
      else if (this.state === 'flop') target = 1.45;
      else if (this.state === 'splat') target = 1.6;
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
    this.animateCosmetics(dt, time, hs);

    if (this.active) this.root.visible = this.invuln > 0 ? Math.floor(time * 16) % 2 === 0 : true;
  }
}

const _d = new THREE.Vector3();
const _nn = new THREE.Vector3();
const _tp = new THREE.Vector3();

Character.prototype.animateCosmetics = function (dt, time, hs) {
  const m = this.mesh;
  const air = !this.grounded;
  const hp = m.hatParts;
  if (hp.bob) hp.bob.position.y = 0.82 + Math.sin(time * 2.4 + this.blinkT) * 0.03;
  const fp = m.faceParts;
  if (fp.tails) fp.tails.rotation.x = -0.15 - Math.min(0.9, hs * 0.1) + Math.sin(time * 14) * 0.08 * Math.min(1, hs / 3);
  const bp = m.backParts;
  // Positive tips the hem backwards, clear of your bottom half; running and jumping lift it further.
  if (bp.cape) bp.cape.rotation.x = damp(bp.cape.rotation.x, 0.3 + Math.min(0.95, hs * 0.12) + (air ? 0.25 : 0) + Math.sin(time * 9) * 0.05 * Math.min(1, hs / 3), 8, dt);
  if (bp.balloon) {
    bp.balloon.rotation.x = damp(bp.balloon.rotation.x, -0.3 - Math.min(0.7, hs * 0.08), 3, dt);
    bp.balloon.rotation.z = 0.25 + Math.sin(time * 1.7 + this.walk * 0.1) * 0.12;
  }
  if (bp.wings) {
    const flap = air ? Math.sin(time * 18) * 0.55 : Math.sin(time * 2.6) * 0.12;
    bp.wings.forEach((w, i) => (w.rotation.y = (i ? 1 : -1) * (0.45 + flap)));
  }
  if (bp.flames) {
    const f = air ? 1.3 + Math.random() * 0.5 : 0.35 + Math.random() * 0.15;
    for (const fl of bp.flames) fl.scale.set(1, f, 1);
  }
  // Trails: only drawn when someone's here to see them.
  const tr = this.trail;
  if (!tr || !this.active || this.eliminated || !this.root.visible) return;
  const moving = hs > 2.5 || (air && Math.abs(this.vel.y) > 1);
  if (!moving && !this.showcase) return;
  this.trailT += dt * tr.rate * (moving ? 1 : 0.6);
  const parts = this.game && this.game.particles;
  if (!parts) return;
  while (this.trailT >= 1) {
    this.trailT -= 1;
    if (moving) _tp.set(this.pos.x - this.vel.x * 0.02, this.pos.y - 0.3, this.pos.z - this.vel.z * 0.02);
    else {
      const a = time * 4 + Math.random() * 0.6;
      _tp.set(this.pos.x + Math.cos(a) * 0.85, this.pos.y - 0.35 + Math.random() * 0.9, this.pos.z + Math.sin(a) * 0.85);
    }
    const colors = tr.cycle ? [tr.colors[Math.floor(time * 8) % tr.colors.length]] : tr.colors;
    const size = moving ? tr.size : [tr.size[0] * 0.7, tr.size[1] * 0.7]; // a lighter swirl while showing off
    parts.emit(tr.sys, _tp, 1, { speed: 0.6, up: tr.up, spread: 0.18, life: tr.life, size, colors, gravity: tr.gravity, drag: 2.5, spin: 5 });
  }
};

/** A dive that connects. Puppets belong to someone else: tell their owner instead. */
function tackle(att, vic, n) {
  if (att.puppet) return; // their own game reports their dives
  if (vic.puppet) att.game.netHit(vic, n, 2.5, 3.5, 0.6);
  else vic.knockback(n, 2.5, 3.5, 0.6);
}

/**
 * Simple sphere-sphere pushing between characters, with dive tackles and head-stomping.
 * In party matches, "puppets" (peanuts run by another player's game) are immovable here:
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
