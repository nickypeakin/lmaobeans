import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat, signTexture } from '../materials.js';

const Y = new THREE.Vector3(0, 1, 0);

/**
 * The pre-game lobby: a round plaza where you run around while the other players
 * drop in. In the middle a merry-go-round cake slowly turns (ride it to the star);
 * there are bounce pads, a lookout, a practice spinner and a diving board over a
 * jelly pad for practising bellyflops.
 */
export class Lobby extends Level {
  constructor(game) {
    super(game);
    this.type = 'lobby';
    this.name = 'Lobby';
    this.killY = -12;
    this.radius = 15;
    buildEnvironment(this, {
      top: '#6f62ff',
      mid: '#ffb3d6',
      bottom: '#ffe7b8',
      fog: '#ffd3e6',
      goo: '#7b5cff',
      center: new THREE.Vector3(0, 0, 0),
      clouds: 34,
      gooY: -24,
      decor: ['#ffd23f', '#4be3a1', '#3ec6ff', '#ff8a3d', '#ffffff'],
    });
    this.gooY = -24;
    this.jiggle = 0;
    this.build();
  }

  build() {
    const R = this.radius;
    // Plaza: minty tiles with a purple rim.
    const top = [mat('#3ec6a8'), mat('#c9f7e6', { tex: 'tiles' }), mat('#3ec6a8')];
    this.cyl({ radius: R, height: 2, pos: [0, -1, 0], material: top, segments: 72 });
    this.cyl({ radius: R + 0.7, height: 1.2, pos: [0, -1.9, 0], color: '#7b5cff', segments: 72, collide: false });
    this.pillar(0, 0, -2.6, 5, '#ffb3d6');

    // Posts around the edge with flags strung between them (gaps let you fall off).
    const posts = [];
    for (let i = 0; i < 20; i++) {
      const a = ((i + 0.5) / 20) * Math.PI * 2;
      const x = Math.cos(a) * (R - 0.5);
      const z = Math.sin(a) * (R - 0.5);
      this.cyl({ radius: 0.22, height: 2.6, pos: [x, 1.3, z], color: i % 2 ? '#ffffff' : '#7b5cff', segments: 10 });
      this.cyl({ radius: 0.34, height: 0.3, pos: [x, 2.7, z], color: '#ffd23f', segments: 12, collide: false });
      posts.push([x, 2.55, z]);
    }
    posts.push(posts[0]);
    this.bunting(posts);

    // Centrepiece: a merry-go-round cake that slowly turns, with a star on top.
    // Everything on it turns together, so you ride round if you stand on it.
    const W = 0.55;
    const turn = (t, p, q, y) => {
      p.set(0, y, 0);
      q.setFromAxisAngle(Y, t * W);
    };
    this.cyl({
      radius: 4.2,
      height: 0.6,
      pos: [0, 0.3, 0],
      material: [mat('#ff5fa2'), mat('#ffe3f1', { tex: 'stripes' }), mat('#ff5fa2')],
      segments: 56,
      poseAt: (t, p, q) => turn(t, p, q, 0.3),
    });
    this.cyl({ radius: 2.3, height: 1, pos: [0, 1.1, 0], material: [mat('#ffd23f'), mat('#fff6cc', { tex: 'dots' }), mat('#ffd23f')], segments: 40, poseAt: (t, p, q) => turn(t, p, q, 1.1) });
    this.cyl({ radius: 1.25, height: 0.9, pos: [0, 2.05, 0], material: [mat('#3ec6ff'), mat('#e3f6ff', { tex: 'dots' }), mat('#3ec6ff')], segments: 32, poseAt: (t, p, q) => turn(t, p, q, 2.05) });
    // Candy poles round the rim turn with it (good for hiding behind).
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2;
      this.cyl({
        radius: 0.16,
        height: 2.6,
        pos: [Math.cos(a0) * 3.55, 1.9, Math.sin(a0) * 3.55],
        color: i % 2 ? '#ffffff' : '#ffd23f',
        segments: 10,
        poseAt: (t, p, q) => {
          const a = a0 - t * W;
          p.set(Math.cos(a) * 3.55, 1.9, Math.sin(a) * 3.55);
          q.identity();
        },
      });
    }
    for (const [r, y] of [[4.25, 0.62], [2.35, 1.62], [1.3, 2.52]]) {
      const trim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 8, 48), mat('#ffffff'));
      trim.rotation.x = Math.PI / 2;
      trim.position.y = y;
      this.group.add(trim);
    }
    const star = new THREE.Mesh(starGeometry(0.9, 0.42, 0.32), mat('#ffd23f', { emissive: '#ffb000', emissiveIntensity: 0.35, roughness: 0.3 }));
    star.position.set(0, 3.5, 0);
    star.castShadow = true;
    this.group.add(star);
    this.star = star;

    // Bounce pads; the one by the lookout launches you up onto it.
    this.pads = [];
    const padAt = (a, r, bounce) => {
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.cyl({ radius: 1.25, height: 0.3, pos: [x, 0.15, z], color: '#ffd23f', segments: 32, bounce });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 32), mat('#ff5fa2'));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 0.32, z);
      this.group.add(ring);
      this.pads.push(new THREE.Vector3(x, 0, z));
    };
    padAt(Math.PI * 0.15, 8.5, 14);
    padAt(Math.PI * 0.85, 8.5, 14);
    padAt(Math.PI * 1.5, 9.5, 17.5);

    // Lookout tower beside the big pad: bounce, hit the wall, slide up and over.
    const lz = -12.5;
    this.box({ size: [5, 4.6, 3.2], pos: [0, 2.3, lz], color: '#ff8a3d', tex: 'tiles' });
    this.box({ size: [5.3, 0.25, 3.5], pos: [0, 4.72, lz], color: '#ffffff', collide: false });
    this.balloons(-2.1, 4.6, lz - 1.1);
    this.balloons(2.1, 4.6, lz - 1.1);

    // Practice spinner in its own corner.
    const sx = Math.cos(Math.PI * 1.15) * 9;
    const sz = Math.sin(Math.PI * 1.15) * 9;
    this.cyl({ radius: 0.6, height: 1.6, pos: [sx, 0.8, sz], color: '#7b5cff' });
    this.cyl({ radius: 0.75, height: 0.25, pos: [sx, 1.72, sz], color: '#ffd23f', collide: false });
    this.box({
      size: [7, 0.5, 0.5],
      pos: [sx, 0.45, sz],
      color: '#ff4f8b',
      tex: 'stripes',
      tile: 1,
      knock: 0.5,
      poseAt: (t, p, q) => {
        p.set(sx, 0.45, sz);
        q.setFromAxisAngle(Y, t * 1.3);
      },
    });

    this.buildFlopZone(Math.PI * 1.85);

    // A welcome arch near where you drop in, plus a few balloon bunches.
    this.makeArch(0, 9.8, 0, 9, '#7b5cff', 'LOBBY', '#ffd23f');
    this.balloons(-4.6, 0, 9.8);
    this.balloons(4.6, 0, 9.8);
    this.balloons(-11, 0, 5);
    this.balloons(-3, 0, -13.6);

    // Drop-in points around the plaza.
    this.spawns = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.13;
      const r = i % 2 ? 6.2 : 10.8;
      this.spawns.push({ x: Math.cos(a) * r, y: 0.6, z: Math.sin(a) * r, facing: Math.atan2(-Math.cos(a), -Math.sin(a)) });
    }
  }

  /**
   * A diving board on a little tower, sticking out sideways (along the plaza edge) over
   * a wobbly jelly pad: bellyflop practice. Overshoots land on the plaza, not the cake.
   */
  buildFlopZone(a) {
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); // away from the middle
    const side = new THREE.Vector3(-out.z, 0, out.x); // along the edge
    const at = (r, s, y) => [out.x * r + side.x * s, y, out.z * r + side.z * s];
    const rotY = Math.atan2(out.x, out.z); // a box's local x runs along `side`, z along `out`
    const R0 = 11; // distance of the board line from the middle
    const ts = 5.2; // the tower, along the edge
    const th = 3; // tower height

    // The jelly: a soft dome you can land on. Its collider is a plain disc; the dome on top wobbles.
    const jr = 3.2;
    const [jx, , jz] = at(R0, -2.2, 0);
    this.flopSpot = new THREE.Vector3(jx, 0, jz);
    this.flopTower = { a: new THREE.Vector3(...at(6.2, ts, 0)), b: new THREE.Vector3(...at(12.2, ts, 0)) };
    const pad = this.cyl({ radius: jr, height: 0.4, pos: [jx, 0.2, jz], color: '#ff6fb5', segments: 40 });
    pad.mesh.visible = false;
    const prof = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      prof.push(new THREE.Vector2((jr + 0.05) * Math.sin((k * Math.PI) / 2), 0.5 * Math.cos((k * Math.PI) / 2) ** 0.6));
    }
    prof.push(new THREE.Vector2(jr + 0.05, 0));
    const jelly = new THREE.Mesh(new THREE.LatheGeometry(prof.reverse(), 48), mat('#ff4fa0', { roughness: 0.12, opacity: 0.86, emissive: '#ff2d8a', emissiveIntensity: 0.18 }));
    jelly.position.set(jx, 0, jz);
    jelly.castShadow = true;
    jelly.receiveShadow = true;
    this.group.add(jelly);
    this.jelly = jelly;
    this.jellyR = jr;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(jr + 0.1, 0.14, 8, 48), mat('#ffffff'));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(jx, 0.08, jz);
    this.group.add(rim);

    // Tower, steps up to it from the middle side, and the board.
    this.box({ size: [2.2, th, 2], pos: at(R0, ts, th / 2), rot: [0, rotY, 0], color: '#3ec6ff', tex: 'tiles' });
    this.box({ size: [2.4, 0.2, 2.2], pos: at(R0, ts, th + 0.1), rot: [0, rotY, 0], color: '#ffffff', collide: false });
    for (let i = 0; i < 3; i++) {
      const h = th - 0.75 * (i + 1);
      this.box({ size: [1.4, h, 1.25], pos: at(R0 - 1.625 - i * 1.25, ts, h / 2), rot: [0, rotY, 0], color: i % 2 ? '#ffd23f' : '#ffffff' });
    }
    this.box({ size: [3.4, 0.22, 1.2], pos: at(R0, ts - 2.8, th - 0.11), rot: [0, rotY, 0], color: '#ffd23f', tex: 'stripes', tile: 1 });
    // A sign at the back of the tower, facing the board.
    const signMat = new THREE.MeshStandardMaterial({ map: signTexture('FLOP ZONE', { bg: '#ff5fa2', fg: '#ffffff' }), roughness: 0.5 });
    const plain = mat('#ff5fa2');
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 0.16), [plain, plain, plain, plain, signMat, signMat]);
    sign.position.set(...at(R0, ts + 1.02, th + 0.8));
    sign.rotation.y = rotY + Math.PI / 2;
    sign.castShadow = true;
    this.group.add(sign);
    for (const r of [-1.05, 1.05]) this.cyl({ radius: 0.09, height: 1, pos: at(R0 + r, ts + 1.02, th + 0.5), color: '#ffffff', segments: 8, collide: false });
  }

  /** Something bellyflopped. On the jelly it wobbles (bigger for a higher drop). */
  onSplat(c) {
    if (!this.jelly) return;
    const j = this.jelly.position;
    if (Math.hypot(c.pos.x - j.x, c.pos.z - j.z) > this.jellyR + 0.3 || c.pos.y > 2) return;
    this.jiggle = Math.min(1.4, this.jiggle + 1);
    if (this.game && this.game.sfx) this.game.sfx('boing', c);
  }

  update(dt) {
    this.updateBalloons();
    if (this.star) {
      this.star.rotation.y += dt * 1.4;
      this.star.position.y = 3.5 + Math.sin(this.time * 2) * 0.15;
    }
    if (this.jelly) {
      this.jiggle *= Math.exp(-2.6 * dt);
      const w = Math.sin(this.time * 21) * this.jiggle;
      this.jelly.scale.set(1 - w * 0.07, 1 + w * 0.45 + Math.sin(this.time * 2.2) * 0.03, 1 - w * 0.07);
    }
  }

  /** Random spot on the plaza floor, away from the edge, the merry-go-round and the flop tower. */
  randomSpot(out = new THREE.Vector3()) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 5.2 + Math.random() * 6.8;
      out.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (!this.flopTower || distToSeg(out, this.flopTower.a, this.flopTower.b) > 1.9) break;
    }
    return out;
  }
}

/** Distance on the ground from p to the segment a-b. */
function distToSeg(p, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
}

/** A chunky five-pointed star, extruded. */
function starGeometry(outer, inner, depth) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
    const r = i % 2 ? inner : outer;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) sh.moveTo(x, y);
    else sh.lineTo(x, y);
  }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
  g.center();
  return g;
}
