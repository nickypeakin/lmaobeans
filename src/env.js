import * as THREE from 'three';
import { mat, texture } from './materials.js';
import { rand, pick, TAU } from './utils.js';

/** Sky dome, fog, a goo sea far below, clouds and floating game-show decorations. */
export function buildEnvironment(level, o = {}) {
  const opts = {
    top: '#2f9bff',
    mid: '#9ad8ff',
    bottom: '#ffd9ec',
    fog: '#bfe6ff',
    fogNear: 90,
    fogFar: 420,
    goo: '#ff5fa2',
    gooY: -22,
    clouds: 36,
    stars: false,
    center: new THREE.Vector3(0, 0, 80),
    decor: ['#ff5fa2', '#ffd23f', '#7b5cff', '#3ec6ff', '#4be3a1', '#ff8a3d'],
    ...o,
  };
  const g = level.group;

  // Sky dome with a vertical gradient.
  const R = 1200;
  const skyGeo = new THREE.SphereGeometry(R, 32, 20);
  const cTop = new THREE.Color(opts.top);
  const cMid = new THREE.Color(opts.mid);
  const cBot = new THREE.Color(opts.bottom);
  const tmp = new THREE.Color();
  const pos = skyGeo.attributes.position;
  const cols = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / R;
    if (y > 0) tmp.copy(cMid).lerp(cTop, Math.pow(y, 0.55));
    else tmp.copy(cMid).lerp(cBot, Math.min(1, -y * 4));
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  g.add(sky);
  level.sky = sky;

  if (opts.stars) {
    const n = 600;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const e = Math.random() * 0.9 + 0.1;
      const r = 1000;
      p[i * 3] = Math.cos(a) * Math.cos(e) * r;
      p[i * 3 + 1] = Math.sin(e) * r;
      p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, fog: false }));
    sky.add(stars);
  }

  level.fog = new THREE.Fog(opts.fog, opts.fogNear, opts.fogFar);

  // Goo sea.
  const gooTex = texture('goo').clone();
  gooTex.needsUpdate = true;
  gooTex.repeat.set(160, 160);
  const goo = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 3000),
    new THREE.MeshStandardMaterial({ color: opts.goo, map: gooTex, roughness: 0.25, emissive: opts.goo, emissiveIntensity: 0.3 }),
  );
  goo.rotation.x = -Math.PI / 2;
  goo.position.set(opts.center.x, opts.gooY, opts.center.z);
  g.add(goo);
  level.gooTex = gooTex;
  level.gooY = opts.gooY;

  // Clouds (instanced puffs).
  const puffs = 5;
  const cloud = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 14, 10),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.3 }),
    opts.clouds * puffs,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let k = 0; k < opts.clouds; k++) {
    const a = rand(0, TAU);
    const d = rand(110, 340);
    const cx = opts.center.x + Math.cos(a) * d;
    const cz = opts.center.z + Math.sin(a) * d;
    const cy = rand(-45, 60);
    const sz = rand(6, 15);
    for (let j = 0; j < puffs; j++) {
      v.set(cx + (j - 2) * sz * 0.7 + rand(-1, 1), cy + rand(-0.2, 0.5) * sz * 0.5, cz + rand(-1, 1) * sz * 0.4);
      const ps = sz * (j === 2 ? 1 : rand(0.5, 0.8));
      s.set(ps, ps * 0.8, ps);
      m.compose(v, q, s);
      cloud.setMatrixAt(k * puffs + j, m);
    }
  }
  cloud.frustumCulled = false;
  g.add(cloud);

  // Floating decorations.
  level.decor = [];
  const shapes = [
    () => new THREE.TorusGeometry(6, 1.6, 14, 32),
    () => new THREE.SphereGeometry(5, 20, 14),
    () => new THREE.ConeGeometry(4, 9, 20),
    () => new THREE.OctahedronGeometry(5, 0),
    () => new THREE.TorusKnotGeometry(4, 1.2, 64, 10),
  ];
  for (let i = 0; i < 16; i++) {
    const mesh = new THREE.Mesh(pick(shapes)(), mat(pick(opts.decor), { roughness: 0.35 }));
    const a = rand(0, TAU);
    const d = rand(75, 210);
    mesh.position.set(opts.center.x + Math.cos(a) * d, rand(-15, 70), opts.center.z + Math.sin(a) * d);
    mesh.rotation.set(rand(0, TAU), rand(0, TAU), 0);
    const sc = rand(0.8, 2);
    mesh.scale.setScalar(sc);
    g.add(mesh);
    level.decor.push({ mesh, spin: rand(-0.3, 0.3), bob: rand(0, TAU), baseY: mesh.position.y });
  }
}

export function updateEnvironment(level, dt, camera) {
  if (level.sky) level.sky.position.copy(camera.position);
  if (level.gooTex) {
    level.gooTex.offset.x += dt * 0.02;
    level.gooTex.offset.y += dt * 0.012;
  }
  if (level.decor) {
    for (const d of level.decor) {
      d.mesh.rotation.y += d.spin * dt;
      d.bob += dt * 0.5;
      d.mesh.position.y = d.baseY + Math.sin(d.bob) * 2;
    }
  }
}
