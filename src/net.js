import { HATS, COLORS } from './names.js';

/**
 * Playing with other people. Uses Claude's live room (who has the game open right
 * now) and the artifact database (friend lists). Outside Claude none of this is
 * available and the game stays single-player.
 *
 * - The lobby room holds everyone with the game open; presence says who's online.
 * - Friends are mutual adds: each player keeps one public `social/<id>` document
 *   listing who they've added. Two players who added each other are friends.
 * - A party is a named room. The leader invites friends, picks the mode and
 *   starts; the leader's game then hosts the match for everyone in the party.
 */

export const PARTY_MAX = 4;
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

function randomCode() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export class Net {
  constructor(game) {
    this.g = game;
    this.room = null;
    this.db = null;
    this.uid = null;
    this.ready = false; // connected to the room with an identity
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
      if (!c || typeof c.use !== 'function') return;
    }
    try {
      const [room, user, db] = await Promise.all([c.use('room'), c.use('user'), c.use('db')]);
      if (!room || !user) return;
      const uid = await withTimeout(user.id(), 10000);
      if (!uid) return;
      this.room = room;
      this.db = db;
      this.uid = uid;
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
      if (db) this.loadSocial();
      this.changed();
    } catch (err) {
      console.warn('Online play unavailable', err);
    }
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
    const key = JSON.stringify(body);
    if (key === this.presenceSent) return;
    this.presenceSent = key;
    this.room.presence(body).catch(() => (this.presenceSent = ''));
  }

  /** Called every frame: timers that don't come with a room update. */
  tick() {
    const now = Date.now();
    if (now < this.checkAt) return;
    this.checkAt = now + 1000;
    if (this.party) this.refreshParty();
    this.pushPresence(); // name, colour or RP may have changed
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
    if (!this.ready || !this.isFriend(uid)) return;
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
    if (!/^[a-z0-9]{10}$/.test(String(d.code))) return;
    if (!this.isFriend(m.by)) return; // only friends can invite you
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
    await this.joinParty(randomCode(), null, this.uid);
  }

  async joinParty(code, leaderPeer, leaderUid) {
    if (!this.room) return;
    let pr;
    try {
      pr = await this.room.join(`wr-${code}`);
    } catch (err) {
      console.warn('Could not join party', err);
      this.g.ui.toast("Couldn't join the party");
      return;
    }
    const isLeader = !leaderPeer;
    const party = {
      code,
      room: pr,
      isLeader,
      leaderPeer: leaderPeer || this.myPeer,
      leaderUid,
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
        if (p.invited.has(x.by) || this.isFriend(x.by)) acc.push(x.peer);
      }
      const changed = acc.join() !== p.accepted.join();
      p.accepted = acc;
      if (changed) this.pushPartyPresence();
    } else {
      const now = Date.now();
      const lead = peers.find((x) => x.peer === p.leaderPeer);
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
    if (this.g.onPartyLeft) this.g.onPartyLeft(msg);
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
