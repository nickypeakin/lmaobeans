import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat } from '../materials.js';

const Y = new THREE.Vector3(0, 1, 0);

/**
 * The pre-game lobby: a round plaza where you run around while the other players
 * drop in. There's a cake-tier centrepiece to climb, bounce pads, a lookout and a
 * practice spinner.
 */
export class Lobby extends Level {
  constructor(game) {
    super(game);
    this.type = 'lobby';
    this.name = 'Lobby';
    this.killY = -12;
    this.radius = 15;
    buildEnvironment(this, {
      top: '#3aa4ff',
      mid: '#a8dcff',
      bottom: '#ffe0f0',
      fog: '#c6e9ff',
      center: new THREE.Vector3(0, 0, 0),
      clouds: 34,
      gooY: -24,
    });
    this.gooY = -24;
    this.build();
  }

  build() {
    const R = this.radius;
    // Plaza
    const top = [mat('#ffd23f'), mat('#fff6cc', { tex: 'pie' }), mat('#ffd23f')];
    this.cyl({ radius: R, height: 2, pos: [0, -1, 0], material: top, segments: 72 });
    this.cyl({ radius: R + 0.7, height: 1.2, pos: [0, -1.9, 0], color: '#ff6fb5', segments: 72, collide: false });
    this.pillar(0, 0, -2.6, 5, '#c9b8ff');

    // Posts around the edge with flags strung between them (gaps let you fall off).
    const posts = [];
    for (let i = 0; i < 20; i++) {
      const a = ((i + 0.5) / 20) * Math.PI * 2;
      const x = Math.cos(a) * (R - 0.5);
      const z = Math.sin(a) * (R - 0.5);
      this.cyl({ radius: 0.22, height: 2.6, pos: [x, 1.3, z], color: i % 2 ? '#ffffff' : '#ff5fa2', segments: 10 });
      posts.push([x, 2.55, z]);
    }
    posts.push(posts[0]);
    this.bunting(posts);

    // Centrepiece: three cake tiers to hop up, a spinning star on top.
    this.cyl({ radius: 3.4, height: 0.8, pos: [0, 0.4, 0], color: '#ff8ac2', segments: 48 });
    this.cyl({ radius: 2.3, height: 1.6, pos: [0, 0.8, 0], color: '#7b5cff', segments: 40 });
    this.cyl({ radius: 1.3, height: 2.4, pos: [0, 1.2, 0], color: '#3ec6ff', segments: 32 });
    for (const [r, y] of [[3.45, 0.82], [2.35, 1.62], [1.35, 2.42]]) {
      const trim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 8, 48), mat('#ffffff'));
      trim.rotation.x = Math.PI / 2;
      trim.position.y = y;
      this.group.add(trim);
    }
    const star = new THREE.Mesh(starGeometry(0.9, 0.42, 0.32), mat('#ffd23f', { emissive: '#ffb000', emissiveIntensity: 0.35, roughness: 0.3 }));
    star.position.set(0, 3.9, 0);
    star.castShadow = true;
    this.group.add(star);
    this.star = star;

    // Bounce pads; the one by the lookout launches you up onto it.
    this.pads = [];
    const padAt = (a, r, bounce) => {
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.cyl({ radius: 1.25, height: 0.3, pos: [x, 0.15, z], color: '#4be3a1', segments: 32, bounce });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 32), mat('#ffffff'));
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
    this.box({ size: [5, 4.6, 3.2], pos: [0, 2.3, lz], color: '#3ec6ff', tex: 'tiles' });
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

    // A welcome arch near where you drop in, plus a few balloon bunches.
    this.makeArch(0, 9.8, 0, 9, '#ff5fa2', 'LOBBY', '#ffffff');
    this.balloons(-4.6, 0, 9.8);
    this.balloons(4.6, 0, 9.8);
    this.balloons(-11, 0, 5);
    this.balloons(11.5, 0, -3);

    // Drop-in points around the plaza.
    this.spawns = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.13;
      const r = i % 2 ? 6.2 : 10.8;
      this.spawns.push({ x: Math.cos(a) * r, y: 0.6, z: Math.sin(a) * r, facing: Math.atan2(-Math.cos(a), -Math.sin(a)) });
    }
  }

  update(dt) {
    this.updateBalloons();
    if (this.star) {
      this.star.rotation.y += dt * 1.4;
      this.star.position.y = 3.9 + Math.sin(this.time * 2) * 0.15;
    }
  }

  /** Random spot on the plaza floor, away from the edge and the centrepiece. */
  randomSpot(out = new THREE.Vector3()) {
    const a = Math.random() * Math.PI * 2;
    const r = 4.5 + Math.random() * 7.5;
    return out.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  }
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
