import * as THREE from 'three';
import { mat } from './materials.js';

/**
 * Cosmetics: the shop catalogue and how each item is built on a peanut.
 * A peanut's look is its hat (kept separately, as it always was) plus one item in
 * each of these slots. 'none' is always allowed and always owned.
 */
export const SLOTS = ['hat', 'skin', 'face', 'back', 'trail'];
export const LOOK_SLOTS = ['skin', 'face', 'back', 'trail'];
export const SLOT_NAMES = { hat: 'Hats', skin: 'Skins', face: 'Faces', back: 'Backs', trail: 'Trails' };
export const RARITY = {
  common: { name: 'Common', color: '#3fbf7f', bg: '#d8f8e6' },
  rare: { name: 'Rare', color: '#2f8fff', bg: '#d9ebff' },
  epic: { name: 'Epic', color: '#9b4dff', bg: '#ecdcff' },
  legendary: { name: 'Legendary', color: '#ff9f1c', bg: '#fff0c8' },
};

// The hats everyone has. (The old list, kept in the same order.)
export const FREE_HATS = ['none', 'party', 'propeller', 'tophat', 'leaf', 'horns', 'bow', 'antenna'];
export const FREE_HAT_NAMES = {
  none: 'None',
  party: 'Party',
  propeller: 'Propeller',
  tophat: 'Top hat',
  leaf: 'Sprout',
  horns: 'Horns',
  bow: 'Bow',
  antenna: 'Antenna',
};

const item = (slot, id, name, rarity, price, blurb) => ({ slot, id, name, rarity, price, blurb });
export const ITEMS = [
  item('hat', 'cone', 'Traffic Cone', 'common', 100, 'Safety first. Style second. Actually, style first.'),
  item('hat', 'beanie', 'Bobble Beanie', 'common', 120, 'A knitted beanie with a bobble on top.'),
  item('hat', 'catears', 'Cat Ears', 'common', 150, 'Purr-fectly pointy.'),
  item('hat', 'chef', 'Chef Hat', 'rare', 200, 'For peanuts who cook up wins.'),
  item('hat', 'headphones', 'Headphones', 'rare', 220, 'Big comfy headphones in your color.'),
  item('hat', 'cowboy', 'Cowboy Hat', 'rare', 250, 'Yeehaw, partner.'),
  item('hat', 'pirate', 'Pirate Hat', 'rare', 260, 'Arr. Comes with a tiny skull.'),
  item('hat', 'unicorn', 'Unicorn Horn', 'epic', 350, 'A swirly rainbow horn.'),
  item('hat', 'viking', 'Viking Helmet', 'epic', 380, 'A steel helmet with mighty horns.'),
  item('hat', 'wizard', 'Wizard Hat', 'epic', 400, 'Pointy, starry and slightly magical.'),
  item('hat', 'halo', 'Golden Halo', 'legendary', 550, 'A glowing halo that floats above you.'),
  item('hat', 'crown', 'Royal Crown', 'legendary', 600, 'A golden crown with jewels. Bow down.'),

  item('skin', 'stripes', 'Racing Stripes', 'common', 120, 'Two white stripes, front and back. Zoom.'),
  item('skin', 'polka', 'Polka Dots', 'common', 120, 'White spots on your color.'),
  item('skin', 'checker', 'Checkerboard', 'common', 150, 'Squares in two shades of your color.'),
  item('skin', 'stars', 'Starry', 'rare', 220, 'Little gold stars all over.'),
  item('skin', 'zebra', 'Zebra', 'rare', 250, 'Black and white wavy stripes.'),
  item('skin', 'camo', 'Camo', 'rare', 250, 'Now you see me…'),
  item('skin', 'candy', 'Candy Cane', 'epic', 380, 'Red and white swirls.'),
  item('skin', 'rainbow', 'Rainbow', 'epic', 450, 'Every color at once.'),
  item('skin', 'galaxy', 'Galaxy', 'epic', 500, 'A swirl of stars and nebula that glows a little.'),
  item('skin', 'lava', 'Lava Rock', 'legendary', 700, 'Dark rock with glowing cracks.'),
  item('skin', 'gold', 'Solid Gold', 'legendary', 800, 'A shiny golden shell. Very fancy.'),

  item('face', 'nose', 'Clown Nose', 'common', 100, 'Honk honk.'),
  item('face', 'stache', 'Mustache', 'common', 120, 'A dashing curly mustache.'),
  item('face', 'shades', 'Cool Shades', 'common', 150, 'Too cool for the goo.'),
  item('face', 'monocle', 'Monocle', 'rare', 200, 'A gold monocle on a chain. Quite.'),
  item('face', 'hearts', 'Heart Glasses', 'rare', 220, 'Pink heart-shaped glasses.'),
  item('face', 'bandana', 'Ninja Band', 'rare', 240, 'A headband with tails that flap behind you.'),
  item('face', 'starspecs', 'Star Specs', 'epic', 350, 'Superstar sunglasses.'),
  item('face', 'visor', 'Cyber Visor', 'epic', 400, 'A glowing visor from the future.'),

  item('back', 'backpack', 'Backpack', 'common', 150, 'A little backpack in your accent color.'),
  item('back', 'balloon', 'Balloon Buddy', 'rare', 250, 'A balloon on a string that bobs along behind you.'),
  item('back', 'shell', 'Turtle Shell', 'rare', 260, 'Slow and steady wins the… no, run.'),
  item('back', 'cape', 'Hero Cape', 'rare', 300, 'A cape that flaps when you run.'),
  item('back', 'wings', 'Angel Wings', 'epic', 450, 'Fluffy white wings that flap in the air.'),
  item('back', 'jetpack', 'Jetpack', 'epic', 500, 'Flames come out when you jump. (No extra height. Sorry.)'),
  item('back', 'dragon', 'Dragon Wings', 'legendary', 650, 'Big purple dragon wings.'),

  item('trail', 'bubbles', 'Bubbles', 'rare', 220, 'A stream of bubbles behind you.'),
  item('trail', 'bubblegum', 'Bubblegum', 'rare', 250, 'Pink puffs wherever you go.'),
  item('trail', 'sparkle', 'Sparkles', 'rare', 250, 'Golden sparkles when you run and jump.'),
  item('trail', 'confetti', 'Confetti', 'epic', 400, 'Every step is a party.'),
  item('trail', 'fire', 'Fire Feet', 'epic', 450, 'Hot hot hot.'),
  item('trail', 'rainbow', 'Rainbow Trail', 'legendary', 600, 'Leave a rainbow behind you.'),
];
export const ITEM_BY_KEY = new Map(ITEMS.map((it) => [`${it.slot}:${it.id}`, it]));
export const PREMIUM_HATS = ITEMS.filter((it) => it.slot === 'hat').map((it) => it.id);
export const ALL_HATS = [...FREE_HATS, ...PREMIUM_HATS];

export const itemFor = (slot, id) => ITEM_BY_KEY.get(`${slot}:${id}`) || null;
/** What to call an item (free hats and 'none' included). */
export function nameOf(slot, id) {
  if (!id || id === 'none') return 'None';
  if (slot === 'hat' && FREE_HAT_NAMES[id]) return FREE_HAT_NAMES[id];
  const it = itemFor(slot, id);
  return it ? it.name : id;
}
/** Is this a real item for this slot (or 'none', or a free hat)? */
export function validItem(slot, id) {
  if (id === 'none') return true;
  if (slot === 'hat' && FREE_HATS.includes(id)) return true;
  return ITEM_BY_KEY.has(`${slot}:${id}`);
}
export const emptyLook = () => ({ skin: 'none', face: 'none', back: 'none', trail: 'none' });
/** A look from anywhere (storage, the network): anything unknown becomes 'none'. */
export function cleanLook(v) {
  const out = emptyLook();
  if (v && typeof v === 'object') for (const s of LOOK_SLOTS) if (typeof v[s] === 'string' && validItem(s, v[s])) out[s] = v[s];
  return out;
}
/** Compact form for the network: "skin.face.back.trail". */
export const encodeLook = (look) => LOOK_SLOTS.map((s) => (look && look[s]) || 'none').join('.');
export function decodeLook(str) {
  const parts = String(str ?? '').slice(0, 80).split('.');
  const o = {};
  LOOK_SLOTS.forEach((s, i) => (o[s] = parts[i]));
  return cleanLook(o);
}

/** A random look for a bot: most wear little, a few show off. */
export function botLook(rng) {
  const pick = (slot, chance) => {
    if (rng() >= chance) return 'none';
    const list = ITEMS.filter((it) => it.slot === slot);
    return list[Math.floor(rng() * list.length)].id;
  };
  return { skin: pick('skin', 0.3), face: pick('face', 0.25), back: pick('back', 0.18), trail: pick('trail', 0.08) };
}

// ------------------------------------------------------------------ shared bits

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
const shadow = (o) => {
  o.traverse((x) => {
    if (x.isMesh) x.castShadow = true;
  });
  return o;
};
const GOLD = () => mat('#ffcf3f', { metalness: 0.55, roughness: 0.25, emissive: '#6b4a00', emissiveIntensity: 0.35 });
const DARK = () => mat('#1d1b2e', { roughness: 0.2, metalness: 0.2 });

function starShape(r1 = 1, r2 = 0.45, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}
function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-0.3, -0.55, -1.05, -0.2, -1, 0.35);
  s.bezierCurveTo(-0.95, 0.85, -0.3, 1.0, 0, 0.55);
  s.bezierCurveTo(0.3, 1.0, 0.95, 0.85, 1, 0.35);
  s.bezierCurveTo(1.05, -0.2, 0.3, -0.55, 0, -0.9);
  return s;
}
const flatShape = (key, shape) => geo(key, () => new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false }));

// ------------------------------------------------------------------ premium hats
// Hat space: the head's centre is the origin and its top is at about y 0.52 (see character.js).

export function addPremiumHat(parent, hat, accent) {
  const acc = mat(accent, { roughness: 0.45 });
  const g = new THREE.Group();
  let spin = null;
  switch (hat) {
    case 'cone': {
      const orange = mat('#ff7a1a', { roughness: 0.45 });
      const base = new THREE.Mesh(geo('cone-base', () => new THREE.BoxGeometry(0.5, 0.05, 0.5)), orange);
      base.position.y = 0.5;
      const cone = new THREE.Mesh(geo('cone-body', () => new THREE.CylinderGeometry(0.04, 0.24, 0.55, 20)), orange);
      cone.position.y = 0.8;
      const band = new THREE.Mesh(geo('cone-band', () => new THREE.CylinderGeometry(0.135, 0.17, 0.1, 20)), mat('#ffffff'));
      band.position.y = 0.82;
      g.add(base, cone, band);
      g.rotation.z = 0.1;
      break;
    }
    case 'beanie': {
      const knit = mat(accent, { tex: 'stripes', roughness: 0.8 });
      const cap = new THREE.Mesh(geo('beanie-cap', () => new THREE.SphereGeometry(0.4, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2)), knit);
      cap.scale.set(1, 0.85, 1);
      cap.position.y = 0.12;
      const rim = new THREE.Mesh(geo('beanie-rim', () => new THREE.TorusGeometry(0.385, 0.07, 10, 28)), knit);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.16;
      const pom = new THREE.Mesh(geo('beanie-pom', () => new THREE.SphereGeometry(0.11, 12, 10)), mat('#ffffff', { roughness: 0.9 }));
      pom.position.y = 0.56;
      g.add(cap, rim, pom);
      break;
    }
    case 'catears': {
      const inner = mat('#ff9cc4', { roughness: 0.6 });
      for (const s of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(s * 0.23, 0.42, 0);
        ear.rotation.z = -s * 0.35;
        const outer = new THREE.Mesh(geo('ear-o', () => new THREE.ConeGeometry(0.13, 0.24, 4)), acc);
        outer.scale.set(1, 1, 0.45);
        outer.rotation.y = Math.PI / 4;
        const pink = new THREE.Mesh(geo('ear-i', () => new THREE.ConeGeometry(0.08, 0.16, 4)), inner);
        pink.scale.set(1, 1, 0.3);
        pink.rotation.y = Math.PI / 4;
        pink.position.set(0, -0.02, 0.04);
        ear.add(outer, pink);
        g.add(ear);
      }
      break;
    }
    case 'chef': {
      const white = mat('#ffffff', { roughness: 0.85 });
      const band = new THREE.Mesh(geo('chef-band', () => new THREE.CylinderGeometry(0.3, 0.3, 0.2, 24)), white);
      band.position.y = 0.52;
      g.add(band);
      for (const [x, y, z, r] of [
        [0, 0.78, 0, 0.24],
        [0.17, 0.72, 0.08, 0.17],
        [-0.17, 0.72, 0.08, 0.17],
        [0.1, 0.72, -0.16, 0.17],
        [-0.12, 0.72, -0.15, 0.17],
      ]) {
        const puff = new THREE.Mesh(geo('chef-puff', () => new THREE.SphereGeometry(1, 14, 10)), white);
        puff.scale.setScalar(r);
        puff.position.set(x, y, z);
        g.add(puff);
      }
      break;
    }
    case 'headphones': {
      const band = new THREE.Mesh(geo('hp-band', () => new THREE.TorusGeometry(0.42, 0.04, 8, 30, Math.PI)), mat('#2b2840', { roughness: 0.4 }));
      band.position.y = 0.02;
      g.add(band);
      for (const s of [-1, 1]) {
        const cup = new THREE.Mesh(geo('hp-cup', () => new THREE.CylinderGeometry(0.15, 0.15, 0.1, 20)), acc);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(s * 0.42, 0, 0);
        const pad = new THREE.Mesh(geo('hp-pad', () => new THREE.CylinderGeometry(0.12, 0.12, 0.04, 20)), mat('#2b2840', { roughness: 0.8 }));
        pad.rotation.z = Math.PI / 2;
        pad.position.set(s * 0.36, 0, 0);
        g.add(cup, pad);
      }
      break;
    }
    case 'cowboy': {
      const brown = mat('#a0642c', { roughness: 0.7 });
      // The brim curls up at the sides.
      const brim = new THREE.Mesh(
        geo('cow-brim', () => {
          const pts = [];
          for (let i = 0; i <= 10; i++) {
            const r = 0.2 + (i / 10) * 0.42;
            pts.push(new THREE.Vector2(r, 0.02 + Math.pow(i / 10, 3) * 0.12));
          }
          const gg = new THREE.LatheGeometry(pts, 32);
          return gg;
        }),
        new THREE.MeshStandardMaterial({ color: '#a0642c', roughness: 0.7, side: THREE.DoubleSide }),
      );
      brim.scale.set(1, 1, 0.82);
      brim.position.y = 0.42;
      const crown = new THREE.Mesh(geo('cow-crown', () => new THREE.CylinderGeometry(0.2, 0.25, 0.3, 22)), brown);
      crown.position.y = 0.6;
      const dent = new THREE.Mesh(geo('cow-dent', () => new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), brown);
      dent.scale.set(1, 0.35, 1);
      dent.position.y = 0.74;
      const band = new THREE.Mesh(geo('cow-band', () => new THREE.CylinderGeometry(0.252, 0.252, 0.06, 22)), acc);
      band.position.y = 0.48;
      g.add(brim, crown, dent, band);
      g.rotation.z = -0.08;
      break;
    }
    case 'pirate': {
      const black = mat('#24212f', { roughness: 0.6 });
      const crown = new THREE.Mesh(geo('pir-crown', () => new THREE.SphereGeometry(0.36, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), black);
      crown.scale.set(1, 0.7, 0.9);
      crown.position.y = 0.4;
      g.add(crown);
      // Three turned-up brims.
      for (let k = 0; k < 3; k++) {
        const flap = new THREE.Mesh(geo('pir-flap', () => new THREE.BoxGeometry(0.62, 0.26, 0.04)), black);
        const a = (k / 3) * Math.PI * 2;
        flap.position.set(Math.sin(a) * 0.3, 0.52, Math.cos(a) * 0.3);
        flap.rotation.y = a;
        flap.rotation.x = -0.35;
        g.add(flap);
      }
      const trim = new THREE.Mesh(geo('pir-trim', () => new THREE.TorusGeometry(0.37, 0.02, 6, 30)), GOLD());
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.42;
      const skull = new THREE.Mesh(geo('pir-skull', () => new THREE.SphereGeometry(0.07, 12, 10)), mat('#ffffff'));
      skull.position.set(0, 0.56, 0.31);
      g.add(trim, skull);
      break;
    }
    case 'unicorn': {
      const horn = new THREE.Mesh(
        geo('uni-horn', () => new THREE.ConeGeometry(0.08, 0.5, 16, 6)),
        mat('#ffffff', { tex: 'stripes', roughness: 0.35, emissive: '#ff8ad8', emissiveIntensity: 0.15 }),
      );
      horn.position.set(0, 0.68, 0.16);
      horn.rotation.x = 0.35;
      g.add(horn);
      spin = horn;
      for (const [x, c] of [
        [-0.12, '#ff8ad8'],
        [0, '#ffd23f'],
        [0.12, '#3ec6ff'],
      ]) {
        const tuft = new THREE.Mesh(geo('uni-tuft', () => new THREE.SphereGeometry(0.09, 10, 8)), mat(c));
        tuft.scale.set(1, 0.7, 1.4);
        tuft.position.set(x, 0.47, -0.1 - Math.abs(x) * 0.3);
        g.add(tuft);
      }
      break;
    }
    case 'viking': {
      const steel = mat('#b9bfd0', { metalness: 0.5, roughness: 0.3 });
      const dome = new THREE.Mesh(geo('vik-dome', () => new THREE.SphereGeometry(0.42, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2)), steel);
      dome.scale.set(1, 0.85, 1);
      dome.position.y = 0.1;
      const rim = new THREE.Mesh(geo('vik-rim', () => new THREE.TorusGeometry(0.42, 0.05, 8, 30)), mat('#8a5a2b', { roughness: 0.6 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.12;
      const ridge = new THREE.Mesh(geo('vik-ridge', () => new THREE.TorusGeometry(0.36, 0.035, 6, 24, Math.PI)), mat('#8a5a2b', { roughness: 0.6 }));
      ridge.position.y = 0.12;
      ridge.scale.set(1, 1.05, 1);
      ridge.rotation.y = Math.PI / 2;
      g.add(dome, rim, ridge);
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(geo('vik-horn', () => new THREE.ConeGeometry(0.07, 0.36, 12)), mat('#fff1d0', { roughness: 0.5 }));
        horn.position.set(s * 0.44, 0.4, 0);
        horn.rotation.z = -s * 0.75;
        g.add(horn);
      }
      break;
    }
    case 'wizard': {
      const purple = mat('#5b3cc4', { roughness: 0.6 });
      const brim = new THREE.Mesh(geo('wiz-brim', () => new THREE.CylinderGeometry(0.5, 0.5, 0.04, 30)), purple);
      brim.position.y = 0.42;
      const cone = new THREE.Mesh(geo('wiz-cone', () => new THREE.ConeGeometry(0.3, 0.8, 24)), purple);
      cone.position.y = 0.82;
      cone.rotation.z = -0.15;
      const yellow = mat('#ffd23f', { emissive: '#ffb800', emissiveIntensity: 0.5 });
      for (const [x, y, z, s] of [
        [0.12, 0.7, 0.2, 0.07],
        [-0.15, 0.6, 0.18, 0.05],
        [0.02, 0.95, 0.13, 0.05],
        [-0.2, 0.75, -0.05, 0.05],
      ]) {
        const st = new THREE.Mesh(flatShape('star', starShape()), yellow);
        st.scale.set(s, s, 0.2);
        st.position.set(x, y, z);
        st.lookAt(x * 4, y, z * 4);
        g.add(st);
      }
      g.add(brim, cone);
      break;
    }
    case 'halo': {
      const ring = new THREE.Mesh(
        geo('halo', () => new THREE.TorusGeometry(0.26, 0.04, 10, 36)),
        mat('#ffe066', { emissive: '#ffcc00', emissiveIntensity: 0.9, roughness: 0.3 }),
      );
      ring.rotation.x = Math.PI / 2 - 0.25;
      ring.position.y = 0.82;
      g.add(ring);
      break;
    }
    case 'crown': {
      const gold = GOLD();
      const band = new THREE.Mesh(geo('crown-band', () => new THREE.CylinderGeometry(0.27, 0.29, 0.16, 26, 1, true)), gold);
      band.position.y = 0.55;
      g.add(band);
      const gems = ['#ff2d5a', '#3ec6ff', '#4be3a1', '#ff2d5a', '#b36bff'];
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(geo('crown-spike', () => new THREE.ConeGeometry(0.07, 0.16, 4)), gold);
        spike.position.set(Math.sin(a) * 0.26, 0.7, Math.cos(a) * 0.26);
        const ball = new THREE.Mesh(geo('crown-ball', () => new THREE.SphereGeometry(0.035, 8, 6)), gold);
        ball.position.y = 0.09;
        spike.add(ball);
        const gem = new THREE.Mesh(geo('crown-gem', () => new THREE.OctahedronGeometry(0.045)), mat(gems[k], { roughness: 0.1, emissive: gems[k], emissiveIntensity: 0.3 }));
        gem.position.set(Math.sin(a) * 0.29, 0.55, Math.cos(a) * 0.29);
        g.add(spike, gem);
      }
      const velvet = new THREE.Mesh(geo('crown-velvet', () => new THREE.SphereGeometry(0.26, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat('#c2184b', { roughness: 0.8 }));
      velvet.scale.set(1, 0.45, 1);
      velvet.position.y = 0.6;
      g.add(velvet);
      g.rotation.z = 0.08;
      break;
    }
    default:
      return null;
  }
  parent.add(shadow(g));
  return hat === 'halo' ? { bob: g.children[0] } : spin ? { spin } : {};
}

// ------------------------------------------------------------------ faces
// Squash space (see character.js): the eyes sit at x ±0.1, y 0.6, on the front of the head (z ~0.27).

export function addFace(parent, id, accent) {
  const g = new THREE.Group();
  const parts = {};
  const lensAt = (x) => new THREE.Vector3(x, 0.605, 0.33);
  const temples = (m) => {
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(geo('temple', () => new THREE.BoxGeometry(0.016, 0.016, 0.22)), m);
      t.position.set(s * 0.215, 0.62, 0.2);
      t.rotation.y = s * 0.35;
      g.add(t);
    }
  };
  switch (id) {
    case 'nose': {
      const n = new THREE.Mesh(geo('nose', () => new THREE.SphereGeometry(0.06, 16, 12)), mat('#ff2d3d', { roughness: 0.15 }));
      n.position.set(0, 0.52, 0.3);
      g.add(n);
      break;
    }
    case 'stache': {
      const brown = mat('#4a2c1a', { roughness: 0.7 });
      for (const s of [-1, 1]) {
        const half = new THREE.Mesh(geo('stache', () => new THREE.SphereGeometry(0.05, 12, 8)), brown);
        half.scale.set(1.6, 0.55, 0.7);
        half.position.set(s * 0.055, 0.49, 0.27);
        half.rotation.z = s * 0.3;
        const curl = new THREE.Mesh(geo('curl', () => new THREE.TorusGeometry(0.025, 0.012, 6, 12, Math.PI * 1.4)), brown);
        curl.position.set(s * 0.125, 0.505, 0.255);
        curl.rotation.z = s > 0 ? -0.6 : Math.PI + 0.6;
        g.add(half, curl);
      }
      break;
    }
    case 'shades': {
      const lens = DARK();
      for (const s of [-1, 1]) {
        const l = new THREE.Mesh(geo('lens', () => new THREE.CylinderGeometry(0.085, 0.085, 0.025, 22)), lens);
        l.rotation.x = Math.PI / 2;
        l.scale.set(1.18, 1, 0.88);
        l.position.copy(lensAt(s * 0.105));
        g.add(l);
      }
      const bridge = new THREE.Mesh(geo('bridge', () => new THREE.BoxGeometry(0.06, 0.018, 0.018)), lens);
      bridge.position.set(0, 0.63, 0.335);
      g.add(bridge);
      temples(lens);
      break;
    }
    case 'monocle': {
      const gold = GOLD();
      const ring = new THREE.Mesh(geo('mono-ring', () => new THREE.TorusGeometry(0.08, 0.012, 8, 26)), gold);
      ring.position.copy(lensAt(0.105));
      const glass = new THREE.Mesh(geo('mono-glass', () => new THREE.CircleGeometry(0.075, 22)), mat('#cfefff', { roughness: 0.05, opacity: 0.35 }));
      glass.position.copy(lensAt(0.105)).add(new THREE.Vector3(0, 0, 0.002));
      g.add(ring, glass);
      // A little chain down to the tummy.
      for (let k = 1; k <= 7; k++) {
        const u = k / 8;
        const link = new THREE.Mesh(geo('chain', () => new THREE.SphereGeometry(0.012, 6, 4)), gold);
        link.position.set(0.18 + u * 0.06, 0.55 - u * 0.33, 0.26 - u * 0.02 + Math.sin(u * Math.PI) * 0.04);
        g.add(link);
      }
      break;
    }
    case 'hearts':
    case 'starspecs': {
      const heart = id === 'hearts';
      const frame = heart ? mat('#ff2d7a', { roughness: 0.3 }) : GOLD();
      const lens = heart ? mat('#ff8ab8', { roughness: 0.1, opacity: 0.85 }) : mat('#7b5cff', { roughness: 0.1, opacity: 0.85 });
      for (const s of [-1, 1]) {
        const shapeGeo = heart ? flatShape('heart', heartShape()) : flatShape('star', starShape());
        const f = new THREE.Mesh(shapeGeo, frame);
        f.scale.set(0.1, 0.1, 0.06);
        f.position.copy(lensAt(s * 0.11)).add(new THREE.Vector3(0, 0, -0.01));
        const l = new THREE.Mesh(shapeGeo, lens);
        l.scale.set(0.075, 0.075, 0.08);
        l.position.copy(lensAt(s * 0.11));
        g.add(f, l);
      }
      const bridge = new THREE.Mesh(geo('bridge', () => new THREE.BoxGeometry(0.06, 0.018, 0.018)), frame);
      bridge.position.set(0, 0.63, 0.335);
      g.add(bridge);
      temples(frame);
      break;
    }
    case 'bandana': {
      const cloth = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7, side: THREE.DoubleSide });
      const band = new THREE.Mesh(geo('band', () => new THREE.CylinderGeometry(0.255, 0.262, 0.085, 32, 1, true)), cloth);
      band.position.y = 0.73;
      const plate = new THREE.Mesh(geo('band-plate', () => new THREE.BoxGeometry(0.16, 0.07, 0.02)), mat('#c9cde0', { metalness: 0.6, roughness: 0.3 }));
      plate.position.set(0, 0.73, 0.255);
      plate.rotation.x = -0.2;
      const knot = new THREE.Group();
      knot.position.set(0, 0.73, -0.25);
      for (const s of [-1, 1]) {
        const tail = new THREE.Mesh(geo('tail', () => new THREE.BoxGeometry(0.05, 0.02, 0.26)), cloth);
        tail.position.set(s * 0.04, -0.03, -0.12);
        tail.rotation.set(-0.5, s * 0.25, 0);
        knot.add(tail);
      }
      g.add(band, plate, knot);
      parts.tails = knot;
      break;
    }
    case 'visor': {
      const glow = new THREE.MeshStandardMaterial({
        color: '#3ef0ff',
        emissive: '#18c8ff',
        emissiveIntensity: 0.9,
        roughness: 0.1,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const v = new THREE.Mesh(geo('visor', () => new THREE.CylinderGeometry(0.33, 0.33, 0.13, 32, 1, true, -1.15, 2.3)), glow);
      v.position.set(0, 0.61, -0.035);
      const metal = mat('#c9cde0', { metalness: 0.6, roughness: 0.3 });
      for (const s of [-1, 1]) {
        const cap = new THREE.Mesh(geo('visor-cap', () => new THREE.CylinderGeometry(0.05, 0.05, 0.05, 14)), metal);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(s * 0.29, 0.61, 0.1);
        g.add(cap);
      }
      g.add(v);
      break;
    }
    default:
      return {};
  }
  parent.add(shadow(g));
  return parts;
}

// ------------------------------------------------------------------ backs
// Behind the peanut is -z. The waist is at about y 0.27, the tummy's centre at y 0.

export function addBack(parent, id, accent) {
  const g = new THREE.Group();
  const parts = {};
  const acc = mat(accent, { roughness: 0.5 });
  switch (id) {
    case 'backpack': {
      const bag = new THREE.Mesh(geo('bag', () => new THREE.BoxGeometry(0.34, 0.38, 0.16)), acc);
      bag.position.set(0, 0.02, -0.33);
      const pocket = new THREE.Mesh(geo('pocket', () => new THREE.BoxGeometry(0.24, 0.14, 0.06)), mat('#ffffff', { roughness: 0.6 }));
      pocket.position.set(0, -0.06, -0.42);
      const flap = new THREE.Mesh(geo('flap', () => new THREE.CylinderGeometry(0.17, 0.17, 0.34, 16, 1, false, Math.PI, Math.PI)), acc);
      flap.rotation.z = Math.PI / 2;
      flap.scale.set(0.5, 1, 0.5);
      flap.position.set(0, 0.21, -0.33);
      for (const s of [-1, 1]) {
        const strap = new THREE.Mesh(geo('strap', () => new THREE.TorusGeometry(0.2, 0.02, 6, 16, Math.PI)), mat('#2b2840'));
        strap.position.set(s * 0.12, 0.02, -0.1);
        strap.rotation.y = Math.PI / 2;
        strap.scale.set(1.05, 1, 1.25);
        g.add(strap);
      }
      g.add(bag, pocket, flap);
      break;
    }
    case 'balloon': {
      const pivot = new THREE.Group();
      pivot.position.set(-0.12, 0.05, -0.3);
      const str = new THREE.Mesh(geo('bstring', () => new THREE.CylinderGeometry(0.006, 0.006, 1.1, 4)), mat('#ffffff'));
      str.position.y = 0.55;
      const ball = new THREE.Mesh(geo('bball', () => new THREE.SphereGeometry(0.24, 20, 14)), mat(accent, { roughness: 0.15 }));
      ball.scale.set(1, 1.18, 1);
      ball.position.y = 1.32;
      const tie = new THREE.Mesh(geo('btie', () => new THREE.ConeGeometry(0.04, 0.06, 8)), mat(accent, { roughness: 0.15 }));
      tie.position.y = 1.04;
      pivot.add(str, ball, tie);
      pivot.rotation.set(-0.3, 0, 0.25);
      g.add(pivot);
      parts.balloon = pivot;
      break;
    }
    case 'shell': {
      const green = mat('#3f9b4f', { roughness: 0.55 });
      const dome = new THREE.Mesh(geo('tshell', () => new THREE.SphereGeometry(0.33, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2)), green);
      // A dome on your back: its height axis points backwards, and it's taller than it is wide.
      dome.rotation.x = -Math.PI / 2;
      dome.scale.set(1, 0.62, 1.15);
      dome.position.set(0, 0.03, -0.24);
      const plates = mat('#7ccf6a', { roughness: 0.5 });
      const depth = 0.33 * 0.62;
      for (const [x, y] of [
        [0, 0.03],
        [0.15, 0.17],
        [-0.15, 0.17],
        [0.15, -0.11],
        [-0.15, -0.11],
      ]) {
        const nx = x / 0.33;
        const ny = (y - 0.03) / (0.33 * 1.15);
        const p = new THREE.Mesh(geo('tplate', () => new THREE.CylinderGeometry(0.075, 0.075, 0.03, 6)), plates);
        p.rotation.x = Math.PI / 2;
        p.rotation.z = Math.atan2(nx, 1.6) * 0.8;
        p.rotation.y = -Math.atan2(ny, 1.6) * 0.8;
        p.position.set(x, y, -0.24 - depth * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) + 0.004);
        g.add(p);
      }
      const rim = new THREE.Mesh(geo('trim', () => new THREE.TorusGeometry(0.33, 0.035, 8, 26)), mat('#f2d27a', { roughness: 0.6 }));
      rim.scale.set(1, 1.15, 1);
      rim.position.set(0, 0.03, -0.24);
      g.add(dome, rim);
      break;
    }
    case 'cape': {
      const cloth = new THREE.MeshStandardMaterial({ color: '#e8293b', roughness: 0.65, side: THREE.DoubleSide });
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.32, -0.17);
      const cape = new THREE.Mesh(
        geo('cape', () => {
          const pg = new THREE.PlaneGeometry(0.56, 0.72, 6, 6);
          const pos = pg.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            // Narrow at the neck, curved round the back.
            const w = 0.55 + 0.45 * ((0.36 - y) / 0.72);
            pos.setX(i, x * w);
            pos.setZ(i, -Math.cos((x / 0.3) * 1.2) * 0.06);
          }
          pg.translate(0, -0.36, 0);
          pg.computeVertexNormals();
          return pg;
        }),
        cloth,
      );
      const clasp = new THREE.Mesh(geo('clasp', () => new THREE.SphereGeometry(0.035, 10, 8)), GOLD());
      clasp.position.set(0, 0, 0.05);
      pivot.add(cape, clasp);
      g.add(pivot);
      pivot.rotation.x = 0.3;
      parts.cape = pivot;
      break;
    }
    case 'wings':
    case 'dragon': {
      const angel = id === 'wings';
      const wings = [];
      for (const s of [-1, 1]) {
        const w = new THREE.Group();
        w.position.set(s * 0.1, 0.2, -0.28);
        if (angel) {
          const white = mat('#ffffff', { roughness: 0.7 });
          for (const [x, y, r] of [
            [0.18, 0.1, 0.16],
            [0.32, 0.05, 0.13],
            [0.42, -0.04, 0.1],
            [0.22, -0.08, 0.12],
          ]) {
            const f = new THREE.Mesh(geo('feather', () => new THREE.SphereGeometry(1, 12, 8)), white);
            f.scale.set(r * 1.3, r, r * 0.35);
            f.position.set(s * x, y, 0);
            w.add(f);
          }
        } else {
          const skin = new THREE.MeshStandardMaterial({ color: '#7b3ccf', roughness: 0.55, side: THREE.DoubleSide });
          const bone = mat('#3a1f6b', { roughness: 0.5 });
          const shape = new THREE.Shape();
          shape.moveTo(0, 0.05);
          shape.lineTo(0.55, 0.35);
          shape.lineTo(0.5, 0.0);
          shape.quadraticCurveTo(0.42, -0.08, 0.36, -0.05);
          shape.quadraticCurveTo(0.3, -0.2, 0.2, -0.12);
          shape.quadraticCurveTo(0.1, -0.22, 0.02, -0.08);
          shape.lineTo(0, 0.05);
          const mem = new THREE.Mesh(geo('dwing', () => new THREE.ShapeGeometry(shape)), skin);
          mem.scale.x = s;
          const arm = new THREE.Mesh(geo('dbone', () => new THREE.CylinderGeometry(0.02, 0.025, 0.66, 6)), bone);
          arm.rotation.z = -s * 1.04;
          arm.position.set(s * 0.28, 0.2, 0.005);
          w.add(mem, arm);
        }
        w.rotation.y = s * 0.45;
        g.add(w);
        wings.push(w);
      }
      parts.wings = wings;
      break;
    }
    case 'jetpack': {
      const metal = mat('#c9cde0', { metalness: 0.6, roughness: 0.3 });
      const red = mat('#ff4f4f', { roughness: 0.35 });
      const flames = [];
      for (const s of [-1, 1]) {
        const tank = new THREE.Mesh(geo('tank', () => new THREE.CylinderGeometry(0.09, 0.09, 0.36, 16)), metal);
        tank.position.set(s * 0.11, 0.04, -0.33);
        const cap = new THREE.Mesh(geo('tank-cap', () => new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), red);
        cap.position.set(s * 0.11, 0.22, -0.33);
        const noz = new THREE.Mesh(geo('noz', () => new THREE.CylinderGeometry(0.05, 0.07, 0.07, 12)), mat('#55586a', { metalness: 0.5, roughness: 0.4 }));
        noz.position.set(s * 0.11, -0.17, -0.33);
        const flame = new THREE.Mesh(
          geo('flame', () => {
            const c = new THREE.ConeGeometry(0.06, 0.22, 12);
            c.rotateX(Math.PI);
            c.translate(0, -0.11, 0);
            return c;
          }),
          mat('#ffb347', { emissive: '#ff6a00', emissiveIntensity: 1, opacity: 0.85 }),
        );
        flame.position.set(s * 0.11, -0.2, -0.33);
        g.add(tank, cap, noz, flame);
        flames.push(flame);
      }
      const plate = new THREE.Mesh(geo('jet-plate', () => new THREE.BoxGeometry(0.12, 0.26, 0.04)), red);
      plate.position.set(0, 0.04, -0.27);
      g.add(plate);
      parts.flames = flames;
      break;
    }
    default:
      return {};
  }
  parent.add(shadow(g));
  return parts;
}

// ------------------------------------------------------------------ skins
// Shell patterns, painted on a canvas that wraps once round the peanut (u = 0 is the front).

const SKIN_W = 256;
const SKIN_H = 186; // the shell is about 1.4 times as far round as it is tall
const skinCache = new Map();

function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
/** Draw `fn(x)` at x and its wrapped copies so the pattern meets itself at the seam. */
const wrap = (fn, x) => {
  fn(x);
  fn(x - SKIN_W);
  fn(x + SKIN_W);
};
const shade = (c, l) => '#' + new THREE.Color(c).offsetHSL(0, 0, l).getHexString();
function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.fill();
}

const SKIN_DEFS = {
  stripes: {
    draw(g, c) {
      g.fillStyle = c;
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      g.fillStyle = '#ffffff';
      for (const x0 of [0, SKIN_W / 2]) for (const dx of [-14, 7]) wrap((x) => g.fillRect(x + dx, 0, 7, SKIN_H), x0);
    },
  },
  polka: {
    draw(g, c) {
      g.fillStyle = c;
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      g.fillStyle = '#ffffff';
      const step = SKIN_W / 10;
      for (let row = 0; row * step * 0.8 < SKIN_H + step; row++) {
        for (let col = 0; col < 10; col++) {
          const x = col * step + (row % 2 ? step / 2 : 0);
          wrap((xx) => {
            g.beginPath();
            g.arc(xx, row * step * 0.8, 6, 0, Math.PI * 2);
            g.fill();
          }, x);
        }
      }
    },
  },
  checker: {
    draw(g, c) {
      const n = 12;
      const s = SKIN_W / n;
      for (let y = 0; y * s < SKIN_H; y++) for (let x = 0; x < n; x++) {
        g.fillStyle = (x + y) % 2 ? c : shade(c, -0.14);
        g.fillRect(x * s, y * s, s, s);
      }
    },
  },
  stars: {
    draw(g, c) {
      g.fillStyle = c;
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      const r = seeded(7);
      g.fillStyle = '#ffd23f';
      for (let i = 0; i < 26; i++) {
        const x = r() * SKIN_W;
        const y = r() * SKIN_H;
        const s = 5 + r() * 6;
        wrap((xx) => star(g, xx, y, s), x);
      }
    },
  },
  zebra: {
    limb: '#2b2840',
    shoe: '#1a1826',
    draw(g) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      g.fillStyle = '#1d1b2e';
      const r = seeded(3);
      for (let y0 = 6; y0 < SKIN_H; y0 += 17) {
        const k = 2 + Math.floor(r() * 3);
        const ph = r() * 6.28;
        const th = 4 + r() * 4;
        g.beginPath();
        for (let x = 0; x <= SKIN_W; x += 4) g.lineTo(x, y0 + Math.sin((x / SKIN_W) * Math.PI * 2 * k + ph) * 5);
        for (let x = SKIN_W; x >= 0; x -= 4) g.lineTo(x, y0 + th + Math.sin((x / SKIN_W) * Math.PI * 2 * k + ph + 0.8) * 4);
        g.fill();
      }
    },
  },
  camo: {
    limb: '#4d5a2a',
    shoe: '#2e3518',
    draw(g) {
      g.fillStyle = '#7a8a45';
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      const r = seeded(11);
      for (const col of ['#4d5a2a', '#a89a5e', '#2e3518', '#5f7a3a']) {
        g.fillStyle = col;
        for (let i = 0; i < 16; i++) {
          const x = r() * SKIN_W;
          const y = r() * SKIN_H;
          const rx = 10 + r() * 18;
          const ry = 7 + r() * 12;
          const a = r() * 3;
          wrap((xx) => {
            g.beginPath();
            g.ellipse(xx, y, rx, ry, a, 0, Math.PI * 2);
            g.fill();
          }, x);
        }
      }
    },
  },
  candy: {
    limb: '#e8293b',
    shoe: '#9e1424',
    draw(g) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      g.fillStyle = '#e8293b';
      const p = SKIN_W / 8;
      for (let k = -4; k < 12; k++) {
        const x = k * p;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + p * 0.45, 0);
        g.lineTo(x + p * 0.45 + SKIN_H * 0.6, SKIN_H);
        g.lineTo(x + SKIN_H * 0.6, SKIN_H);
        g.fill();
      }
    },
  },
  rainbow: {
    limb: '#7b5cff',
    shoe: '#4a2fbf',
    draw(g) {
      const cols = ['#ff4f5e', '#ff8a3d', '#ffd23f', '#4be3a1', '#3ec6ff', '#7b5cff', '#ff5fa2'];
      const h = SKIN_H / cols.length;
      cols.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(0, i * h, SKIN_W, h + 1);
      });
    },
  },
  galaxy: {
    limb: '#2a1f6e',
    shoe: '#170f40',
    glow: 0.35,
    draw(g) {
      const grad = g.createLinearGradient(0, 0, 0, SKIN_H);
      grad.addColorStop(0, '#120d36');
      grad.addColorStop(1, '#3a1f7a');
      g.fillStyle = grad;
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      const r = seeded(5);
      for (let i = 0; i < 9; i++) {
        const x = r() * SKIN_W;
        const y = r() * SKIN_H;
        const rad = 25 + r() * 35;
        const col = ['255,95,162', '62,198,255', '155,77,255'][i % 3];
        wrap((xx) => {
          const rg = g.createRadialGradient(xx, y, 0, xx, y, rad);
          rg.addColorStop(0, `rgba(${col},0.45)`);
          rg.addColorStop(1, `rgba(${col},0)`);
          g.fillStyle = rg;
          g.fillRect(xx - rad, y - rad, rad * 2, rad * 2);
        }, x);
      }
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 90; i++) {
        const x = r() * SKIN_W;
        const y = r() * SKIN_H;
        const s = r() < 0.15 ? 1.8 : 0.9;
        g.fillRect(x, y, s, s);
      }
    },
  },
  lava: {
    limb: '#2a1a16',
    shoe: '#140c0a',
    glowMap: true,
    draw(g, c, glow) {
      g.fillStyle = '#2a1a16';
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      const r = seeded(13);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = r() < 0.5 ? '#3a241e' : '#1f1311';
        const x = r() * SKIN_W;
        const y = r() * SKIN_H;
        wrap((xx) => {
          g.beginPath();
          g.arc(xx, y, 6 + r() * 10, 0, Math.PI * 2);
          g.fill();
        }, x);
      }
      // Cracks, painted on both the colour and the glow.
      const cracks = [];
      for (let i = 0; i < 14; i++) {
        let x = r() * SKIN_W;
        let y = r() * SKIN_H;
        const pts = [[x, y]];
        for (let k = 0; k < 6; k++) {
          x += (r() - 0.5) * 34;
          y += (r() - 0.5) * 26;
          pts.push([x, y]);
        }
        cracks.push(pts);
      }
      for (const ctx of [g, glow]) {
        if (ctx === glow) {
          glow.fillStyle = '#000000';
          glow.fillRect(0, 0, SKIN_W, SKIN_H);
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const [w, col] of [
          [5, '#ff4a00'],
          [2.2, '#ffd23f'],
        ]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          for (const pts of cracks) {
            wrap((dx) => {
              ctx.beginPath();
              pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + dx, y) : ctx.moveTo(x + dx, y)));
              ctx.stroke();
            }, 0);
          }
        }
      }
    },
  },
  gold: {
    limb: '#e0a400',
    shoe: '#9a6b00',
    metal: true,
    draw(g) {
      const grad = g.createLinearGradient(0, 0, 0, SKIN_H);
      grad.addColorStop(0, '#fff0a0');
      grad.addColorStop(0.5, '#ffcf3f');
      grad.addColorStop(1, '#d99a00');
      g.fillStyle = grad;
      g.fillRect(0, 0, SKIN_W, SKIN_H);
      const r = seeded(17);
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 16; i++) {
        const x = r() * SKIN_W;
        const y = r() * SKIN_H;
        wrap((xx) => star(g, xx, y, 2.5 + r() * 2.5), x);
      }
    },
  },
};

function canvasTex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.userData.shared = true;
  return t;
}

/**
 * How a skin changes a peanut: the shell's texture and finish, and the colour of its
 * arms, legs and shoes. Returns null for no skin.
 */
export function skinFor(id, color) {
  const def = SKIN_DEFS[id];
  if (!def) return null;
  const key = `${id}|${def.limb ? '' : color}`;
  let s = skinCache.get(key);
  if (!s) {
    const c = document.createElement('canvas');
    c.width = SKIN_W;
    c.height = SKIN_H;
    let glowCanvas = null;
    if (def.glowMap) {
      glowCanvas = document.createElement('canvas');
      glowCanvas.width = SKIN_W;
      glowCanvas.height = SKIN_H;
    }
    def.draw(c.getContext('2d'), color, glowCanvas && glowCanvas.getContext('2d'));
    s = {
      map: canvasTex(c),
      emissiveMap: glowCanvas ? canvasTex(glowCanvas) : null,
      glow: def.glowMap ? 1.1 : def.glow || 0,
      metal: !!def.metal,
      limb: def.limb || null,
      shoe: def.shoe || null,
    };
    if (def.glow && !def.glowMap) s.emissiveMap = s.map;
    skinCache.set(key, s);
  }
  return s;
}

// ------------------------------------------------------------------ trails

export const TRAILS = {
  sparkle: { sys: 'spark', colors: ['#fff6a8', '#ffd23f', '#ffffff'], size: [0.07, 0.14], life: [0.4, 0.8], gravity: -1.5, up: 1.4, rate: 26 },
  bubbles: { sys: 'puff', colors: ['#bfe6ff', '#e8f7ff', '#9fd8ff'], size: [0.06, 0.15], life: [0.7, 1.2], gravity: 2.2, up: 0.8, rate: 18 },
  bubblegum: { sys: 'puff', colors: ['#ff8ad8', '#ff5fa2', '#ffb3d9'], size: [0.1, 0.2], life: [0.5, 0.9], gravity: 0.5, up: 0.6, rate: 20 },
  confetti: {
    sys: 'confetti',
    colors: ['#ff5fa2', '#ffd23f', '#3ec6ff', '#7b5cff', '#4be3a1', '#ff8a3d'],
    size: [0.45, 0.75],
    life: [0.6, 1.1],
    gravity: -4,
    up: 2.2,
    rate: 22,
  },
  fire: { sys: 'spark', colors: ['#ff4f1f', '#ff8a3d', '#ffd23f'], size: [0.09, 0.18], life: [0.25, 0.5], gravity: 3.5, up: 1.2, rate: 34 },
  rainbow: {
    sys: 'puff',
    colors: ['#ff4f5e', '#ff8a3d', '#ffd23f', '#4be3a1', '#3ec6ff', '#7b5cff'],
    cycle: true,
    size: [0.12, 0.2],
    life: [0.55, 0.9],
    gravity: 0,
    up: 0.3,
    rate: 30,
  },
};
