import * as THREE from 'three';
import { clamp, lerp, rand, pick, dampAngle } from './utils.js';

const _p = new THREE.Vector3();

/**
 * Bot controller. Each frame it writes the character's desired move direction and
 * requests jumps / dives, exactly like the player's input would.
 */
export class Brain {
  constructor(char, level, mode = null) {
    this.c = char;
    this.L = level;
    this.mode = mode || level.type;
    this.skill = char.participant.skill ?? 0.6;
    this.lateral = rand(-1, 1);
    this.wp = 0;
    this.dir = new THREE.Vector3(0, 0, 1);
    this.think = rand(0, 0.2);
    this.brake = 0;
    this.brakeTime = 0;
    this.commit = 0;
    this.waiting = 0;
    this.edgeTimer = 0;
    this.holdEdge = false;
    this.bestZ = -Infinity;
    this.stuck = 0;
    this.dodge = 0;
    this.dodgeTimer = 0;
    this.hopTimer = rand(1, 4);
    this.goal = null;
    this.retarget = 0;
    this.react = 0;
    this.pending = false;
    this.idle = 0;
  }

  onRespawn() {
    const cp = this.L.checkpoints[this.c.checkpoint];
    this.wp = cp ? cp.wp : 0;
    this.lateral = rand(-1, 1);
    this.waiting = 0;
    this.brake = 0;
    this.brakeTime = 0;
    this.commit = 0;
    this.holdEdge = false;
    this.bestZ = -Infinity;
    this.stuck = 0;
  }

  update(dt) {
    const c = this.c;
    c.move.set(0, 0, 0);
    if (!c.active || c.frozen || c.eliminated) return;
    if (this.mode === 'menu' || this.mode === 'preview') this.updateMenu(dt);
    else if (this.mode === 'lobby') this.updateLobby(dt);
    else if (this.mode === 'survival') this.updateSurvival(dt);
    else if (c.finished) this.updateCelebrate(dt);
    else this.updateRace(dt);
  }

  // ---------------------------------------------------------------- race / final

  updateRace(dt) {
    const c = this.c;
    const L = this.L;
    const wps = L.waypoints;
    const t = L.time;
    if (c.state === 'stun') return;

    while (this.wp < wps.length - 1 && c.pos.z > wps[this.wp].z - (wps[this.wp].reach ?? 0.8)) this.wp++;
    const w = wps[this.wp];
    const tx = w.dyn ? w.dyn(c, t + 0.6) : w.x + this.lateral * (w.w ?? 0);
    const dir = this.dir.set(tx - c.pos.x, 0, w.z - c.pos.z);
    const dist = dir.length();
    if (dist < 0.3) dir.set(0, 0, 1);
    else dir.divideScalar(dist);

    this.think -= dt;
    this.brake -= dt;
    this.commit -= dt;
    this.brakeTime = this.brake > 0 ? this.brakeTime + dt : Math.max(0, this.brakeTime - dt * 0.4);
    this.dodgeTimer -= dt;
    if (this.dodgeTimer <= 0) this.dodge = 0;
    if (this.dodge) {
      dir.x += this.dodge * 1.3;
      dir.normalize();
    }

    if (this.think <= 0) {
      this.think = lerp(0.22, 0.07, this.skill) * rand(0.8, 1.25);
      this.checkHazards();
      this.checkBalls();
    }

    let moveScale = 1;
    const feet = c.pos.y - c.radius;
    if (c.grounded && c.state === 'normal') {
      const hs = Math.hypot(c.vel.x, c.vel.z);
      const pd = 0.9 + hs * 0.12;
      const g = L.world.groundAt(c.pos.x + dir.x * pd, feet + 2.2, c.pos.z + dir.z * pd, 8);
      if (!g || g.y < feet - 1.2) {
        // A gap ahead: only jump if we expect to land on something.
        this.waiting += dt;
        this.edgeTimer -= dt;
        if (this.edgeTimer <= 0) {
          this.edgeTimer = lerp(0.25, 0.08, this.skill);
          const d = clamp(dist, 2.5, 4.6);
          const lg = L.world.groundAt(c.pos.x + dir.x * d, feet + 3, c.pos.z + dir.z * d, 7, t + 0.62);
          const ok = lg && lg.y > feet - 3.5 && lg.y < feet + 1.4;
          const reckless = Math.random() < 0.03 * (1 - this.skill);
          if (ok || reckless || this.waiting > 2.5 + this.skill * 2) {
            c.jump();
            this.waiting = 0;
            this.holdEdge = false;
          } else this.holdEdge = true;
        }
        if (this.holdEdge) moveScale = 0;
      } else {
        this.holdEdge = false;
        this.waiting = 0;
        this.edgeTimer = 0;
        // Step up onto something higher (but not a gentle ramp).
        if (g.y > feet + 0.3 + pd * 0.25 && g.y < feet + 1.7) c.jump();
      }
    }
    if (this.brake > 0) moveScale = 0;

    this.hopTimer -= dt;
    if (this.hopTimer <= 0) {
      this.hopTimer = rand(3, 9);
      if (Math.random() < 0.2) c.jump();
    }
    if (L.finishZ !== undefined && c.grounded && Math.abs(L.finishZ - c.pos.z) < 3.5 && Math.random() < dt * 1.5) c.dive();

    if (c.pos.z > this.bestZ + 0.5) {
      this.bestZ = c.pos.z;
      this.stuck = 0;
    } else if (!this.holdEdge && this.brake <= 0) {
      this.stuck += dt;
      if (this.stuck > 4) {
        this.stuck = 1.5;
        this.lateral = rand(-1, 1);
        c.jump();
      }
    }
    c.move.copy(dir).multiplyScalar(moveScale);
  }

  checkHazards() {
    const c = this.c;
    const w = this.L.world;
    const t = this.L.time;
    if (!c.grounded || c.state !== 'normal' || this.commit > 0) return;
    const feet = c.pos.y - c.radius;
    for (const la of [0.18, 0.36]) {
      _p.set(c.pos.x + this.dir.x * c.speed * la, c.pos.y, c.pos.z + this.dir.z * c.speed * la);
      const h = w.hazardAt(_p, c.radius + 0.15, t + la);
      if (!h) continue;
      if (h.top - feet < 1.3) {
        if (Math.random() < 0.45 + 0.5 * this.skill) c.jump();
        return;
      }
      // Already in its path: pushing on is safer than stopping.
      if (w.hazardAt(c.pos, c.radius + 0.1, t + la)) return;
      // A tall hazard ahead. Sidestep into a lane that stays clear while we cross.
      const s = this.lateral >= 0 ? 1 : -1;
      for (const off of [1.8 * s, -1.8 * s, 3.4 * s, -3.4 * s]) {
        if (Math.random() > 0.35 + 0.6 * this.skill) break;
        if (this.laneClear(off, 0.8)) {
          this.dodge = Math.sign(off);
          this.dodgeTimer = Math.abs(off) / 5.5;
          return;
        }
      }
      // Nothing clear: wait for a gap, but not forever.
      if (this.brakeTime > 1.2 + this.skill * 1.8) {
        this.brakeTime = 0;
        this.commit = 0.9;
        return;
      }
      this.brake = 0.2 + rand(0, 0.15);
      return;
    }
  }

  /** Would running on, shifted sideways by `off`, stay clear of hazards for `span` seconds? */
  laneClear(off, span) {
    const c = this.c;
    const w = this.L.world;
    const t = this.L.time;
    const sp = c.speed;
    const ex = c.pos.x + off;
    const ez = c.pos.z + this.dir.z * 1.5;
    const g = w.groundAt(ex, c.pos.y + 1, ez, 3, t + 0.3);
    if (!g || g.y < c.pos.y - c.radius - 0.8) return false;
    for (let k = 1; k <= 7; k++) {
      const tk = (k / 7) * span;
      const shift = off * Math.min(1, tk / 0.35);
      _p.set(c.pos.x + this.dir.x * sp * tk + shift, c.pos.y, c.pos.z + this.dir.z * sp * tk);
      if (w.hazardAt(_p, c.radius + 0.12, t + tk)) return false;
    }
    return true;
  }

  checkBalls() {
    const c = this.c;
    const balls = this.L.balls;
    if (!balls || !balls.length) return;
    for (const b of balls) {
      const dz = b.pos.z - c.pos.z;
      const dx = b.pos.x - c.pos.x;
      if (dz > -1 && dz < 10 && Math.abs(dx) < b.r + 1.4 && b.vel.z < -1 && Math.abs(b.pos.y - c.pos.y) < 3) {
        if (Math.random() < 0.3 + 0.6 * this.skill) {
          this.dodge = dx > 0 ? -1 : 1;
          if (Math.abs(c.pos.x + this.dodge * 2.5) > 6.5) this.dodge = -this.dodge;
          this.dodgeTimer = 0.6;
        }
        return;
      }
    }
  }

  updateCelebrate(dt) {
    const c = this.c;
    const A = this.L.finishArea;
    if (!A) return;
    this.retarget -= dt;
    if (!this.goal || this.retarget <= 0) {
      this.goal = new THREE.Vector3(rand(A.x0, A.x1), 0, rand(A.z0, A.z1));
      this.retarget = rand(2, 5);
    }
    const dx = this.goal.x - c.pos.x;
    const dz = this.goal.z - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.8) c.move.set((dx / d) * 0.6, 0, (dz / d) * 0.6);
    this.hopTimer -= dt;
    if (this.hopTimer <= 0) {
      this.hopTimer = rand(0.8, 3);
      c.jump();
    }
  }

  // ---------------------------------------------------------------- survival

  updateSurvival(dt) {
    const c = this.c;
    const L = this.L;
    if (c.state === 'stun') return;
    this.retarget -= dt;
    this.react -= dt;

    const here = L.tileAt(c.pos.x, c.pos.z);
    const dangerHere = !here || here.state !== 'solid' || L.meteorDanger(c.pos.x, c.pos.z) > 0;
    if (dangerHere && !this.pending) {
      this.pending = true;
      this.react = lerp(0.6, 0.12, this.skill) * rand(0.7, 1.3);
    }
    if (this.retarget <= 0 || !this.goal || (this.pending && this.react <= 0) || L.pointDanger(this.goal.x, this.goal.z) > 0.5) {
      this.pickGoal();
      this.pending = false;
    }

    const dx = this.goal.x - c.pos.x;
    const dz = this.goal.z - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) {
      c.move.set(0, 0, 0);
    } else {
      const s = d < 1.5 ? 0.5 : 1;
      this.dir.set(dx / d, 0, dz / d);
      c.move.copy(this.dir).multiplyScalar(s);
      if (c.grounded && c.state === 'normal') {
        const feet = c.pos.y - c.radius;
        const g = L.world.groundAt(c.pos.x + this.dir.x * 1.2, feet + 2, c.pos.z + this.dir.z * 1.2, 4);
        // A higher step ahead on a map with stacked floors: hop up onto it.
        if (L.steps && g && g.y > feet + 0.35 && g.y < feet + 1.7) c.jump();
        if (!g) {
          const dd = clamp(d, 2, 4.2);
          const lg = L.world.groundAt(c.pos.x + this.dir.x * dd, feet + 2, c.pos.z + this.dir.z * dd, 4);
          if (lg && Math.random() < 0.5 + this.skill * 0.5) c.jump();
          else {
            c.move.set(0, 0, 0);
            this.retarget = Math.min(this.retarget, 0.15);
          }
        }
      }
    }
    this.hopTimer -= dt;
    if (this.hopTimer <= 0) {
      this.hopTimer = rand(2, 6);
      if (Math.random() < 0.3) c.jump();
    }
  }

  pickGoal() {
    const c = this.c;
    const L = this.L;
    const solid = L.solidTiles();
    this.retarget = rand(1.2, 3.2) * (1.6 - this.skill * 0.6);
    if (!solid.length) {
      this.goal = c.pos.clone();
      return;
    }
    let best = null;
    let bestScore = -Infinity;
    const care = 0.5 + this.skill;
    for (let k = 0; k < 14; k++) {
      const t = solid[Math.floor(Math.random() * solid.length)];
      const dd = Math.hypot(t.x - c.pos.x, t.z - c.pos.z);
      if (dd > 12) continue;
      const score = -0.22 * dd - 0.2 * t.d - 6 * L.pointDanger(t.x, t.z) * care - 1.6 * this.pathRisk(t.x, t.z) * care + rand(0, 2.5);
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    if (!best) best = solid[Math.floor(Math.random() * solid.length)];
    this.goal = new THREE.Vector3(best.x + rand(-0.5, 0.5), 0, best.z + rand(-0.5, 0.5));
  }

  /** How much of the straight walk to (x, z) crosses missing or crumbling floor. */
  pathRisk(x, z) {
    const c = this.c;
    const L = this.L;
    const dx = x - c.pos.x;
    const dz = z - c.pos.z;
    const n = Math.min(12, Math.ceil(Math.hypot(dx, dz) / 1.2));
    let risk = 0;
    for (let k = 1; k < n; k++) {
      const t = L.tileAt(c.pos.x + (dx * k) / n, c.pos.z + (dz * k) / n);
      if (!t) risk += 2;
      else if (t.state !== 'solid') risk += 1;
    }
    return risk;
  }

  // ---------------------------------------------------------------- menu

  /** Lobby: wander about, stop for a bit, hop around and sometimes go play on a bounce pad. */
  updateLobby(dt) {
    const c = this.c;
    const L = this.L;
    this.hopTimer -= dt;
    this.retarget -= dt;
    if (c.state === 'stun') return;
    if (this.flopAt > 0) {
      this.flopAt -= dt;
      if (this.flopAt <= 0) c.jump(true);
    }
    if (this.idle > 0) {
      this.idle -= dt;
      if (this.hopTimer <= 0) {
        this.hopTimer = rand(1.2, 4);
        c.jump();
      }
      return;
    }
    const arrived = this.goal && Math.hypot(this.goal.x - c.pos.x, this.goal.z - c.pos.z) < 0.8;
    if (!this.goal || this.retarget <= 0 || arrived) {
      if (arrived && this.goalFlop) {
        // Made it to the jelly: show off a bellyflop on it.
        c.jump();
        this.flopAt = 0.3;
        this.idle = rand(0.8, 1.6);
        this.hopTimer = 2;
      } else if (arrived && Math.random() < 0.5) this.idle = rand(0.6, 2.4);
      const r = Math.random();
      this.goalFlop = !!L.flopSpot && r < 0.14;
      if (this.goalFlop) this.goal = L.flopSpot.clone().add(this.dir.set(rand(-1.6, 1.6), 0, rand(-1.6, 1.6)));
      else this.goal = L.pads && r < 0.42 ? pick(L.pads).clone() : L.randomSpot();
      this.retarget = rand(2.5, 6);
    }
    const dx = this.goal.x - c.pos.x;
    const dz = this.goal.z - c.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    c.move.set((dx / d) * 0.8, 0, (dz / d) * 0.8);
    if (this.hopTimer <= 0) {
      this.hopTimer = rand(2, 6);
      if (Math.random() < 0.2) c.dive();
      else {
        c.jump();
        // Now and then, show off a bellyflop.
        if (Math.random() < 0.25) this.flopAt = 0.32;
      }
    }
  }

  updateMenu(dt) {
    const c = this.c;
    this.hopTimer -= dt;
    if (this.mode === 'preview') {
      // Party members on the menu stage drift back to their spot after a bump.
      const h = this.home;
      const hd = h ? Math.hypot(h.x - c.pos.x, h.z - c.pos.z) : 0;
      if (hd > 0.35 && c.state !== 'stun') {
        c.move.set(((h.x - c.pos.x) / hd) * 0.6, 0, ((h.z - c.pos.z) / hd) * 0.6);
        return;
      }
      c.move.set(0, 0, 0);
      c.facing = dampAngle(c.facing, c === c.game.preview ? c.game.previewFace : 0, 4, dt);
      if (this.hopTimer <= 0) {
        this.hopTimer = rand(2.5, 5);
        c.jump();
      }
      return;
    }
    this.retarget -= dt;
    if (!this.goal || this.retarget <= 0 || Math.hypot(this.goal.x - c.pos.x, this.goal.z - c.pos.z) < 0.7) {
      // Mill about behind the player's peanut so nobody walks in front of the camera.
      const a = rand(Math.PI * 1.08, Math.PI * 1.92);
      const r = rand(4.5, 7.8);
      this.goal = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      this.retarget = rand(2, 5);
    }
    if (c.state === 'stun') return;
    const dx = this.goal.x - c.pos.x;
    const dz = this.goal.z - c.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    c.move.set((dx / d) * 0.7, 0, (dz / d) * 0.7);
    if (this.hopTimer <= 0) {
      this.hopTimer = rand(1.5, 5);
      if (Math.random() < 0.15) c.dive();
      else c.jump();
    }
  }
}
