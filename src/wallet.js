import { ITEMS, itemFor, FREE_HATS } from './cosmetics.js';

/**
 * Your Beans (the in-game money) and the cosmetics you've bought, kept in this browser
 * (localStorage). You earn Beans at the end of every show (never in practice) and
 * spend them in the Shop.
 */
const KEY = 'lmaobeans-wallet';
const START = 200; // a little to spend on your first visit to the Shop
const MAX = 9999999;

/** What a show pays. */
export const EARN = { show: 15, round: 25, crown: 75, daily: 50 };

const DEAL_COUNT = 3;
const DEAL_OFF = 0.3;

/** "2026-12-03" in the player's own time zone: deals and the daily bonus turn over at their midnight. */
export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Today's deals: three items from three different slots, 30% off. The same for everyone on the same day. */
export function dailyDeals(day = dayKey()) {
  const rng = seeded(hashStr('deals:' + day));
  const pool = ITEMS.slice();
  const picks = [];
  const slots = new Set();
  while (picks.length < DEAL_COUNT && pool.length) {
    const i = Math.floor(rng() * pool.length);
    const it = pool.splice(i, 1)[0];
    if (slots.has(it.slot)) continue;
    slots.add(it.slot);
    picks.push({ item: it, price: Math.max(5, Math.round((it.price * (1 - DEAL_OFF)) / 5) * 5) });
  }
  return picks;
}

/** Milliseconds until the deals change (local midnight). */
export function msToNextDay(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}

const intIn = (v, lo, hi) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

export class Wallet {
  constructor() {
    this.data = this.load();
    this.listeners = new Set();
  }

  load() {
    const fresh = { beans: START, owned: [], lastDaily: '', earned: 0, spent: 0, v: 1 };
    try {
      const j = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!j || typeof j !== 'object') return fresh;
      const owned = Array.isArray(j.owned)
        ? [...new Set(j.owned.filter((k) => typeof k === 'string' && k.length < 40 && itemFor(...k.split(':'))))]
        : [];
      return {
        beans: intIn(j.beans, 0, MAX),
        owned,
        lastDaily: typeof j.lastDaily === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.lastDaily) ? j.lastDaily : '',
        earned: intIn(j.earned, 0, 1e9),
        spent: intIn(j.spent, 0, 1e9),
        v: 1,
      };
    } catch {
      return fresh;
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* storage blocked: Beans last until the page closes */
    }
    for (const fn of this.listeners) fn(this);
  }

  /** Call fn whenever the balance or the owned list changes. */
  onChange(fn) {
    this.listeners.add(fn);
  }

  get beans() {
    return this.data.beans;
  }

  /** 'none' and the free hats are always yours. */
  owns(slot, id) {
    if (!id || id === 'none') return true;
    if (slot === 'hat' && FREE_HATS.includes(id)) return true;
    return this.data.owned.includes(`${slot}:${id}`);
  }

  /** What an item costs today (deal price if it's one of today's deals). */
  priceOf(it) {
    const deal = dailyDeals().find((d) => d.item === it);
    return deal ? deal.price : it.price;
  }

  /** 'ok', 'owned', 'poor' or 'unknown'. */
  buy(slot, id) {
    const it = itemFor(slot, id);
    if (!it) return 'unknown';
    if (this.owns(slot, id)) return 'owned';
    const price = this.priceOf(it);
    if (this.data.beans < price) return 'poor';
    this.data.beans -= price;
    this.data.spent += price;
    this.data.owned.push(`${slot}:${id}`);
    this.save();
    return 'ok';
  }

  /**
   * Pays out for a finished show. cleared = rounds you got through, crown = you won it all.
   * Returns { total, lines: [[label, beans]], balance }.
   */
  payShow({ cleared = 0, crown = false } = {}) {
    const lines = [['Played a show', EARN.show]];
    const c = intIn(cleared, 0, 5);
    if (c) lines.push([`${c} round${c > 1 ? 's' : ''} cleared`, EARN.round * c]);
    if (crown) lines.push(['Crown!', EARN.crown]);
    const today = dayKey();
    if (this.data.lastDaily !== today) {
      this.data.lastDaily = today;
      lines.push(['First show today', EARN.daily]);
    }
    const total = lines.reduce((s, l) => s + l[1], 0);
    this.data.beans = Math.min(MAX, this.data.beans + total);
    this.data.earned += total;
    this.save();
    return { total, lines, balance: this.data.beans };
  }
}
