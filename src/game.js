import * as THREE from 'three';
import { Input } from './input.js';
import { Records, fmtBest } from './records.js';
import { Wallet } from './wallet.js';
import { cleanLook, decodeLook, encodeLook } from './cosmetics.js';
import { FollowCamera } from './camera.js';
import { Sound } from './audio.js';
import { Particles } from './particles.js';
import { Character, collideCharacters } from './character.js';
import { Brain } from './ai.js';
import { UI } from './ui.js';
import { updateEnvironment } from './env.js';
import { makeBots, COLORS, HATS } from './names.js';
import { RankedStore, rankOf, raceRP, RP, fmtRP, botLevel } from './ranked.js';
import { Net, cleanName } from './net.js';
import { MatchSync, applyPuppet, unpackTiles } from './netmatch.js';
import { Health } from './health.js';
import { MenuStage, PARTY_SPOTS } from './levels/menuStage.js';
import { Lobby } from './levels/lobby.js';
import { WobbleRun } from './levels/wobbleRun.js';
import { MeteorMayhem } from './levels/meteorMayhem.js';
import { SummitStar } from './levels/summitStar.js';
import { SundaeSplit } from './levels/sundaeSplit.js';
import { PuckPanic } from './levels/puckPanic.js';
import { CloudClimb } from './levels/cloudClimb.js';
import { Gearworks } from './levels/gearworks.js';
import { SyrupSurge } from './levels/syrupSurge.js';
import { CometCauseway } from './levels/cometCauseway.js';
import { ToyboxTrek } from './levels/toyboxTrek.js';
import { PopcornPan } from './levels/popcornPan.js';
import { PillowPeak } from './levels/pillowPeak.js';
import { clamp, rand, pick, shuffle, formatTime, TAU, makeRng } from './utils.js';

// Each round picks one of its maps per tournament (from the shared seed in party matches).
// `maps` are in both modes; `ranked` and `unranked` maps only turn up in that mode.
const ROUNDS = [
  {
    kind: 'race',
    maps: [WobbleRun, SundaeSplit],
    ranked: [Gearworks],
    unranked: [ToyboxTrek],
    quota: (n) => Math.max(2, Math.round(n * 0.65)),
    goal: (q) => `Top ${q} qualify`,
  },
  {
    kind: 'survival',
    maps: [MeteorMayhem, PuckPanic],
    ranked: [SyrupSurge],
    unranked: [PopcornPan],
    quota: (n) => Math.max(1, Math.ceil(n / 2)),
    goal: (q) => `Survive! The round ends when ${q} remain`,
  },
  {
    kind: 'final',
    maps: [SummitStar, CloudClimb],
    ranked: [CometCauseway],
    unranked: [PillowPeak],
    quota: () => 1,
    goal: () => 'First to grab the Golden Star wins',
  },
];
/** "Sundae Split" -> "sundae-split", for ?map= */
export const mapId = (M) => M.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
/** The maps a round can be played on in this mode. */
const poolFor = (slot, ranked) => [...slot.maps, ...(ranked ? slot.ranked : slot.unranked)];
/** Every map of a round, whichever mode it's in. */
const allMaps = (slot) => [...slot.maps, ...slot.ranked, ...slot.unranked];
/** 'ranked' / 'unranked' for maps only in one mode, else ''. */
const mapOnly = (slot, M) => (slot.ranked.includes(M) ? 'ranked' : slot.unranked.includes(M) ? 'unranked' : '');

const TOTAL_PLAYERS = 24;
// Practice rounds get the field you'd usually have by that round of a show.
const PRACTICE_FIELD = { race: 24, survival: 16, final: 8 };
const PRACTICE_LABELS = { race: 'Round 1 · Race', survival: 'Round 2 · Survival', final: 'Final' };
const PHASES = { intro: 0, countdown: 1, play: 2, roundEnd: 3, results: 4, over: 4 };
// Where your party's peanuts stand on the main menu stage, next to yours.
// The game's old name lives on in its save keys, so nobody loses their settings or RP.
const SETTINGS_KEY = 'wobble-rumble-settings';

function loadSettings() {
  const def = { name: 'You', color: '#d9a668', hat: 'party', muted: false, mode: 'ranked', look: cleanLook(null) };
  try {
    const s = { ...def, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
    s.look = cleanLook(s.look);
    return s;
  } catch {
    return def;
  }
}

/** Takes off anything you're wearing that you don't own (a fiddled save, or a new browser). */
function checkOwnership(s, wallet) {
  if (!HATS.includes(s.hat) || !wallet.owns('hat', s.hat)) s.hat = 'none';
  for (const slot of Object.keys(s.look)) if (!wallet.owns(slot, s.look[slot])) s.look[slot] = 'none';
}

function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings just won't persist */
  }
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/** Frees a peanut's own materials. Shared ones (and skin textures, which are cached) stay. */
function disposeChar(c) {
  c.root.removeFromParent();
  c.root.traverse((o) => {
    const m = o.material;
    if (!m || m.userData.shared) return;
    for (const k of ['map', 'emissiveMap']) if (m[k] && !m[k].userData.shared) m[k].dispose();
    m.dispose();
  });
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    const params = new URLSearchParams(location.search);
    this.auto = params.has('auto'); // debug: the player is driven by a bot
    this.timeScale = parseFloat(params.get('speed')) || 1;
    this.renderEvery = params.has('lowfps') ? 12 : 1; // debug: draw only every Nth frame
    this.forceMap = params.get('map'); // debug: always play this map in its round
    this.firstRound = Math.min(ROUNDS.length - 1, Math.max(0, parseInt(params.get('round'), 10) - 1 || 0)); // debug: start at round N
    this.mapPicks = null;
    this.frameNo = 0;
    this.settings = loadSettings();
    this.wallet = new Wallet(); // Beans and the cosmetics you've bought
    checkOwnership(this.settings, this.wallet);
    this.tryOn = null; // { hat, look } while trying something on in the Shop
    this.previewFace = 0; // which way your menu peanut faces (turned round to show off backs)
    // Low graphics: no smoothing, no shadows, fewer pixels. Kinder to school and older computers.
    this.lowGfx = params.has('lowgfx') || this.settings.gfx === 'low';
    this.health = new Health(this, canvas);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.lowGfx,
      powerPreference: this.lowGfx ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(this.lowGfx ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !this.lowGfx;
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

    this.input = new Input(canvas, document.getElementById('touch'));
    this.cam = new FollowCamera(this.camera);
    this.sound = new Sound();
    this.particles = new Particles(this.scene);
    this.ui = new UI(this);
    this.ui.setInputMode(this.input.mode);
    this.input.onMode = (m) => this.ui.setInputMode(m);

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
    this.records = new Records(); // personal bests on each map
    this.practice = null; // { id, M } while practising one map
    this.recId = null; // the map this round's records go to
    this.roundPB = ''; // what you just beat, for the results screen
    this.match = null; // the ranked match in progress, if any
    this.sync = null; // the party match in progress, if any
    this.charIdx = new Map(); // participant index -> character, for party matches
    this.lastMatchId = null; // a party match we left or finished (so we don't rejoin it)
    this.partyChars = [];
    this.partyKey = '';
    this.netDirty = true;
    this.netUiAt = 0;
    this.net = new Net(this);
    this.net.hitHandler = (m) => this.sync && this.sync.onHit(m);
    this.net.onChange(() => (this.netDirty = true));

    this.ui.buildMenu(this.settings, {
      onChange: (s) => {
        this.settings = s;
        saveSettings(s);
        this.ranked.setProfile(s);
        this.refreshPreview();
        this.refreshModes();
        this.net.pushPartyPresence();
        this.net.saveSocial();
      },
      onMode: (m) => {
        this.settings.mode = m;
        saveSettings(this.settings);
        this.refreshModes();
        this.net.setPartyMode();
        this.sound.init();
        this.sound.pop(0.5);
      },
      onPlay: () => this.enterLobby(),
      onOnline: (on) => this.setOnline(on),
      onCancelSearch: () => this.net.cancelSearch(),
      net: this.net,
    });
    this.ranked.setProfile(this.settings);
    this.menuCam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), ready: false }; // eased, so panels glide it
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
    const realDt = Math.min(0.05, (now - this.last) / 1000);
    const dt = realDt * this.timeScale;
    this.last = now;
    this.input.poll(realDt);
    // An error in one frame shouldn't stop the picture: note it and carry on.
    try {
      this.update(dt);
    } catch (err) {
      this.health.error('update', err);
    }
    if (++this.frameNo % this.renderEvery === 0 || window.__renderNow) {
      try {
        if (this.state === 'menu') this.ui.shop.thumbs.frame(); // Shop pictures, drawn before the frame covers them
        this.renderer.render(this.scene, this.camera);
        this.health.afterRender();
      } catch (err) {
        this.health.error('render', err);
      }
    }
    this.input.endFrame();
  }

  // ------------------------------------------------------------------ setup

  setLevel(level) {
    if (this.level) this.level.dispose();
    this.chars = [];
    this.charIdx = new Map();
    this.partyChars = [];
    this.partyKey = '';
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
    if (p.idx !== undefined) this.charIdx.set(p.idx, c);
    return c;
  }

  removeChar(c) {
    const i = this.chars.indexOf(c);
    if (i >= 0) this.chars.splice(i, 1);
    disposeChar(c);
  }

  /** Party match: the character for a participant index. */
  charByIdx(idx) {
    return this.charIdx.get(idx) || null;
  }

  /** Is this participant's peanut run by someone else's game? */
  isPuppet(p) {
    const s = this.sync;
    if (!s) return false;
    return s.host ? !!(p.remote && !p.left) : !p.isPlayer;
  }

  /** A party member's peanut, as seen in this game. */
  remoteParticipant(m, idx) {
    return {
      name: m.name,
      color: m.color,
      hat: m.hat,
      look: cleanLook(m.look),
      accent: m.color === '#ffd23f' ? '#ff5fa2' : '#ffd23f',
      isPlayer: false,
      remote: true,
      peer: m.peer,
      speed: 7.6,
      skill: 0.85,
      out: false,
      idx,
    };
  }

  /** You, as a participant. preview: the menu peanut, which wears whatever you're trying on in the Shop. */
  playerParticipant(preview = false) {
    const t = preview && this.tryOn;
    return {
      name: this.settings.name || 'You',
      color: this.settings.color,
      hat: t ? t.hat : this.settings.hat,
      look: cleanLook(t ? t.look : this.settings.look),
      accent: this.settings.color === '#ffd23f' ? '#ff5fa2' : '#ffd23f',
      isPlayer: true,
      speed: 7.6,
      skill: 0.85,
      out: false,
    };
  }

  enterMenu() {
    this.abandonMatch();
    this.practice = null;
    if (this.sync) {
      this.lastMatchId = this.sync.id;
      this.sync = null;
    }
    this.net.pushPartyPresence({ ms: null, hs: null });
    this.net.setStatus('menu');
    this.paused = false;
    this.ui.hide('pause');
    this.ui.hide('results');
    this.ui.hideIntro();
    this.ui.setHud(false);
    this.ui.spectate(null);
    this.ui.lobbyMsg(null);
    this.ui.touchStart(false);
    this.ui.clearFeed();
    this.input.wantLock = false;
    this.releaseLock();
    this.setLevel(new MenuStage(this));
    this.state = 'menu';
    this.stateTime = 0;
    this.spectating = false;
    this.preview = this.makeChar(this.playerParticipant(true));
    this.preview.place(0, 1.2, 0, 0);
    this.preview.brain = new Brain(this.preview, this.level, 'preview');
    this.preview.showcase = true;
    this.syncMenuParty();
    this.ui.show('menu');
    this.ui.measureNav();
    this.netDirty = true;
  }

  /** Your party's peanuts stand next to yours on the menu stage. */
  syncMenuParty() {
    if (this.state !== 'menu' || !this.level) return;
    const party = this.net.party;
    const others = party ? party.members.filter((m) => !m.me).slice(0, PARTY_SPOTS.length) : [];
    const key = others.map((m) => [m.peer, m.name, m.color, m.hat, encodeLook(m.look)].join('|')).join(';');
    if (key === this.partyKey) return;
    this.partyKey = key;
    for (const c of this.partyChars) this.removeChar(c);
    this.partyChars = others.map((m, i) => {
      const c = this.makeChar({ ...this.remoteParticipant(m, undefined), remote: false });
      const [x, z] = PARTY_SPOTS[i];
      c.place(x, 1.5, z, 0);
      c.brain = new Brain(c, this.level, 'preview');
      c.brain.home = { x, z };
      c.menuTag = true;
      return c;
    });
    if (this.level.setPartyCount) this.level.setPartyCount(this.partyChars.length);
  }

  refreshModes() {
    this.ui.renderModes(this.settings.mode, this.ranked.rank);
    this.ui.renderPlayerCard(this.settings, this.ranked.rec);
  }

  /** Bot difficulty for the next match: ranked lobbies match your tier and MMR. */
  lobbyLevel(ranked) {
    if (this.sync) return this.sync.lvl;
    return ranked ? botLevel(this.ranked.rank, this.ranked.rec.mmr) : 0;
  }

  /** This player's own bot level (party leaders use everyone's to pick the lobby's). */
  ownLevel() {
    return botLevel(this.ranked.rank, this.ranked.rec.mmr);
  }

  /** The Shop: wear t ({ hat, look }) on the menu peanut only, or null to go back to your own look. */
  setTryOn(t, showBack = false, refresh = true) {
    const was = JSON.stringify(this.tryOn);
    this.tryOn = t;
    this.previewFace = t && showBack ? Math.PI * 0.82 : 0;
    if (refresh && JSON.stringify(t) !== was) this.refreshPreview();
  }

  /** Confetti and a happy hop when you buy something. */
  celebratePreview() {
    const c = this.preview;
    if (!c) return;
    _v.copy(c.pos);
    _v.y += 1.1;
    this.particles.emit('confetti', _v, 46, {
      speed: 3.2,
      up: 5,
      spread: 0.4,
      life: [0.9, 1.6],
      size: [0.5, 0.9],
      colors: ['#ff5fa2', '#ffd23f', '#3ec6ff', '#7b5cff', '#4be3a1'],
      gravity: -7,
    });
    c.jump();
  }

  refreshPreview() {
    if (this.state !== 'menu' || !this.preview) return;
    const old = this.preview;
    const c = new Character(this, this.playerParticipant(true));
    this.level.group.add(c.root);
    c.place(old.pos.x, old.pos.y, old.pos.z, old.facing);
    c.brain = new Brain(c, this.level, 'preview');
    c.showcase = true; // trails swirl round it while it stands still
    c.sqV = 6;
    this.chars[this.chars.indexOf(old)] = c;
    disposeChar(old);
    this.preview = c;
    this.sound.init();
    this.sound.pop(0.6);
  }

  // ------------------------------------------------------------------ lobby

  /** The pre-game lobby: run around while the other players drop in, then the tournament starts. */
  enterLobby() {
    const net = this.net;
    if (net.search && net.search.phase === 'lead') net.endSearch(); // Play pressed while looking: start now
    else if (net.canQuickPlay() && !this.practice) {
      // Website Quick Play: look for other players for a few seconds first.
      this.sound.init();
      this.sound.pop(0.6);
      if (this.state !== 'menu') this.enterMenu();
      net.startSearch();
      this.netDirty = true;
      return;
    }
    let party = net.party;
    if (party && party.quick && party.isLeader && party.members.length < 2) {
      net.leaveParty(); // nobody turned up: play with bots
      party = null;
    }
    if (party && !party.isLeader) {
      // Party members queue with their leader: the leader's Play starts it for everyone.
      const lead = party.members.find((m) => m.leader);
      this.ui.toast(`Waiting for ${lead ? lead.name : 'your party leader'} to start`);
      return;
    }
    const ranked = this.settings.mode === 'ranked';
    const ready = party ? party.members.filter((m) => m.me || m.status === 'menu') : [];
    if (ready.length >= 2 && ready[0].me) {
      // Host a party match: you run the bots and the rules, your party plays along.
      const roster = ready.slice(0, 4).map((m) => ({ peer: m.peer, uid: m.uid, name: m.name, color: m.color, hat: m.hat, look: m.me ? this.settings.look : m.look }));
      const lvl = ranked ? Math.max(this.ownLevel(), ...ready.map((m) => (m.me ? 0 : m.bl))) : 0;
      const id = Math.random().toString(36).slice(2, 10);
      const seed = Math.floor(Math.random() * 2 ** 31);
      this.sync = new MatchSync(this, 'host', { id, seed, mode: ranked ? 'ranked' : 'unranked', lvl, roster });
      this.sync.hostName = this.settings.name;
      this.setupLobby(ranked);
      return;
    }
    this.sync = null;
    this.setupLobby(ranked);
  }

  /** Quick Play found its players (or ran out of time): start. */
  onSearchDone() {
    if (this.state !== 'menu') return;
    this.enterLobby();
  }

  /** Website: online play on or off. */
  setOnline(on) {
    this.settings.online = !!on;
    saveSettings(this.settings);
    this.net.setOnline(!!on);
  }

  /** Party member: the leader started a match that includes us. */
  enterPartyMatch(hs) {
    this.net.endSearch();
    const party = this.net.party;
    if (!party || !hs || !Array.isArray(hs.ro)) return;
    const roster = hs.ro.slice(0, 4).map((a) => ({
      peer: String(a[0]),
      uid: String(a[1]),
      name: cleanName(a[2]),
      color: /^#[0-9a-f]{6}$/i.test(String(a[3])) ? String(a[3]) : '#ffd23f',
      hat: HATS.includes(a[4]) ? a[4] : 'none',
      look: decodeLook(a[5]),
    }));
    if (!roster.some((m) => m.peer === this.net.myPeer)) return;
    const seed = Math.floor(Number(hs.seed)) || 1;
    const lvl = clamp(Number(hs.lvl) || 0, 0, 5);
    this.sync = new MatchSync(this, 'client', { id: String(hs.id), seed, mode: hs.mode === 'ranked' ? 'ranked' : 'unranked', lvl, roster });
    const lead = roster.find((m) => m.peer === party.leaderPeer);
    this.sync.hostName = lead ? lead.name : 'the leader';
    this.setupLobby(hs.mode === 'ranked');
  }

  setupLobby(ranked) {
    this.practice = null;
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
    const sync = this.sync;
    this.lobbyRanked = ranked;
    const rank = this.ranked.rank;
    const player = this.playerParticipant();
    let humans;
    if (sync) {
      humans = sync.roster.map((m, i) => (m.peer === this.net.myPeer ? { ...player, idx: i } : this.remoteParticipant(m, i)));
      const bots = makeBots(TOTAL_PLAYERS - humans.length, humans.map((h) => h.name), sync.lvl, makeRng(sync.seed));
      bots.forEach((b, j) => (b.idx = humans.length + j));
      this.lobbyQueue = bots;
    } else {
      humans = [player];
      this.lobbyQueue = makeBots(TOTAL_PLAYERS - 1, [player.name], this.lobbyLevel(ranked));
    }
    this.participants = [...humans];
    humans.forEach((p, i) => {
      const c = this.makeChar(p);
      c.place((i - (humans.length - 1) / 2) * 1.6, 0.6, 12.4, Math.PI);
      if (p.isPlayer) {
        this.playerChar = c;
        if (this.auto) c.brain = new Brain(c, L, 'lobby');
      } else c.puppet = this.isPuppet(p);
    });
    if (!sync || sync.host) for (let i = 0; i < 5; i++) this.lobbyJoin(false);
    this.lobbyJoinT = 1.2;
    this.lobbyCountdown = null;
    this.lastCount = 0;
    this.spectating = false;
    this.spectateAt = null;
    this.state = 'lobby';
    this.stateTime = 0;
    this.net.setStatus('match');
    this.ui.setHud(true);
    this.ui.hint(true);
    const mode = ranked ? `Ranked · ${rank.name} · Entry ${fmtRP(-rank.entry)} RP` : 'Unranked';
    if (sync && !sync.host) this.ui.lobbyMsg(`Party match · ${mode} · ${sync.hostName} starts it`);
    else if (sync) this.ui.lobbyMsg(`Party of ${sync.roster.length} · ${mode}`, 'start');
    else this.ui.lobbyMsg(ranked ? mode : 'Unranked · explore while players join', 'start');
    this.ui.touchStart(!sync || sync.host);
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
    if (this.isPuppet(p)) c.puppet = true;
    else c.brain = new Brain(c, this.level, 'lobby');
    if (drop && !quiet) {
      this.ui.feed(`${p.name} joined`, p.color);
      this.sfx('pop', c);
    }
  }

  updateLobby(dt) {
    const L = this.level;
    for (const c of this.chars) {
      if (c.pos.y > L.killY || c.puppet) continue;
      const s = L.randomSpot();
      c.place(s.x, 7, s.z, c.facing);
      c.invuln = 1;
      if (c.brain) c.brain.goal = null;
      if (c.isPlayer) this.sound.pop();
    }
    if (this.sync && !this.sync.host) {
      this.updateClientLobby();
      return;
    }
    if (this.lobbyCountdown === null) {
      const rush = this.input.pressed('Enter') && !this.paused;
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
        this.ui.touchStart(false);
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

  /** Party member's lobby: bots drop in and the countdown runs as the host says. */
  updateClientLobby() {
    const hv = this.sync.hostView();
    const hs = hv && hv.hs;
    if (hs && hs.ph === 'lobby') {
      const j = clamp(Math.floor(Number(hs.j) || 0), 0, TOTAL_PLAYERS);
      while (this.participants.length < j && this.lobbyQueue.length) this.lobbyJoin(true);
      const cd = Number(hs.cd);
      if (cd >= 0) {
        if (this.lobbyCountdown === null) {
          this.ui.big('LOBBY FULL!', { cls: 'good', dur: 1.6, sub: 'Get ready…' });
          this.ui.lobbyMsg('Round 1 is about to start!');
          this.sound.qualify();
        }
        this.lobbyCountdown = Math.max(0, cd / 10 - (performance.now() - hv.at) / 1000);
        const n = Math.ceil(this.lobbyCountdown);
        if (n <= 3 && n > 0 && n !== this.lastCount) {
          this.lastCount = n;
          this.ui.big(String(n), { cls: 'count', dur: 0.9 });
          this.sound.beep(false);
        }
      }
    }
    this.updateLobbyHud();
  }

  updateLobbyHud() {
    const timer = this.lobbyCountdown === null ? 'Waiting' : formatTime(this.lobbyCountdown);
    const kind = (this.sync ? 'Party · ' : '') + (this.lobbyRanked ? 'Ranked lobby' : 'Unranked lobby');
    this.ui.setTop(kind, `Players ${this.participants.length} / ${TOTAL_PLAYERS}`, timer);
  }

  startTournament() {
    this.sound.init();
    this.sound.setMuted(this.settings.muted);
    this.sound.startMusic();
    const ranked = this.state === 'lobby' ? this.lobbyRanked : this.settings.mode === 'ranked';
    if (this.sync) while (this.lobbyQueue && this.lobbyQueue.length) this.lobbyJoin(false, true);
    if (this.state === 'lobby' && (this.participants.length === TOTAL_PLAYERS || this.sync)) {
      for (const p of this.participants) p.out = false;
    } else {
      const player = this.playerParticipant();
      this.participants = [player, ...makeBots(TOTAL_PLAYERS - 1, [player.name], this.lobbyLevel(ranked))];
    }
    this.ui.lobbyMsg(null);
    this.ui.touchStart(false);
    this.match = null;
    this.payout = { paid: false, cleared: 0 }; // Beans for this show, paid when your show ends
    if (ranked) this.beginMatch();
    this.showRanked = ranked;
    this.mapPicks = ROUNDS.map((s) => Math.floor(Math.random() * poolFor(s, ranked).length));
    this.round = this.sync ? 0 : this.firstRound;
    this.ui.hide('menu');
    this.ui.hide('results');
    this.startRound();
  }

  /** Which map a round is played on this tournament. */
  mapFor(round) {
    const slot = ROUNDS[round];
    if (!slot) return null;
    if (this.practice) return this.practice.M;
    if (this.sync) {
      // Everyone in a party works this out from the same seed and mode, so they all get the same map.
      const pool = poolFor(slot, this.sync.mode === 'ranked');
      const r = makeRng(this.sync.seed + round * 7919 + 3);
      return pool[Math.floor(r() * pool.length)];
    }
    const forced = this.forceMap && allMaps(slot).find((M) => mapId(M) === this.forceMap);
    if (forced) return forced;
    const pool = poolFor(slot, this.showRanked ?? this.settings.mode === 'ranked');
    if (!this.mapPicks) this.mapPicks = ROUNDS.map((s) => Math.floor(Math.random() * poolFor(s, this.showRanked ?? this.settings.mode === 'ranked').length));
    return pool[this.mapPicks[round] % pool.length];
  }

  startRound() {
    const def = ROUNDS[this.round];
    const sync = this.sync;
    // Party matches seed everything random so every player's course plays out the same.
    const seed = sync ? sync.seed + this.round * 7919 : 0;
    this.levelRng = sync ? makeRng(seed + 1) : null;
    const MapLevel = this.mapFor(this.round);
    this.setLevel(new MapLevel(this));
    this.levelRng = null;
    const L = this.level;
    if (sync) {
      sync.resetRound();
      L.netClient = !sync.host;
    }
    const alive = this.participants.filter((p) => !p.out);
    this.quota = Math.min(def.quota(alive.length), alive.length);
    shuffle(alive.slice(), sync ? makeRng(seed + 2) : Math.random).forEach((p, i) => {
      const c = this.makeChar(p);
      const s = L.spawns[i % L.spawns.length];
      c.place(s.x, s.y, s.z, s.facing ?? 0);
      c.frozen = true;
      c.puppet = this.isPuppet(p);
      if (!c.puppet && (!p.isPlayer || this.auto)) c.brain = new Brain(c, L);
      if (p.isPlayer) this.playerChar = c;
    });
    this.spectating = !this.playerChar;
    this.recId = mapId(MapLevel);
    this.roundPB = '';
    if (this.playerChar) this.records.played(this.recId);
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
      practice: !!this.practice,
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
    this.ui.hint((this.round === 0 || !!this.practice) && !this.spectating);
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
    // A controller's A button: Play on the menu, Resume when paused, the main button on the results screen.
    if (inp.pressed('PadA')) {
      if (this.paused) this.togglePause();
      else if (this.state === 'menu' && !this.ui.panel && !this.ui.$('play-btn').disabled) this.enterLobby();
      else if (this.state === 'results' && this.stateTime > 0.8) this.ui.pressPrimary();
    }
    if (this.sync) this.sync.tick(dt);
    this.netFrame();
    // A party match keeps going while you're paused: everyone else is still playing.
    if (this.paused && !this.sync) {
      this.ui.update(0);
      return;
    }
    const client = this.sync && !this.sync.host;
    if (client) {
      this.followHost();
      if (!this.sync) return; // the match ended under us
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
        if ((k >= 1 || skip) && !client) this.beginCountdown();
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
        if (this.stateTime >= 3 && !client) this.go();
        break;
      }
      case 'play':
        this.simulate(dt);
        if (client) this.checkOwnRules();
        else this.checkRules();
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
        if (this.stateTime > 2.8 && !client) this.showResults();
        break;
      case 'results':
        this.simulate(dt);
        this.handleSpectateInput();
        this.updateFollowCamera(dt);
        if (this.autoNext !== null && !client) {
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
    const sync = this.sync;
    if (sync) {
      // Party member: keep the course clock in step with the host's.
      const ht = this.netTime;
      if (ht !== null && ht !== undefined && !sync.host) {
        const diff = ht - (L.time + dt);
        if (Math.abs(diff) > 1.5) L.time = ht - dt;
        else L.time += diff * Math.min(1, dt * 3);
      }
      const now = performance.now();
      for (const c of this.chars) if (c.puppet) applyPuppet(c, now);
    }
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      L.time += h;
      L.physicsStep(h);
      L.world.step(L.time);
      for (const c of this.chars) if (!c.puppet) c.step(h, L.world);
      collideCharacters(this.chars);
    }
  }

  updateControllers(dt) {
    for (const c of this.chars) if (c.brain) c.brain.update(dt);
    const pc = this.playerChar;
    if (!pc || pc.brain) return;
    pc.move.set(0, 0, 0);
    if (!pc.active || pc.eliminated || pc.frozen || this.paused) return;
    const mv = this.input.moveVector();
    const yaw = this.cam.yaw;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    pc.move.set(sy * mv.y - cy * mv.x, 0, cy * mv.y + sy * mv.x);
    const l = pc.move.length();
    if (l > 1) pc.move.divideScalar(l);
    if (this.input.jumpPressed()) pc.jump(true); // again in mid-air: bellyflop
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
        else if (!c.puppet) this.respawn(c); // remote players respawn themselves
        continue;
      }
      if (L.type !== 'survival' && !c.finished) {
        this.passCheckpoints(c);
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

  /** Party member: only our own peanut's falls and checkpoints. The host decides who qualifies. */
  checkOwnRules() {
    const L = this.level;
    const c = this.playerChar;
    if (!c || !c.active) return;
    if (c.eliminated) {
      if (c.pos.y < L.killY - 16) {
        c.active = false;
        c.root.visible = false;
      }
      return;
    }
    if (c.pos.y < L.killY) {
      if (L.type !== 'survival') this.respawn(c);
      return;
    }
    if (L.type !== 'survival' && !c.finished) this.passCheckpoints(c);
  }

  /** Move a peanut's checkpoint on once it stands past the next one, and tell the player. */
  passCheckpoints(c) {
    const cps = this.level.checkpoints;
    if (!c.grounded) return;
    const was = c.checkpoint;
    for (let i = c.checkpoint + 1; i < cps.length; i++) if (c.pos.z > cps[i].z) c.checkpoint = i;
    if (c.checkpoint > was && c.isPlayer) {
      this.ui.feed(`Checkpoint! ${c.checkpoint} of ${cps.length - 1}`, '#3ec6ff', 'me good');
      this.sound.checkpoint();
    }
  }

  respawn(c) {
    const cp = this.level.checkpoints[c.checkpoint] || this.level.checkpoints[0];
    const side = cp.mirror && rand(0, 1) < 0.5 ? -1 : 1; // mirror: either side of the course
    c.place(side * cp.spawn[0] + rand(-cp.w, cp.w), cp.spawn[1], cp.spawn[2] + rand(-cp.d, cp.d), 0);
    c.invuln = 1.3;
    if (c.brain) c.brain.onRespawn();
    if (c.isPlayer) {
      this.sound.pop();
      this.sound.splash(0.5);
    }
  }

  onFinish(c) {
    const host = this.sync && this.sync.host;
    if (this.level.type === 'final') {
      if (this.winner) return;
      if (host) this.sync.fin.push(c.participant.idx);
      this.winner = c;
      c.finished = true;
      if (c.isPlayer) this.notePB(this.records.finished(this.recId, this.level.time - this.level.startTime, 1), true);
      this.particles.confettiBurst(this.level.starPos, 120);
      this.level.star.visible = false;
      return;
    }
    c.finished = true;
    if (host) this.sync.fin.push(c.participant.idx);
    this.qualifiedCount++;
    this.ui.feed(`${c.name} qualified!`, c.color, c.isPlayer ? 'me good' : 'good');
    this.particles.confettiBurst(c.pos, c.isPlayer ? 90 : 25);
    if (c.isPlayer) {
      const place = this.qualifiedCount;
      const gain = this.rankedAward(`Qualified #${place}`, raceRP(place));
      this.setPerf(0.35);
      const time = this.level.time - this.level.startTime;
      this.notePB(this.records.finished(this.recId, time, place));
      this.ui.big('QUALIFIED!', { cls: 'good', dur: 2.4, sub: `You finished #${place} in ${fmtBest(time)}` + (this.match ? ` · ${fmtRP(gain)} RP` : '') });
      this.sound.qualify();
      // Hand the player's wobbler to a bot brain so it celebrates on its own,
      // then switch the camera over to the racers still on the course.
      if (!c.brain) c.brain = new Brain(c, this.level);
      this.spectateAt = this.stateTime + 2.2;
    } else this.sfx('pop', c);
  }

  eliminate(c) {
    c.eliminated = true;
    if (this.sync && this.sync.host) this.sync.out.push(c.participant.idx);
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
      if (!this.winner && !(this.sync && !this.sync.host)) {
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
        if (best && this.sync && this.sync.host) this.sync.fin.push(best.participant.idx);
      }
      qualified = this.winner ? [this.winner] : [];
    }
    this.roundQualified = qualified;
    const me = this.playerChar;
    if (me && qualified.includes(me)) {
      if (L.type === 'survival') this.records.survived(this.recId);
      // Out of time, but you were closest to the star: it still counts, just with no time.
      else if (L.type === 'final' && !me.finished) this.notePB(this.records.finished(this.recId, null, 1), true);
    }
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
    const sync = this.sync;
    const remaining = this.participants.filter((p) => !p.out);
    const isLast = L.type === 'final' || remaining.length <= 1 || this.round >= ROUNDS.length - 1;
    this.resultsLast = isLast;
    const list = q.map((c) => ({ name: c.name, color: c.color, isPlayer: c.isPlayer }));
    this.ui.setHud(false);
    this.ui.spectate(null);
    if (this.practice) {
      this.showPracticeResults(list);
      return;
    }
    if (isLast) {
      const champ = L.type === 'final' ? this.winner : this.chars.find((c) => remaining.includes(c.participant)) || null;
      const youWon = champ && champ.isPlayer;
      const me = this.participants.find((p) => p.isPlayer);
      if (me) this.records.show(!!youWon);
      const extra = pc && q.includes(pc) && L.type !== 'final' ? 1 : 0; // got through the round that ended it
      const beans = me ? this.payShow(extra, !!youWon) : null;
      let buttons = [
        { label: 'Play again', primary: true, action: () => this.enterLobby() },
        { label: 'Main menu', action: () => this.enterMenu() },
      ];
      let sub = youWon
        ? `You out-wobbled ${TOTAL_PLAYERS - 1} rivals and grabbed the Golden Star!`
        : me && me.out
          ? 'So close! Give it another go.'
          : 'What a show!';
      if (sync && !sync.host) {
        sync.over = true;
        buttons = [{ label: 'Main menu', primary: true, action: () => this.enterMenu() }];
        sub += ` Stay here and you'll join ${sync.hostName}'s next match.`;
      } else if (sync) buttons[0].label = 'Play again with party';
      this.ui.results({
        title: youWon ? 'CHAMPION!' : champ ? `${champ.name} wins!` : 'No winner!',
        cls: youWon ? 'good' : '',
        sub,
        list: champ ? [{ name: champ.name, color: champ.color, isPlayer: champ.isPlayer }] : [],
        ranked: this.rankedResults(),
        beans,
        buttons,
      });
      this.autoNext = null;
      this.net.setStatus('menu'); // ready for the party's next match
      return;
    }
    const next = this.mapFor(this.round + 1).title;
    const playerIn = pc && q.includes(pc);
    let beans = null;
    if (pc && this.payout && !this.payout.paid) {
      if (playerIn) this.payout.cleared++;
      else beans = this.payShow(0, false); // out: your show is over, so it pays now
    }
    const sub = `${q.length} of ${this.chars.length} peanuts advance to Round ${this.round + 2}: ${next}`;
    let buttons;
    if (sync && !sync.host) {
      // The host moves everyone on; the countdown on the button follows theirs.
      buttons = [{ label: playerIn ? 'Next round' : 'Keep watching', primary: true, auto: true, action: () => {} }];
      if (!playerIn) buttons.push({ label: 'Leave match', action: () => this.enterMenu() });
    } else if (sync) {
      buttons = [{ label: playerIn ? 'Next round' : 'Keep watching', primary: true, auto: true, action: () => this.nextRound() }];
      if (!playerIn) buttons.push({ label: 'End party match', action: () => this.enterMenu() });
    } else {
      buttons = playerIn
        ? [{ label: 'Next round', primary: true, auto: true, action: () => this.nextRound() }]
        : [
            { label: 'Keep watching', primary: true, auto: !pc, action: () => this.nextRound() },
            { label: 'Play again', action: () => this.enterLobby() },
            { label: 'Main menu', action: () => this.enterMenu() },
          ];
    }
    this.ui.results({
      title: pc ? (playerIn ? 'QUALIFIED!' : 'ELIMINATED') : 'Round complete',
      cls: pc ? (playerIn ? 'good' : 'bad') : '',
      sub,
      list,
      ranked: this.rankedResults(),
      beans,
      buttons,
    });
    this.autoNext = buttons.some((b) => b.auto) ? (this.auto ? 1.5 : 10) : null;
    if (sync && !sync.host) this.autoNext = null;
  }

  /** Pays your Beans for this show (once). extra = one more round cleared. */
  payShow(extra, crown) {
    const pay = this.payout;
    if (!pay || pay.paid || this.practice) return null;
    pay.paid = true;
    return this.wallet.payShow({ cleared: pay.cleared + extra, crown });
  }

  /** Remembers a new personal best for the results screen, and cheers it now. */
  notePB(best, final = false) {
    if (!best) return;
    if (best.time) this.roundPB = final ? 'Fastest star grab yet!' : 'New best time!';
    else if (best.place) this.roundPB = 'Your best place yet!';
    else if (best.first) this.roundPB = final ? 'Your first star on this map!' : 'Your first finish on this map!';
    if (best.time || best.place) {
      this.ui.feed(`New personal best! ${this.roundPB}`, '#ffb800', 'me good');
      this.sound.pop(0.8);
    }
  }

  /** Every map, grouped by round, with your best on each (for the practice panel and player card). */
  practiceGroups() {
    return ROUNDS.map((slot) => ({
      kind: slot.kind,
      label: PRACTICE_LABELS[slot.kind],
      maps: allMaps(slot).map((M) => {
        const id = mapId(M);
        return { id, title: M.title, blurb: M.blurb || '', only: mapOnly(slot, M), best: this.records.summary(id, slot.kind), played: this.records.get(id).plays > 0 };
      }),
    }));
  }

  /** Play one map on its own against bots: no RP, but your personal bests count. */
  startPractice(id) {
    const slot = ROUNDS.findIndex((s) => allMaps(s).some((M) => mapId(M) === id));
    if (slot < 0 || this.sync) return;
    this.net.cancelSearch();
    if (this.net.party && this.net.party.members.length > 1) return;
    this.abandonMatch();
    this.practice = { id, M: allMaps(ROUNDS[slot]).find((M) => mapId(M) === id) };
    this.payout = null; // practice never pays Beans
    this.sound.init();
    this.sound.setMuted(this.settings.muted);
    this.sound.startMusic();
    this.paused = false;
    this.ui.openPanel(null);
    this.ui.hide('menu');
    this.ui.hide('results');
    this.ui.hide('pause');
    this.ui.lobbyMsg(null);
    this.ui.touchStart(false);
    const player = this.playerParticipant();
    const n = PRACTICE_FIELD[ROUNDS[slot].kind];
    this.participants = [player, ...makeBots(n - 1, [player.name], this.lobbyLevel(false))];
    this.match = null;
    this.mapPicks = null;
    this.round = slot;
    this.net.setStatus('match');
    this.startRound();
  }

  showPracticeResults(list) {
    const L = this.level;
    const pc = this.playerChar;
    const made = pc && this.roundQualified.includes(pc);
    const id = this.practice.id;
    let title;
    if (L.type === 'final') title = made ? 'YOU GOT THE STAR!' : `${this.winner ? this.winner.name : 'Nobody'} got the star`;
    else if (L.type === 'survival') title = made ? 'SURVIVED!' : 'ELIMINATED';
    else title = made ? 'QUALIFIED!' : 'ELIMINATED';
    const best = this.records.summary(id, ROUNDS[this.round].kind);
    const sub = (this.roundPB ? `${this.roundPB} ` : '') + `Your record on ${L.name}: ${best}.`;
    this.ui.results({
      title,
      cls: made ? 'good' : 'bad',
      sub,
      list: L.type === 'final' ? list : [],
      buttons: [
        { label: 'Try again', primary: true, action: () => this.startPractice(id) },
        {
          label: 'Pick another map',
          action: () => {
            this.enterMenu();
            this.ui.openPanel('practice');
          },
        },
        { label: 'Main menu', action: () => this.enterMenu() },
      ],
    });
    this.autoNext = null;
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
    this.ui.pauseNote(this.match && !this.match.done, this.sync);
    if (this.paused) {
      this.ignoreUnlock = !!document.pointerLockElement;
      this.releaseLock();
    }
  }

  /** Switch between high and low graphics. The renderer is built once, so this reloads. */
  setGraphics(mode) {
    this.settings.gfx = mode === 'low' ? 'low' : 'high';
    saveSettings(this.settings);
    const url = new URL(location.href);
    url.searchParams.delete('lowgfx');
    location.replace(url.toString());
  }

  /** Settings: should the camera swing over (or under) signs that block your peanut? */
  setCamDodge(on) {
    this.settings.camDodge = !!on;
    saveSettings(this.settings);
    this.ui.renderSettings();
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

  // ------------------------------------------------------------------ party play

  /** What the host tells its party it's doing. */
  netPhase() {
    if (this.state === 'results') return this.resultsLast ? 'over' : 'results';
    return this.state;
  }

  /** Every frame: refresh the friends UI now and then, and follow the party leader into matches. */
  netFrame() {
    const now = performance.now();
    this.net.tick();
    if (now - this.netUiAt > 2000) this.netDirty = true; // invites expire, friends go offline
    if (this.netDirty && now - this.netUiAt > 250) {
      this.netDirty = false;
      this.netUiAt = now;
      this.ui.renderSocial();
      this.syncMenuParty();
    }
    const party = this.net.party;
    if (!party || party.isLeader) return;
    const waiting = this.state === 'menu' || (this.state === 'results' && this.sync && this.sync.over);
    if (!waiting) return;
    const lead = this.net.leaderPresence();
    const hs = lead && lead.presence && lead.presence.hs;
    if (!hs || typeof hs !== 'object' || hs.ph !== 'lobby' || !hs.id || String(hs.id) === this.lastMatchId) return;
    if (this.sync && this.sync.id === String(hs.id)) return;
    if (!Array.isArray(hs.ro) || !hs.ro.some((a) => Array.isArray(a) && a[0] === this.net.myPeer)) return;
    this.ui.toast(`Joining ${party.members.find((m) => m.leader)?.name || 'your party'}'s match`);
    this.enterPartyMatch(hs);
  }

  /** Party member: follow the host's rounds and results. */
  followHost() {
    const sync = this.sync;
    this.netTime = null;
    if (sync.hostGoneFor() > 3000 && !sync.over) {
      this.partyAbort(`${sync.hostName} left the match, so it ended. No MMR lost.`);
      return;
    }
    const hv = sync.hostView();
    if (!hv) return;
    const hs = hv.hs;
    const ph = hs.ph;
    if (this.state === 'lobby') {
      if (ph === 'lobby') {
        this.netTime = sync.hostTime();
        return;
      }
      if (!(ph in PHASES)) return;
      this.startTournament();
    }
    const r = Math.floor(Number(hs.r) || 0);
    if (r < this.round || !(ph in PHASES)) return;
    // Catch up with the host, step by step, if we fell behind (a slow frame, a background tab).
    for (let guard = 0; guard < 8 && r > this.round; guard++) {
      if (this.state === 'intro') this.beginCountdown();
      else if (this.state === 'countdown') this.go();
      else if (this.state === 'play') this.endRound();
      else if (this.state === 'roundEnd') this.showResults();
      else if (this.state === 'results') {
        if (!ROUNDS[this.round + 1]) return;
        this.ui.hide('results');
        this.round++;
        const po = new Set(Array.isArray(hs.po) ? hs.po : []);
        for (const p of this.participants) p.out = po.has(p.idx);
        this.startRound();
      } else return;
    }
    if (r !== this.round) return;
    const hp = PHASES[ph];
    if (this.state === 'intro' && hp >= 1) this.beginCountdown();
    if (this.state === 'countdown' && hp >= 2) this.go();
    if (this.state === 'countdown' || this.state === 'play' || this.state === 'roundEnd') {
      this.netTime = sync.hostTime();
      const L = this.level;
      if (L.started && Number(hs.ls) >= 0) L.startTime = Number(hs.ls) / 100;
      if (L.type === 'survival' && L.syncMeteors) {
        L.syncMeteors(hs.met);
        unpackTiles(hs.tl, L.tiles, (t, d) => L.crack(t, d));
      }
    }
    if (this.state === 'play' || this.state === 'roundEnd') this.applyHostLists(hs);
    if (this.state === 'play' && hp >= 3) this.endRound();
    if (this.state === 'roundEnd' && hp >= 4) this.showResults();
    if (this.state === 'results' && ph === 'results' && Number(hs.an) >= 0) this.ui.setAuto(Math.ceil(Number(hs.an) / 10));
  }

  /** Who qualified and who's out, in the host's order. */
  applyHostLists(hs) {
    const sync = this.sync;
    const fin = Array.isArray(hs.fin) ? hs.fin : [];
    const out = Array.isArray(hs.out) ? hs.out : [];
    for (; sync.applied.fin < fin.length; sync.applied.fin++) {
      const c = this.charByIdx(fin[sync.applied.fin]);
      if (c && !c.finished && this.winner !== c) this.onFinish(c);
    }
    for (; sync.applied.out < out.length; sync.applied.out++) {
      const c = this.charByIdx(out[sync.applied.out]);
      if (c && !c.eliminated) this.eliminate(c);
    }
  }

  /** The party match stopped early (the host left): no MMR lost. */
  partyAbort(msg) {
    if (this.match && !this.match.done) this.match.done = true;
    this.enterMenu();
    this.ui.toast(msg, 6);
  }

  /** Host: a party member left mid-match; a bot takes over their peanut. */
  onRemoteLeft(c) {
    const p = c.participant;
    p.left = true;
    p.remote = false;
    c.left = true;
    c.puppet = false;
    c.netBuf = null;
    if (this.sync) this.sync.left.add(p.idx);
    if (c.active && !c.eliminated && this.level) c.brain = new Brain(c, this.level, this.state === 'lobby' ? 'lobby' : null);
    this.ui.feed(`${p.name} left · a bot took over`, p.color, 'warn');
  }

  /** Our peanut (or, hosting, a bot) dived into someone else's. */
  netHit(target, n, s, up, stun) {
    if (this.sync) this.sync.sendHit(target, n, s, up, stun);
  }

  onInvite() {
    this.netDirty = true;
    this.sound.init();
    this.sound.pop(0.7);
    this.ui.renderSocial();
  }

  onPartyUpdate() {
    this.netDirty = true;
  }

  onPartyLeft(msg) {
    this.netDirty = true;
    if (this.sync && !this.sync.host) {
      this.partyAbort(msg || 'You left the party, so you left the match.');
      return;
    }
    if (msg) this.ui.toast(msg, 6);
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
    // Swinging past signs over the course can be turned off in Settings.
    const blockers = this.level && this.settings.camDodge !== false ? this.level.camBlockers : null;
    this.cam.update(dt, f.pos, this.input, this.level ? this.level.world : null, blockers);
    this.shadowFocus.copy(f.pos);
  }

  /**
   * Main lobby camera: your peanut (and your party's) framed in the part of the screen the
   * menu leaves clear: big in the middle on its own, beside an open panel, the whole group
   * when friends are in.
   */
  updateMenuCamera(dt) {
    const wide = this.camera.aspect > 1.05;
    const t = this.level.time;
    const sway = Math.sin(t * 0.3) * 0.12;
    const pos = _v;
    const look = _v2;
    const tv = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const win = !wide && this.ui.panel === 'shop' ? this.ui.shopWindow() : null;
    if (win) {
      // The Shop covers the bottom half: frame your peanut in the gap above it.
      const H = window.innerHeight;
      const d = clamp((2.1 * H) / (1.6 * Math.max(80, win[1] - win[0]) * tv), 3.2, 12);
      const dy = (0.5 - (win[0] + win[1]) / 2 / H) * 2 * d * tv;
      pos.set(sway * 0.5, 1.3, d);
      look.set(0, 1.0 - dy, 0);
    } else {
      const party = this.partyChars.length > 0;
      const fr = this.ui.menuFrame(party, wide);
      const W = window.innerWidth;
      const H = window.innerHeight;
      const th = tv * this.camera.aspect;
      let L = -0.7;
      let R = 0.7;
      for (const c of this.partyChars) {
        const x = c.brain && c.brain.home ? c.brain.home.x : c.pos.x;
        L = Math.min(L, x - 0.7);
        R = Math.max(R, x + 0.7);
      }
      // The clear area in screen terms (-1 to 1 across, 1 to -1 down).
      const nl = (fr.left / W) * 2 - 1;
      const nr = (fr.right / W) * 2 - 1;
      const nt = 1 - (fr.top / H) * 2;
      const nb = 1 - (fr.bottom / H) * 2;
      // Far enough back that everyone fits across, and your peanut fits top to bottom.
      const base = wide ? (party ? 4.0 : 3.1) : party ? 5.2 : 4.4;
      const D = Math.min(wide ? 9 : 8, Math.max(base, (R - L) / (th * Math.max(0.2, nr - nl)), 1.9 / (tv * Math.max(0.2, nt - nb))));
      const cx = (L + R) / 2 - (D * th * (nl + nr)) / 2;
      const cy = 1.05 - (D * tv * (nt + nb)) / 2;
      pos.set(cx + sway, cy + 0.2 + D * 0.08, D);
      look.set(cx, cy, 0);
    }
    const mc = this.menuCam;
    if (!mc.ready || this.stateTime < 0.05) {
      mc.pos.copy(pos);
      mc.look.copy(look);
      mc.ready = true;
    }
    const k = Math.min(1, dt * 5);
    mc.pos.lerp(pos, k);
    mc.look.lerp(look, k);
    this.camera.position.copy(mc.pos);
    this.camera.lookAt(mc.look);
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
      c.tag.visible = this.state === 'menu' ? !!c.menuTag : c.active && d < 24 && !(c === focus && c.isPlayer);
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
    const label = this.practice ? `Practice: ${L.name}` : this.round === ROUNDS.length - 1 ? `Final: ${L.name}` : `Round ${this.round + 1}: ${L.name}`;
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
      if (name === 'jump' || name === 'dive' || name === 'flop') return;
      v = clamp(1 - this.distToFocus(c.pos) / 22, 0, 1) * 0.6;
      if (v < 0.05) return;
    }
    if (name === 'jump') this.sound.jump(v);
    else if (name === 'dive') this.sound.dive(v);
    else if (name === 'land') this.sound.land(v);
    else if (name === 'boing') this.sound.boing(v);
    else if (name === 'pop') this.sound.pop(v);
    else if (name === 'flop') this.sound.flop(v);
    else if (name === 'splat') this.sound.splat(v);
  }

  /** A bellyflop hit the floor: a thud, and anyone right beside it gets bumped. */
  onSplat(c) {
    this.sfx('splat', c);
    if (this.state !== 'menu' && c === this.focusTarget()) this.cam.shake = Math.max(this.cam.shake, 0.35);
    if (this.level && this.level.onSplat) this.level.onSplat(c);
    if (c.puppet || this.state === 'menu') return; // another player's game does their bumping
    for (const o of this.chars) {
      if (o === c || !o.active || o.eliminated || o.invuln > 0 || o.finished) continue;
      const dx = o.pos.x - c.pos.x;
      const dz = o.pos.z - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.1 || Math.abs(o.pos.y - c.pos.y) > 1.3) continue;
      const n = d > 0.01 ? { x: dx / d, y: 0, z: dz / d } : { x: 1, y: 0, z: 0 };
      if (o.puppet) this.netHit(o, n, 1.5, 3.2, 0.4);
      else o.knockback(n, 1.5, 3.2, 0.4);
    }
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
