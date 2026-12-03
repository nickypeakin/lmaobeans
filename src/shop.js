import * as THREE from 'three';
import { ITEMS, SLOTS, SLOT_NAMES, RARITY, TRAILS, itemFor, emptyLook } from './cosmetics.js';
import { buildWobbler } from './character.js';
import { dailyDeals, msToNextDay, EARN } from './wallet.js';

/**
 * The Shop: spend Beans on cosmetics. Click anything to try it on your peanut,
 * then buy it (and it's put straight on) or keep browsing. Three items a day are
 * 30% off.
 */

const TH = 160; // thumbnail size in real pixels

function el(tag, cls = '', text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A little bean, the currency's icon. */
export function beanIcon() {
  const i = el('i', 'bean-ico');
  i.setAttribute('aria-hidden', 'true');
  return i;
}

/** "🫘 1,250" as elements. */
export function beanAmount(n, cls = 'bean-amt') {
  const s = el('span', cls);
  s.append(beanIcon(), el('b', '', Math.round(n).toLocaleString('en-US')));
  return s;
}

function fmtLeft(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m % 60}m`;
}

/**
 * Item pictures, drawn with the game's own renderer: each one is rendered into a
 * corner of the main canvas just before the real frame and copied out straight away.
 */
export class Thumbs {
  constructor(game) {
    this.g = game;
    this.cache = new Map(); // key -> canvas
    this.queue = []; // { key, slot, id, color, targets: [canvas] }
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#c9b8ff', 1.5));
    const key = new THREE.DirectionalLight('#fff4e0', 2.4);
    key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight('#bfe0ff', 1.4);
    rim.position.set(-3, 2, -3);
    this.scene.add(key, rim);
    this.cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    this.box = new THREE.Box3();
    this.size = new THREE.Vector2();
    this.clear = new THREE.Color();
  }

  /** Draw this item's picture into canvas (now, or once it's been rendered). */
  draw(canvas, slot, id, color) {
    const key = `${slot}:${id}:${color}`;
    const done = this.cache.get(key);
    if (done) return void paint(canvas, done);
    const q = this.queue.find((x) => x.key === key);
    if (q) q.targets.push(canvas);
    else this.queue.push({ key, slot, id, color, targets: [canvas] });
  }

  /** Called every frame before the real render: makes a couple of pictures if any are waiting. */
  frame() {
    if (!this.queue.length) return;
    const r = this.g.renderer;
    const pr = r.getPixelRatio();
    if (r.domElement.height < TH || r.domElement.width < TH) return;
    r.getSize(this.size);
    r.getClearColor(this.clear);
    const alpha = r.getClearAlpha();
    const S = TH / pr;
    try {
      for (let n = 0; n < 2 && this.queue.length; n++) {
        const job = this.queue.shift();
        const out = document.createElement('canvas');
        out.width = out.height = TH;
        const rig = this.rig(job);
        r.setViewport(0, 0, S, S);
        r.setScissor(0, 0, S, S);
        r.setScissorTest(true);
        r.setClearColor(rig.bg, 1);
        r.render(this.scene, this.cam);
        out.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - TH, TH, TH, 0, 0, TH, TH);
        this.scene.remove(rig.root);
        rig.dispose();
        this.cache.set(job.key, out);
        for (const c of job.targets) if (c.isConnected) paint(c, out);
      }
    } finally {
      r.setScissorTest(false);
      r.setViewport(0, 0, this.size.x, this.size.y);
      r.setClearColor(this.clear, alpha);
    }
  }

  /** A peanut wearing just this one item, framed for it. */
  rig({ slot, id, color }) {
    const it = itemFor(slot, id);
    const look = emptyLook();
    if (slot !== 'hat' && slot !== 'trail') look[slot] = id;
    const accent = color === '#ffd23f' ? '#ff5fa2' : '#ffd23f';
    const w = buildWobbler(color, slot === 'hat' ? id : 'none', accent, look);
    const root = new THREE.Group();
    root.add(w.root);
    const extra = [];
    const yaw = { hat: -0.45, face: -0.3, skin: -0.55, back: Math.PI + 0.5, trail: -1.1 }[slot] ?? 0;
    w.root.rotation.y = yaw;
    if (slot === 'trail') this.addTrail(root, id, extra);
    this.scene.add(root);
    root.updateMatrixWorld(true);
    // Frame it: the head for hats and faces, the whole peanut otherwise.
    const b = this.box.setFromObject(slot === 'trail' ? root : w.root);
    const c = b.getCenter(new THREE.Vector3());
    const sz = b.getSize(new THREE.Vector3());
    let h = Math.max(sz.y, sz.x * 0.95);
    if (slot === 'hat' || slot === 'face') {
      const top = b.max.y;
      const head = slot === 'hat' ? Math.max(0.95, top - (b.min.y + sz.y * 0.36)) : 0.85;
      c.y = slot === 'hat' ? top - head / 2 : b.min.y + sz.y * 0.68;
      h = head;
    }
    const dist = (h * 0.62) / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    this.cam.position.set(c.x, c.y + h * 0.08, c.z + dist);
    this.cam.lookAt(c.x, c.y, c.z);
    this.cam.updateProjectionMatrix();
    const bg = new THREE.Color((it ? RARITY[it.rarity] : RARITY.common).bg);
    return {
      root,
      bg,
      dispose: () => {
        root.traverse((o) => {
          const m = o.material;
          if (!m || m.userData.shared) return;
          for (const k of ['map', 'emissiveMap']) if (m[k] && !m[k].userData.shared) m[k].dispose();
          m.dispose();
        });
        for (const g of extra) g.dispose();
      },
    };
  }

  /** A trail is a swoosh of its particles curling away from the peanut. */
  addTrail(root, id, extra) {
    const T = TRAILS[id];
    if (!T) return;
    const sphere = new THREE.SphereGeometry(1, 12, 8);
    const flake = new THREE.BoxGeometry(1, 0.3, 1);
    extra.push(sphere, flake);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const col = T.colors[i % T.colors.length];
      const glow = T.sys === 'spark';
      const m = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.4,
        emissive: glow ? col : '#000000',
        emissiveIntensity: glow ? 0.9 : 0,
        transparent: id === 'bubbles',
        opacity: id === 'bubbles' ? 0.75 : 1,
      });
      const mesh = new THREE.Mesh(T.sys === 'confetti' ? flake : sphere, m);
      const s = (0.07 + 0.11 * (1 - t)) * (id === 'bubbles' ? 1.2 : 1);
      mesh.scale.setScalar(T.sys === 'confetti' ? s * 1.3 : s);
      mesh.position.set(-0.55 - t * 1.5, 0.75 + Math.sin(t * Math.PI * 1.6) * 0.45 + t * 0.15, -0.2 - t * 0.4);
      mesh.rotation.set(i * 1.3, i * 0.7, i * 2.1);
      root.add(mesh);
    }
  }
}

function paint(canvas, src) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
}

export class Shop {
  constructor(ui, game) {
    this.ui = ui;
    this.g = game;
    this.thumbs = new Thumbs(game);
    this.tab = 'hat';
    this.sel = null; // the item being tried on
    this.msg = ''; // a line for the detail bar (after buying, or when short)
    this.timer = null;
    this.dealDay = '';
    game.wallet.onChange(() => this.updateBalance());
  }

  get open() {
    return this.ui.panel === 'shop';
  }

  /** The panel opened. */
  show() {
    this.sel = null;
    this.msg = '';
    this.render();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 1000);
  }

  /** The panel closed: take off whatever was being tried on. */
  hide() {
    clearInterval(this.timer);
    this.timer = null;
    this.sel = null;
    this.g.setTryOn(null);
  }

  tick() {
    if (!this.open) return;
    const left = this.ui.$('shop-deal-left');
    if (left) left.textContent = `New deals in ${fmtLeft(msToNextDay())}`;
    const deals = dailyDeals();
    const day = deals.map((d) => d.item.id).join();
    if (day !== this.dealDay) this.render(); // midnight: new deals
  }

  updateBalance() {
    const b = this.g.wallet.beans;
    for (const id of ['shop-beans', 'nav-beans']) {
      const box = this.ui.$(id);
      if (!box) continue;
      box.textContent = '';
      box.append(beanIcon(), el('b', '', b.toLocaleString('en-US')));
    }
  }

  isEquipped(it) {
    const s = this.g.settings;
    return it.slot === 'hat' ? s.hat === it.id : s.look[it.slot] === it.id;
  }

  card(it, price, deal = false) {
    const w = this.g.wallet;
    const owned = w.owns(it.slot, it.id);
    const on = this.isEquipped(it);
    const b = el('button', `shop-card r-${it.rarity}` + (deal ? ' deal' : '') + (this.sel === it ? ' sel' : '') + (owned ? ' owned' : ''));
    b.type = 'button';
    b.style.setProperty('--rar', RARITY[it.rarity].color);
    b.style.setProperty('--rar-bg', RARITY[it.rarity].bg);
    b.setAttribute('aria-label', `${it.name}, ${RARITY[it.rarity].name}, ${owned ? (on ? 'wearing' : 'owned') : `${price} Beans`}`);
    b.setAttribute('aria-pressed', String(this.sel === it));
    const cv = el('canvas', 'sc-thumb');
    cv.width = cv.height = TH;
    this.thumbs.draw(cv, it.slot, it.id, this.g.settings.color);
    const name = el('span', 'sc-name', it.name);
    let foot;
    if (on) foot = el('span', 'sc-tag on', 'Wearing');
    else if (owned) foot = el('span', 'sc-tag', 'Owned');
    else {
      foot = el('span', 'sc-price');
      if (deal) foot.append(el('s', '', it.price.toLocaleString('en-US')));
      foot.append(beanAmount(price));
    }
    b.append(cv, name, foot);
    if (deal) b.append(el('span', 'sc-off', '-30%'));
    b.addEventListener('click', () => this.select(it));
    return b;
  }

  render() {
    const body = this.ui.$('shop-body');
    if (!body) return;
    this.updateBalance();
    const w = this.g.wallet;
    const scroll = body.parentElement ? body.parentElement.scrollTop : 0;
    body.textContent = '';

    // Today's deals
    const deals = dailyDeals();
    this.dealDay = deals.map((d) => d.item.id).join();
    const dh = el('div', 'shop-h');
    dh.append(el('h3', '', 'Daily deals'), el('span', 'shop-left', `New deals in ${fmtLeft(msToNextDay())}`));
    dh.lastChild.id = 'shop-deal-left';
    const dg = el('div', 'shop-grid deals');
    for (const d of deals) dg.appendChild(this.card(d.item, d.price, !w.owns(d.item.slot, d.item.id)));
    body.append(dh, dg);

    // Tabs
    const tabs = el('div', 'shop-tabs');
    tabs.setAttribute('role', 'tablist');
    for (const s of SLOTS) {
      const t = el('button', 'chip' + (s === this.tab ? ' on' : ''), SLOT_NAMES[s]);
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(s === this.tab));
      t.addEventListener('click', () => {
        this.tab = s;
        this.render();
      });
      tabs.appendChild(t);
    }
    body.appendChild(tabs);

    const grid = el('div', 'shop-grid');
    for (const it of ITEMS.filter((x) => x.slot === this.tab)) grid.appendChild(this.card(it, w.priceOf(it)));
    body.appendChild(grid);
    this.renderDetail();
    if (body.parentElement) body.parentElement.scrollTop = scroll;
  }

  renderDetail() {
    const box = this.ui.$('shop-detail');
    if (!box) return;
    box.textContent = '';
    const it = this.sel;
    const w = this.g.wallet;
    if (!it) {
      box.append(
        el('p', 'sd-hint', 'Tap anything to try it on.'),
        el(
          'p',
          'sd-earn',
          `Earn Beans in every show: ${EARN.show} for playing, ${EARN.round} for each round you get through, ${EARN.crown} for a crown, and ${EARN.daily} extra for your first show each day.`,
        ),
      );
      return;
    }
    const R = RARITY[it.rarity];
    const text = el('div', 'sd-text');
    const head = el('div', 'sd-head');
    const rar = el('span', 'sd-rar', R.name);
    rar.style.background = R.color;
    head.append(el('b', '', it.name), rar);
    text.append(head, el('p', '', this.msg || it.blurb));
    const owned = w.owns(it.slot, it.id);
    const price = w.priceOf(it);
    let btn;
    if (this.isEquipped(it)) {
      btn = el('button', 'btn sd-btn', 'Take off');
      btn.addEventListener('click', () => this.equip(it, false));
    } else if (owned) {
      btn = el('button', 'btn primary sd-btn', 'Wear it');
      btn.addEventListener('click', () => this.equip(it, true));
    } else if (w.beans >= price) {
      btn = el('button', 'btn primary sd-btn buy');
      btn.append('Buy ', beanAmount(price));
      btn.addEventListener('click', () => this.buy(it));
    } else {
      btn = el('button', 'btn sd-btn short');
      btn.append(`Need ${(price - w.beans).toLocaleString('en-US')} more`);
      btn.addEventListener('click', () => {
        this.msg = `Play shows to earn Beans: a crown alone is worth ${EARN.crown}.`;
        this.g.sound.nope();
        this.renderDetail();
      });
    }
    btn.type = 'button';
    box.append(text, btn);
  }

  /** Try it on. */
  select(it) {
    this.sel = this.sel === it ? null : it;
    this.msg = '';
    if (this.sel) {
      const s = this.g.settings;
      const t = { hat: s.hat, look: { ...s.look } };
      if (it.slot === 'hat') t.hat = it.id;
      else t.look[it.slot] = it.id;
      this.g.setTryOn(t, it.slot === 'back');
    } else this.g.setTryOn(null);
    this.render();
  }

  buy(it) {
    const r = this.g.wallet.buy(it.slot, it.id);
    if (r === 'poor') {
      this.g.sound.nope();
      return;
    }
    if (r !== 'ok') return;
    this.g.sound.buy();
    this.g.celebratePreview();
    this.msg = `It's yours! You're wearing it now.`;
    this.equip(it, true, true);
  }

  /** Put it on (or take it off) for real. */
  equip(it, on, quiet = false) {
    const s = this.g.settings;
    if (it.slot === 'hat') s.hat = on ? it.id : 'none';
    else s.look[it.slot] = on ? it.id : 'none';
    if (!quiet) this.msg = on ? 'Looking good.' : '';
    // Keep showing it off from the same side, then save (which redraws your peanut once).
    if (this.sel === it) this.g.setTryOn({ hat: s.hat, look: { ...s.look } }, it.slot === 'back', false);
    this.ui.onSettings(s);
    this.render();
  }
}
