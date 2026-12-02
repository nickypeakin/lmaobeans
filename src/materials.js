import * as THREE from 'three';

const matCache = new Map();
const texCache = new Map();

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Light, mostly-white patterns so they can be tinted by the material colour.
const DRAW = {
  tiles(g, s) {
    g.fillStyle = '#d4d6e4';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#ffffff';
    roundRect(g, 10, 10, s - 20, s - 20, 40);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.0)';
  },
  stripes(g, s) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#dcdce8';
    for (let i = -s; i < s * 2; i += s / 2) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + s / 4, 0);
      g.lineTo(i + s / 4 - s, s);
      g.lineTo(i - s, s);
      g.closePath();
      g.fill();
    }
  },
  hazard(g, s) {
    g.fillStyle = '#ffd23f';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#2b2840';
    for (let i = -s; i < s * 2; i += s / 2) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + s / 4, 0);
      g.lineTo(i + s / 4 - s, s);
      g.lineTo(i - s, s);
      g.closePath();
      g.fill();
    }
  },
  dots(g, s) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#e2dff0';
    const n = 4;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const ox = (y % 2) * (s / n / 2);
        g.beginPath();
        g.arc(x * (s / n) + s / n / 2 + ox, y * (s / n) + s / n / 2, s / n / 4.2, 0, Math.PI * 2);
        g.fill();
      }
    }
  },
  pie(g, s) {
    const c = s / 2;
    const n = 12;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? '#ffffff' : '#dedcec';
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, c, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(c, c, c * 0.18, 0, Math.PI * 2);
    g.fill();
  },
  checker(g, s) {
    const n = 8;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        g.fillStyle = (x + y) % 2 ? '#222233' : '#ffffff';
        g.fillRect((x * s) / n, (y * s) / n, s / n, s / n);
      }
    }
  },
  goo(g, s) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.3})`;
      g.strokeStyle = 'rgba(0,0,0,0.06)';
      g.lineWidth = 3;
      const x = Math.random() * s;
      const y = Math.random() * s;
      const r = 4 + Math.random() * 14;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
    }
  },
};

export function texture(name) {
  let t = texCache.get(name);
  if (!t) {
    t = canvasTexture(256, DRAW[name]);
    t.userData.shared = true;
    texCache.set(name, t);
  }
  return t;
}

/** Cached MeshStandardMaterial. Never mutate the returned material. */
export function mat(color, opts = {}) {
  const key = [
    color,
    opts.tex || '',
    opts.roughness ?? '',
    opts.metalness ?? '',
    opts.emissive || '',
    opts.emissiveIntensity ?? '',
    opts.flat ? 1 : 0,
    opts.opacity ?? '',
  ].join('|');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.6,
      metalness: opts.metalness ?? 0,
      map: opts.tex ? texture(opts.tex) : null,
      emissive: opts.emissive || '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      flatShading: !!opts.flat,
      transparent: opts.opacity !== undefined,
      opacity: opts.opacity ?? 1,
    });
    m.userData.shared = true;
    matCache.set(key, m);
  }
  return m;
}

/** Re-maps a geometry's UVs from its local positions so textures tile at a constant world scale. */
export function worldUV(geometry, tile = 2) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u;
    let v;
    if (ny >= nx && ny >= nz) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else if (nx >= nz) {
      u = pos.getZ(i);
      v = pos.getY(i);
    } else {
      u = pos.getX(i);
      v = pos.getY(i);
    }
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** Big text banner texture (not cached: owned by the level that makes it). */
export function signTexture(text, { bg = '#ff5fa2', fg = '#ffffff', w = 512, h = 128, size = 78 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  roundRect(g, 4, 4, w - 8, h - 8, 28);
  g.fill();
  const font = (px) => `700 ${px}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
  g.font = font(size);
  // Shrink long words to fit the banner.
  const fit = w - 56;
  const tw = g.measureText(text).width;
  if (tw > fit) g.font = font(Math.floor((size * fit) / tw));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.strokeText(text, w / 2, h / 2 + 4);
  g.fillStyle = fg;
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function radialGlowTexture(inner = 'rgba(255,220,120,1)', outer = 'rgba(255,120,0,0)') {
  const key = `glow|${inner}|${outer}`;
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true;
  texCache.set(key, t);
  return t;
}
