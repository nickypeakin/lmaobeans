import { HATS, COLORS } from './names.js';
import { encodeLook, decodeLook } from './cosmetics.js';
import { openRelay, localUid, BROKERS } from './relay.js';

/**
 * Playing with other people. Inside Claude it uses Claude's live room (who has the
 * game open right now) and the artifact database (friend lists). On the website it
 * uses a free public relay instead (src/relay.js): no friend lists there, but Quick
 * Play matches you with whoever else pressed Play, and party codes and links bring friends in.
 *
 * - The lobby room holds everyone with the game open; presence says who's online.
 * - Friends are mutual adds: each player keeps one public `social/<id>` document
 *   listing who they've added. Two players who added each other are friends.
 * - A party is a named room, named by its code. Friends join by typing the code (or
 *   opening a link, or an invite). The leader picks the mode and starts; the
 *   leader's game then hosts the match for everyone in the party.
 */

export const PARTY_MAX = 4;
const SEARCH_MIN = 8000; // ms Quick Play looks for players before starting
const SEARCH_MAX = 15000; // ms at most, however many keep arriving
// Party codes: 6 characters for parties friends join by typing the code, 10 for Quick Play.
const CODE_RE = /^(?:[a-z0-9]{6}|[a-z0-9]{10})$/;
const HEX = /^#[0-9a-f]{6}$/i;

/** Text another player sent us: no control characters, short. */
export function cleanName(v, max = 12) {
  return (
    String(v ?? '')
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
      .trim()
      .slice(0, max) || 'Player'
  );
}
const cleanColor = (v) => (HEX.test(String(v)) ? String(v) : COLORS[0]);
const cleanHat = (v) => (HATS.includes(v) ? v : 'none');
const num = (v, max = 1e7) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
// Ids are opaque platform tokens; they also name documents, so they must fit the db's path segments.
const isId = (v) => typeof v === 'string' && /^[A-Za-z0-9_\-.~:@+]{1,128}$/.test(v) && v !== '.' && v !== '..';

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/** A party code. No 0/O, 1/I/L, so it's easy to read out and type. */
function randomCode(n = 10) {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += a[x % a.length];
  return s;
}

/** How a party code is shown and read out: K7P-Q2M. */
export function showCode(code) {
  const c = String(code || '').toUpperCase();
  return c.length === 6 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
}

/** What someone typed or pasted (a code, with or without the dash, or a whole party link) as a code, or ''. */
export function readCode(text) {
  let t = String(text || '').trim();
  const m = /[?&#]party=([A-Za-z0-9]+)/.exec(t);
  if (m) t = m[1];
  t = t.toLowerCase().replace(/[^a-z0-9]/g, '');
  return CODE_RE.test(t) ? t : '';
}

export class Net {
  constructor(game) {
    this.g = game;
    this.room = null;
    this.db = null;
    this.uid = null;
    this.ready = false; // connected to the room with an identity
    this.mode = null; // 'claude' | 'relay' once connecting
    this.relay = null;
    this.relayState = 'off'; // relay: connecting | online | offline | off
    this.search = null; // Quick Play: {phase: 'lead' | 'joined', t, ...}
    this.searchAt = 0;
    this.myPeer = null;
    this.listeners = [];

    // friends
    this.socialDoc = null;
    this.mine = { adds: [], names: new Map(), ignored: [] }; // names: uid -> {n, c} as I last saw them
    this.incoming = []; // social docs of people who added me
    this.socialTimer = 0;
    this.socialSent = '';
    this.presenceSent = '';
    this.checkAt = 0;

    // party
    this.party = null;
    this.invites = []; // invites to me: {from, peer, name, color, code, mode, t}
    this.hitHandler = null;
    this.status = 'menu';

    this.connect();
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  changed() {
    for (const fn of this.listeners) fn();
  }

  // ------------------------------------------------------------------ connection

  async connect() {
    let c = globalThis.claude;
    if (!c || typeof c.use !== 'function') {
      await new Promise((r) => setTimeout(r, 1500));
      c = globalThis.claude;
      if (!c || typeof c.use !== 'function') {
        if (Net.relayWanted()) {
          this.mode = 'relay';
          if (this.g.settings.online !== false) this.connectRelay();
          else this.changed();
        }
        return;
      }
    }
    this.mode = 'claude';
    try {
      const [room, user, db] = await Promise.all([c.use('room'), c.use('user'), c.use('db')]);
      if (!room || !user) return;
      const uid = await withTimeout(user.id(), 10000);
      if (!uid) return;
      this.db = db;
      this.uid = uid;
      this.attachLobby(room);
      if (db) this.loadSocial();
    } catch (err) {
      console.warn('Online play unavailable', err);
    }
  }

  attachLobby(room) {
    this.room = room;
    room.onPeers(
      (ch) => {
        const me = ch.peers.find((p) => p.sameTab);
        if (me) this.myPeer = me.peer;
        this.changed();
      },
      () => this.changed(),
    );
    room.on('invite', (m) => this.onInvite(m));
    this.ready = true;
    this.pushPresence();
    this.changed();
  }

  /** The public relay is for the website (or a local copy opened with ?online). */
  static relayWanted() {
    const params = new URLSearchParams(location.search);
    return location.hostname.endsWith('.github.io') || params.has('online') || params.has('relay');
  }

  /** Which brokers to use. ?relay= may point at brokers on this computer (comma-separated), for testing. */
  static relayUrls() {
    const r = new URLSearchParams(location.search).get('relay');
    const local = (r || '')
      .split(',')
      .filter((u) => /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?(\/[A-Za-z0-9_\/-]*)?$/.test(u))
      .slice(0, 4);
    return local.length ? local : BROKERS;
  }

  async connectRelay() {
    if (this.relay || this.relayState === 'connecting') return;
    this.relayState = 'connecting';
    this.changed();
    const res = await openRelay({
      urls: Net.relayUrls(),
      uid: localUid(),
      onState: (st) => {
        this.relayState = st;
        this.changed();
      },
    });
    if (this.g.settings.online === false) {
      if (res) res.relay.stop();
      this.relayState = 'off';
      this.changed();
      return;
    }
    if (!res) {
      this.relayState = 'offline';
      this.changed();
      return;
    }
    this.relay = res.relay;
    this.relayState = 'online';
    this.uid = res.relay.uid;
    this.myPeer = res.relay.peer;
    this.db = null;
    this.attachLobby(res.lobby);
    this.joinFromLink();
  }

  /** Website: go online or offline (remembered in settings). */
  setOnline(on) {
    if (this.mode !== 'relay') return;
    if (on) {
      this.connectRelay();
      return;
    }
    this.cancelSearch();
    if (this.party) this.leaveParty();
    if (this.relay) this.relay.stop();
    this.relay = null;
    this.room = null;
    this.ready = false;
    this.invites = [];
    this.relayState = 'off';
    this.changed();
  }

  /** Opened from a party link (?party=code): join that party. */
  joinFromLink() {
    const url = new URL(location.href);
    const code = url.searchParams.get('party');
    if (!code) return;
    url.searchParams.delete('party');
    try {
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {
      /* fine: the link stays in the address bar */
    }
    if (!CODE_RE.test(code) || this.party || this.g.state !== 'menu') return;
    this.g.ui.toast("Joining your friend's party…");
    this.joinParty(code, null, null, false, { link: true });
  }

  /** A link that brings someone straight into this party (website only). */
  partyLink() {
    if (!this.party) return '';
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('party', this.party.code);
    return url.toString();
  }

  /** What everyone in the lobby room sees about this player. */
  pushPresence() {
    if (!this.room) return;
    const s = this.g.settings;
    const p = this.party;
    const body = {
      v: 1,
      n: cleanName(s.name),
      c: s.color,
      h: s.hat,
      rp: this.g.ranked.rec.rp,
      st: this.status,
      pn: p ? p.members.length : 0,
    };
    // Presence is a patch: say "not searching" with null, or the old search would linger.
    const q = this.search;
    body.q = q && q.phase === 'lead' && p && p.isLeader && p.members.length < PARTY_MAX ? [this.g.settings.mode === 'ranked' ? 1 : 0, q.q, p.code] : null;
    const key = JSON.stringify(body);
    if (key === this.presenceSent) return;
    this.presenceSent = key;
    this.room.presence(body).catch(() => (this.presenceSent = ''));
  }

  /** Called every frame: timers that don't come with a room update. */
  tick() {
    const now = Date.now();
    if (this.search && now >= this.searchAt) {
      this.searchAt = now + 400;
      this.stepSearch();
    }
    if (now < this.checkAt) return;
    this.checkAt = now + 1000;
    if (this.party) this.refreshParty();
    this.pushPresence(); // name, colour or RP may have changed
    if (this.search) this.changed(); // the search countdown
  }

  setStatus(st) {
    if (st === this.status) return;
    this.status = st;
    this.pushPresence();
    this.pushPartyPresence();
  }

  /** Other people in the lobby room right now, one entry per player. */
  onlinePlayers() {
    if (!this.room) return [];
    const byUid = new Map();
    for (const p of this.room.peers()) {
      if (p.isMe || p.kind !== 'viewer' || !isId(p.by)) continue;
      const pr = p.presence || {};
      if (pr.v !== 1) continue;
      const prev = byUid.get(p.by);
      if (prev && prev.updatedAt > p.updatedAt) continue;
      byUid.set(p.by, {
        uid: p.by,
        peer: p.peer,
        updatedAt: p.updatedAt,
        name: cleanName(pr.n),
        color: cleanColor(pr.c),
        rp: num(pr.rp),
        status: pr.st === 'match' ? 'match' : 'menu',
        partySize: num(pr.pn, 8),
        guest: p.guest,
        search:
          Array.isArray(pr.q) && pr.q.length === 3 && CODE_RE.test(String(pr.q[2]))
            ? { mode: pr.q[0] === 1 ? 'ranked' : 'unranked', t: num(pr.q[1], 1e14), code: String(pr.q[2]) }
            : null,
      });
    }
    return [...byUid.values()];
  }

  // ------------------------------------------------------------------ friends

  async loadSocial() {
    try {
      this.socialDoc = this.db.doc(`social/${this.uid}`);
      const snap = await withTimeout(this.socialDoc.get(), 10000);
      if (snap.exists) {
        const d = snap.data() || {};
        const adds = Array.isArray(d.adds) ? [...new Set(d.adds.filter(isId))].slice(0, 200) : [];
        const names = new Map();
        if (Array.isArray(d.nm)) {
          for (const a of d.nm) {
            if (Array.isArray(a) && adds.includes(a[0])) names.set(a[0], { n: cleanName(a[1]), c: cleanColor(a[2]) });
          }
        }
        this.mine = { adds, names, ignored: Array.isArray(d.ignored) ? d.ignored.filter(isId).slice(0, 200) : [] };
      }
      this.db
        .collection('social')
        .where('adds', 'array-contains', this.uid)
        .limit(200)
        .onSnapshot(
          (qs) => {
            this.incoming = qs.docs
              .filter((x) => x.exists && x.id !== this.uid && isId(x.id))
              .map((x) => {
                const d = x.data() || {};
                return { uid: x.id, name: cleanName(d.name), color: cleanColor(d.color), hat: cleanHat(d.hat), rp: num(d.rp) };
              });
            this.changed();
          },
          (err) => console.warn('Friend requests unavailable', err),
        );
      this.changed();
    } catch (err) {
      console.warn('Friends unavailable', err);
    }
  }

  /** Save my social document (only once I've added someone). */
  saveSocial(now = false) {
    if (!this.socialDoc || (!this.mine.adds.length && !this.mine.ignored.length)) return;
    clearTimeout(this.socialTimer);
    const write = () => {
      const s = this.g.settings;
      const body = {
        name: cleanName(s.name),
        color: s.color,
        hat: s.hat,
        rp: this.g.ranked.rec.rp,
        adds: this.mine.adds,
        nm: this.mine.adds.map((id) => {
          const x = this.mine.names.get(id);
          return [id, x ? x.n : 'Player', x ? x.c : COLORS[0]];
        }),
        ignored: this.mine.ignored,
      };
      const key = JSON.stringify(body);
      if (key === this.socialSent) return;
      this.socialSent = key;
      this.socialDoc.set({ ...body, updated: Date.now() }).catch((err) => {
        this.socialSent = '';
        console.warn('Could not save friends', err);
      });
    };
    if (now) write();
    else this.socialTimer = setTimeout(write, 1500);
  }

  isFriend(uid) {
    return this.mine.adds.includes(uid) && this.incoming.some((x) => x.uid === uid);
  }

  /** Friends, with who's online. */
  friends() {
    const online = new Map(this.onlinePlayers().map((p) => [p.uid, p]));
    return this.incoming
      .filter((x) => this.mine.adds.includes(x.uid))
      .map((x) => {
        const o = online.get(x.uid);
        return { ...x, online: !!o, peer: o ? o.peer : null, status: o ? o.status : 'offline', name: o ? o.name : x.name };
      })
      .sort((a, b) => b.online - a.online || a.name.localeCompare(b.name));
  }

  /** People who added me that I haven't added back (or dismissed). */
  requests() {
    return this.incoming.filter((x) => !this.mine.adds.includes(x.uid) && !this.mine.ignored.includes(x.uid));
  }

  /** People I added who haven't added me back yet. */
  sent() {
    const back = new Set(this.incoming.map((x) => x.uid));
    return this.mine.adds
      .filter((id) => !back.has(id))
      .map((id) => ({ uid: id, name: this.mine.names.get(id)?.n || 'Player', color: this.mine.names.get(id)?.c || COLORS[0] }));
  }

  addFriend(uid, name, color) {
    if (!isId(uid) || uid === this.uid || this.mine.adds.includes(uid) || this.mine.adds.length >= 200) return;
    this.mine.adds = [...this.mine.adds, uid];
    this.mine.names.set(uid, { n: cleanName(name), c: cleanColor(color) });
    this.mine.ignored = this.mine.ignored.filter((x) => x !== uid);
    this.saveSocial(true);
    this.changed();
  }

  removeFriend(uid) {
    this.mine.adds = this.mine.adds.filter((x) => x !== uid);
    this.mine.names.delete(uid);
    this.saveSocial(true);
    this.changed();
  }

  ignore(uid) {
    if (!this.mine.ignored.includes(uid)) this.mine.ignored = [...this.mine.ignored, uid];
    this.saveSocial(true);
    this.changed();
  }

  // ------------------------------------------------------------------ invites

  /** Invite an online friend, starting a party first if needed. */
  async invite(uid) {
    if (!this.ready || !(this.isFriend(uid) || this.mode === 'relay')) return;
    if (!this.party) await this.createParty();
    const p = this.party;
    if (!p || !p.isLeader || p.members.length >= PARTY_MAX) return;
    p.invited.add(uid);
    p.kicked.delete(uid);
    this.room.emit('invite', { to: uid, code: p.code, mode: this.g.settings.mode === 'ranked' ? 'ranked' : 'unranked' }).catch(() => {});
    this.g.ui.toast('Invite sent');
  }

  onInvite(m) {
    const d = m.data;
    if (!d || typeof d !== 'object' || d.to !== this.uid || !isId(m.by) || m.isMe) return;
    if (!CODE_RE.test(String(d.code))) return;
    if (!this.isFriend(m.by) && this.mode !== 'relay') return; // in Claude, only friends can invite you
    if (this.search) return; // busy finding a Quick Play match
    if (this.party && this.party.code === d.code) return;
    const from = this.onlinePlayers().find((p) => p.uid === m.by);
    const fr = this.incoming.find((x) => x.uid === m.by);
    this.invites = this.invites.filter((x) => x.from !== m.by);
    this.invites.push({
      from: m.by,
      peer: m.peer,
      name: from ? from.name : fr ? fr.name : 'A friend',
      color: from ? from.color : fr ? fr.color : COLORS[0],
      code: d.code,
      mode: d.mode === 'ranked' ? 'ranked' : 'unranked',
      t: Date.now(),
    });
    this.changed();
    this.g.onInvite();
  }

  pendingInvites() {
    const now = Date.now();
    this.invites = this.invites.filter((x) => now - x.t < 90000);
    return this.invites;
  }

  declineInvite(inv) {
    this.invites = this.invites.filter((x) => x !== inv);
    this.changed();
  }

  async acceptInvite(inv) {
    this.invites = this.invites.filter((x) => x !== inv);
    if (this.party) await this.leaveParty();
    await this.joinParty(inv.code, inv.peer, inv.from);
  }

  // ------------------------------------------------------------------ party

  async createParty() {
    if (this.party) return;
    await this.joinParty(randomCode(6), null, this.uid);
  }

  /**
   * Join a friend's party by the code they read out (or a pasted link). Returns '' when
   * on the way, or why not: 'bad' (not a code), 'same' (already in it), 'offline'.
   */
  async joinCode(text) {
    const code = readCode(text);
    if (!code) return 'bad';
    if (this.party && this.party.code === code) return 'same';
    if (!this.room || !this.ready) return 'offline';
    if (this.search) this.cancelSearch();
    if (this.party) await this.leaveParty();
    await this.joinParty(code, null, null, false, { link: true, typed: true });
    return '';
  }

  /**
   * Join (or, as leader, open) the party room for `code`. A link join doesn't know the
   * leader yet: it finds them by their presence.
   */
  async joinParty(code, leaderPeer, leaderUid, lead = !leaderPeer, opts = {}) {
    if (!this.room) return;
    let pr;
    try {
      pr = await this.room.join(`wr-${code}`);
    } catch (err) {
      console.warn('Could not join party', err);
      this.g.ui.toast("Couldn't join the party");
      return;
    }
    const isLeader = lead;
    const party = {
      code,
      room: pr,
      isLeader,
      leaderPeer: leaderPeer || (isLeader ? this.myPeer : null),
      leaderUid,
      open: true, // anyone who has the code gets in (typed, link, Quick Play, invite); the leader can remove people
      link: !!opts.link,
      typed: !!opts.typed,
      quick: !!opts.quick,
      invited: new Set(),
      kicked: new Set(), // uids the leader removed
      accepted: isLeader ? [this.myPeer] : [],
      wasIn: false,
      missingSince: 0,
      members: [],
      mode: this.g.settings.mode,
      joinedAt: Date.now(),
      hostState: null,
    };
    this.party = party;
    pr.onPeers(
      () => this.refreshParty(),
      () => this.partyLost('The party connection was lost.'),
    );
    pr.on('hit', (m) => this.hitHandler && this.hitHandler(m));
    this.pushPartyPresence();
    this.refreshParty();
    this.pushPresence();
  }

  /** My presence in the party room: who I am, plus (while playing) my peanut. */
  pushPartyPresence(extra = null) {
    const p = this.party;
    if (!p) return;
    const s = this.g.settings;
    const base = {
      v: 1,
      n: cleanName(s.name),
      c: s.color,
      h: s.hat,
      k: encodeLook(s.look),
      rp: this.g.ranked.rec.rp,
      bl: Math.round(this.g.ownLevel() * 100) / 100,
      st: this.status,
    };
    if (p.isLeader) {
      base.lead = 1;
      base.pm = p.accepted;
      base.mode = this.g.settings.mode === 'ranked' ? 'ranked' : 'unranked';
    }
    p.room.presence({ ...base, ...(extra || {}) }).catch(() => {});
  }

  refreshParty() {
    const p = this.party;
    if (!p) return;
    const peers = p.room.peers();
    const me = peers.find((x) => x.sameTab);
    if (me) this.myPeer = me.peer;
    if (p.isLeader) {
      p.leaderPeer = this.myPeer;
      // Accept invited players, first come first served, up to the party size.
      const here = new Set(peers.map((x) => x.peer));
      let acc = p.accepted.filter((x) => here.has(x) || x === this.myPeer);
      if (this.myPeer && !acc.includes(this.myPeer)) acc.unshift(this.myPeer);
      acc = acc.filter((peer) => {
        const x = peers.find((q) => q.peer === peer);
        return !x || !p.kicked.has(x.by);
      });
      for (const x of peers) {
        if (acc.length >= PARTY_MAX) break;
        if (acc.includes(x.peer) || x.kind !== 'viewer' || !isId(x.by) || p.kicked.has(x.by)) continue;
        if (p.open || p.invited.has(x.by) || this.isFriend(x.by)) acc.push(x.peer);
      }
      const changed = acc.join() !== p.accepted.join();
      p.accepted = acc;
      if (changed) this.pushPartyPresence();
    } else {
      const now = Date.now();
      let lead = p.leaderPeer ? peers.find((x) => x.peer === p.leaderPeer) : null;
      if (!p.leaderPeer) {
        // Joined from a link: the leader is whoever says so.
        lead = peers.find((x) => !x.sameTab && x.presence && x.presence.lead === 1 && isId(x.by)) || null;
        if (lead) {
          p.leaderPeer = lead.peer;
          p.leaderUid = lead.by;
        }
      }
      const pr = lead ? lead.presence || {} : null;
      if (pr) {
        p.accepted = Array.isArray(pr.pm) ? pr.pm.filter((x) => typeof x === 'string').slice(0, PARTY_MAX) : [];
        p.mode = pr.mode === 'ranked' ? 'ranked' : 'unranked';
      }
      const inParty = !!(pr && this.myPeer && p.accepted.includes(this.myPeer));
      if (inParty) {
        p.wasIn = true;
        p.missingSince = 0;
      } else {
        // Brief reconnects happen: only give up after a few seconds.
        if (!p.missingSince) p.missingSince = now;
        const grace = p.wasIn ? 4000 : 7000;
        if (now - p.missingSince > grace) {
          if (!lead && p.link && !p.wasIn)
            return this.partyLost(
              p.typed
                ? `No party with the code ${showCode(p.code)}. Check the code with your friend, and that they're still in the menu.`
                : "Nobody's in that party any more. Ask your friend for a new link.",
            );
          if (!lead) return this.partyLost('The party leader left, so the party ended.');
          return this.partyLost(p.wasIn ? 'You were removed from the party.' : 'That party is full.');
        }
      }
    }
    p.members = p.accepted
      .map((peer) => {
        const x = peers.find((q) => q.peer === peer);
        if (!x) return null;
        const pr = x.presence || {};
        return {
          peer,
          uid: x.by,
          me: x.sameTab,
          leader: peer === p.leaderPeer,
          name: cleanName(pr.n),
          color: cleanColor(pr.c),
          hat: cleanHat(pr.h),
          look: decodeLook(pr.k),
          rp: num(pr.rp),
          bl: Math.min(5, Math.max(0, Number(pr.bl) || 0)),
          status: pr.st === 'match' ? 'match' : 'menu',
          presence: pr,
          updatedAt: x.updatedAt,
        };
      })
      .filter(Boolean);
    this.pushPresence();
    this.changed();
    if (this.g.onPartyUpdate) this.g.onPartyUpdate(peers);
  }

  /** The leader's latest party-room presence (members read the match from it). */
  leaderPresence() {
    const p = this.party;
    if (!p) return null;
    const lead = p.room.peers().find((x) => x.peer === p.leaderPeer);
    return lead ? lead : null;
  }

  async leaveParty() {
    const p = this.party;
    if (!p) return;
    this.party = null;
    try {
      await p.room.leave();
    } catch {
      /* already gone */
    }
    this.pushPresence();
    this.changed();
    if (this.g.onPartyLeft) this.g.onPartyLeft(null);
  }

  partyLost(msg) {
    const p = this.party;
    if (!p) return;
    this.party = null;
    p.room.leave().catch(() => {});
    this.pushPresence();
    this.changed();
    // A Quick Play match that fell through: keep looking instead of complaining.
    if (this.search && this.g.state === 'menu') msg = null;
    if (this.g.onPartyLeft) this.g.onPartyLeft(msg);
  }

  // ------------------------------------------------------------------ Quick Play (website)

  canQuickPlay() {
    return this.mode === 'relay' && this.ready && this.relayState === 'online' && !this.party && !this.search;
  }

  /** Look for other players who pressed Play: open a party and say we're searching. */
  async startSearch(queuedAt = Date.now()) {
    if (this.party) return false;
    // q: our place in the queue (kept if a match falls through); t: when this round of looking began.
    this.search = { phase: 'lead', q: queuedAt, t: Date.now(), size: 1, lastJoin: 0, joinedAt: 0, leaderMatchAt: 0 };
    await this.joinParty(randomCode(), null, this.uid, true, { quick: true });
    if (!this.party) {
      this.search = null;
      return false;
    }
    this.pushPresence();
    this.changed();
    return true;
  }

  /** Stop looking (the party, if any, stays). */
  endSearch() {
    if (!this.search) return;
    this.search = null;
    this.pushPresence();
    this.changed();
  }

  /** Stop looking and leave the Quick Play party. */
  cancelSearch() {
    if (!this.search) return;
    this.search = null;
    if (this.party && this.party.quick) this.leaveParty();
    this.pushPresence();
    this.changed();
  }

  /** Seconds until a searching leader starts, for the menu. */
  searchLeft() {
    const s = this.search;
    if (!s || s.phase !== 'lead') return 0;
    return Math.max(0, Math.ceil((s.t + SEARCH_MIN - Date.now()) / 1000));
  }

  /**
   * Quick Play, a few times a second. Everyone searching in the same mode lines up by
   * when they started: the earliest hosts, the others join their party. The host
   * starts once the party is full, or after a few seconds of looking.
   */
  stepSearch() {
    const s = this.search;
    if (!s) return;
    const now = Date.now();
    if (this.g.state !== 'menu') {
      this.endSearch();
      return;
    }
    const p = this.party;
    if (!p) {
      // The party we joined fell through: look again (keeping our place in the queue).
      this.search = null;
      this.startSearch(s.q);
      return;
    }
    if (s.phase === 'lead') {
      if (p.members.length <= 1) {
        const mode = this.g.settings.mode === 'ranked' ? 'ranked' : 'unranked';
        const mine = [s.q, this.myPeer];
        let best = null;
        for (const o of this.onlinePlayers()) {
          if (!o.search || o.search.mode !== mode || o.peer === this.myPeer) continue;
          const k = [o.search.t, o.peer];
          if (k[0] < mine[0] || (k[0] === mine[0] && k[1] < mine[1])) {
            if (!best || k[0] < best.k[0] || (k[0] === best.k[0] && k[1] < best.k[1])) best = { o, k };
          }
        }
        if (best) {
          // Someone was here first: join their party.
          const o = best.o;
          s.phase = 'joined';
          s.joinedAt = now;
          const old = p;
          this.party = null;
          old.room.leave().catch(() => {});
          this.joinParty(o.search.code, o.peer, o.uid, false, { quick: true });
          this.pushPresence();
          this.changed();
          return;
        }
      }
      if (p.members.length > s.size) {
        s.lastJoin = now;
        this.g.sound.pop(0.8);
      }
      s.size = p.members.length;
      const waited = now - s.t;
      const full = p.members.length >= PARTY_MAX;
      const settled = p.members.length <= 1 || now - s.lastJoin > 1500;
      if (full || (waited >= SEARCH_MIN && settled) || waited >= SEARCH_MAX) {
        this.endSearch();
        this.g.onSearchDone();
      }
      return;
    }
    // Joined someone's party: their game starts the match and takes us along.
    const lead = p.members.find((m) => m.leader);
    if (lead && lead.status === 'match') {
      if (!s.leaderMatchAt) s.leaderMatchAt = now;
    } else s.leaderMatchAt = 0;
    const missed = s.leaderMatchAt && now - s.leaderMatchAt > 4000; // they started without us
    if (missed || now - s.joinedAt > SEARCH_MAX + 10000) {
      this.party = null;
      p.room.leave().catch(() => {});
      this.search = null;
      this.startSearch(s.q);
    }
  }

  kick(peer) {
    const p = this.party;
    if (!p || !p.isLeader || peer === this.myPeer) return;
    const m = p.members.find((x) => x.peer === peer);
    if (m) {
      p.kicked.add(m.uid);
      p.invited.delete(m.uid);
    }
    p.accepted = p.accepted.filter((x) => x !== peer);
    this.pushPartyPresence();
    this.refreshParty();
  }

  setPartyMode() {
    if (this.party && this.party.isLeader) this.pushPartyPresence();
  }

  emitHit(data) {
    const p = this.party;
    if (p) p.room.emit('hit', data).catch(() => {});
  }
}
