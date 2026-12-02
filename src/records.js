/**
 * Your personal bests on each map, kept in this browser (localStorage). They count in
 * every mode: shows, ranked or not, party matches and practice.
 *
 *   race:     plays, times qualified, best time to the finish, best place
 *   survival: plays, times survived
 *   final:    plays, Golden Stars grabbed, fastest grab
 *
 * Plus how many whole shows you've played and how many crowns (shows won) you have.
 */
const KEY = 'lmaobeans-records';

const blank = () => ({ plays: 0, done: 0, bestTime: null, bestPlace: null });
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : null);

/** 41.23 -> "0:41.2" */
export function fmtBest(s) {
  if (!Number.isFinite(s)) return '–';
  const t = Math.round(s * 10) / 10;
  const m = Math.floor(t / 60);
  const r = (t - m * 60).toFixed(1);
  return `${m}:${r.length < 4 ? '0' : ''}${r}`;
}

export class Records {
  constructor() {
    this.data = this.load();
  }

  load() {
    const empty = { maps: {}, shows: 0, crowns: 0 };
    try {
      const j = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!j || typeof j !== 'object' || !j.maps || typeof j.maps !== 'object') return empty;
      const maps = {};
      for (const [id, r] of Object.entries(j.maps)) {
        if (!/^[a-z0-9-]{1,40}$/.test(id) || !r || typeof r !== 'object') continue;
        maps[id] = {
          plays: Math.max(0, Math.floor(Number(r.plays)) || 0),
          done: Math.max(0, Math.floor(Number(r.done)) || 0),
          bestTime: num(r.bestTime),
          bestPlace: num(r.bestPlace),
        };
      }
      // Sundae Split used to be called Banana Split: keep its records.
      if (maps['banana-split'] && !maps['sundae-split']) maps['sundae-split'] = maps['banana-split'];
      delete maps['banana-split'];
      return { maps, shows: Math.max(0, Math.floor(Number(j.shows)) || 0), crowns: Math.max(0, Math.floor(Number(j.crowns)) || 0) };
    } catch {
      return empty;
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* storage full or blocked: records last until the page closes */
    }
  }

  get(id) {
    return { ...blank(), ...(this.data.maps[id] || {}) };
  }

  edit(id, fn) {
    const r = this.get(id);
    const out = fn(r);
    this.data.maps[id] = r;
    this.save();
    return out;
  }

  /** You started a round on this map. */
  played(id) {
    this.edit(id, (r) => r.plays++);
  }

  /**
   * You reached the finish (race) or grabbed the star (final, `place` 1). `time` can be
   * null when the round's clock ran out. Says which bests you just beat.
   */
  finished(id, time, place) {
    return this.edit(id, (r) => {
      r.done++;
      const best = { time: false, place: false, first: r.done === 1 };
      if (Number.isFinite(time) && time > 0 && (r.bestTime === null || time < r.bestTime - 0.05)) {
        best.time = r.bestTime !== null;
        r.bestTime = Math.round(time * 100) / 100;
      }
      if (Number.isFinite(place) && place > 0 && (r.bestPlace === null || place < r.bestPlace)) {
        best.place = r.bestPlace !== null;
        r.bestPlace = place;
      }
      return best;
    });
  }

  /** You lasted to the end of a survival round. */
  survived(id) {
    this.edit(id, (r) => r.done++);
  }

  /** A whole show finished (practice rounds don't count). */
  show(won) {
    this.data.shows++;
    if (won) this.data.crowns++;
    this.save();
  }

  /** One line about your best on a map, for the practice cards and the player card. */
  summary(id, kind) {
    const r = this.get(id);
    if (!r.plays) return 'Not played yet';
    if (kind === 'race') {
      const q = `Qualified ${r.done} of ${r.plays}`;
      return r.bestTime === null ? q : `Best ${fmtBest(r.bestTime)} · Place #${r.bestPlace} · ${q}`;
    }
    if (kind === 'survival') return `Survived ${r.done} of ${r.plays}`;
    const won = `Won ${r.done} of ${r.plays}`;
    return r.bestTime === null ? won : `Fastest ${fmtBest(r.bestTime)} · ${won}`;
  }
}
