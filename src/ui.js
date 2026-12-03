import { COLORS } from './names.js';
import { ITEMS, ALL_HATS, LOOK_SLOTS, RARITY, itemFor, nameOf } from './cosmetics.js';
import { Shop, beanAmount } from './shop.js';
import { TIERS, RP, rankOf, nextName, badgeSVG, fmtRP } from './ranked.js';
import { showCode } from './net.js';

/** A new element with an optional class and text (never HTML). */
function el(tag, cls = '', text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function dot(color) {
  const d = el('span', 'dot');
  d.style.background = color;
  return d;
}

function button(label, cls, onClick, title = '') {
  const b = el('button', 'fr-btn' + (cls ? ' ' + cls : ''), label);
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

/** All DOM overlays: menu, HUD, intro cards, results and pause. */
/** The same instruction for keyboard and mouse, controller and touch. */
const KEY_TEXT = {
  start: { kbm: 'press Enter to start now', pad: 'press Y to start now', touch: 'tap Start now' },
  switch: { kbm: 'click or Space to switch', pad: 'press A to switch', touch: 'tap to switch' },
};

export class UI {
  constructor(game) {
    this.g = game;
    this.$ = (id) => document.getElementById(id);
    this.top = { round: '', status: '', timer: '' };
    this.bigTimer = 0;
    this.feedItems = [];
    this.autoBtn = null;
    this.autoLabel = '';
    this.rpAnim = null;
    this.onMode = null;
    this.panel = null; // open main-lobby panel
    this.boardToken = 0;
    this.partyKey = '';
    this.friendsKey = '';
    this.confirmRemove = null;
    this.shop = new Shop(this, game);
    this.onSettings = () => {};
  }

  show(id) {
    this.$(id).classList.remove('hidden');
  }
  hide(id) {
    this.$(id).classList.add('hidden');
  }
  toggle(id, on) {
    this.$(id).classList.toggle('hidden', !on);
  }

  buildMenu(settings, { onChange, onPlay, onMode, onOnline, onCancelSearch }) {
    this.onMode = onMode;
    this.onSettings = (s) => {
      onChange(s);
      this.renderCustomize();
    };
    this.onOnline = onOnline;
    this.onCancelSearch = onCancelSearch;
    this.buildRankedHow();
    for (const b of document.querySelectorAll('.nav-btn')) {
      b.addEventListener('click', () => this.openPanel(this.panel === b.dataset.panel ? null : b.dataset.panel));
    }
    for (const b of document.querySelectorAll('.panel-close')) b.addEventListener('click', () => this.openPanel(null));
    const card = this.$('player-card');
    const toggleProfile = () => this.openPanel(this.panel === 'profile' ? null : 'profile');
    card.addEventListener('click', toggleProfile);
    card.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        toggleProfile();
      }
    });
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.panel) this.openPanel(null);
    });
    this.$('lb-refresh').addEventListener('click', () => this.loadBoard());
    this.$('menu-mute').addEventListener('click', () => this.g.toggleMute());
    this.measureNav();
    addEventListener('resize', () => this.measureNav());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.measureNav());
    // No mouse at all (phones, tablets): say up front what the game needs.
    try {
      if (!matchMedia('(any-pointer: fine)').matches) this.toggle('kbm-note', true);
    } catch {
      /* matchMedia unavailable: skip the note */
    }
    const name = this.$('name-input');
    name.value = settings.name;
    name.addEventListener('input', () => {
      settings.name = name.value.trim().slice(0, 12) || 'You';
      onChange(settings);
    });
    const sw = this.$('color-swatches');
    sw.innerHTML = '';
    for (const c of COLORS) {
      const b = document.createElement('button');
      b.className = 'swatch' + (c === settings.color ? ' on' : '');
      b.style.background = c;
      b.setAttribute('aria-label', `Color ${c}`);
      b.addEventListener('click', () => {
        settings.color = c;
        sw.querySelectorAll('.swatch').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        onChange(settings);
      });
      sw.appendChild(b);
    }
    this.renderCustomize();
    this.$('to-shop').addEventListener('click', () => this.openPanel('shop'));
    this.shop.updateBalance();
    this.renderSettings();
    this.$('play-btn').addEventListener('click', onPlay);
    this.$('friends-btn').addEventListener('click', () => this.openFriends());
    this.$('resume-btn').addEventListener('click', () => this.g.togglePause());
    this.$('quit-btn').addEventListener('click', () => {
      this.g.togglePause();
      this.g.enterMenu();
    });
    this.$('sound-btn').addEventListener('click', () => this.g.toggleMute());
    this.$('cam-btn').addEventListener('click', () => this.g.setCamDodge(this.g.settings.camDodge === false));
    this.$('mute-btn').addEventListener('click', () => this.g.toggleMute());
    this.$('pause-btn').addEventListener('click', () => this.g.togglePause());
    this.setMuted(settings.muted);
  }

  /** Customize: everything you own, ready to wear. */
  renderCustomize() {
    const s = this.g.settings;
    const w = this.g.wallet;
    const chip = (slot, id, box) => {
      const on = slot === 'hat' ? s.hat === id : s.look[slot] === id;
      const b = el('button', 'chip' + (on ? ' on' : ''), nameOf(slot, id));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      const it = itemFor(slot, id);
      if (it) {
        b.classList.add('rar');
        b.style.setProperty('--rar', RARITY[it.rarity].color);
        b.title = `${it.name} (${RARITY[it.rarity].name})`;
      }
      b.addEventListener('click', () => {
        if (slot === 'hat') s.hat = id;
        else s.look[slot] = id;
        this.onSettings(s);
      });
      box.appendChild(b);
    };
    const hats = this.$('hat-buttons');
    hats.textContent = '';
    for (const h of ALL_HATS) if (w.owns('hat', h)) chip('hat', h, hats);
    const rows = this.$('look-rows');
    rows.textContent = '';
    const label = { skin: 'Skin', face: 'Face', back: 'Back', trail: 'Trail' };
    for (const slot of LOOK_SLOTS) {
      rows.appendChild(el('div', 'field-label', label[slot]));
      const box = el('div', 'chips');
      chip(slot, 'none', box);
      const owned = ITEMS.filter((it) => it.slot === slot && w.owns(slot, it.id));
      for (const it of owned) chip(slot, it.id, box);
      if (!owned.length) box.appendChild(el('span', 'chip-note', 'None yet: the Shop has some.'));
      rows.appendChild(box);
    }
  }

  /** The Unranked / Ranked picker above the Play button. */
  renderModes(mode, rank) {
    const box = this.$('mode-cards');
    box.innerHTML = '';
    const card = (m, icon, title, lines) => {
      const b = document.createElement('button');
      b.className = 'mode-card' + (m === mode ? ' on' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(m === mode));
      b.dataset.mode = m;
      const ic = document.createElement('span');
      ic.className = 'mode-icon';
      ic.innerHTML = icon;
      const t = document.createElement('b');
      t.className = 'mode-title';
      t.textContent = title;
      b.append(ic, t, ...lines);
      b.addEventListener('click', () => this.onMode && this.onMode(m));
      box.appendChild(b);
    };
    const line = (text, cls = 'mode-line') => {
      const el = document.createElement('span');
      el.className = cls;
      el.textContent = text;
      return el;
    };
    card('unranked', UNRANKED_ICON, 'Unranked', [line('Just for fun'), line('No RP at stake', 'mode-line dim')]);
    card('ranked', badgeSVG(rank.ti, 36), 'Ranked', [line(rank.name), line(`Entry ${fmtRP(-rank.entry)} RP`, 'mode-line dim')]);
    this.$('play-btn').textContent = mode === 'ranked' ? 'Play Ranked' : 'Play Unranked';
    this.partyKey = '';
    this.renderPartyStrip();
  }

  /** Top-left player card: name, rank badge, RP progress and MMR. */
  renderPlayerCard(settings, rec) {
    const rank = rankOf(rec.rp);
    const el = this.$('player-card');
    el.innerHTML = '';
    const badge = document.createElement('div');
    badge.className = 'pc-badge';
    badge.innerHTML = badgeSVG(rank.ti, 62);
    const info = document.createElement('div');
    info.className = 'pc-info';
    const name = document.createElement('div');
    name.className = 'pc-name';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = settings.color;
    const nmText = document.createElement('span');
    nmText.className = 'nm';
    nmText.textContent = settings.name || 'You';
    name.append(dot, nmText);
    const rk = document.createElement('div');
    rk.className = 'pc-rank';
    rk.style.color = rank.tier.dark;
    rk.textContent = rank.name;
    const bar = document.createElement('div');
    bar.className = 'rk-bar';
    const fill = document.createElement('i');
    fill.style.width = `${Math.round(rank.progress * 100)}%`;
    fill.style.background = rank.tier.color;
    bar.appendChild(fill);
    const stats = document.createElement('div');
    stats.className = 'pc-stats';
    for (const [k, v] of [['RP', rank.rp], ['MMR', rec.mmr], ['Wins', rec.wins]]) {
      const s = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = v.toLocaleString('en-US');
      s.append(`${k} `, b);
      stats.appendChild(s);
    }
    info.append(name, rk, bar, stats);
    const more = document.createElement('span');
    more.className = 'pc-more';
    more.setAttribute('aria-hidden', 'true');
    more.textContent = '›';
    el.append(badge, info, more);
    this.cardData = { settings, rec };
    if (this.panel === 'profile') this.renderProfile();
  }

  /** The opened player card: current and peak rank, the ladder, and match stats. */
  renderProfile() {
    const body = this.$('profile-body');
    if (!body || !this.cardData) return;
    const { rec } = this.cardData;
    const now = rankOf(rec.rp);
    const peak = rankOf(Math.max(rec.peak || 0, rec.rp));
    body.textContent = '';
    const div = (cls, text) => {
      const d = document.createElement('div');
      if (cls) d.className = cls;
      if (text !== undefined) d.textContent = text;
      return d;
    };

    const tiles = div('pf-ranks');
    const tile = (label, rank, rp, note) => {
      const t = div('pf-rank');
      t.style.setProperty('--tier', rank.tier.color);
      t.style.setProperty('--tier-dark', rank.tier.dark);
      t.appendChild(div('pf-label', label));
      const b = div('pf-badge');
      b.innerHTML = badgeSVG(rank.ti, 76);
      t.appendChild(b);
      t.appendChild(div('pf-name', rank.name));
      t.appendChild(div('pf-rp', `${rp.toLocaleString('en-US')} RP`));
      if (note) t.appendChild(div('pf-note', note));
      return t;
    };
    let nowNote;
    if (now.next === null) nowNote = 'Top of the ladder';
    else nowNote = `${(now.next - now.rp).toLocaleString('en-US')} RP to ${nextName(now)}`;
    const current = tile('Current rank', now, now.rp, nowNote);
    if (now.next !== null) {
      const bar = div('rk-bar');
      const fill = document.createElement('i');
      fill.style.width = `${Math.round(now.progress * 100)}%`;
      fill.style.background = now.tier.color;
      bar.appendChild(fill);
      current.insertBefore(bar, current.lastChild);
    }
    const atPeak = peak.name === now.name;
    tiles.append(current, tile('Peak rank', peak, peak.rp, atPeak ? "You're at your peak!" : 'Your best so far'));
    body.appendChild(tiles);

    // The whole ladder, with where you are and your best.
    const ladder = div('pf-ladder');
    TIERS.forEach((t, i) => {
      const step = div('pf-step');
      if (i === now.ti) step.classList.add('now');
      if (i === peak.ti) step.classList.add('peak');
      if (i > peak.ti) step.classList.add('locked');
      const b = div('pf-step-badge');
      b.innerHTML = badgeSVG(i, 34);
      step.append(b, div('pf-step-name', t.name));
      if (i === peak.ti) step.appendChild(div('pf-peak-mark', '★'));
      step.title = i === now.ti ? `${t.name}: you're here` : i === peak.ti ? `${t.name}: your peak` : t.name;
      ladder.appendChild(step);
    });
    body.appendChild(ladder);

    const stats = div('pf-stats');
    const matches = rec.matches || 0;
    const wins = rec.wins || 0;
    for (const [k, v] of [
      ['MMR', (rec.mmr || 0).toLocaleString('en-US')],
      ['Ranked matches', matches.toLocaleString('en-US')],
      ['Wins', wins.toLocaleString('en-US')],
      ['Win rate', matches ? `${Math.round((wins / matches) * 100)}%` : '–'],
    ]) {
      const s = div('pf-stat');
      s.append(div('pf-stat-v', v), div('pf-stat-k', k));
      stats.appendChild(s);
    }
    body.appendChild(stats);
    body.appendChild(div('pf-foot', 'Rank and RP come from Ranked matches. Peak rank never goes down.'));

    // Personal bests from every mode, practice included.
    const recs = this.g.records;
    const head = document.createElement('h3');
    head.className = 'pf-head';
    head.textContent = 'Your records';
    body.appendChild(head);
    const totals = div('pf-stats');
    for (const [k, v] of [
      ['Shows played', recs.data.shows],
      ['Crowns', recs.data.crowns],
    ]) {
      const s = div('pf-stat');
      s.append(div('pf-stat-v', v.toLocaleString('en-US')), div('pf-stat-k', k));
      totals.appendChild(s);
    }
    body.appendChild(totals);
    const maps = div('pf-maps');
    for (const group of this.g.practiceGroups()) {
      for (const m of group.maps) {
        const row = div('pf-map' + (m.played ? '' : ' none'));
        row.append(div('pf-map-name', m.title), div('pf-map-best', m.best));
        maps.appendChild(row);
      }
    }
    body.appendChild(maps);
    body.appendChild(div('pf-foot', 'Records count in every mode, practice included, and are kept in this browser.'));
  }

  /** The practice panel: every map, grouped by round, with your best on each. */
  renderPractice() {
    const list = this.$('practice-list');
    if (!list) return;
    const g = this.g;
    const party = g.net.party && g.net.party.members.length > 1;
    const note = this.$('practice-note');
    note.textContent = party ? 'Practice is just for you: leave your party to practise.' : '';
    note.classList.toggle('hidden', !party);
    list.textContent = '';
    for (const group of g.practiceGroups()) {
      const sec = document.createElement('section');
      sec.className = 'pr-group';
      const h = document.createElement('h3');
      h.textContent = group.label;
      sec.appendChild(h);
      for (const m of group.maps) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pr-map';
        b.disabled = party;
        b.dataset.map = m.id;
        const name = document.createElement('b');
        name.textContent = m.title;
        if (m.only) {
          const tag = document.createElement('span');
          tag.className = 'pr-only ' + m.only;
          tag.textContent = m.only === 'ranked' ? 'Ranked only' : 'Unranked only';
          name.append(' ', tag);
        }
        const blurb = document.createElement('span');
        blurb.className = 'pr-blurb';
        blurb.textContent = m.blurb;
        const best = document.createElement('span');
        best.className = 'pr-best' + (m.played ? '' : ' none');
        best.textContent = m.best;
        const go = document.createElement('span');
        go.className = 'pr-go';
        go.setAttribute('aria-hidden', 'true');
        go.textContent = 'Play ›';
        b.append(name, blurb, best, go);
        b.addEventListener('click', () => g.startPractice(m.id));
        sec.appendChild(b);
      }
      list.appendChild(sec);
    }
  }

  /** Where the menu buttons end, so phone panels (and the version badge) sit just below them. */
  measureNav() {
    const nav = document.querySelector('.menu-nav');
    const menu = this.$('menu');
    if (!nav || !menu || menu.classList.contains('hidden')) return;
    const r = nav.getBoundingClientRect();
    if (r.height > 0) menu.style.setProperty('--nav-bottom', `${Math.round(r.bottom)}px`);
  }

  openPanel(name) {
    const was = this.panel;
    this.panel = name;
    this.measureNav();
    for (const id of ['profile', 'shop', 'practice', 'customize', 'friends', 'leaderboard', 'how', 'settings']) this.toggle(`panel-${id}`, id === name);
    if (was === 'shop' && name !== 'shop') this.shop.hide();
    if (name === 'shop' && was !== 'shop') this.shop.show();
    if (name === 'customize') this.renderCustomize();
    const card = this.$('player-card');
    card.classList.toggle('open', name === 'profile');
    card.setAttribute('aria-expanded', name === 'profile' ? 'true' : 'false');
    if (name === 'profile') this.renderProfile();
    if (name === 'practice') this.renderPractice();
    for (const b of document.querySelectorAll('.nav-btn')) b.classList.toggle('on', b.dataset.panel === name);
    this.$('menu').classList.toggle('panel-open', !!name);
    if (name === 'leaderboard') this.loadBoard();
    if (name === 'friends') {
      this.friendsKey = '';
      this.confirmRemove = null;
      this.renderFriends();
    }
  }

  /** "Play with friends": the party side of the Friends / Online panel (going online first on the website). */
  openFriends() {
    const net = this.g.net;
    if (net.mode === 'relay' && net.relayState === 'off') this.onOnline(true);
    if (this.panel !== 'friends') this.openPanel('friends');
    requestAnimationFrame(() => {
      const target = document.getElementById(net.party ? 'party-code-copy' : 'party-make');
      if (target && !matchMedia('(pointer: coarse)').matches) target.focus({ preventScroll: true });
      const sec = document.getElementById('party-section');
      if (sec) sec.scrollIntoView({ block: 'nearest' });
    });
  }

  /**
   * The part of the screen the menu leaves clear for your peanut (px): right of an open
   * panel and left of the Play box on wide screens, between the top buttons and the Play
   * box on phones. Alone with nothing open, it's centred.
   */
  menuFrame(party, wide) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rect = (e) => {
      if (!e || e.classList.contains('hidden')) return null;
      const r = e.getBoundingClientRect();
      return r.width && r.height ? r : null;
    };
    const nav = rect(document.querySelector('.menu-nav'));
    const play = rect(document.querySelector('.play-box'));
    const panel = this.panel ? rect(this.$('panel-' + this.panel)) : null;
    let left = 12;
    let right = W - 12;
    let top = nav ? nav.bottom + 8 : 0;
    let bottom = H;
    if (wide) {
      if (play && play.left > W * 0.45) right = play.left - 12;
      if (panel && panel.left < W * 0.3) left = panel.right + 12;
      else if (!party) left = Math.max(12, W - right);
    } else {
      const chip = rect(this.$('version-chip'));
      if (chip && chip.top < H * 0.5) top = Math.max(top, chip.bottom + 6);
      if (play && play.top > H * 0.3) bottom = play.top - 4;
    }
    if (right - left < 140) {
      left = 12;
      right = W - 12;
    }
    if (bottom - top < 120) {
      top = 0;
      bottom = H;
    }
    return { left, right, top, bottom };
  }

  /** The clear strip between the menu buttons and the Shop panel (px from the top), for the camera on phones. */
  shopWindow() {
    const nav = document.querySelector('.menu-nav');
    const panel = this.$('panel-shop');
    if (!nav || !panel) return null;
    const top = nav.getBoundingClientRect().bottom;
    const bottom = panel.getBoundingClientRect().top;
    return bottom - top > 60 ? [top, bottom] : null;
  }

  async loadBoard() {
    const list = this.$('lb-list');
    const note = this.$('lb-note');
    const token = ++this.boardToken;
    const store = this.g.ranked;
    note.textContent = 'Loading…';
    let rows;
    let shared = false;
    let failed = false;
    try {
      ({ rows, shared } = await store.fetchBoard());
    } catch (err) {
      console.warn('Leaderboard', err);
      rows = [store.myRow()];
      failed = true;
    }
    if (token !== this.boardToken) return;
    list.innerHTML = '';
    rows.forEach((r, i) => {
      const rank = rankOf(r.rp);
      const row = document.createElement('div');
      row.className = 'lb-row' + (r.me ? ' me' : '');
      const pos = document.createElement('span');
      pos.className = 'lb-pos';
      pos.textContent = String(i + 1);
      const player = document.createElement('span');
      player.className = 'lb-player';
      const badge = document.createElement('span');
      badge.innerHTML = badgeSVG(rank.ti, 28);
      const names = document.createElement('span');
      names.className = 'lb-names';
      const nm = document.createElement('b');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = r.color;
      const tx = document.createElement('span');
      tx.className = 'nm';
      tx.textContent = r.me ? `${r.name} (you)` : r.name;
      nm.append(dot, tx);
      const sm = document.createElement('small');
      sm.textContent = r.me && !r.matches ? 'No ranked matches yet' : `${rank.name} · ${r.wins} win${r.wins === 1 ? '' : 's'}`;
      names.append(nm, sm);
      player.append(badge, names);
      const net = this.g.net;
      if (!r.me && net.ready && net.db && r.id) {
        const added = net.mine.adds.includes(r.id);
        const b = button(added ? '✓' : '+', 'lb-add', () => {
          net.addFriend(r.id, r.name, r.color);
          b.textContent = '✓';
          b.disabled = true;
          b.title = 'Friend request sent';
        });
        b.title = added ? 'Already added' : `Add ${r.name} as a friend`;
        b.setAttribute('aria-label', b.title);
        b.disabled = added;
        player.appendChild(b);
      }
      const rp = document.createElement('span');
      rp.className = 'lb-num';
      rp.textContent = r.rp.toLocaleString('en-US');
      const mmr = document.createElement('span');
      mmr.className = 'lb-num dim';
      mmr.textContent = r.mmr.toLocaleString('en-US');
      row.append(pos, player, rp, mmr);
      list.appendChild(row);
    });
    const mine = store.rec.matches > 0 ? '' : ' Play a ranked match to get on the board.';
    if (failed) note.textContent = "Couldn't load other players right now. Try Refresh.";
    else if (!shared) note.textContent = "Open the game in Claude to see other players' ranks." + mine;
    else if (rows.length === 1) note.textContent = 'Nobody else has played ranked here yet. Share the game from the Share menu so friends can play, and their ranks show up here.' + mine;
    else note.textContent = `${rows.length} players, ranked by RP.` + mine;
  }

  /** "How ranked works", built from the same numbers the game uses. */
  buildRankedHow() {
    const box = this.$('ranked-how');
    box.innerHTML = '';
    const p = (text) => {
      const el = document.createElement('p');
      el.textContent = text;
      box.appendChild(el);
    };
    p('Every ranked match costs an entry fee, so your match RP starts negative. Each round then pays out RP for how well you did.');
    const table = document.createElement('div');
    table.className = 'rk-table';
    for (let i = 0; i < TIERS.length; i++) {
      const t = TIERS[i];
      const row = document.createElement('div');
      row.className = 'rk-trow';
      const b = document.createElement('span');
      b.innerHTML = badgeSVG(i, 22);
      const n = document.createElement('b');
      n.textContent = t.name;
      const at = document.createElement('span');
      at.textContent = `${t.start.toLocaleString('en-US')}+ RP`;
      const e = document.createElement('span');
      e.className = 'dim';
      e.textContent = `entry ${fmtRP(-t.entry)}`;
      row.append(b, n, at, e);
      table.appendChild(row);
    }
    box.appendChild(table);
    const ul = document.createElement('ul');
    for (const text of [
      `Round 1 race: qualify ${fmtRP(RP.qualify)}, plus ${fmtRP(RP.placeBonus[0])} / ${fmtRP(RP.placeBonus[1])} / ${fmtRP(RP.placeBonus[2])} for 1st / 2nd / 3rd, ${fmtRP(RP.placeBonus[3])} for top 5, ${fmtRP(RP.placeBonus[5])} for top 10. Miss the cut: ${fmtRP(RP.checkpoint)} per checkpoint.`,
      `Round 2 survival: survive ${fmtRP(RP.survive)}, or ${fmtRP(RP.outlast)} for each player you outlasted.`,
      `Final: grab the Golden Star ${fmtRP(RP.win)}, or ${fmtRP(RP.finalist)} for making it there.`,
    ]) {
      const li = document.createElement('li');
      li.textContent = text;
      ul.appendChild(li);
    }
    box.appendChild(ul);
    p('Bronze to Diamond each have four divisions (IV to I). You can drop a division but never a whole tier. Rivals get tougher as you climb, and Master is the top rank.');
  }

  /** Small rank badge in the HUD (lobby: your RP; in a match: the match RP so far). */
  rankPill(rank, text, title = '') {
    const el = this.$('rank-pill');
    if (!rank) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.title = title;
    el.innerHTML = badgeSVG(rank.ti, 22);
    const t = document.createElement('span');
    t.textContent = text;
    el.appendChild(t);
  }

  // ------------------------------------------------------------------ friends & party

  /** A short message that fades on its own. */
  toast(text, secs = 3.5) {
    const box = this.$('toasts');
    const t = el('div', 'toast', text);
    box.appendChild(t);
    const plain = [...box.children].filter((x) => !x.classList.contains('invite'));
    if (plain.length > 3) plain[0].remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 350);
    }, secs * 1000);
  }

  pauseNote(ranked, sync) {
    let t = '';
    if (sync) t += 'Party match: the game keeps going while this menu is open. ';
    if (ranked) t += "Ranked: leaving now keeps the RP you've earned so far (entry cost included) and counts as a loss for MMR. ";
    if (sync && sync.host) t += 'You are hosting: quitting ends the match for your whole party.';
    const el2 = this.$('pause-note');
    el2.textContent = t.trim();
    el2.classList.toggle('hidden', !t);
  }

  /** Badge, invites, the party strip and (if open) the Friends panel. */
  renderSocial() {
    const net = this.g.net;
    const web = net.mode === 'relay';
    if (web !== this.webLabels) {
      // On the website the Friends tab is about playing online.
      this.webLabels = web;
      this.$('friends-label').textContent = web ? 'Online' : 'Friends';
      this.$('friends-title').textContent = web ? 'Play online' : 'Friends';
      this.measureNav();
    }
    const reqs = net.ready ? net.requests() : [];
    const invites = net.ready ? net.pendingInvites() : [];
    const n = reqs.length + invites.length;
    const badge = this.$('friends-badge');
    badge.textContent = String(n);
    badge.classList.toggle('hidden', !n);
    this.renderInvites(invites);
    if (this.g.state !== 'menu') return;
    this.renderPartyStrip();
    if (this.panel === 'friends') this.renderFriends();
  }

  /** Party invites stay up (with Join / Not now) until answered or expired. */
  renderInvites(invites) {
    const box = this.$('toasts');
    const keep = new Set();
    const have = new Map([...box.children].filter((x) => x.dataset.key).map((x) => [x.dataset.key, x]));
    for (const inv of invites) {
      const key = `${inv.from}\n${inv.code}`;
      keep.add(key);
      if (have.has(key)) continue;
      const t = el('div', 'toast invite');
      t.dataset.key = key;
      const msg = el('div', 'toast-msg');
      msg.append(dot(inv.color), el('b', '', inv.name), ` invited you to ${inv.mode === 'ranked' ? 'a Ranked' : 'an Unranked'} party`);
      const row = el('div', 'toast-btns');
      row.append(
        button('Join', 'primary', () => {
          t.remove();
          this.g.net.acceptInvite(inv);
        }),
        button('Not now', '', () => {
          t.remove();
          this.g.net.declineInvite(inv);
        }),
      );
      t.append(msg, row);
      box.appendChild(t);
    }
    for (const [key, t] of have) if (!keep.has(key)) t.remove();
  }

  /** Who's in your party, above the Play button. Members wait for the leader. */
  renderPartyStrip() {
    const g = this.g;
    const net = g.net;
    const p = net.party;
    const members = p ? p.members : [];
    const mode = p && !p.isLeader ? p.mode : g.settings.mode;
    const search = net.search && p ? [net.search.phase, net.searchLeft()] : null;
    const joining = !!(p && !p.isLeader && !p.wasIn);
    const key = JSON.stringify([!!p, p && p.isLeader, p && p.code, joining, mode, search, members.map((m) => [m.peer, m.name, m.color, m.leader, m.status, m.me])]);
    if (key === this.partyKey) return;
    this.partyKey = key;
    const strip = this.$('party-strip');
    const play = this.$('play-btn');
    const fb = this.$('friends-btn');
    const label = mode === 'ranked' ? 'Ranked' : 'Unranked';
    strip.innerHTML = '';
    strip.classList.toggle('hidden', !p);
    // Your party's peanuts stand where the logo is: it steps aside for them.
    this.$('menu').classList.toggle('in-party', members.length > 1);
    this.toggle('mode-cards', !p || p.isLeader);
    // "Play with friends", or your party's code once you have one.
    fb.classList.toggle('hidden', !!search);
    fb.textContent = '';
    if (p && !p.quick && !joining) fb.append(el('span', 'fb-icon', '👥'), 'Party code ', el('b', 'fb-code', showCode(p.code)));
    else fb.append(el('span', 'fb-icon', '👥'), 'Play with friends');
    play.disabled = false;
    if (!p) {
      play.textContent = `Play ${label}`;
      return;
    }
    const head = el('div', 'ps-head');
    if (search) head.append(el('b', '', search[0] === 'lead' ? 'Finding players…' : 'Match found!'), el('span', 'ps-mode', label), button('Cancel', '', () => this.onCancelSearch()));
    else if (joining) head.append(el('b', '', `Joining party ${showCode(p.code)}…`), button('Cancel', '', () => net.leaveParty()));
    else head.append(el('b', '', `Party ${members.length}/4`), el('span', 'ps-mode', label), button('Leave', '', () => net.leaveParty()));
    const list = el('div', 'ps-members');
    for (const m of members) {
      const chip = el('span', 'ps-chip' + (m.me ? ' me' : ''));
      chip.append(dot(m.color), el('span', 'nm', m.me ? `${m.name} (you)` : m.name));
      if (m.leader) chip.append(el('span', 'crown', '👑'));
      if (!m.me && m.status === 'match') chip.append(el('small', '', 'in a match'));
      list.appendChild(chip);
    }
    strip.append(head, list);
    if (search) {
      strip.classList.add('searching');
      const lead = members.find((m) => m.leader);
      if (search[0] === 'lead') {
        const found = members.length - 1;
        play.textContent = 'Start now';
        strip.appendChild(
          el('p', 'ps-note', found ? `Found ${found} player${found === 1 ? '' : 's'}! Starting in ${search[1]}s…` : `Starting in ${search[1]}s. Nobody turns up? You play with bots.`),
        );
      } else {
        play.textContent = 'Starting soon…';
        play.disabled = true;
        strip.appendChild(el('p', 'ps-note', `${lead ? lead.name : 'The host'} starts the match in a moment.`));
      }
      return;
    }
    strip.classList.remove('searching');
    if (p.isLeader) {
      const ready = members.filter((m) => m.me || m.status === 'menu').length;
      play.textContent = `Play ${label}`;
      if (members.length < 2) strip.appendChild(el('p', 'ps-note', `Friends join with the code ${showCode(p.code)}: they press Play with friends and type it in.`));
      else if (ready < members.length) strip.appendChild(el('p', 'ps-note', 'Friends still in a match join your next one.'));
    } else if (joining) {
      play.textContent = 'Joining…';
      play.disabled = true;
      strip.appendChild(el('p', 'ps-note', 'Looking for your friend. Their game has to be open on the menu.'));
    } else {
      const lead = members.find((m) => m.leader);
      const who = lead ? lead.name : 'your leader';
      play.textContent = `Waiting for ${who}…`;
      play.disabled = true;
      strip.appendChild(el('p', 'ps-note', `${who} picks the mode and starts. You'll drop in together.`));
    }
  }

  /**
   * The party part of the Friends / Online panel, the same inside Claude and on the website:
   * make a party, join one with a friend's code, or show your code and who's in.
   */
  renderPartySection(ps, row) {
    const net = this.g.net;
    const p = net.party;
    const web = net.mode === 'relay';
    ps.id = 'party-section';
    if (!p) {
      ps.appendChild(el('p', 'fr-note', 'Make a party and tell your friends the code. They type it in here, and you play together. Up to 4 per party.'));
      const mk = button('Make a party', 'primary wide', async () => {
        mk.disabled = true;
        await net.createParty();
        this.friendsKey = '';
        this.renderSocial();
        requestAnimationFrame(() => {
          const c = document.getElementById('party-code-copy');
          if (c) c.focus({ preventScroll: true });
        });
      });
      mk.id = 'party-make';
      mk.disabled = !!net.search;
      ps.appendChild(mk);

      const form = el('form', 'code-join');
      form.setAttribute('autocomplete', 'off');
      const lab = el('label', 'code-join-label', 'Got a code from a friend?');
      lab.htmlFor = 'party-code-input';
      const line = el('div', 'code-join-row');
      const input = el('input', 'code-input');
      input.id = 'party-code-input';
      input.type = 'text';
      input.value = this.codeDraft || '';
      input.placeholder = 'K7P-Q2M';
      input.maxLength = 300; // room for a pasted party link
      input.spellcheck = false;
      input.setAttribute('autocapitalize', 'characters');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('enterkeyhint', 'go');
      const err = el('p', 'code-err', this.codeError || '');
      err.setAttribute('role', 'alert');
      input.addEventListener('input', () => {
        this.codeDraft = input.value;
        if (this.codeError) {
          this.codeError = '';
          err.textContent = '';
        }
      });
      const go = el('button', 'fr-btn primary', 'Join');
      go.type = 'submit';
      go.disabled = !!net.search;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const why = await net.joinCode(input.value);
        this.codeError = why
          ? {
              bad: "That isn't a party code. Codes are 6 letters and numbers, like K7P-Q2M.",
              same: "You're already in that party.",
              offline: web ? 'Go online first (the button at the top), then join.' : "Online play isn't connected right now.",
            }[why] || ''
          : '';
        if (!why) this.codeDraft = '';
        this.friendsKey = '';
        this.renderSocial();
      });
      line.append(input, go);
      form.append(lab, line, err);
      ps.appendChild(form);
      return;
    }
    const joining = !p.isLeader && !p.wasIn;
    if (joining) {
      ps.appendChild(el('p', 'fr-note', `Joining party ${showCode(p.code)}… Your friend's game has to be open on the menu.`));
      ps.appendChild(button('Cancel', 'wide', () => net.leaveParty()));
      return;
    }
    if (!p.quick) {
      const box = el('div', 'code-box');
      const big = el('div', 'code-big', showCode(p.code));
      big.setAttribute('aria-label', `Party code ${showCode(p.code).split('').join(' ')}`);
      const acts = el('div', 'code-acts');
      const copyText = async (text, what) => {
        let ok = false;
        try {
          await navigator.clipboard.writeText(text);
          ok = true;
        } catch {
          /* no clipboard here: the code is on screen to read out */
        }
        if (ok) {
          this.copied = what + ':' + p.code;
          this.toast(what === 'link' ? 'Party link copied' : 'Party code copied');
          this.friendsKey = '';
          this.renderSocial();
        } else this.toast(`Your party code is ${showCode(p.code)}`);
      };
      const copy = button(this.copied === 'code:' + p.code ? 'Copied!' : 'Copy code', 'primary', () => copyText(showCode(p.code), 'code'));
      copy.id = 'party-code-copy';
      acts.appendChild(copy);
      const link = web ? net.partyLink() : '';
      if (link) {
        acts.appendChild(button(this.copied === 'link:' + p.code ? 'Copied!' : 'Copy link', '', () => copyText(link, 'link')));
        if (navigator.share && matchMedia('(pointer: coarse)').matches) {
          acts.appendChild(
            button('Share', '', () => {
              navigator.share({ title: 'LMAObeans', text: `Join my LMAObeans party! Code ${showCode(p.code)}`, url: link }).catch(() => {});
            }),
          );
        }
      }
      box.append(el('div', 'code-label', 'Party code'), big, acts);
      ps.appendChild(box);
      ps.appendChild(
        el(
          'p',
          'fr-note',
          web
            ? 'Friends open the game, press Play with friends and type this code. Or send them the link.'
            : 'Friends open the game here, press Play with friends and type this code.',
        ),
      );
    }
    for (const m of p.members) {
      const sub = (m.leader ? 'Leader · ' : '') + (m.status === 'match' ? 'In a match' : 'In the menu');
      const kick = p.isLeader && !m.me ? button('Remove', 'ghost', () => net.kick(m.peer), `Remove ${m.name} from the party`) : null;
      ps.appendChild(row(m.color, m.me ? `${m.name} (you)` : m.name, sub, kick));
    }
    ps.appendChild(button('Leave party', 'wide', () => (net.search ? this.onCancelSearch() : net.leaveParty())));
  }

  /** Keep what's being typed in the code box (and the cursor) when the panel redraws. */
  keepCodeFocus() {
    const a = document.activeElement;
    if (!a || a.id !== 'party-code-input') return () => {};
    const [s0, s1] = [a.selectionStart, a.selectionEnd];
    return () => {
      const b = document.getElementById('party-code-input');
      if (!b) return;
      b.focus({ preventScroll: true });
      try {
        b.setSelectionRange(s0, s1);
      } catch {
        /* fine */
      }
    };
  }

  /** The Friends panel: party, requests, friends, people online. */
  renderFriends() {
    const net = this.g.net;
    if (net.mode === 'relay') {
      this.renderOnline();
      return;
    }
    const body = this.$('fr-body');
    const p = net.party;
    const data = net.ready
      ? {
          db: !!net.db,
          party: p ? [p.isLeader, p.code, p.wasIn, p.members.map((m) => [m.peer, m.uid, m.name, m.color, m.leader, m.status, m.me])] : null,
          code: [this.codeError, this.copied],
          reqs: net.requests(),
          friends: net.friends(),
          online: net.onlinePlayers().map((o) => [o.uid, o.name, o.color, o.rp, o.status]),
          sent: net.sent(),
          adds: net.mine.adds,
          confirm: this.confirmRemove,
        }
      : null;
    const key = JSON.stringify(data);
    if (key === this.friendsKey) return;
    this.friendsKey = key;
    const refocus = this.keepCodeFocus();
    body.innerHTML = '';
    if (!net.ready) {
      body.appendChild(
        el('p', 'fr-note', 'Online play works on the LMAObeans website and when the game is open in Claude. Open it there to play with other people.'),
      );
      return;
    }
    const section = (title, count) => {
      const s = el('section', 'fr-section');
      const h = el('h3', '', title);
      if (count !== undefined) h.appendChild(el('span', 'fr-count', String(count)));
      s.appendChild(h);
      body.appendChild(s);
      return s;
    };
    const row = (color, name, sub, ...btns) => {
      const r = el('div', 'fr-row');
      const who = el('div', 'fr-who');
      const top = el('b');
      top.append(dot(color), el('span', 'nm', name));
      who.appendChild(top);
      if (sub) who.appendChild(el('small', '', sub));
      const acts = el('div', 'fr-acts');
      acts.append(...btns.filter(Boolean));
      r.append(who, acts);
      return r;
    };
    const rankName = (rp) => rankOf(rp).name;

    // Party
    const ps = section('Party', p && (p.isLeader || p.wasIn) ? `${p.members.length}/4` : undefined);
    this.renderPartySection(ps, row);
    refocus();

    if (!net.db) {
      body.appendChild(el('p', 'fr-note', "Friend lists can't be saved right now, so adding friends is off. Parties still work."));
      return;
    }
    const full = p && p.members.length >= 4;
    const inParty = new Set(p ? p.members.map((m) => m.uid) : []);
    const canInvite = !p || p.isLeader;

    // Requests
    const reqs = net.requests();
    if (reqs.length) {
      const rs = section('Friend requests', reqs.length);
      for (const x of reqs) {
        rs.appendChild(
          row(
            x.color,
            x.name,
            `${rankName(x.rp)} · wants to be friends`,
            button('Accept', 'primary', () => net.addFriend(x.uid, x.name, x.color)),
            button('Ignore', 'ghost', () => net.ignore(x.uid)),
          ),
        );
      }
    }

    // Friends
    const friends = net.friends();
    const fs = section('Friends', friends.length);
    if (!friends.length) fs.appendChild(el('p', 'fr-note', 'No friends yet. Add players from Online now or the Leaderboard. Once they add you back, you can party up.'));
    for (const f of friends) {
      const status = f.online ? (f.status === 'match' ? 'In a match' : 'Online') : 'Offline';
      let invite = null;
      if (f.online && !inParty.has(f.uid)) {
        invite = button('Invite', 'primary', () => net.invite(f.uid), canInvite ? `Invite ${f.name} to your party` : 'Only the party leader can invite');
        invite.disabled = !canInvite || full;
      }
      const confirm = this.confirmRemove === f.uid;
      const rm = button(confirm ? 'Remove?' : '✕', confirm ? 'danger' : 'ghost', () => {
        if (this.confirmRemove === f.uid) {
          this.confirmRemove = null;
          net.removeFriend(f.uid);
        } else {
          this.confirmRemove = f.uid;
          this.friendsKey = '';
          this.renderFriends();
        }
      }, `Remove ${f.name} from friends`);
      rm.setAttribute('aria-label', `Remove ${f.name} from friends`);
      const r = row(f.color, f.name, `${rankName(f.rp)} · ${inParty.has(f.uid) ? 'In your party' : status}`, invite, rm);
      r.classList.toggle('online', f.online);
      fs.appendChild(r);
    }

    // People online who aren't friends yet
    const known = new Set([...friends.map((f) => f.uid), ...reqs.map((x) => x.uid)]);
    const online = net.onlinePlayers().filter((o) => !known.has(o.uid));
    const os = section('Online now', online.length);
    if (!online.length) os.appendChild(el('p', 'fr-note', 'Nobody else has the game open right now. Share it from the Share menu and play together.'));
    for (const o of online) {
      const asked = net.mine.adds.includes(o.uid);
      const add = button(asked ? 'Requested' : 'Add friend', asked ? 'ghost' : '', () => net.addFriend(o.uid, o.name, o.color));
      add.disabled = asked;
      os.appendChild(row(o.color, o.name, `${rankName(o.rp)} · ${o.status === 'match' ? 'In a match' : 'In the menu'}`, add));
    }

    // Sent requests still waiting
    const sent = net.sent().filter((x) => !online.some((o) => o.uid === x.uid));
    if (sent.length) {
      const ss = section('Requests sent', sent.length);
      for (const x of sent) ss.appendChild(row(x.color, x.name, 'Waiting for them to add you back', button('Cancel', 'ghost', () => net.removeFriend(x.uid))));
    }
  }

  /** Website: the Online panel. Quick Play, party links and who's around, through the public relay. */
  renderOnline() {
    const net = this.g.net;
    const body = this.$('fr-body');
    const p = net.party;
    const st = net.relayState;
    const online = st === 'online' && net.ready ? net.onlinePlayers() : [];
    const srv = net.relay ? net.relay.servers() : null;
    const data = {
      st,
      srv,
      party: p ? [p.isLeader, p.code, p.wasIn, p.members.map((m) => [m.peer, m.name, m.color, m.leader, m.status, m.me])] : null,
      online: online.map((o) => [o.uid, o.name, o.color, o.rp, o.status, o.partySize]),
      search: !!net.search,
      code: [this.codeError, this.copied],
    };
    const key = JSON.stringify(data);
    if (key === this.friendsKey) return;
    this.friendsKey = key;
    const refocus = this.keepCodeFocus();
    body.innerHTML = '';
    const section = (title, count) => {
      const sec = el('section', 'fr-section');
      const h = el('h3', '', title);
      if (count !== undefined) h.appendChild(el('span', 'fr-count', String(count)));
      sec.appendChild(h);
      body.appendChild(sec);
      return sec;
    };
    const row = (color, name, sub, ...btns) => {
      const r = el('div', 'fr-row');
      const who = el('div', 'fr-who');
      const top = el('b');
      top.append(dot(color), el('span', 'nm', name));
      who.appendChild(top);
      if (sub) who.appendChild(el('small', '', sub));
      const acts = el('div', 'fr-acts');
      acts.append(...btns.filter(Boolean));
      r.append(who, acts);
      return r;
    };

    // Connection
    const cs = el('div', 'on-status on-' + st);
    const light = el('span', 'on-light');
    const msg = {
      connecting: 'Connecting to the online servers…',
      online: online.length ? `You're online. ${online.length} other player${online.length === 1 ? ' has' : 's have'} the game open.` : "You're online. Nobody else has the game open right now.",
      offline: "Can't reach the online servers. Some school, work and public networks block them. You can still play with bots.",
      off: "You're offline: Play starts a game with bots.",
    }[st] || '';
    const txt = el('span', '', msg);
    if (st === 'online' && srv && srv.up < srv.of)
      txt.appendChild(el('small', 'on-srv', `Connected to ${srv.up} of ${srv.of} game servers. Friends who can reach the same one will see you.`));
    cs.append(light, txt);
    body.appendChild(cs);
    const acts = el('div', 'on-acts');
    if (st === 'off' || st === 'offline') acts.appendChild(button(st === 'off' ? 'Go online' : 'Try again', 'primary', () => this.onOnline(true)));
    else acts.appendChild(button('Go offline', 'ghost', () => this.onOnline(false)));
    body.appendChild(acts);
    if (st !== 'online') {
      body.appendChild(el('p', 'fr-note', 'Online play on this website goes through a free public server, so other players can see your name, color and outfit. Use a nickname, not your real name.'));
      return;
    }

    // Party (playing with friends)
    const ps = section('Play with friends', p && (p.isLeader || p.wasIn) ? `${p.members.length}/4` : undefined);
    this.renderPartySection(ps, row);
    refocus();

    // Quick Play
    const qs = section('Quick Play');
    qs.appendChild(
      el('p', 'fr-note', 'No party? Press Play and the game looks for other players for a few seconds. Up to 4 of you play together, with bots filling the rest of the show.'),
    );

    // Who's around
    const inParty = new Set(p ? p.members.map((m) => m.uid) : []);
    const others = online.filter((o) => !inParty.has(o.uid));
    const os = section('Online now', others.length);
    if (!others.length) os.appendChild(el('p', 'fr-note', 'Nobody else is around right now. Make a party and send a friend the code!'));
    const canInvite = (!p || p.isLeader) && !net.search && !(p && p.members.length >= 4);
    for (const o of others.slice(0, 40)) {
      const sub = `${rankOf(o.rp).name} · ${o.status === 'match' ? 'In a match' : o.search ? 'Looking for a match' : o.partySize > 1 ? `In a party of ${o.partySize}` : 'In the menu'}`;
      const inv = button('Invite', '', () => net.invite(o.uid), `Invite ${o.name} to your party`);
      inv.disabled = !canInvite || o.status === 'match';
      os.appendChild(row(o.color, o.name, sub, inv));
    }
    body.appendChild(el('p', 'fr-note', 'Online play on this website goes through a free public server, so other players can see your name, color and outfit. Use a nickname, not your real name.'));
  }

  setMuted(m) {
    this.$('sound-btn').textContent = `Sound: ${m ? 'Off' : 'On'}`;
    this.$('mute-btn').textContent = m ? '🔇' : '🔊';
    this.$('menu-mute').textContent = m ? '🔇' : '🔊';
    this.renderSettings();
  }

  /** The Settings panel's On/Off rows, and the camera button in the pause menu. */
  renderSettings() {
    const g = this.g;
    const s = g.settings;
    const row = (id, options, current, pick) => {
      const box = this.$(id);
      if (!box) return;
      box.innerHTML = '';
      for (const [value, label] of options) {
        const b = el('button', 'chip' + (value === current ? ' on' : ''), label);
        b.type = 'button';
        b.setAttribute('aria-pressed', value === current ? 'true' : 'false');
        b.addEventListener('click', () => value !== current && pick(value));
        box.appendChild(b);
      }
    };
    const dodge = s.camDodge !== false;
    row('cam-sign-buttons', [[true, 'On'], [false, 'Off']], dodge, (v) => g.setCamDodge(v));
    row('gfx-buttons', [['high', 'High'], ['low', 'Low']], g.lowGfx ? 'low' : 'high', (v) => g.setGraphics(v));
    row('sound-buttons', [[true, 'On'], [false, 'Off']], !s.muted, () => g.toggleMute());
    const cam = this.$('cam-btn');
    if (cam) cam.textContent = `Look past signs: ${dodge ? 'On' : 'Off'}`;
  }

  setHud(on) {
    this.toggle('hud', on);
  }

  setTop(round, status, timer) {
    if (round !== this.top.round) this.$('round-label').textContent = this.top.round = round;
    if (status !== this.top.status) this.$('status').textContent = this.top.status = status;
    if (timer !== this.top.timer) this.$('timer').textContent = this.top.timer = timer;
  }

  big(text, { cls = '', dur = 1.6, sub = '' } = {}) {
    const el = this.$('big');
    el.className = '';
    void el.offsetWidth; // restart the animation
    el.textContent = text;
    el.className = `show ${cls}`;
    this.$('sub').textContent = sub;
    this.bigTimer = dur;
  }

  feed(text, color, cls = '') {
    const el = document.createElement('div');
    el.className = `feed-item ${cls}`;
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = color;
    el.appendChild(dot);
    el.appendChild(document.createTextNode(text));
    const box = this.$('feed');
    box.prepend(el);
    this.feedItems.push({ el, t: 4.5 });
    while (box.children.length > 6) box.lastChild.remove();
  }

  /**
   * `text`, then (if `keys` names one) how to do that with whichever controls you're
   * using: all three versions are there, and the stylesheet shows the right one.
   */
  lobbyMsg(text, keys = null) {
    const el = this.$('lobby-msg');
    el.classList.toggle('hidden', !text);
    if (!text) return;
    el.textContent = text;
    if (keys) el.append(' · ', this.keyText(keys));
  }

  keyText(kind) {
    const words = KEY_TEXT[kind];
    const frag = document.createDocumentFragment();
    for (const mode of ['kbm', 'pad', 'touch']) {
      const s = document.createElement('span');
      s.className = `k-${mode}`;
      s.textContent = words[mode];
      frag.append(s);
    }
    return frag;
  }

  /** Which controls you're using: 'kbm', 'pad' or 'touch'. Hints and the touch buttons follow it. */
  setInputMode(mode) {
    document.body.dataset.input = mode;
  }

  /** The touch "Start now" button, shown while you can start the lobby early. */
  touchStart(on) {
    this.$('touch').classList.toggle('lobby', !!on);
  }

  /** A controller's A button on the results screen presses its main button. */
  pressPrimary() {
    const b = this.$('res-buttons').querySelector('.btn.primary') || this.$('res-buttons').querySelector('.btn');
    if (b) b.click();
  }

  hint(on) {
    this.$('hint').classList.toggle('fade', !on);
  }

  spectate(name, note = '') {
    const el = this.$('spectate');
    if (!name) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = '';
    if (note) {
      const n = document.createElement('span');
      n.className = 'spec-note';
      n.textContent = note;
      el.append(n, ' ');
    }
    const b = document.createElement('b');
    b.textContent = name;
    el.append('Spectating ', b, ' · ', this.keyText('switch'));
  }

  showIntro({ round, total, name, desc, goal, spectating, practice = false }) {
    this.$('intro-round').textContent = practice ? 'Practice' : round === total ? `Final round` : `Round ${round} of ${total}`;
    this.$('intro-name').textContent = name;
    this.$('intro-desc').textContent = desc;
    this.$('intro-goal').textContent = spectating ? `${goal} · You're spectating` : goal;
    const el = this.$('intro');
    el.classList.remove('hidden');
    el.classList.remove('animate');
    void el.offsetWidth;
    el.classList.add('animate');
  }

  hideIntro() {
    this.hide('intro');
  }

  results({ title, cls = '', sub = '', list = [], buttons = [], ranked = null, beans = null }) {
    this.hide('pause');
    const t = this.$('res-title');
    t.textContent = title;
    t.className = cls;
    this.$('res-sub').textContent = sub;
    const l = this.$('res-list');
    l.innerHTML = '';
    for (const p of list) {
      const chip = document.createElement('span');
      chip.className = 'name-chip' + (p.isPlayer ? ' me' : '');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = p.color;
      chip.append(dot, p.name);
      l.appendChild(chip);
    }
    this.rankedSummary(ranked);
    this.beansSummary(beans);
    const bb = this.$('res-buttons');
    bb.innerHTML = '';
    this.autoBtn = null;
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'btn' + (b.primary ? ' primary' : '');
      el.textContent = b.label;
      el.addEventListener('click', b.action);
      bb.appendChild(el);
      if (b.auto) {
        this.autoBtn = el;
        this.autoLabel = b.label;
      }
    }
    this.show('results');
  }

  /** What this show paid, in Beans. */
  beansSummary(b) {
    const box = this.$('res-beans');
    box.textContent = '';
    box.classList.toggle('hidden', !b);
    if (!b) return;
    const head = el('div', 'rb-head');
    const amt = beanAmount(b.total, 'bean-amt big');
    amt.lastChild.textContent = `+${amt.lastChild.textContent}`;
    head.append(el('span', '', 'Beans earned'), amt);
    box.appendChild(head);
    for (const [label, n] of b.lines) {
      const r = el('div', 'rb-row');
      r.append(el('span', '', label), el('b', '', `+${n}`));
      box.appendChild(r);
    }
    const bal = el('div', 'rb-row total');
    bal.append(el('span', '', 'Your Beans'), beanAmount(b.balance));
    box.appendChild(bal);
    setTimeout(() => this.g.sound.coins(), 700);
  }

  /** The ranked part of the results panel: this round's RP, or the whole match once it's over. */
  rankedSummary(r) {
    const box = this.$('res-ranked');
    box.innerHTML = '';
    this.rpAnim = null;
    box.classList.toggle('hidden', !r);
    if (!r) return;
    const row = (label, rp, cls = '') => {
      const el = document.createElement('div');
      el.className = 'rk-row ' + cls;
      const a = document.createElement('span');
      a.textContent = label;
      const b = document.createElement('b');
      b.className = rp < 0 ? 'neg' : 'pos';
      b.textContent = `${fmtRP(rp)} RP`;
      el.append(a, b);
      return el;
    };
    const label = (l) => `${l.stage} · ${l.what}`;
    if (r.kind === 'round') {
      for (const l of r.lines) box.appendChild(row(label(l), l.rp));
      box.appendChild(row('Match RP so far', r.total, 'total'));
      return;
    }
    // Match over: rank card with the RP counting up (or down) to the new total.
    const head = document.createElement('div');
    head.className = 'rk-head';
    const badge = document.createElement('div');
    badge.className = 'rk-badge';
    const info = document.createElement('div');
    info.className = 'rk-info';
    const name = document.createElement('div');
    name.className = 'rk-name';
    const num = document.createElement('div');
    num.className = 'rk-num';
    const bar = document.createElement('div');
    bar.className = 'rk-bar';
    const fill = document.createElement('i');
    bar.appendChild(fill);
    const next = document.createElement('div');
    next.className = 'rk-next';
    info.append(name, num, bar, next);
    head.append(badge, info);
    box.appendChild(head);
    if (r.promoted || r.demoted) {
      const flag = document.createElement('div');
      flag.className = 'rk-flag ' + (r.promoted ? 'up' : 'down');
      flag.textContent = r.promoted ? `Promoted to ${rankOf(r.to).name}!` : `Dropped to ${rankOf(r.to).name}`;
      box.appendChild(flag);
    }
    const lines = document.createElement('div');
    lines.className = 'rk-lines';
    for (const l of r.lines) lines.appendChild(row(label(l), l.rp));
    lines.appendChild(row('Match total', r.total, 'total'));
    box.appendChild(lines);
    const mm = document.createElement('div');
    mm.className = 'rk-mmr';
    const mb = document.createElement('b');
    mb.className = r.mmrDelta < 0 ? 'neg' : 'pos';
    mb.textContent = fmtRP(r.mmrDelta);
    mm.append(`MMR ${r.mmrTo.toLocaleString('en-US')} `, mb);
    box.appendChild(mm);
    const note = document.createElement('div');
    note.className = 'rk-note';
    note.textContent =
      (r.protected ? (rankOf(r.from).tierFloor === 0 ? "RP can't drop below 0. " : 'Tier protection kept you in your tier. ') : '') +
      (r.where === 'account' ? 'Rank saved to your Claude account.' : 'Rank saved in this browser.');
    box.appendChild(note);
    this.rpAnim = { from: r.from, to: r.to, t: 0, dur: 1.6, delay: 0.5, ti: -1, els: { badge, name, num, fill, next } };
    this.drawRank(r.from);
  }

  drawRank(rp) {
    const a = this.rpAnim;
    const rank = rankOf(rp);
    const { badge, name, num, fill, next } = a.els;
    if (rank.ti !== a.ti) {
      a.ti = rank.ti;
      badge.innerHTML = badgeSVG(rank.ti, 64);
      fill.style.background = rank.tier.color;
    }
    name.textContent = rank.name;
    name.style.color = rank.tier.dark;
    num.textContent = `${rank.rp.toLocaleString('en-US')} RP`;
    fill.style.width = `${(rank.progress * 100).toFixed(1)}%`;
    const nn = nextName(rank);
    next.textContent = nn ? `${(rank.next - rank.rp).toLocaleString('en-US')} RP to ${nn}` : 'Top rank reached';
  }

  setAuto(secs) {
    if (this.autoBtn) this.autoBtn.textContent = `${this.autoLabel} (${secs})`;
  }

  update(dt) {
    const a = this.rpAnim;
    if (a && a.t < a.dur) {
      if (a.delay > 0) a.delay -= dt;
      else {
        a.t = Math.min(a.dur, a.t + dt);
        const k = a.t / a.dur;
        const e = 1 - Math.pow(1 - k, 3);
        this.drawRank(Math.round(a.from + (a.to - a.from) * e));
      }
    }
    if (this.bigTimer > 0) {
      this.bigTimer -= dt;
      if (this.bigTimer <= 0) {
        this.$('big').className = 'hide';
        this.$('sub').textContent = '';
      }
    }
    for (let i = this.feedItems.length - 1; i >= 0; i--) {
      const f = this.feedItems[i];
      f.t -= dt;
      if (f.t < 0.6) f.el.classList.add('out');
      if (f.t <= 0) {
        f.el.remove();
        this.feedItems.splice(i, 1);
      }
    }
  }

  clearFeed() {
    this.$('feed').innerHTML = '';
    this.feedItems = [];
    this.$('big').className = 'hide';
    this.$('sub').textContent = '';
    this.bigTimer = 0;
  }
}

const UNRANKED_ICON =
  '<svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">' +
  '<circle cx="20" cy="20" r="17" fill="#ff8ac2" stroke="#c93c7d" stroke-width="2.5"/>' +
  '<circle cx="14" cy="16" r="2.6" fill="#2a1f4d"/><circle cx="26" cy="16" r="2.6" fill="#2a1f4d"/>' +
  '<path d="M12 23 Q20 31 28 23" fill="none" stroke="#2a1f4d" stroke-width="2.8" stroke-linecap="round"/>' +
  '</svg>';
