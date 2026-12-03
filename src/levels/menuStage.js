import * as THREE from 'three';
import { Level } from './level.js';
import { mat } from '../materials.js';

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false }); // colliders with nothing to draw
HIDDEN.userData.shared = true;
const _o = new THREE.Object3D();

// The studio's colors: a soft violet sky fading to a pink horizon, and a floor that
// melts into it so there's no edge anywhere.
const SKY_TOP = '#a993ff';
const HORIZON = '#ffd3e8';
const FLOOR = '#ffe2ef';
const BEAN_COLORS = ['#ff7cb6', '#ffd23f', '#7fd8ff', '#7be8b8', '#b9a4ff', '#ffab6b'];

/** Where your party's peanuts stand, beside yours (x, z). */
export const PARTY_SPOTS = [
  [-2.6, -0.5],
  [2.6, -0.5],
  [-4.6, -1.7],
];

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

/** The top of a platform: white, with a colored ring and dots round the edge so you can see it turn. */
function platformTop(ring, dots, n) {
  return canvasTex(512, 512, (g, s) => {
    const c = s / 2;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    const glow = g.createRadialGradient(c, c, 0, c, c, c * 0.8);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(1, '#f6f1ff');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(c, c, c * 0.8, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = s * 0.028;
    g.strokeStyle = ring;
    g.beginPath();
    g.arc(c, c, c * 0.8, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = dots;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.beginPath();
      g.arc(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9, s * (i % 3 === 0 ? 0.022 : 0.013), 0, Math.PI * 2);
      g.fill();
    }
  });
}

/**
 * The main menu: a simple photo studio. Your peanut stands big in the middle on a slowly
 * turning platform, against a soft seamless backdrop. Party friends get little platforms
 * of their own beside you, and a few jelly beans drift far behind.
 */
export class MenuStage extends Level {
  constructor(game) {
    super(game);
    this.type = 'menu';
    this.name = 'Menu';
    this.killY = -40;
    this.gooY = -20;
    this.lite = !!game.lowGfx;
    this.lighting = { sky: '#ffffff', ground: '#e3d4ff', hemi: 1.5, sun: '#fff3e6', sunI: 2.3 };
    this.buildBackdrop();
    this.buildPlatform();
    this.buildPartySpots();
    this.buildBeans();
  }

  // ------------------------------------------------------------------ the backdrop

  buildBackdrop() {
    const g = this.group;
    // Sky dome: violet overhead, the pink horizon colour all the way down.
    const R = 400;
    const geo = new THREE.SphereGeometry(R, 32, 18);
    const top = new THREE.Color(SKY_TOP);
    const hor = new THREE.Color(HORIZON);
    const c = new THREE.Color();
    const cols = [];
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / R;
      c.copy(hor).lerp(top, y > 0 ? Math.min(1, Math.pow(y * 1.25, 1.1)) : 0);
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    g.add(sky);
    this.sky = sky; // follows the camera (env.js)

    // The fog is the horizon colour, so the floor fades into the sky with no line.
    this.fog = new THREE.Fog(HORIZON, 9, 46);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(140, 48), new THREE.MeshStandardMaterial({ color: FLOOR, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);

    // A soft pool of light on the floor around the platform.
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(6, 48),
      new THREE.MeshBasicMaterial({
        map: canvasTex(256, 256, (x, s) => {
          const r = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
          r.addColorStop(0, 'rgba(255,255,255,0.85)');
          r.addColorStop(0.45, 'rgba(255,255,255,0.35)');
          r.addColorStop(1, 'rgba(255,255,255,0)');
          x.fillStyle = r;
          x.fillRect(0, 0, s, s);
        }),
        transparent: true,
        depthWrite: false,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.01;
    g.add(pool);

    // Something to stand on if anyone steps off a platform.
    this.box({ size: [80, 1, 80], pos: [0, -0.5, 0], material: HIDDEN, castShadow: false, receiveShadow: false });
  }

  // ------------------------------------------------------------------ your platform

  buildPlatform() {
    const side = mat('#efe8ff', { roughness: 0.45 });
    // The base doesn't move (it's what your peanut stands on); the top turns.
    this.cyl({ radius: 1.55, height: 0.44, pos: [0, 0.22, 0], material: side, segments: 64 });
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.05, 10, 64), mat('#7b5cff', { roughness: 0.4 }));
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.44;
    this.group.add(lip);
    const top = this.cyl({
      radius: 1.5,
      height: 0.02,
      pos: [0, 0.448, 0],
      material: [side, new THREE.MeshStandardMaterial({ map: platformTop('#c9b8ff', '#ff7cb6', 24), roughness: 0.6 }), side],
      segments: 64,
      collide: false,
      castShadow: false,
    });
    this.turn = top.mesh;
    // A soft glowing ring on the floor round the base.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.68, 1.86, 64),
      new THREE.MeshBasicMaterial({ color: '#ff9fd0', transparent: true, opacity: 0.55, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    this.group.add(ring);
    this.ring = ring;
  }

  /** Little platforms for party friends. They pop up when someone's standing there. */
  buildPartySpots() {
    this.spots = PARTY_SPOTS.map(([x, z], i) => {
      const side = mat('#efe8ff', { roughness: 0.45 });
      const holder = new THREE.Group();
      holder.position.set(x, 0, z);
      holder.scale.setScalar(0.001);
      holder.visible = false;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.24, 48), side);
      base.position.y = 0.12;
      base.castShadow = true;
      base.receiveShadow = true;
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.69, 0.69, 0.012, 48),
        [side, new THREE.MeshStandardMaterial({ map: platformTop('#c9b8ff', BEAN_COLORS[i % BEAN_COLORS.length], 12), roughness: 0.6 }), side],
      );
      top.position.y = 0.245;
      top.receiveShadow = true;
      holder.add(base, top);
      this.group.add(holder);
      // Always solid (an invisible step when nobody's there), so friends land on it.
      this.cyl({ radius: 0.72, height: 0.24, pos: [x, 0.12, z], material: HIDDEN, castShadow: false, receiveShadow: false });
      return { holder, top, show: 0, want: 0 };
    });
  }

  /** How many party friends are standing beside you (game.js calls this). */
  setPartyCount(n) {
    this.spots.forEach((s, i) => (s.want = i < n ? 1 : 0));
  }

  // ------------------------------------------------------------------ jelly beans far behind

  buildBeans() {
    const n = this.lite ? 7 : 12;
    const geo = new THREE.CapsuleGeometry(0.45, 0.7, 6, 14);
    const beans = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.3 }), n);
    this.beanData = [];
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const d = {
        x: side * (5 + ((i * 7.3) % 14)),
        y: 1.8 + ((i * 3.7) % 6.5),
        z: -9 - ((i * 5.1) % 18),
        s: 0.7 + ((i * 0.37) % 0.7),
        rx: i * 1.3,
        rz: i * 0.7,
        spin: 0.15 + ((i * 0.11) % 0.25) * (i % 3 ? 1 : -1),
        ph: i * 1.9,
      };
      this.beanData.push(d);
      beans.setColorAt(i, new THREE.Color(BEAN_COLORS[i % BEAN_COLORS.length]));
    }
    beans.frustumCulled = false;
    this.group.add(beans);
    this.beans = beans;
    this.poseBeans(0);
  }

  poseBeans(t) {
    this.beanData.forEach((d, i) => {
      _o.position.set(d.x, d.y + Math.sin(t * 0.5 + d.ph) * 0.5, d.z);
      _o.rotation.set(d.rx + t * d.spin, t * d.spin * 0.6, d.rz + Math.sin(t * 0.3 + d.ph) * 0.4);
      _o.scale.setScalar(d.s);
      _o.updateMatrix();
      this.beans.setMatrixAt(i, _o.matrix);
    });
    this.beans.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ every frame

  update(dt) {
    const t = this.time;
    if (this.turn) this.turn.rotation.y += dt * 0.35;
    if (this.ring) this.ring.material.opacity = 0.42 + Math.sin(t * 1.6) * 0.14;
    for (const s of this.spots) {
      if (s.show === s.want) continue;
      s.show += Math.sign(s.want - s.show) * Math.min(Math.abs(s.want - s.show), dt * 4);
      // A little overshoot on the way up.
      const k = s.show;
      const pop = k >= 1 ? 1 : k + Math.sin(k * Math.PI) * 0.18;
      s.holder.visible = k > 0.001;
      s.holder.scale.setScalar(Math.max(0.001, pop));
    }
    for (const s of this.spots) if (s.show > 0) s.top.rotation.y += dt * 0.5;
    this.poseBeans(t);
  }
}
