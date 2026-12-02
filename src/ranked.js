/**
 * Ranked mode: tiers, RP rules and where your rank is saved.
 *
 * Every ranked match starts with an entry cost (your match RP starts negative),
 * then each round pays out RP for how well you did. Divisions run IV → I inside
 * each tier, and Master is the top: no ladder above it.
 */

export const TIERS = [
  { name: 'Bronze', color: '#d08a4f', dark: '#8a5129', div: 100, entry: 8 },
  { name: 'Silver', color: '#b9c6d8', dark: '#6d7d94', div: 150, entry: 15 },
  { name: 'Gold', color: '#f7c948', dark: '#b8860b', div: 200, entry: 24 },
  { name: 'Platinum', color: '#47cdb9', dark: '#1d8a7a', div: 250, entry: 32 },
  { name: 'Diamond', color: '#6b97ff', dark: '#3456c9', div: 300, entry: 42 },
  { name: 'Master', color: '#b866ff', dark: '#7330b8', div: 0, entry: 52 },
];

const DIV_NAMES = ['IV', 'III', 'II', 'I'];

// RP where each tier starts: Bronze 0, Silver 400, Gold 1000, Platinum 1800, Diamond 2800, Master 4000.
let acc = 0;
for (const t of TIERS) {
  t.start = acc;
  acc += t.div * 4;
}
export const MASTER_RP = TIERS[TIERS.length - 1].start;

/** Everything about the rank a given RP total puts you in. */
export function rankOf(rp) {
  rp = Math.max(0, Math.floor(rp || 0));
  let ti = 0;
  while (ti < TIERS.length - 1 && rp >= TIERS[ti + 1].start) ti++;
  const t = TIERS[ti];
  if (!t.div) {
    return { ti, tier: t, div: 0, name: t.name, floor: t.start, next: null, progress: 1, tierFloor: t.start, entry: t.entry, rp };
  }
  const div = Math.min(3, Math.floor((rp - t.start) / t.div));
  const floor = t.start + div * t.div;
  return {
    ti,
    tier: t,
    div,
    name: `${t.name} ${DIV_NAMES[div]}`,
    floor,
    next: floor + t.div,
    progress: (rp - floor) / t.div,
    tierFloor: t.start,
    entry: t.entry,
    rp,
  };
}

/** Name of the division after this one ("Gold II", or "Master"). */
export function nextName(rank) {
  if (rank.next === null) return null;
  return rankOf(rank.next).name;
}

// ------------------------------------------------------------------ RP per round

export const RP = {
  qualify: 15,
  placeBonus: [15, 12, 10, 6, 6, 3, 3, 3, 3, 3], // 1st … 10th place in a race
  checkpoint: 1, // per checkpoint reached when you miss the cut
  survive: 25,
  outlast: 2, // per player you outlasted before falling
  win: 80,
  finalist: 10,
};

export function raceRP(place) {
  return RP.qualify + (RP.placeBonus[place - 1] || 0);
}

/** "+25" / "−8" (a real minus sign). */
export function fmtRP(n) {
  return (n < 0 ? '\u2212' : '+') + Math.abs(n).toLocaleString('en-US');
}

// ------------------------------------------------------------------ saving

const KEY = 'wobble-rumble-ranked';
const blank = () => ({ rp: 0, matches: 0, wins: 0, peak: 0, updated: 0 });

function clean(r) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
  if (!r || typeof r !== 'object') return blank();
  return { rp: n(r.rp), matches: n(r.matches), wins: n(r.wins), peak: n(r.peak), updated: n(r.updated) };
}

function readLocal() {
  try {
    const s = localStorage.getItem(KEY);
    return s ? clean(JSON.parse(s)) : null;
  } catch {
    return null;
  }
}

function writeLocal(r) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* storage unavailable: the cloud copy (if any) still has it */
  }
}

/** The record that has seen more play wins when the two copies disagree. */
function newer(a, b) {
  return a.matches > b.matches || (a.matches === b.matches && a.updated > b.updated);
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/**
 * Your ranked record. Inside Claude it's kept in your account (private to you);
 * anywhere else, or if that isn't available, it's kept in this browser.
 */
export class RankedStore {
  constructor() {
    this.rec = readLocal() || blank();
    this.doc = null;
    this.where = 'browser';
    this.listeners = [];
    this.writing = Promise.resolve();
    this.connect();
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this.rec);
  }

  get rank() {
    return rankOf(this.rec.rp);
  }

  async connect() {
    let c = globalThis.claude;
    if (!c || typeof c.use !== 'function') {
      // The host may attach a moment after the page starts.
      await new Promise((r) => setTimeout(r, 1500));
      c = globalThis.claude;
      if (!c || typeof c.use !== 'function') return;
    }
    try {
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
      if (!db || !user) return;
      const id = await withTimeout(user.id(), 10000);
      if (!id) return;
      const doc = db.doc(`data/users/${id}/ranked`);
      const snap = await withTimeout(doc.get(), 10000);
      const remote = snap.exists ? clean(snap.data()) : null;
      this.doc = doc;
      this.where = 'account';
      if (remote && newer(remote, this.rec)) {
        this.rec = remote;
        writeLocal(remote);
      } else if (!remote || newer(this.rec, remote)) {
        this.push();
      }
      this.emit();
    } catch (err) {
      console.warn('Ranked: using browser storage', err);
    }
  }

  push() {
    if (!this.doc) return;
    const doc = this.doc;
    const data = { ...this.rec };
    this.writing = this.writing
      .then(() => doc.set(data))
      .catch((err) => {
        // View-only viewers can't write; keep going in this browser.
        console.warn('Ranked: could not save to account', err);
        const transient = err && (err.code === 'unavailable' || err.code === 'resource_exhausted');
        if (!transient) {
          this.doc = null;
          this.where = 'browser';
        }
      });
  }

  save() {
    this.rec.updated = Date.now();
    this.rec.peak = Math.max(this.rec.peak, this.rec.rp);
    writeLocal(this.rec);
    this.push();
    this.emit();
  }

  /** Add (or take away) RP, never dropping below `floor`. Returns the change actually applied. */
  apply(delta, floor = 0) {
    const before = this.rec.rp;
    this.rec.rp = Math.max(Math.min(floor, before), before + delta);
    this.save();
    return this.rec.rp - before;
  }

  startMatch() {
    this.rec.matches++;
  }

  addWin() {
    this.rec.wins++;
    this.save();
  }
}

// ------------------------------------------------------------------ badge art

/** An SVG tier badge. Bronze–Gold get 1–3 chevrons, Platinum and Diamond a gem, Master a crown. */
export function badgeSVG(ti, size = 40) {
  const t = TIERS[ti];
  const shield = 'M20 2 L36 8 V20 C36 30 29 36 20 39 C11 36 4 30 4 20 V8 Z';
  let emblem = '';
  if (ti <= 2) {
    for (let i = 0; i <= ti; i++) {
      const y = 25 - i * 6 + ti * 3;
      emblem += `<path d="M12 ${y} L20 ${y - 5} L28 ${y}" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
  } else if (ti <= 4) {
    const s = ti === 4 ? 1.15 : 1;
    emblem = `<g transform="translate(20 21) scale(${s})"><path d="M0 -9 L8 -2 L0 10 L-8 -2 Z" fill="#fff"/><path d="M-8 -2 H8 M-3 -2 L0 10 L3 -2 M-3 -2 L0 -9 L3 -2" fill="none" stroke="${t.dark}" stroke-width="1.2" stroke-linejoin="round"/></g>`;
  } else {
    emblem = `<path d="M10 27 L8 13 L14.5 19 L20 10 L25.5 19 L32 13 L30 27 Z" fill="#fff" stroke="${t.dark}" stroke-width="1.2" stroke-linejoin="round"/><circle cx="20" cy="22" r="2.2" fill="${t.color}"/>`;
  }
  return (
    `<svg class="badge" viewBox="0 0 40 41" width="${size}" height="${size}" aria-hidden="true">` +
    `<path d="${shield}" fill="${t.color}" stroke="${t.dark}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<path d="M20 6 L32 10.5 V20 C32 22 31.6 24 30.8 25.8 C26 18 14 14 8 14 V10.5 Z" fill="#fff" opacity="0.28"/>` +
    emblem +
    `</svg>`
  );
}
