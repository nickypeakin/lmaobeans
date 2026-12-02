import * as THREE from 'three';
import { Input } from './input.js';
import { FollowCamera } from './camera.js';
import { Sound } from './audio.js';
import { Particles } from './particles.js';
import { Character, collideCharacters } from './character.js';
import { Brain } from './ai.js';
import { UI } from './ui.js';
import { updateEnvironment } from './env.js';
import { makeBots, COLORS } from './names.js';
import { RankedStore, rankOf, raceRP, RP, fmtRP, botLevel } from './ranked.js';
import { MenuStage } from './levels/menuStage.js';
import { Lobby } from './levels/lobby.js';
import { WobbleRun } from './levels/wobbleRun.js';
import { MeteorMayhem } from './levels/meteorMayhem.js';
import { SummitStar } from './levels/summitStar.js';
import { clamp, rand, pick, shuffle, formatTime, TAU } from './utils.js';

const ROUNDS = [
  { Level: WobbleRun, quota: (n) => Math.max(2, Math.round(n * 0.65)), goal: (q) => `Top ${q} qualify` },
  { Level: MeteorMayhem, quota: (n) => Math.max(1, Math.ceil(n / 2)), goal: (q) => `Survive! The round ends when ${q} remain` },
  { Level: SummitStar, quota: () => 1, goal: () => 'First to grab the Golden Star wins' },
];

const TOTAL_PLAYERS = 24;
const SETTINGS_KEY = 'wobble-rumble-settings';

function loadSettings() {
  const def = { name: 'You', color: '#ffd23f', hat: 'party', muted: false, mode: 'ranked' };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return def;
  }
}

function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings just won't persist */
  }
}

const _v = new THREE.Vector3();

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    const params = new URLSearchParams(location.search);
    this.auto = params.has('auto'); // debug: the player is driven by a bot
    this.timeScale = parseFloat(params.get('speed')) || 1;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2600);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#b9a6ff', 1.25);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#fff3dd', 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -38;
    sc.right = 38;
    sc.top = 38;
    sc.bottom = -38;
    sc.near = 1;
    sc.far = 180;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    this.sunOffset = new THREE.Vector3(-22, 60, -18);
    this.shadowFocus = new THREE.Vector3();

    this.input = new Input(canvas);
    this.cam = new FollowCamera(this.camera);
    this.sound = new Sound();
    this.particles = new Particles(this.scene);
    this.ui = new UI(this);

    this.settings = loadSettings();
    this.sound.muted = this.settings.muted;
    this.state = 'boot';
    this.stateTime = 0;
    this.paused = false;
    this.level = null;
    this.chars = [];
    this.participants = [];
    this.round = 0;
    this.playerChar = null;
    this.spectating = false;
    this.spectateTarget = null;
    this.spectateAt = null;
    this.autoNext = null;
    this.ignoreUnlock = false;
    this.ranked = new RankedStore();
    this.match = null; // the ranked match in progress, if any

    this.ui.buildMenu(this.settings, {
      onChange: (s) => {
        this.settings = s;
        saveSettings(s);
        this.ranked.setProfile(s);
        this.refreshPreview();
        this.refreshModes();
      },
      onMode: (m) => {
        this.settings.mode = m;
        saveSettings(this.settings);
        this.refreshModes();
        this.sound.init();
        this.sound.pop(0.5);
      },
      onPlay: () => this.enterLobby(),
    });
    this.ranked.setProfile(this.settings);
    this.menuShift = 0;
    this.refreshModes();
    this.ranked.onChange(() => {
      this.refreshModes();
      this.updateRankPill();
    });
    this.input.onUnlock = () => {
      if (this.ignoreUnlock) {
        this.ignoreUnlock = false;
        return;
      }
      if ((this.state === 'play' || this.state === 'countdown' || this.state === 'lobby') && !this.paused) this.togglePause();
    };
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.enterMenu();

    this.last = performance.now();
    this.frame = (t) => this.loop(t);
    requestAnimationFrame(this.frame);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Portrait screens get a taller field of view so the sides aren't cropped away.
    this.camera.fov = w / h < 1 ? 80 : 62;
    this.camera.updateProjectionMatrix();
  }

  loop(now) {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000) * this.timeScale;
    this.last = now;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  // ------------------------------------------------------------------ setup

  setLevel(level) {
    if (this.level) this.level.dispose();
    this.chars = [];
    this.playerChar = null;
    this.marker = null;
    this.winner = null;
    this.particles.clear();
    this.level = level;
    this.scene.add(level.group);
    this.scene.fog = level.fog || null;
    const L = level.lighting;
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
  }

  makeChar(p) {
    const c = new Character(this, p);
    this.level.group.add(c.root);
    this.chars.push(c);
    return c;
  }

  playerParticipant() {
    return {
      name: this.settings.name || 'You',
      color: this.settings.color,
      hat: this.settings.hat,
      accent: this.settings.color === '#ffd23f' ? '#ff5fa2' : '#ffd23f',
      isPlayer: true,
      speed: 7.6,
      skill: 0.85,
      out: false,
    };
  }

  enterMenu() {
    this.abandonMatch();
    this.paused = false;
    this.ui.hide('pause');
    this.ui.hide('results');
    this.ui.hideIntro();
    this.ui.setHud(false);
    this.ui.spectate(null);
    this.ui.lobbyMsg(null);
    this.ui.clearFeed();
    this.input.wantLock = false;
    this.releaseLock();
    this.setLevel(new MenuStage(this));
    this.state = 'menu';
    this.stateTime = 0;
    this.spectating = false;
    this.preview = this.makeChar(this.playerParticipant());
    this.preview.place(0, 1.2, 0, 0);
    this.preview.brain = new Brain(this.preview, this.level, 'preview');
    makeBots(7).forEach((p, i) => {
      const c = this.makeChar(p);
      const a = Math.PI * (1.1 + (0.8 * i) / 6); // behind your banana, away from the camera
      c.place(Math.cos(a) * 5.5, 0.6, Math.sin(a) * 5.5, rand(0, TAU));
      c.brain = new Brain(c, this.level, 'menu');
    });
    this.ui.show('menu');
  }

  refreshModes() {
    this.ui.renderModes(this.settings.mode, this.ranked.rank);
    this.ui.renderPlayerCard(this.settings, this.ranked.rec);
  }

  /** Bot difficulty for the next match: ranked lobbies match your tier and MMR. */
  lobbyLevel(ranked) {
    return ranked ? botLevel(this.ranked.rank, this.ranked.rec.mmr) : 0;
  }

  refreshPreview() {
    if (this.state !== 'menu' || !this.preview) return;
    const old = this.preview;
    const c = new Character(this, this.playerParticipant());
    this.level.group.add(c.root);
    c.place(old.pos.x, old.pos.y, old.pos.z, old.facing);
    c.brain = new Brain(c, this.level, 'preview');
    c.sqV = 6;
    this.chars[this.chars.indexOf(old)] = c;
    old.root.removeFromParent();
    old.root.traverse((o) => {
      if (o.material && !o.material.userData.shared) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    this.preview = c;
    this.sound.init();
    this.sound.pop(0.6);
  }

  // ------------------------------------------------------------------ lobby

  /** The pre-game lobby: run around while the other players drop in, then the tournament starts. */
  enterLobby() {
    this.sound.init();
    this.sound.setMuted(this.settings.muted);
    this.sound.startMusic();
    this.paused = false;
    this.ui.hide('menu');
    this.ui.openPanel(null);
    this.ui.hide('results');
    this.ui.hide('pause');
    this.ui.hideIntro();
    this.ui.clearFeed();
    this.ui.spectate(null);
    this.abandonMatch();
    this.setLevel(new Lobby(this));
    const L = this.level;
    const player = this.playerParticipant();
    this.lobbyRanked = this.settings.mode === 'ranked';
    const rank = this.ranked.rank;
    this.participants = [player];
    this.lobbyQueue = makeBots(TOTAL_PLAYERS - 1, [player.name], this.lobbyLevel(this.lobbyRanked));
    this.playerChar = this.makeChar(player);
    this.playerChar.place(0, 0.6, 12.4, Math.PI);
    if (this.auto) this.playerChar.brain = new Brain(this.playerChar, L, 'lobby');
    for (let i = 0; i < 5; i++) this.lobbyJoin(false);
    this.lobbyJoinT = 1.2;
    this.lobbyCountdown = null;
    this.lastCount = 0;
    this.spectating = false;
    this.spectateAt = null;
    this.state = 'lobby';
    this.stateTime = 0;
    this.ui.setHud(true);
    this.ui.hint(true);
    this.ui.lobbyMsg(
      this.lobbyRanked
        ? `Ranked · ${rank.name} · Entry ${fmtRP(-rank.entry)} RP · press Enter to start now`
        : 'Unranked · explore while players join · press Enter to start now',
    );
    this.updateRankPill();
    this.input.wantLock = true;
    this.cam.snap(this.playerChar.pos, Math.PI);
    this.cam.pitch = 0.3;
    this.updateLobbyHud();
  }

  lobbyJoin(drop = true, quiet = false) {
    const p = this.lobbyQueue.shift();
    if (!p) return;
    this.participants.push(p);
    const c = this.makeChar(p);
    const spot = this.level.randomSpot();
    c.place(spot.x, drop ? rand(8, 12) : 0.6, spot.z, rand(0, TAU));
    c.brain = new Brain(c, this.level, 'lobby');
    if (drop && !quiet) {
      this.ui.feed(`${p.name} joined`, p.color);
      this.sfx('pop', c);
    }
  }

  updateLobby(dt) {
    const L = this.level;
    for (const c of this.chars) {
      if (c.pos.y > L.killY) continue;
      const s = L.randomSpot();
      c.place(s.x, 7, s.z, c.facing);
      c.invuln = 1;
      if (c.brain) c.brain.goal = null;
      if (c.isPlayer) this.sound.pop();
    }
    if (this.lobbyCountdown === null) {
      const rush = this.input.pressed('Enter');
      if (rush) while (this.lobbyQueue.length) this.lobbyJoin(true, true);
      this.lobbyJoinT -= dt;
      if (this.lobbyJoinT <= 0 && this.lobbyQueue.length) {
        this.lobbyJoin(true);
        this.lobbyJoinT = rand(0.35, 1.0);
      }
      if (!this.lobbyQueue.length) {
        this.lobbyCountdown = rush ? 3.5 : 6;
        this.lastCount = 0;
        this.ui.big('LOBBY FULL!', { cls: 'good', dur: 1.6, sub: 'Get ready…' });
        this.ui.lobbyMsg('Round 1 is about to start!');
        this.sound.qualify();
      }
    } else {
      this.lobbyCountdown -= dt;
      const n = Math.ceil(this.lobbyCountdown);
      if (n <= 3 && n > 0 && n !== this.lastCount) {
        this.lastCount = n;
        this.ui.big(String(n), { cls: 'count', dur: 0.9 });
        this.sound.beep(false);
      }
      if (this.lobbyCountdown <= 0) {
        this.startTournament();
        return;
      }
    }
    this.updateLobbyHud();
  }

  updateLobbyHud() {
    const timer = this.lobbyCountdown === null ? 'Waiting' : formatTime(this.lobbyCountdown);
    this.ui.setTop(this.lobbyRanked ? 'Ranked lobby' : 'Unranked lobby', `Players ${this.participants.length} / ${TOTAL_PLAYERS}`, timer);
  }

  startTournament() {
    this.sound.init();
    this.sound.setMuted(this.settings.muted);
    this.sound.startMusic();
    const ranked = this.state === 'lobby' ? this.lobbyRanked : this.settings.mode === 'ranked';
    if (this.state === 'lobby' && this.participants.length === TOTAL_PLAYERS) {
      for (const p of this.participants) p.out = false;
    } else {
      const player = this.playerParticipant();
      this.participants = [player, ...makeBots(TOTAL_PLAYERS - 1, [player.name], this.lobbyLevel(ranked))];
    }
    this.ui.lobbyMsg(null);
    this.match = null;
    if (ranked) this.beginMatch();
    this.round = 0;
    this.ui.hide('menu');
    this.ui.hide('results');
    this.startRound();
  }

  startRound() {
    const def = ROUNDS[this.round];
    this.setLevel(new def.Level(this));
    const L = this.level;
    const alive = this.participants.filter((p) => !p.out);
    this.quota = Math.min(def.quota(alive.length), alive.length);
    shuffle(alive.slice()).forEach((p, i) => {
      const c = this.makeChar(p);
      const s = L.spawns[i % L.spawns.length];
      c.place(s.x, s.y, s.z, s.facing ?? 0);
      c.frozen = true;
      if (!p.isPlayer || this.auto) c.brain = new Brain(c, L);
      if (p.isPlayer) this.playerChar = c;
    });
    this.spectating = !this.playerChar;
    if (this.playerChar) {
      // Bouncing "this is you" arrow, shown around the start.
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.6, 4),
        new THREE.MeshStandardMaterial({ color: '#ffe14d', emissive: '#ffb800', emissiveIntensity: 0.5, roughness: 0.4 }),
      );
      arrow.rotation.x = Math.PI;
      arrow.position.y = 2.4;
      this.playerChar.root.add(arrow);
      this.marker = arrow;
    } else this.marker = null;
    this.spectateTarget = null;
    this.spectateAt = null;
    this.qualifiedCount = 0;
    this.outCount = 0;
    this.roundQualified = [];
    this.lastCount = 0;
    this.state = 'intro';
    this.stateTime = 0;
    this.ui.clearFeed();
    this.ui.spectate(null);
    this.ui.setHud(false);
    this.ui.showIntro({
      round: this.round + 1,
      total: ROUNDS.length,
      name: L.name,
      desc: L.desc,
      goal: def.goal(this.quota, alive.length),
      spectating: this.spectating,
    });
    this.introCurve = L.introPath
      ? {
          pos: new THREE.CatmullRomCurve3(L.introPath.map((p) => p[0])),
          look: new THREE.CatmullRomCurve3(L.introPath.map((p) => p[1])),
        }
      : null;
    this.input.wantLock = false;
    this.releaseLock();
  }

  beginCountdown() {
    this.state = 'countdown';
    this.stateTime = 0;
    this.lastCount = 0;
    this.ui.hideIntro();
    this.ui.setHud(true);
    this.input.wantLock = true;
    const f = this.focusTarget();
    if (f) this.cam.snap(f.pos, f.facing);
    this.cam.pitch = 0.3;
    this.ui.hint(this.round === 0 && !this.spectating);
    this.hintTimer = 9;
    if (this.spectating) this.ui.spectate(this.focusTarget()?.name);
    this.updateRankPill();
    this.updateHud();
  }

  go() {
    this.state = 'play';
    this.stateTime = 0;
    this.level.start();
    for (const c of this.chars) c.frozen = false;
    this.ui.big('GO!', { cls: 'go', dur: 1 });
    this.sound.beep(true);
  }

  // ------------------------------------------------------------------ main update

  update(dt) {
    this.stateTime += dt;
    const inp = this.input;
    if (inp.pressed('Escape') || inp.pressed('KeyP')) {
      // Esc that just released pointer lock already paused the game.
      if (performance.now() - inp.lastUnlock > 250) this.togglePause();
    }
    if (inp.pressed('KeyM')) this.toggleMute();
    if (this.paused) {
      this.ui.update(0);
      return;
    }

    const L = this.level;
    switch (this.state) {
      case 'menu':
        this.simulate(dt);
        this.updateMenuCamera(dt);
        break;
      case 'lobby':
        this.simulate(dt);
        this.updateLobby(dt);
        if (this.state === 'lobby') this.updateFollowCamera(dt);
        break;
      case 'intro': {
        this.simulate(dt);
        const dur = 4.6;
        const k = Math.min(1, this.stateTime / dur);
        if (this.introCurve) {
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          this.camera.position.copy(this.introCurve.pos.getPoint(e));
          const look = this.introCurve.look.getPoint(e);
          this.camera.lookAt(look);
          this.shadowFocus.copy(look);
        }
        const skip = this.stateTime > 0.4 && (inp.pressed('Space') || inp.pressed('Enter') || inp.clicked);
        if (k >= 1 || skip) this.beginCountdown();
        break;
      }
      case 'countdown': {
        this.simulate(dt);
        this.updateFollowCamera(dt);
        const n = 3 - Math.floor(this.stateTime);
        if (n !== this.lastCount && n > 0) {
          this.lastCount = n;
          this.ui.big(String(n), { cls: 'count', dur: 0.9 });
          this.sound.beep(false);
        }
        if (this.stateTime >= 3) this.go();
        break;
      }
      case 'play':
        this.simulate(dt);
        this.checkRules();
        this.handleSpectateInput();
        this.updateFollowCamera(dt);
        this.updateHud();
        if (this.spectateAt !== null && this.stateTime > this.spectateAt) {
          this.spectateAt = null;
          this.spectating = true;
          this.spectateTarget = null;
          this.hintTimer = 0;
          this.ui.hint(false);
          this.ui.spectate(this.focusTarget()?.name, this.spectateNote());
        }
        if (this.hintTimer > 0) {
          this.hintTimer -= dt;
          if (this.hintTimer <= 0) this.ui.hint(false);
        }
        break;
      case 'roundEnd':
        this.simulate(dt);
        this.updateFollowCamera(dt);
        this.updateHud();
        if (this.stateTime > 2.8) this.showResults();
        break;
      case 'results':
        this.simulate(dt);
        this.handleSpectateInput();
        this.updateFollowCamera(dt);
        if (this.autoNext !== null) {
          this.autoNext -= dt;
          this.ui.setAuto(Math.max(0, Math.ceil(this.autoNext)));
          if (this.autoNext <= 0) this.nextRound();
        }
        break;
    }

    if (this.level) {
      this.level.update(dt);
      updateEnvironment(this.level, dt, this.camera);
    }
    const t = this.level ? this.level.time : 0;
    for (const c of this.chars) c.animate(dt, t);
    if (this.marker) {
      const show = this.state === 'intro' || this.state === 'countdown' || (this.state === 'play' && this.stateTime < 3);
      this.marker.visible = show;
      if (show) {
        this.marker.position.y = 2.4 + Math.abs(Math.sin(t * 5)) * 0.35;
        this.marker.rotation.y += dt * 3;
      }
    }
    this.particles.update(dt);
    this.updateTags();
    this.updateSun();
    this.ui.update(dt);
  }

  simulate(dt) {
    const L = this.level;
    if (!L || dt <= 0) return;
    this.updateControllers(dt);
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      L.time += h;
      L.physicsStep(h);
      L.world.step(L.time);
      for (const c of this.chars) c.step(h, L.world);
      collideCharacters(this.chars);
    }
  }

  updateControllers(dt) {
    for (const c of this.chars) if (c.brain) c.brain.update(dt);
    const pc = this.playerChar;
    if (!pc || pc.brain) return;
    pc.move.set(0, 0, 0);
    if (!pc.active || pc.eliminated || pc.frozen) return;
    const mv = this.input.moveVector();
    const yaw = this.cam.yaw;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    pc.move.set(sy * mv.y - cy * mv.x, 0, cy * mv.y + sy * mv.x);
    const l = pc.move.length();
    if (l > 1) pc.move.divideScalar(l);
    if (this.input.jumpPressed()) pc.jump();
    if (this.input.divePressed()) pc.dive();
  }

  checkRules() {
    const L = this.level;
    const el = L.time - L.startTime;
    for (const c of this.chars) {
      if (!c.active) continue;
      if (c.eliminated) {
        if (c.pos.y < L.killY - 16) {
          c.active = false;
          c.root.visible = false;
        }
        continue;
      }
      if (c.pos.y < L.killY) {
        if (L.type === 'survival') this.eliminate(c);
        else this.respawn(c);
        continue;
      }
      if (L.type !== 'survival' && !c.finished) {
        for (let i = c.checkpoint + 1; i < L.checkpoints.length; i++) {
          if (c.pos.z > L.checkpoints[i].z && c.grounded) c.checkpoint = i;
        }
        if (L.isFinished(c)) this.onFinish(c);
      }
    }
    if (this.state !== 'play') return;
    if (L.type === 'race') {
      const racing = this.chars.some((c) => !c.finished && c.active);
      if (this.qualifiedCount >= this.quota || el > L.timeLimit || !racing) this.endRound();
    } else if (L.type === 'survival') {
      const alive = this.chars.filter((c) => !c.eliminated).length;
      if (alive <= this.quota || el > L.timeLimit) this.endRound();
    } else if (this.winner || el > L.timeLimit) this.endRound();
  }

  respawn(c) {
    const cp = this.level.checkpoints[c.checkpoint] || this.level.checkpoints[0];
    c.place(cp.spawn[0] + rand(-cp.w, cp.w), cp.spawn[1], cp.spawn[2] + rand(-cp.d, cp.d), 0);
    c.invuln = 1.3;
    if (c.brain) c.brain.onRespawn();
    this.particles.emit('puff', c.pos, 10, { speed: 3, up: 2, life: [0.3, 0.6], size: [0.3, 0.5], colors: ['#ffffff', '#ffe3f1'], gravity: 0, drag: 3 });
    if (c.isPlayer) {
      this.sound.pop();
      this.sound.splash(0.5);
    }
  }

  onFinish(c) {
    if (this.level.type === 'final') {
      if (this.winner) return;
      this.winner = c;
      c.finished = true;
      this.particles.confettiBurst(this.level.starPos, 120);
      this.level.star.visible = false;
      return;
    }
    c.finished = true;
    this.qualifiedCount++;
    this.ui.feed(`${c.name} qualified!`, c.color, c.isPlayer ? 'me good' : 'good');
    this.particles.confettiBurst(c.pos, c.isPlayer ? 90 : 25);
    if (c.isPlayer) {
      const place = this.qualifiedCount;
      const gain = this.rankedAward(`Qualified #${place}`, raceRP(place));
      this.setPerf(0.35);
      this.ui.big('QUALIFIED!', { cls: 'good', dur: 2.4, sub: `You finished #${place}` + (this.match ? ` · ${fmtRP(gain)} RP` : '') });
      this.sound.qualify();
      // Hand the player's wobbler to a bot brain so it celebrates on its own,
      // then switch the camera over to the racers still on the course.
      if (!c.brain) c.brain = new Brain(c, this.level);
      this.spectateAt = this.stateTime + 2.2;
    } else this.sfx('pop', c);
  }

  eliminate(c) {
    c.eliminated = true;
    const outlasted = this.outCount++;
    this.ui.feed(`${c.name} is out!`, c.color, c.isPlayer ? 'me bad' : 'bad');
    if (c.isPlayer) {
      const gain = this.rankedAward(`Outlasted ${outlasted} player${outlasted === 1 ? '' : 's'}`, outlasted * RP.outlast);
      this.setPerf(0.35 + (0.3 * outlasted) / Math.max(1, this.chars.length - this.quota));
      this.ui.big('ELIMINATED', { cls: 'bad', dur: 2.6, sub: this.match ? `You outlasted ${outlasted} · ${fmtRP(gain)} RP` : 'Better luck next time!' });
      this.sound.eliminated();
      this.spectateAt = this.stateTime + 2.6;
    }
  }

  announce(text) {
    if (this.state === 'play') this.ui.feed(text, '#ff8a3d', 'warn');
  }

  endRound() {
    const L = this.level;
    this.state = 'roundEnd';
    this.stateTime = 0;
    let qualified;
    if (L.type === 'race') qualified = this.chars.filter((c) => c.finished);
    else if (L.type === 'survival') qualified = this.chars.filter((c) => !c.eliminated);
    else {
      if (!this.winner) {
        // Out of time: whoever got closest to the star takes it.
        let best = null;
        let bd = Infinity;
        for (const c of this.chars) {
          if (!c.active || c.eliminated) continue;
          const d = c.pos.distanceTo(L.starPos);
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
        this.winner = best;
      }
      qualified = this.winner ? [this.winner] : [];
    }
    this.roundQualified = qualified;
    for (const c of this.chars) {
      if (qualified.includes(c)) continue;
      c.participant.out = true;
      if (!c.eliminated) c.frozen = true;
    }
    this.rankedRoundEnd();
    const pc = this.playerChar;
    if (pc && pc.eliminated) {
      // Don't leave the camera staring into the goo.
      this.spectating = true;
      this.spectateAt = null;
      this.spectateTarget = null;
    }
    if (L.type === 'final') {
      const w = this.winner;
      const youWon = w && w.isPlayer;
      this.ui.big(youWon ? 'YOU WIN!' : `${w ? w.name : 'Nobody'} wins!`, { cls: youWon ? 'good' : '', dur: 3 });
      if (youWon) this.sound.win();
      else if (pc) this.sound.eliminated();
      if (w) this.particles.confettiBurst(w.pos, 150);
    } else {
      this.ui.big('ROUND OVER!', { dur: 2.4 });
      if (pc && !qualified.includes(pc) && !pc.eliminated) this.sound.eliminated();
      if (pc && qualified.includes(pc) && L.type === 'survival') this.sound.qualify();
    }
    this.input.wantLock = false;
    this.releaseLock();
  }

  showResults() {
    const L = this.level;
    this.state = 'results';
    this.stateTime = 0;
    const q = this.roundQualified;
    const pc = this.playerChar;
    const remaining = this.participants.filter((p) => !p.out);
    const isLast = L.type === 'final' || remaining.length <= 1 || this.round >= ROUNDS.length - 1;
    const list = q.map((c) => ({ name: c.name, color: c.color, isPlayer: c.isPlayer }));
    this.ui.setHud(false);
    this.ui.spectate(null);
    if (isLast) {
      const champ = L.type === 'final' ? this.winner : this.chars.find((c) => remaining.includes(c.participant)) || null;
      const youWon = champ && champ.isPlayer;
      this.ui.results({
        title: youWon ? 'CHAMPION!' : champ ? `${champ.name} wins!` : 'No winner!',
        cls: youWon ? 'good' : '',
        sub: youWon
          ? `You out-wobbled ${TOTAL_PLAYERS - 1} rivals and grabbed the Golden Star!`
          : this.participants[0].out
            ? 'So close! Give it another go.'
            : 'What a show!',
        list: champ ? [{ name: champ.name, color: champ.color, isPlayer: champ.isPlayer }] : [],
        ranked: this.rankedResults(),
        buttons: [
          { label: 'Play again', primary: true, action: () => this.enterLobby() },
          { label: 'Main menu', action: () => this.enterMenu() },
        ],
      });
      this.autoNext = null;
      return;
    }
    const next = ROUNDS[this.round + 1].Level.title;
    const playerIn = pc && q.includes(pc);
    const sub = `${q.length} of ${this.chars.length} bananas advance to Round ${this.round + 2}: ${next}`;
    const buttons = playerIn
      ? [{ label: 'Next round', primary: true, auto: true, action: () => this.nextRound() }]
      : [
          { label: 'Keep watching', primary: true, auto: !pc, action: () => this.nextRound() },
          { label: 'Play again', action: () => this.enterLobby() },
          { label: 'Main menu', action: () => this.enterMenu() },
        ];
    this.ui.results({
      title: pc ? (playerIn ? 'QUALIFIED!' : 'ELIMINATED') : 'Round complete',
      cls: pc ? (playerIn ? 'good' : 'bad') : '',
      sub,
      list,
      ranked: this.rankedResults(),
      buttons,
    });
    this.autoNext = buttons.some((b) => b.auto) ? (this.auto ? 1.5 : 10) : null;
  }

  nextRound() {
    if (this.state !== 'results' || !ROUNDS[this.round + 1]) return;
    this.autoNext = null;
    this.ui.hide('results');
    this.round++;
    this.startRound();
  }

  togglePause() {
    if (!['lobby', 'intro', 'countdown', 'play', 'roundEnd'].includes(this.state)) return;
    this.paused = !this.paused;
    this.ui.toggle('pause', this.paused);
    this.ui.toggle('pause-note', !!(this.match && !this.match.done));
    if (this.paused) {
      this.ignoreUnlock = !!document.pointerLockElement;
      this.releaseLock();
    }
  }

  toggleMute() {
    this.settings.muted = !this.settings.muted;
    saveSettings(this.settings);
    this.sound.setMuted(this.settings.muted);
    this.ui.setMuted(this.settings.muted);
  }

  releaseLock() {
    if (document.pointerLockElement) {
      this.ignoreUnlock = true;
      document.exitPointerLock();
    }
  }

  // ------------------------------------------------------------------ ranked

  /** Start a ranked match: pay the entry cost, so your match RP starts negative. */
  beginMatch() {
    const st = this.ranked;
    const rank = st.rank;
    st.startMatch();
    this.match = {
      startRp: st.rec.rp,
      startRank: rank,
      startMMR: st.rec.mmr,
      level: this.lobbyLevel(true),
      perf: 0,
      floor: rank.tierFloor,
      lines: [],
      total: 0,
      done: false,
      shown: false,
    };
    this.addMatchLine(-1, 'Entry cost', rank.name, -rank.entry);
  }

  addMatchLine(round, stage, what, rp) {
    const m = this.match;
    m.lines.push({ round, stage, what, rp });
    m.total += rp;
    this.ranked.apply(rp, m.floor);
    this.updateRankPill();
  }

  /** RP for something the player did this round. Returns the RP, or 0 outside ranked. */
  rankedAward(what, rp) {
    const m = this.match;
    if (!m || m.done) return 0;
    this.addMatchLine(this.round, this.level.name, what, rp);
    return rp;
  }

  /** How far the player got this match (0–1), which drives the MMR change. */
  setPerf(v) {
    if (this.match && !this.match.done) this.match.perf = v;
  }

  /** End-of-round RP, and wrap the match up once the player is out or it's over. */
  rankedRoundEnd() {
    const m = this.match;
    if (!m || m.done) return;
    const L = this.level;
    const pc = this.playerChar;
    if (pc) {
      if (L.type === 'race' && !pc.finished) {
        const cp = Math.max(0, pc.checkpoint);
        this.setPerf((0.3 * cp) / Math.max(1, L.checkpoints.length - 1));
        this.rankedAward(cp ? `Missed the cut · ${cp} checkpoint${cp === 1 ? '' : 's'}` : 'Missed the cut', cp * RP.checkpoint);
      } else if (L.type === 'survival' && !pc.eliminated) {
        this.rankedAward('Survived', RP.survive);
        this.setPerf(0.7);
      } else if (L.type === 'final') {
        const won = this.winner === pc;
        if (won) this.rankedAward('Grabbed the Golden Star!', RP.win);
        else this.rankedAward('Made the final', RP.finalist);
        this.setPerf(won ? 1 : 0.75);
      }
    }
    const remaining = this.participants.filter((p) => !p.out);
    const isLast = L.type === 'final' || remaining.length <= 1 || this.round >= ROUNDS.length - 1;
    const playerOut = !pc || pc.participant.out;
    if (playerOut || isLast) this.finishMatch(!playerOut);
  }

  finishMatch(won) {
    const m = this.match;
    m.done = true;
    if (won) this.ranked.addWin();
    m.mmrDelta = this.ranked.applyMMR(won ? 1 : m.perf, m.level);
    m.endRp = this.ranked.rec.rp;
    m.endRank = rankOf(m.endRp);
    const a = m.startRank;
    const b = m.endRank;
    m.promoted = b.ti > a.ti || (b.ti === a.ti && b.div > a.div);
    m.demoted = b.ti < a.ti || (b.ti === a.ti && b.div < a.div);
    this.updateRankPill();
  }

  /** Abandoning keeps whatever RP has already been applied (entry cost included). */
  abandonMatch() {
    const m = this.match;
    if (m && !m.done) {
      // Leaving mid-match counts as a loss for MMR.
      m.done = true;
      this.ranked.applyMMR(0, m.level);
    }
    this.match = null;
  }

  rankedResults() {
    const m = this.match;
    if (!m) return null;
    if (m.done) {
      if (m.shown) return null;
      m.shown = true;
      if (m.promoted) this.sound.win();
      return {
        kind: 'final',
        lines: m.lines,
        total: m.total,
        from: m.startRp,
        to: m.endRp,
        promoted: m.promoted,
        demoted: m.demoted,
        protected: m.endRp - m.startRp > m.total,
        mmrTo: this.ranked.rec.mmr,
        mmrDelta: m.mmrDelta,
        where: this.ranked.where,
      };
    }
    return { kind: 'round', lines: m.lines.filter((l) => l.round === this.round), total: m.total };
  }

  updateRankPill() {
    const rank = this.ranked.rank;
    if (this.state === 'lobby' && this.lobbyRanked) this.ui.rankPill(rank, `${rank.name} · ${rank.rp.toLocaleString('en-US')} RP`);
    else if (this.match && this.state !== 'menu') this.ui.rankPill(rank, `Match RP ${fmtRP(this.match.total)}`, rank.name);
    else this.ui.rankPill(null);
  }

  // ------------------------------------------------------------------ camera & presentation

  focusTarget() {
    if (this.playerChar && !this.spectating) return this.playerChar;
    const t = this.spectateTarget;
    if (!t || !t.active || t.eliminated) this.spectateTarget = this.pickSpectate(false);
    return this.spectateTarget;
  }

  pickSpectate(next) {
    let cands = this.chars.filter((c) => c.active && !c.eliminated);
    if (!cands.length) return this.chars[0] || null;
    if (this.level.type !== 'survival') {
      cands = cands.sort((a, b) => (a.finished === b.finished ? b.pos.z - a.pos.z : a.finished ? 1 : -1));
    }
    if (!next || !this.spectateTarget) return cands[0];
    const i = cands.indexOf(this.spectateTarget);
    return cands[(i + 1) % cands.length];
  }

  spectateNote() {
    const pc = this.playerChar;
    return pc && pc.finished && !pc.eliminated ? 'You qualified!' : '';
  }

  handleSpectateInput() {
    if (!this.spectating) return;
    if (this.input.pressed('Space') || this.input.clicked) {
      this.spectateTarget = this.pickSpectate(true);
      if (this.state === 'play') this.ui.spectate(this.spectateTarget?.name, this.spectateNote());
    }
  }

  updateFollowCamera(dt) {
    const f = this.focusTarget();
    if (!f) return;
    this.cam.update(dt, f.pos, this.input, this.level ? this.level.world : null);
    this.shadowFocus.copy(f.pos);
  }

  /** Main lobby camera: your banana front and centre, sliding aside when a panel opens. */
  updateMenuCamera(dt) {
    const wide = this.camera.aspect > 1.05;
    const t = this.level.time;
    const sway = Math.sin(t * 0.3) * 0.2;
    const target = wide && this.ui.panel ? 1.5 : 0;
    this.menuShift += (target - this.menuShift) * Math.min(1, dt * 6);
    const x = -this.menuShift;
    if (wide) {
      this.camera.position.set(x + sway, 1.65, 3.9);
      this.camera.lookAt(x, 1.22, 0);
    } else {
      this.camera.position.set(sway, 1.75, 4.8);
      this.camera.lookAt(0, 1.05, 0);
    }
    this.shadowFocus.set(0, 0, 0);
  }

  updateSun() {
    const p = this.shadowFocus;
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).add(this.sunOffset);
  }

  updateTags() {
    const cp = this.camera.position;
    const focus = this.state === 'menu' ? null : this.focusTarget();
    for (const c of this.chars) {
      const d = c.pos.distanceTo(cp);
      c.tag.visible = this.state !== 'menu' && c.active && d < 24 && !(c === focus && c.isPlayer);
    }
  }

  updateHud() {
    const L = this.level;
    const el = Math.max(0, L.started ? L.time - L.startTime : 0);
    let status;
    let timer;
    if (L.type === 'race') {
      status = `Qualified ${this.qualifiedCount} / ${this.quota}`;
      timer = formatTime(L.timeLimit - el);
    } else if (L.type === 'survival') {
      const alive = this.chars.filter((c) => !c.eliminated).length;
      status = `${alive} left · ${this.quota} advance`;
      timer = formatTime(L.timeLimit - el);
    } else {
      status = 'Grab the Golden Star!';
      timer = formatTime(el);
    }
    const label = this.round === ROUNDS.length - 1 ? `Final: ${L.name}` : `Round ${this.round + 1}: ${L.name}`;
    this.ui.setTop(label, status, timer);
  }

  // ------------------------------------------------------------------ effects

  distToFocus(pos) {
    const f = this.state === 'menu' ? null : this.focusTarget();
    return f ? pos.distanceTo(f.pos) : pos.distanceTo(this.camera.position) * 0.5;
  }

  /** Character sound effects, attenuated by distance (bots only make some noises). */
  sfx(name, c) {
    if (!this.sound.ctx) return;
    let v = 1;
    if (!c.isPlayer || this.state === 'menu') {
      if (name === 'jump' || name === 'dive') return;
      v = clamp(1 - this.distToFocus(c.pos) / 22, 0, 1) * 0.6;
      if (v < 0.05) return;
    }
    if (name === 'jump') this.sound.jump(v);
    else if (name === 'dive') this.sound.dive(v);
    else if (name === 'land') this.sound.land(v);
    else if (name === 'boing') this.sound.boing(v);
    else if (name === 'pop') this.sound.pop(v);
  }

  onCharHit(c, strength) {
    const d = this.distToFocus(c.pos);
    if (this.sound.ctx) {
      const v = c.isPlayer ? 1 : clamp(1 - d / 20, 0, 1) * 0.7;
      if (v > 0.05) this.sound.bonk(v);
    }
    if (d < 30) {
      _v.set(c.pos.x, c.pos.y + 0.6, c.pos.z);
      this.particles.emit('spark', _v, 6, { speed: 3, up: 3, life: [0.3, 0.6], size: [0.12, 0.22], colors: ['#ffd23f', '#ffffff'], gravity: -8, drag: 1 });
    }
    if (c.isPlayer && !this.spectating) this.cam.shake = Math.max(this.cam.shake, clamp(strength / 30, 0.1, 0.4));
  }

  onExplosion(p) {
    const d = this.distToFocus(p);
    this.cam.shake = Math.max(this.cam.shake, clamp(1 - d / 26, 0, 1) * 0.9);
    if (this.sound.ctx) this.sound.boom(clamp(1 - d / 50, 0.12, 1));
  }
}

export { COLORS, pick };
