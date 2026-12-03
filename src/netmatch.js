import { wrapAngle, lerp } from './utils.js';
import { encodeLook } from './cosmetics.js';

/**
 * Keeps a party match in step. The party leader's game is the host: it runs the
 * bots, the rules and anything random, and shares it all through its party-room
 * presence. Everyone else runs their own peanut locally (so controls feel
 * instant), shares its state the same way, and shows everybody else as
 * "puppets" that smoothly follow what arrives.
 */

const STATES = ['normal', 'dive', 'slide', 'stun'];
const SEND_EVERY = 1 / 12; // seconds between state updates
const DELAY = 110; // ms: puppets are shown slightly in the past so they move smoothly
const r = Math.round;

// Bellyflops travel as a dive (flop) or slide (splat) plus a flag, so the low bits stay the same.
const FLOP = 64;
const WIRE = { flop: 1, splat: 2 };

/** A character as 8 small integers. */
export function packChar(c) {
  const st = c.state in WIRE ? WIRE[c.state] | FLOP : Math.max(0, STATES.indexOf(c.state));
  const code = st | (c.grounded ? 4 : 0) | (c.finished ? 8 : 0) | (c.eliminated ? 16 : 0) | (c.active ? 32 : 0);
  return [r(c.pos.x * 20), r(c.pos.y * 20), r(c.pos.z * 20), r(wrapAngle(c.facing) * 50), r(c.vel.x * 5), r(c.vel.y * 5), r(c.vel.z * 5), code];
}

function unpack(a, t) {
  if (!Array.isArray(a) || a.length < 8) return null;
  const n = a.map((x) => Number(x) || 0);
  return { t, x: n[0] / 20, y: n[1] / 20, z: n[2] / 20, f: n[3] / 50, vx: n[4] / 5, vy: n[5] / 5, vz: n[6] / 5, code: n[7] | 0 };
}

/** Feed a puppet a new sample (ignores repeats). */
export function pushSample(c, arr, now) {
  const key = arr && arr.join(',');
  if (!key || key === c.netKey) return;
  c.netKey = key;
  const s = unpack(arr, now);
  if (!s) return;
  const buf = (c.netBuf = c.netBuf || []);
  buf.push(s);
  if (buf.length > 12) buf.shift();
}

/** Place a puppet where it was DELAY ms ago, interpolating between samples. */
export function applyPuppet(c, now) {
  const buf = c.netBuf;
  if (!buf || !buf.length) return;
  const rt = now - DELAY;
  let a = buf[0];
  let b = buf[0];
  for (let i = buf.length - 1; i >= 0; i--) {
    if (buf[i].t <= rt) {
      a = buf[i];
      b = buf[i + 1] || buf[i];
      break;
    }
  }
  let k = b.t > a.t ? Math.min(1, Math.max(0, (rt - a.t) / (b.t - a.t))) : 0;
  const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 5; // a respawn: jump, don't slide
  if (far) k = 1;
  let x = lerp(a.x, b.x, k);
  let y = lerp(a.y, b.y, k);
  let z = lerp(a.z, b.z, k);
  if (a === b && rt > b.t) {
    // Nothing newer yet: carry on along the last velocity for a moment.
    const ex = Math.min(0.25, (rt - b.t) / 1000);
    x += b.vx * ex;
    y += b.vy * ex;
    z += b.vz * ex;
  }
  c.pos.set(x, y, z);
  c.vel.set(lerp(a.vx, b.vx, k), lerp(a.vy, b.vy, k), lerp(a.vz, b.vz, k));
  c.facing = a.f + wrapAngle(b.f - a.f) * k;
  const code = b.code;
  const st = code & FLOP ? ((code & 3) === 1 ? 'flop' : 'splat') : STATES[code & 3] || 'normal';
  if (st !== c.state) {
    c.setState(st);
    if (st === 'splat' && c.game) c.game.onSplat(c);
  }
  c.grounded = !!(code & 4);
  if (!(code & 32) && c.active && c.eliminated) {
    c.active = false;
    c.root.visible = false;
  }
}

/** Tile states as a hex bitset (1 = no longer solid). */
export function packTiles(tiles) {
  let out = '';
  for (let i = 0; i < tiles.length; i += 4) {
    let v = 0;
    for (let b = 0; b < 4; b++) if (tiles[i + b] && tiles[i + b].state !== 'solid') v |= 1 << b;
    out += v.toString(16);
  }
  return out;
}

export function unpackTiles(str, tiles, crack) {
  if (typeof str !== 'string') return;
  for (let i = 0; i < str.length; i++) {
    const v = parseInt(str[i], 16) || 0;
    for (let b = 0; b < 4; b++) {
      const t = tiles[i * 4 + b];
      if (t && v & (1 << b) && t.state === 'solid') crack(t, 0.25);
    }
  }
}

export class MatchSync {
  /**
   * @param game the Game
   * @param role 'host' | 'client'
   * @param info { id, seed, mode, lvl, roster }
   */
  constructor(game, role, info) {
    this.g = game;
    this.role = role;
    this.id = info.id;
    this.seed = info.seed;
    this.mode = info.mode;
    this.lvl = info.lvl;
    this.roster = info.roster; // [{peer, uid, name, color, hat, look}]
    this.sendT = 0;
    this.fin = []; // participant indexes in finish order this round
    this.out = []; // participant indexes in elimination order this round
    this.applied = { fin: 0, out: 0 };
    this.lastHost = null;
    this.hostAt = 0;
    this.hitCool = new Map();
    this.createdAt = performance.now();
    this.left = new Set(); // host: roster indexes a bot took over
    this.goneSince = 0; // client: when the host's match state went missing
    this.over = false; // client: final results are up
    this.hostName = '';
  }

  get host() {
    return this.role === 'host';
  }

  resetRound() {
    this.fin = [];
    this.out = [];
    this.applied = { fin: 0, out: 0 };
  }

  /** Which participant index each human peer plays. */
  peerIndex(peer) {
    return this.roster.findIndex((m) => m.peer === peer);
  }

  // ---------------------------------------------------------------- host side

  hostState(phase) {
    const g = this.g;
    const L = g.level;
    const sn = [];
    for (const c of g.chars) {
      const i = c.participant.idx;
      if (i === undefined) continue;
      // Players' own peanuts reach everyone from their own presence.
      const own = this.roster[i] && !this.left.has(i);
      sn[i] = !own && (c.active || c.eliminated) ? packChar(c) : null;
    }
    for (let i = 0; i < sn.length; i++) if (sn[i] === undefined) sn[i] = null;
    const hs = {
      id: this.id,
      seed: this.seed,
      mode: this.mode,
      lvl: this.lvl,
      ro: this.roster.map((m) => [m.peer, m.uid, m.name, m.color, m.hat, encodeLook(m.look)]),
      ph: phase,
      r: g.round,
      lt: L ? r(L.time * 100) : 0,
      ls: L && L.started ? r(L.startTime * 100) : -1,
      fin: this.fin,
      out: this.out,
      po: g.participants.filter((p) => p.out).map((p) => p.idx),
      lf: [...this.left],
      sn,
    };
    if (phase === 'results') hs.an = g.autoNext === null ? -1 : r(Math.max(0, g.autoNext) * 10);
    if (phase === 'lobby') {
      hs.j = g.participants.length;
      hs.cd = g.lobbyCountdown === null ? -1 : r(g.lobbyCountdown * 10);
    }
    if (L && L.type === 'survival' && L.meteors) {
      hs.met = L.meteors.map((m) => [m.id, r(m.target.x * 10), r(m.target.z * 10), r(m.from.x * 10), r(m.from.z * 10), r(m.t0 * 100), r(m.dur * 100)]);
      hs.tl = packTiles(L.tiles);
    }
    return hs;
  }

  // ---------------------------------------------------------------- per frame

  tick(dt) {
    const g = this.g;
    const net = g.net;
    const party = net.party;
    if (!party) return;
    const now = performance.now();
    const peers = party.room.peers();

    // Everyone: feed puppets the newest states.
    let hostSeen = false;
    for (const p of peers) {
      if (p.sameTab) continue;
      const pr = p.presence || {};
      // Other humans' own peanuts come straight from them.
      const ms = pr.ms;
      if (ms && ms.id === this.id) {
        const idx = this.peerIndex(p.peer);
        const c = idx >= 0 ? g.charByIdx(idx) : null;
        if (c && c.puppet) {
          pushSample(c, ms.s, now);
          if (this.host) c.checkpoint = Math.max(c.checkpoint, Number(ms.cp) || 0);
        }
      }
      // The host's bots.
      if (!this.host && p.peer === party.leaderPeer && pr.hs && typeof pr.hs === 'object' && pr.hs.id === this.id) {
        hostSeen = true;
        const hs = pr.hs;
        if (hs !== this.lastHost) {
          this.lastHost = hs;
          this.hostAt = now;
        }
        if (Array.isArray(hs.sn)) {
          const lf = Array.isArray(hs.lf) ? hs.lf : [];
          hs.sn.slice(0, 24).forEach((a, idx) => {
            // Players' own peanuts come from their own presence, unless a bot took over.
            if (!a || (this.roster[idx] && !lf.includes(idx))) return;
            const c = g.charByIdx(idx);
            if (c && c.puppet) pushSample(c, a, now);
          });
        }
      }
    }
    if (!this.host) {
      if (hostSeen) this.goneSince = 0;
      else if (!this.goneSince) this.goneSince = now;
    }

    // Host: a player who left the party, or went back to the menu, hands their peanut to a bot.
    if (this.host) {
      const pres = new Map(peers.map((p) => [p.peer, p.presence || {}]));
      const settled = now - this.createdAt > 8000;
      this.roster.forEach((m, idx) => {
        if (m.peer === net.myPeer || this.left.has(idx)) return;
        const pr = pres.get(m.peer);
        const inMatch = pr && pr.ms && typeof pr.ms === 'object' && pr.ms.id === this.id;
        if (pr && (inMatch || !settled)) return;
        const c = g.charByIdx(idx);
        if (c) g.onRemoteLeft(c);
        else {
          // Out of the tournament already: just remember they've gone.
          this.left.add(idx);
          const part = g.participants.find((x) => x.idx === idx);
          if (part) {
            part.left = true;
            part.remote = false;
          }
        }
      });
    }

    // Send my own state.
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = SEND_EVERY;
      const pc = g.playerChar;
      const extra = { ms: { id: this.id, r: g.round, s: pc ? packChar(pc) : null, cp: pc ? pc.checkpoint : 0 } };
      if (this.host) extra.hs = this.hostState(g.netPhase());
      net.pushPartyPresence(extra);
    }
  }

  /** Client: how long the host's match state has been missing (ms), 0 if it's there. */
  hostGoneFor() {
    return this.goneSince ? performance.now() - this.goneSince : 0;
  }

  /** The host's newest shared state, with its arrival time. */
  hostView() {
    return this.lastHost ? { hs: this.lastHost, at: this.hostAt } : null;
  }

  /** Host level time now, estimated from its last update. */
  hostTime() {
    if (!this.lastHost) return null;
    return this.lastHost.lt / 100 + ((performance.now() - this.hostAt) / 1000 + 0.05) * this.g.timeScale;
  }

  // ---------------------------------------------------------------- hits

  /** Our peanut (or, on the host, a bot) dived into someone else's: tell their owner. */
  sendHit(target, n, s, up, stun) {
    const idx = target.participant.idx;
    const now = performance.now();
    if ((this.hitCool.get(idx) || 0) > now) return;
    this.hitCool.set(idx, now + 400);
    this.g.net.emitHit({ id: this.id, k: idx, x: r(n.x * 100), z: r(n.z * 100), s: r(s * 10), u: r(up * 10), st: r(stun * 10) });
  }

  onHit(m) {
    const d = m.data;
    if (!d || d.id !== this.id) return;
    // Only party members in this match can push anyone around.
    if (this.peerIndex(m.peer) < 0) return;
    const c = this.g.charByIdx(Number(d.k));
    if (!c || c.puppet) return; // not ours to move
    const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
    const n = { x: clamp(d.x, -100, 100) / 100, y: 0, z: clamp(d.z, -100, 100) / 100 };
    c.knockback(n, clamp(d.s, 0, 60) / 10, clamp(d.u, 0, 80) / 10, clamp(d.st, 0, 20) / 10);
  }
}
