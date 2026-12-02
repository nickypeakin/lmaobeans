import { COLORS, HATS } from './names.js';
import { TIERS, RP, rankOf, nextName, badgeSVG, fmtRP } from './ranked.js';

const HAT_LABELS = {
  none: 'None',
  party: 'Party',
  propeller: 'Propeller',
  tophat: 'Top hat',
  leaf: 'Sprout',
  horns: 'Horns',
  bow: 'Bow',
  antenna: 'Antenna',
};

/** All DOM overlays: menu, HUD, intro cards, results and pause. */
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

  buildMenu(settings, { onChange, onPlay, onMode }) {
    this.onMode = onMode;
    this.buildRankedHow();
    for (const b of document.querySelectorAll('.nav-btn')) {
      b.addEventListener('click', () => this.openPanel(this.panel === b.dataset.panel ? null : b.dataset.panel));
    }
    for (const b of document.querySelectorAll('.panel-close')) b.addEventListener('click', () => this.openPanel(null));
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.panel) this.openPanel(null);
    });
    this.$('lb-refresh').addEventListener('click', () => this.loadBoard());
    this.$('menu-mute').addEventListener('click', () => this.g.toggleMute());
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
    const hats = this.$('hat-buttons');
    hats.innerHTML = '';
    for (const h of HATS) {
      const b = document.createElement('button');
      b.className = 'chip' + (h === settings.hat ? ' on' : '');
      b.textContent = HAT_LABELS[h] || h;
      b.addEventListener('click', () => {
        settings.hat = h;
        hats.querySelectorAll('.chip').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        onChange(settings);
      });
      hats.appendChild(b);
    }
    this.$('play-btn').addEventListener('click', onPlay);
    this.$('resume-btn').addEventListener('click', () => this.g.togglePause());
    this.$('quit-btn').addEventListener('click', () => {
      this.g.togglePause();
      this.g.enterMenu();
    });
    this.$('sound-btn').addEventListener('click', () => this.g.toggleMute());
    this.$('mute-btn').addEventListener('click', () => this.g.toggleMute());
    this.$('pause-btn').addEventListener('click', () => this.g.togglePause());
    this.setMuted(settings.muted);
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
    el.append(badge, info);
  }

  openPanel(name) {
    this.panel = name;
    for (const id of ['customize', 'leaderboard', 'how']) this.toggle(`panel-${id}`, id === name);
    for (const b of document.querySelectorAll('.nav-btn')) b.classList.toggle('on', b.dataset.panel === name);
    this.$('menu').classList.toggle('panel-open', !!name);
    if (name === 'leaderboard') this.loadBoard();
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

  setMuted(m) {
    this.$('sound-btn').textContent = `Sound: ${m ? 'Off' : 'On'}`;
    this.$('mute-btn').textContent = m ? '🔇' : '🔊';
    this.$('menu-mute').textContent = m ? '🔇' : '🔊';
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

  lobbyMsg(text) {
    const el = this.$('lobby-msg');
    el.classList.toggle('hidden', !text);
    if (text) el.textContent = text;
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
    el.append('Spectating ', b, ' · click or Space to switch');
  }

  showIntro({ round, total, name, desc, goal, spectating }) {
    this.$('intro-round').textContent = round === total ? `Final round` : `Round ${round} of ${total}`;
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

  results({ title, cls = '', sub = '', list = [], buttons = [], ranked = null }) {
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
