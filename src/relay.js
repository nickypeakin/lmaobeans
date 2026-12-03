/**
 * Online play on the website (outside Claude). A tiny MQTT client talks to a free
 * public broker over a WebSocket and is dressed up as the same "room" API the game
 * uses inside Claude: presence, events, peers and named sub-rooms.
 *
 * - Everyone with the game open shares one lobby room; parties are rooms of their own.
 * - It stays connected to both brokers and sends everything to each, so two friends who
 *   can reach different ones (a busy server, a network that blocks one) still meet.
 * - Presence is repeated every few seconds; a peer we stop hearing from has left.
 * - The broker is public: anything sent here (names, colours, peanut positions) can be
 *   read by anyone, and anything that arrives is untrusted. The game checks it all, the
 *   same way it does inside Claude.
 */

export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const PREFIX = 'lmaobeans/v1/';
const LOBBY = '_lobby';
const HEARTBEAT = 2500; // ms between presence repeats when nothing changed
const EXPIRE = 8000; // ms without a word before a peer counts as gone
const LOST_AFTER = 12000; // ms offline before rooms are told the connection is lost
const BYE_GRACE = 6000; // ms: a peer one server says has gone is kept if the other heard them this recently
const MAX_PAYLOAD = 12000;
const PEER_RE = /^[a-z0-9]{12}$/;
const UID_RE = /^[A-Za-z0-9_-]{8,40}$/;
const ROOM_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const TOPIC_RE = /^[a-z][a-z0-9_-]{0,23}$/;

const enc = new TextEncoder();
const dec = new TextDecoder();

function randomId(n) {
  const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += a[x % a.length];
  return s;
}

/** This browser's lasting player id (it names you to other players, nothing more). */
export function localUid() {
  const KEY = 'lmaobeans-uid';
  try {
    const v = localStorage.getItem(KEY);
    if (v && UID_RE.test(v)) return v;
    const id = 'w' + randomId(15);
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return 'w' + randomId(15);
  }
}

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// ------------------------------------------------------------------ MQTT 3.1.1 (QoS 0 only)

function cat(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
const u16 = (v) => Uint8Array.of(v >> 8, v & 255);
const mstr = (s) => {
  const b = typeof s === 'string' ? enc.encode(s) : s;
  return cat(u16(b.length), b);
};
function packet(type, flags, body = new Uint8Array(0)) {
  const head = [(type << 4) | flags];
  let x = body.length;
  do {
    let d = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) d |= 128;
    head.push(d);
  } while (x > 0);
  return cat(Uint8Array.from(head), body);
}

class Mqtt {
  constructor(url, clientId, will) {
    this.url = url;
    this.clientId = clientId;
    this.will = will; // { topic, payload }
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.pid = 1;
    this.open = false;
    this.lastRx = 0;
    this.onMessage = () => {};
    this.onClose = () => {};
    this.ping = 0;
  }

  /** Resolves once the broker accepts us; rejects on refusal or timeout. */
  connect(timeout = 7000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const fail = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          this.ws && this.ws.close();
        } catch {
          /* already closed */
        }
        reject(err);
      };
      const timer = setTimeout(() => fail(new Error('timeout')), timeout);
      let ws;
      try {
        ws = new WebSocket(this.url, 'mqtt');
      } catch (err) {
        fail(err);
        return;
      }
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        const flags = 0x02 | 0x04; // clean session, with a last will
        ws.send(
          packet(
            1,
            0,
            cat(mstr('MQTT'), Uint8Array.of(4, flags), u16(45), mstr(this.clientId), mstr(this.will.topic), mstr(this.will.payload)),
          ),
        );
      };
      ws.onerror = () => fail(new Error('socket error'));
      ws.onclose = () => {
        const was = this.open;
        this.open = false;
        clearInterval(this.ping);
        if (!done) fail(new Error('closed'));
        else if (was) this.onClose();
      };
      ws.onmessage = (ev) => {
        if (!(ev.data instanceof ArrayBuffer)) return;
        this.lastRx = Date.now();
        this.buf = cat(this.buf, new Uint8Array(ev.data));
        this.drain((type, body) => {
          if (type === 2 && !done) {
            if (body[1] !== 0) return fail(new Error('refused ' + body[1]));
            done = true;
            clearTimeout(timer);
            this.open = true;
            this.ping = setInterval(() => {
              // Nothing heard for ages: drop the socket so we reconnect.
              if (Date.now() - this.lastRx > 70000) ws.close();
              else this.send(packet(12, 0));
            }, 20000);
            resolve();
          }
        });
      };
    });
  }

  /** Split the receive buffer into whole packets. */
  drain(onPacket) {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      let len = 0;
      let mul = 1;
      let i = 1;
      for (;;) {
        if (i >= b.length) return; // length not all here yet
        const d = b[i++];
        len += (d & 127) * mul;
        mul *= 128;
        if (!(d & 128)) break;
        if (i > 4) {
          this.close();
          return;
        }
      }
      if (b.length < i + len) return;
      const type = b[0] >> 4;
      const flags = b[0] & 15;
      const body = b.subarray(i, i + len);
      this.buf = b.slice(i + len);
      if (type === 3) this.gotPublish(flags, body);
      else onPacket(type, body);
    }
  }

  gotPublish(flags, body) {
    if (body.length < 2) return;
    const tl = (body[0] << 8) | body[1];
    if (body.length < 2 + tl) return;
    const topic = dec.decode(body.subarray(2, 2 + tl));
    let pos = 2 + tl;
    const qos = (flags >> 1) & 3;
    if (qos > 0) {
      const pid = body.subarray(pos, pos + 2);
      pos += 2;
      if (qos === 1) this.send(packet(4, 0, pid)); // PUBACK
    }
    const payload = body.subarray(pos);
    if (payload.length > MAX_PAYLOAD) return;
    let text;
    try {
      text = dec.decode(payload);
    } catch {
      return;
    }
    this.onMessage(topic, text);
  }

  send(bytes) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try {
      this.ws.send(bytes);
      return true;
    } catch {
      return false;
    }
  }

  nextPid() {
    this.pid = (this.pid % 65535) + 1;
    return this.pid;
  }

  publish(topic, text) {
    return this.send(packet(3, 0, cat(mstr(topic), enc.encode(text))));
  }

  subscribe(filter) {
    return this.send(packet(8, 2, cat(u16(this.nextPid()), mstr(filter), Uint8Array.of(0))));
  }

  unsubscribe(filter) {
    return this.send(packet(10, 2, cat(u16(this.nextPid()), mstr(filter))));
  }

  close() {
    clearInterval(this.ping);
    if (this.open) this.send(packet(14, 0));
    this.open = false;
    try {
      this.ws && this.ws.close();
    } catch {
      /* already closed */
    }
  }
}

// ------------------------------------------------------------------ rooms

class RelayRoom {
  constructor(relay, name) {
    this.relay = relay;
    this.name = name;
    this.seg = name || LOBBY;
    this.base = PREFIX + this.seg + '/';
    this.others = new Map(); // peer -> {peer, by, presence, updatedAt, seen, via, ps, es, obj}
    this.mine = Object.freeze({});
    this.mineAt = Date.now();
    this.sentAt = 0;
    this.handlers = new Set();
    this.lostHandlers = new Set();
    this.msg = new Map();
    this.cache = null;
    this.notifyTimer = 0;
    this.replyTimer = 0;
    this.gone = false;
  }

  // --- the API the game uses (same shape as Claude's room)

  peers() {
    if (this.cache) return this.cache;
    const r = this.relay;
    const out = [
      Object.freeze({ peer: r.peer, by: r.uid, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: this.mine, updatedAt: this.mineAt }),
    ];
    for (const e of this.others.values()) out.push(e.obj);
    this.cache = Object.freeze(out);
    return this.cache;
  }

  onPeers(fn, onLost) {
    this.handlers.add(fn);
    if (onLost) this.lostHandlers.add(onLost);
    queueMicrotask(() => !this.gone && fn({ peers: this.peers() }));
    return () => {
      this.handlers.delete(fn);
      if (onLost) this.lostHandlers.delete(onLost);
    };
  }

  on(topic, fn) {
    if (!this.msg.has(topic)) this.msg.set(topic, new Set());
    this.msg.get(topic).add(fn);
    return () => this.msg.get(topic).delete(fn);
  }

  async emit(topic, data) {
    if (this.gone) throw new Error('left');
    if (!TOPIC_RE.test(topic)) throw new Error('bad topic');
    const r = this.relay;
    const text = JSON.stringify({ b: r.uid, t: topic, d: data ?? null, s: r.nextSeq() });
    if (text.length > 4096) throw new Error('emit too big');
    r.publish(this.base + 'e/' + r.peer, text);
  }

  /** Patch my presence (a null value removes that key) and share it. */
  async presence(patch) {
    if (this.gone) throw new Error('left');
    const next = { ...this.mine };
    for (const k of Object.keys(patch || {})) {
      if (patch[k] === null || patch[k] === undefined) delete next[k];
      else next[k] = patch[k];
    }
    const text = JSON.stringify(next);
    if (text.length > 6000) throw new Error('presence too big');
    if (text !== JSON.stringify(this.mine)) {
      this.mine = Object.freeze(next);
      this.mineAt = Date.now();
      this.cache = null;
    }
    this.sendPresence();
  }

  async join(name) {
    return this.relay.join(name);
  }

  async leave() {
    this.relay.leave(this);
  }

  // --- plumbing

  sendPresence() {
    const r = this.relay;
    if (this.gone || !r.isOpen()) return;
    this.sentAt = Date.now();
    r.publish(this.base + 'p/' + r.peer, JSON.stringify({ b: r.uid, p: this.mine, s: r.nextSeq() }));
  }

  /** Someone new: tell them about us soon (once, however many arrive together). */
  replySoon() {
    if (this.replyTimer) return;
    this.replyTimer = setTimeout(() => {
      this.replyTimer = 0;
      this.sendPresence();
    }, 150 + Math.random() * 250);
  }

  changed(now = false) {
    this.cache = null;
    if (now) {
      clearTimeout(this.notifyTimer);
      this.notifyTimer = 0;
      this.fire();
    } else if (!this.notifyTimer) {
      this.notifyTimer = setTimeout(() => {
        this.notifyTimer = 0;
        this.fire();
      }, 60);
    }
  }

  fire() {
    if (this.gone) return;
    const ch = { peers: this.peers() };
    for (const fn of this.handlers) {
      try {
        fn(ch);
      } catch (err) {
        console.warn(err);
      }
    }
  }

  /**
   * A message from `peer`, heard through server number `li`. Players on both servers send
   * everything twice, so each message carries a number (s) and the second copy is dropped.
   */
  got(kind, peer, text, li) {
    let m;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    if (!isPlain(m) || !UID_RE.test(String(m.b))) return;
    const s = Number.isSafeInteger(m.s) && m.s > 0 ? m.s : 0; // 0: an older game that doesn't number them
    const now = Date.now();
    let e = this.others.get(peer);
    if (kind === 'x') {
      if (e && e.by === m.b) this.drop(peer);
      return;
    }
    if (e && e.by !== m.b) return; // a peer id keeps its owner
    let fresh = false;
    if (!e) {
      if (this.others.size >= 300) return;
      e = { peer, by: m.b, presence: Object.freeze({}), updatedAt: now, seen: now, via: [], ps: 0, es: new Set(), obj: null };
      this.others.set(peer, e);
      fresh = true;
      this.replySoon();
    }
    e.seen = now;
    e.via[li] = now;
    if (kind === 'p') {
      // A newcomer's name and look arrive with them, not a moment later.
      if (isPlain(m.p) && !(s && s <= e.ps)) {
        if (s) e.ps = s;
        const key = JSON.stringify(m.p);
        if (key !== e.key) {
          e.key = key;
          e.presence = Object.freeze(m.p);
          e.updatedAt = now;
          if (!fresh) {
            this.build(e);
            this.changed();
          }
        }
      }
      if (fresh) {
        this.build(e);
        this.changed(true);
      }
    } else if (kind === 'e') {
      if (fresh) {
        this.build(e);
        this.changed(true);
      }
      if (s) {
        if (e.es.has(s)) return;
        e.es.add(s);
        if (e.es.size > 400) {
          let n = 200;
          for (const old of e.es) {
            e.es.delete(old);
            if (--n <= 0) break;
          }
        }
      }
      const set = this.msg.get(String(m.t));
      if (!set) return;
      const msg = Object.freeze({ topic: String(m.t), data: m.d, peer, by: m.b, isMe: m.b === this.relay.uid, sameTab: false, kind: 'viewer', guest: false });
      for (const fn of set) {
        try {
          fn(msg);
        } catch (err) {
          console.warn(err);
        }
      }
    }
  }

  /** A server says this peer lost its connection to it. Gone, unless we still hear them through the other one. */
  bye(peer, uid, li) {
    const e = this.others.get(peer);
    if (!e || e.by !== uid) return;
    e.via[li] = 0;
    const now = Date.now();
    if (!e.via.some((t) => t && now - t < BYE_GRACE)) this.drop(peer);
  }

  build(e) {
    e.obj = Object.freeze({
      peer: e.peer,
      by: e.by,
      isMe: e.by === this.relay.uid,
      sameTab: false,
      kind: 'viewer',
      guest: false,
      presence: e.presence,
      updatedAt: e.updatedAt,
    });
  }

  drop(peer) {
    if (this.others.delete(peer)) this.changed(true);
  }

  /** Every second: forget the silent, repeat my presence now and then. */
  tick(now) {
    for (const [peer, e] of this.others) if (now - e.seen > EXPIRE) this.drop(peer);
    if (now - this.sentAt > HEARTBEAT) this.sendPresence();
  }

  lost() {
    for (const fn of this.lostHandlers) {
      try {
        fn();
      } catch (err) {
        console.warn(err);
      }
    }
  }
}

// ------------------------------------------------------------------ the relay

/**
 * Stays connected to every broker in the list at once and sends everything to all of
 * them. Two friends are together as long as they share at least one server: one
 * server being down, busy or blocked on someone's network doesn't split them up.
 */
class Relay {
  constructor(urls, uid) {
    this.urls = urls;
    this.uid = uid;
    this.peer = randomId(12);
    this.links = urls.map((url, i) => ({ i, url, mq: null, retry: 0, timer: 0, dialing: false }));
    this.rooms = new Map();
    this.state = 'connecting'; // connecting | online | offline
    this.downSince = 0;
    this.stopped = false;
    this.seq = 0;
    this.onState = () => {};
    this.firstUp = null;
    this.timer = setInterval(() => this.tick(), 1000);
  }

  nextSeq() {
    this.seq = (this.seq % 9007199254740000) + 1;
    return this.seq;
  }

  /** Connected to at least one server. */
  isOpen() {
    return this.links.some((l) => l.mq && l.mq.open);
  }

  /** How many of the servers we're connected to, for the Online panel. */
  servers() {
    return { up: this.links.filter((l) => l.mq && l.mq.open).length, of: this.links.length };
  }

  publish(topic, text) {
    let ok = false;
    for (const l of this.links) if (l.mq && l.mq.open && l.mq.publish(topic, text)) ok = true;
    return ok;
  }

  /** Dial every server at once. True as soon as one answers; false if none does. The rest keep trying. */
  start() {
    return new Promise((resolve) => {
      this.firstUp = resolve;
      let left = this.links.length;
      for (const l of this.links) {
        this.dial(l).then((ok) => {
          if (ok) return;
          left--;
          if (this.stopped || (left === 0 && !this.isOpen())) {
            if (this.firstUp === resolve) {
              this.firstUp = null;
              resolve(false);
            }
            return;
          }
          this.later(l);
        });
      }
    });
  }

  async dial(l) {
    if (l.mq || l.dialing || this.stopped) return !!l.mq;
    l.dialing = true;
    const mq = new Mqtt(l.url, 'lmb-' + this.peer + '-' + randomId(4), { topic: PREFIX + '_bye/' + this.peer, payload: this.uid });
    try {
      await mq.connect();
    } catch {
      l.dialing = false;
      return false;
    }
    l.dialing = false;
    if (this.stopped) {
      mq.close();
      return false;
    }
    l.mq = mq;
    l.retry = 0;
    mq.onMessage = (topic, text) => this.route(topic, text, l.i);
    mq.onClose = () => this.dropped(l, mq);
    mq.subscribe(PREFIX + '_bye/+');
    for (const r of this.rooms.values()) mq.subscribe(r.base + '#');
    for (const r of this.rooms.values()) if (Object.keys(r.mine).length) r.sendPresence();
    this.downSince = 0;
    this.setState('online');
    if (this.firstUp) {
      const done = this.firstUp;
      this.firstUp = null;
      done(true);
    }
    return true;
  }

  /** Try this server again in a while (longer each time it fails, up to 20 s). */
  later(l) {
    if (this.stopped || l.timer || l.mq) return;
    const wait = Math.min(20000, 1000 * 2 ** l.retry++);
    l.timer = setTimeout(async () => {
      l.timer = 0;
      if (this.stopped || l.mq) return;
      if (!(await this.dial(l))) this.later(l);
    }, wait);
  }

  setState(st) {
    if (st === this.state) return;
    this.state = st;
    this.onState(st);
  }

  dropped(l, mq) {
    if (l.mq !== mq) return;
    l.mq = null;
    if (this.stopped) return;
    if (!this.isOpen()) {
      if (!this.downSince) this.downSince = Date.now();
      this.setState('connecting');
    }
    this.later(l);
  }

  route(topic, text, li) {
    if (!topic.startsWith(PREFIX)) return;
    const parts = topic.slice(PREFIX.length).split('/');
    if (parts[0] === '_bye') {
      const peer = parts[1];
      if (parts.length !== 2 || !PEER_RE.test(peer) || peer === this.peer) return;
      for (const r of this.rooms.values()) r.bye(peer, text, li);
      return;
    }
    if (parts.length !== 3) return;
    const [seg, kind, peer] = parts;
    if (!PEER_RE.test(peer) || peer === this.peer || !'pex'.includes(kind) || kind.length !== 1) return;
    const r = this.rooms.get(seg === LOBBY ? '' : seg);
    if (r) r.got(kind, peer, text, li);
  }

  room(name) {
    let r = this.rooms.get(name);
    if (r) return r;
    r = new RelayRoom(this, name);
    if (name) r.join = () => Promise.reject(new Error('only the lobby can open rooms'));
    this.rooms.set(name, r);
    for (const l of this.links) if (l.mq && l.mq.open) l.mq.subscribe(r.base + '#');
    // No announcement yet: the game sets its presence straight away, and an empty one
    // would show up for a moment as a nameless "Player".
    return r;
  }

  async join(name) {
    if (!ROOM_RE.test(String(name))) throw new Error('bad room name');
    return this.room(name);
  }

  leave(r) {
    if (r.gone) return;
    this.publish(r.base + 'x/' + this.peer, JSON.stringify({ b: this.uid }));
    for (const l of this.links) if (l.mq && l.mq.open) l.mq.unsubscribe(r.base + '#');
    r.gone = true;
    clearTimeout(r.notifyTimer);
    clearTimeout(r.replyTimer);
    this.rooms.delete(r.name);
  }

  tick() {
    const now = Date.now();
    if (this.isOpen()) for (const r of this.rooms.values()) r.tick(now);
    else for (const r of this.rooms.values()) for (const [peer, e] of r.others) if (now - e.seen > EXPIRE) r.drop(peer);
    if (this.downSince && now - this.downSince > LOST_AFTER) {
      this.downSince = now; // tell them once per stretch
      for (const r of [...this.rooms.values()]) r.lost();
    }
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    for (const r of [...this.rooms.values()]) this.leave(r);
    for (const l of this.links) {
      clearTimeout(l.timer);
      l.timer = 0;
      if (l.mq) l.mq.close();
      l.mq = null;
    }
    this.setState('offline');
  }
}

/**
 * Connect to the public brokers (all of them, see Relay). Resolves with { relay, lobby }
 * (lobby has the room API plus join()), or null when no broker can be reached.
 */
export async function openRelay({ urls = BROKERS, uid = localUid(), onState } = {}) {
  const relay = new Relay(urls, uid);
  if (onState) relay.onState = onState;
  const lobby = relay.room('');
  if (!(await relay.start())) {
    relay.stop();
    return null;
  }
  return { relay, lobby };
}
