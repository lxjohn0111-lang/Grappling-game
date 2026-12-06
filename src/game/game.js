// WOBBLEHOOK — game orchestration: boot, map loading, match flow, the frame loop, pause / pointer-lock
// handling, damage & kill bookkeeping, rewards, locker showcase and the CrazyGames SDK lifecycle.
import * as THREE from 'three';
import { Renderer, QUALITY } from '../engine/renderer.js';
import { Atmosphere, SKY_PRESETS } from '../engine/sky.js';
import { buildTextureLibrary, setMaxAnisotropy } from '../engine/textures.js';
import { audio } from '../engine/audio.js';
import { Input } from '../engine/input.js';
import { PhysicsWorld } from '../engine/physics.js';
import { clamp, damp, rand, DEG, nextFrame } from '../engine/util.js';
import { buildMaterials, WIND_TIME, MAT } from './materials.js';
import { renderWeaponIcons } from './weapons.js';
import { Builder } from './builder.js';
import { Fighter } from './fighter.js';
import { JellyCharacter } from './character.js';
import { Effects } from './effects.js';
import { Combat } from './combat.js';
import { Pickups } from './pickups.js';
import { Viewmodel } from './viewmodel.js';
import { Player } from './player.js';
import { Rope } from './rope.js';
import { Bot, BOT_NAMES } from './bot.js';
import { HUD } from './hud.js';
import { Menu } from './menu.js';
import { Match, MODES } from './match.js';
import { Progression } from './progression.js';
import { COLORS, HATS, EYES, ROPES } from './cosmetics.js';
import { MAPS, getMap } from './maps/index.js';
import { sdk } from './sdk.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const LOCKER_POS = new THREE.Vector3(0, 320, 0);
const TEAM_PALETTE = [
  ['blueberry', 'midnight', 'mint', 'snow'],
  ['cherry', 'orange', 'bubblegum', 'cola'],
];
const EXPLOSIVE = new Set(['rocket', 'grenade', 'nade', 'barrel', 'handnade']);

function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function freshStats() {
  return { kills: 0, deaths: 0, score: 0, streak: 0, bestStreak: 0, headshots: 0, damage: 0, swingKills: 0, airKills: 0, voidKills: 0 };
}

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.state = 'loading';
    this.time = 0;
    this.realTime = 0;
    this.fighters = [];
    this.bots = [];
    this.ropes = new Map();
    this.map = null;
    this.match = null;
    this.thirdPerson = false;
    this.gradeSaturation = 1.1;
    this.botPlayerBias = 4;
    this.outroT = 0;
    this.lockerView = false;
    this.lockerAngle = 0;
    this.matchXP = 0;
    this.matchLevelUps = [];
    this.hintT = 0;
    this._gt = { point: new THREE.Vector3(), normal: new THREE.Vector3(), fighter: null, surface: 'concrete', assist: false };
    this._gtPlayer = { point: new THREE.Vector3(), normal: new THREE.Vector3(), fighter: null, surface: 'concrete', assist: false };
    this._gh = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this._gh2 = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this._sunHit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this.vmSunFactor = 1;
    this.frame = this.frame.bind(this);
  }

  // =====================================================================================
  // boot
  // =====================================================================================
  async init(onProgress = () => {}) {
    const report = (p, label) => onProgress(clamp(p, 0, 1), label);
    this.progression = new Progression();
    this.progression.load();
    const settings = this.progression.data.settings;

    // renderer + scenes
    this.renderer = new Renderer(this.canvas);
    const r = this.renderer;
    setMaxAnisotropy(Math.min(8, r.renderer.capabilities.getMaxAnisotropy()));
    const qKey = settings.quality && QUALITY[settings.quality] ? settings.quality : Renderer.detectQuality(r.renderer);
    r.autoQuality = !settings.quality;
    r.setQuality(qKey);
    this.quality = r.quality;
    r.onAutoDowngrade = (k) => {
      this.quality = r.quality;
      if (this.atmosphere) this.atmosphere.setShadowMapSize(QUALITY[k].shadows);
    };

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(92, window.innerWidth / window.innerHeight, 0.05, 2600);
    this.camera.rotation.order = 'YXZ';
    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 50);

    // procedural texture library (heaviest part of loading) — yield between steps for the progress bar
    report(0.02, 'Mixing jelly');
    const lib = buildTextureLibrary();
    const n = lib.steps.length;
    for (let i = 0; i < n; i++) {
      lib.run(i);
      report(0.04 + (i / n) * 0.5, 'Painting textures');
      if (i % 2 === 1) await nextFrame();
    }
    buildMaterials();
    report(0.56, 'Wobbling the jelly');
    await nextFrame();

    // audio is synthesised offline (fast) — keep the bar moving while it renders
    await audio.init((p) => report(0.56 + p * 0.2, 'Tuning the boings'));
    audio.volumes.master = settings.master;
    audio.volumes.music = settings.music;
    audio.volumes.sfx = settings.sfx;
    audio.applyVolumes();
    if (sdk.muted) audio.setMuted(true);
    sdk.onMuteChange = (m) => audio.setMuted(m);
    sdk.onAdStart = () => {
      audio.setAdMuted(true);
      this.input && this.input.clear();
    };
    sdk.onAdEnd = () => audio.setAdMuted(false);

    // lighting
    this.atmosphere = new Atmosphere(r.renderer, this.scene);
    this.atmosphere.setShadowMapSize(this.quality.shadows);
    this.vmSun = new THREE.DirectionalLight(0xffffff, 3);
    this.vmHemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
    this.vmScene.add(this.vmSun, this.vmSun.target, this.vmHemi);

    r.setup(this.scene, this.camera, this.vmScene, this.vmCamera);
    r.resize();
    window.addEventListener('resize', () => r.resize());

    // systems
    this.world = new PhysicsWorld();
    this.input = new Input(this.canvas);
    this.effects = new Effects(this);
    this.combat = new Combat(this);
    this.pickups = new Pickups(this);
    this.viewmodel = new Viewmodel(this, this.vmScene, this.vmCamera);
    this.hud = new HUD(this, this.uiRoot);
    this.menu = new Menu(this, this.uiRoot);
    report(0.8, 'Polishing weapons');
    await nextFrame();
    try {
      this.hud.setIcons(renderWeaponIcons(r.renderer));
    } catch (e) {
      console.warn('weapon icons failed', e);
    }
    r.renderer.setRenderTarget(null);

    // the local player's fighter persists across matches
    const cos = this.progression.cosmetics();
    const pf = new Fighter(this, { name: 'YOU', isPlayer: true, cosmetics: cos });
    this.player = new Player(this, pf, this.viewmodel);
    this.viewmodel.setCosmetics(cos.color, cos.rope);
    this.ropes.set(pf, new Rope(this.scene, cos.rope, false));

    this.buildLocker();
    this.applySettings(true);
    this.bindEvents();
    if (this.input.isTouch) {
      this.input.buildTouchUI(this.uiRoot);
      this.input.setTouchVisible(false);
    }

    // first match: straight into gameplay (bots already fighting) on the player's last map / mode
    report(0.85, 'Building the arena');
    await nextFrame();
    const last = this.progression.data.last;
    this.startMatch(MODES[last.mode] ? last.mode : 'ffa', getMap(last.map).id);
    report(0.95, 'Compiling shaders');
    await this.precompile();
    report(1, 'Ready');
  }

  async precompile() {
    const r = this.renderer.renderer;
    // three.js only compiles visible objects: briefly reveal pooled effects, projectiles, the locker
    // etc. so their shaders do not hitch the first time they appear mid-fight
    const hidden = [];
    for (const sc of [this.scene, this.vmScene]) {
      sc.traverse((o) => {
        if (!o.visible) {
          hidden.push(o);
          o.visible = true;
        }
      });
    }
    const restore = () => {
      for (const o of hidden) o.visible = false;
    };
    try {
      if (r.compileAsync) {
        await Promise.race([r.compileAsync(this.scene, this.camera), new Promise((res) => setTimeout(res, 6000))]);
        await Promise.race([r.compileAsync(this.vmScene, this.vmCamera), new Promise((res) => setTimeout(res, 3000))]);
      } else {
        r.compile(this.scene, this.camera);
        r.compile(this.vmScene, this.vmCamera);
      }
    } catch (e) {
      console.warn('precompile', e);
    }
    restore();
  }

  start() {
    this.lastNow = performance.now();
    requestAnimationFrame(this.frame);
  }

  bindEvents() {
    const inp = this.input;
    inp.onLockChange = (locked) => this.onLockChange(locked);
    inp.onLockError = () => this.onLockError();
    // a click / tap on the game view starts or resumes play
    this.canvas.addEventListener('pointerdown', () => this.onViewClick());
    if (this.hud.prompt) this.hud.prompt.addEventListener('pointerdown', () => this.onViewClick());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && this.match && this.match.state === 'playing') this.pause();
    });
    window.addEventListener('blur', () => {
      if (this.input.isTouch && this.state === 'playing' && this.match && this.match.state === 'playing') this.pause();
    });
  }

  onViewClick() {
    audio.resume();
    if (this.state === 'loading' || this.state === 'menu') return;
    if (this.state === 'paused' && this.menu.open) return;
    if (this.input.isTouch) {
      if (this.state === 'paused') this.enterPlay();
      else if (this.match && this.match.state === 'warmup') this.beginMatch();
      return;
    }
    if (this.input.freeLook) {
      if (this.state === 'paused' || (this.match && this.match.state === 'warmup')) this.enterPlay();
      return;
    }
    if (!this.input.locked) this.input.requestLock();
  }

  /** The page frame refuses pointer lock: play with a free mouse (aim by moving over the view). */
  onLockError() {
    if (this.input.isTouch || this.input.freeLook) return;
    this.input.freeLook = true;
    if (this.state === 'loading' || this.state === 'menu') return;
    if (this.state === 'paused' && this.menu.open) return;
    this.input.clear();
    this.enterPlay();
    this.hud.toast('MOUSE LOCK UNAVAILABLE - FREE AIM', '#ffd23a');
  }

  onLockChange(locked) {
    if (locked) {
      audio.resume();
      this.input.clear();
      if (this.state === 'loading' || this.state === 'menu') {
        this.input.exitLock();
        return;
      }
      this.enterPlay();
      return;
    }
    // lost pointer lock: pause, unless the match is wrapping up or we are not in active play
    if (this.state === 'playing' && this.match && this.match.state !== 'ended') {
      if (this.match.state === 'warmup') return;
      this.pause();
    }
  }

  enterPlay() {
    if (this.menu.open) this.menu.hide();
    this.state = 'playing';
    this.hud.show(true);
    this.hud.setPrompt('');
    audio.setMenuMusic(false);
    if (this.input.isTouch) this.input.setTouchVisible(true);
    if (this.match && this.match.state === 'warmup') this.beginMatch();
    else sdk.gameplayStart();
  }

  // =====================================================================================
  // map + match lifecycle
  // =====================================================================================
  loadMap(id) {
    const def = getMap(id);
    if (this.dynamicLayer && this.dynamicLayer.dispose) this.dynamicLayer.dispose();
    this.dynamicLayer = null;
    if (this.builder) this.builder.dispose();
    this.world.clear();
    this.effects.clear();
    this.combat.clear();
    const b = new Builder(this.scene, this.world);
    def.build(b);
    // barrel colliders must be registered before the BVH is built
    this.pickups.setup(b.pickups, b.barrels);
    b.build();
    this.builder = b;
    // spawn fallback: centres of walkable zones
    const spawns = [...b.spawns];
    if (spawns.length < 8) {
      for (const z of b.zones) {
        const w = z.max.x - z.min.x;
        const d = z.max.y - z.min.y;
        if (w < 3 || d < 3) continue;
        spawns.push({ pos: new THREE.Vector3((z.min.x + z.max.x) / 2, z.y + 0.2, (z.min.y + z.max.y) / 2), yaw: Math.random() * Math.PI * 2 });
      }
    }
    this.map = { ...def, zones: b.zones, anchors: b.anchors, spawns, nav: b.navPoints };
    const preset = SKY_PRESETS[def.sky] || SKY_PRESETS.golden;
    this.atmosphere.apply(preset);
    this.atmosphere.setShadowExtent(def.shadowExtent || 60);
    this.syncViewmodelLighting(preset);
    this.gradeSaturation = def.saturation || 1.1;
    audio.setAmbience(def.ambience);
    this.dynamicLayer = def.createDynamic ? def.createDynamic(this.scene, this) : null;
  }

  syncViewmodelLighting(preset) {
    const a = this.atmosphere;
    this.vmSun.color.copy(a.sun.color);
    this.vmSunBase = a.sun.intensity * 0.85;
    this.vmSun.intensity = this.vmSunBase;
    this.vmSun.position.copy(a.sunDir).multiplyScalar(10);
    this.vmSun.target.position.set(0, 0, 0);
    this.vmHemi.color.copy(a.hemi.color);
    this.vmHemi.groundColor.copy(a.hemi.groundColor);
    this.vmHemi.intensity = a.hemi.intensity;
    this.vmScene.environment = this.scene.environment;
    this.vmScene.environmentIntensity = (preset.envIntensity ?? 1) * 1.1;
  }

  clearFighters() {
    for (const f of this.fighters) {
      if (f.isPlayer) continue;
      this.scene.remove(f.char.root);
      f.char.dispose && f.char.dispose();
      const rope = this.ropes.get(f);
      if (rope) {
        rope.dispose();
        this.ropes.delete(f);
      }
    }
    this.fighters = [];
    this.bots = [];
  }

  startMatch(modeId, mapId) {
    const prog = this.progression;
    const mode = MODES[modeId] || MODES.ffa;
    prog.data.last = { mode: mode.id, map: mapId };
    prog.markDirty();
    if (!this.map || this.map.id !== mapId) this.loadMap(mapId);
    else {
      this.effects.clear();
      this.combat.clear();
      this.pickups.resetForMatch();
    }
    this.clearFighters();
    this.match = new Match(this, mode.id);
    this.pickups.forceWeapon = mode.forceWeapon || null;
    this.outroT = 0;
    this.matchXP = 0;
    this.matchLevelUps = [];
    const diff = prog.data.settings.difficulty || 'normal';
    this.botPlayerBias = { easy: 0, normal: 4, hard: 8 }[diff] ?? 4;

    // player
    const pf = this.player.fighter;
    pf.team = mode.teams ? 0 : -1;
    pf.stats = freshStats();
    pf.lastStreak = 0;
    this.fighters.push(pf);

    // bots with random looks (including unlockables, so players see what they can earn)
    const names = shuffled(BOT_NAMES);
    for (let i = 0; i < mode.bots; i++) {
      const team = mode.teams ? (i < 3 ? 0 : 1) : -1;
      const colorId = mode.teams ? TEAM_PALETTE[team][i % 4] : COLORS[Math.floor(Math.random() * COLORS.length)].id;
      const rope = ROPES[Math.floor(Math.random() * ROPES.length)].color;
      const cos = {
        color: colorId,
        hat: Math.random() < 0.8 ? HATS[1 + Math.floor(Math.random() * (HATS.length - 1))].id : 'none',
        eyes: EYES[Math.floor(Math.random() * EYES.length)].id,
        rope,
      };
      const f = new Fighter(this, { name: names[i % names.length], cosmetics: cos, team });
      this.fighters.push(f);
      this.bots.push(new Bot(this, f, diff));
      this.ropes.set(f, new Rope(this.scene, rope, true));
    }
    for (const f of this.fighters) this.respawn(f, true);
    this.player.deathT = 0;
    this.hud.hideDeath();
    this.hud.refreshWeapon();
    this.viewmodel.setWeapon(pf.weapon.id, true);

    this.state = 'playing';
    this.hud.show(true);
    this.showStartPrompt();
    audio.setMenuMusic(false);
    if (prog.data.firstRun) this.hintT = 40;
  }

  showStartPrompt() {
    const touch = this.input.isTouch;
    const m = this.match.mode;
    this.hud.setPrompt(
      `<div class="pbox"><div class="plogo">WOBBLE<b>HOOK</b></div>` +
        `<div class="pmode" style="--c:${m.color}">${m.name} · ${this.map.name}</div>` +
        `<div class="pcta">${touch ? 'TAP TO PLAY' : 'CLICK TO PLAY'}</div>` +
        (touch
          ? `<div class="pkeys">Left stick move · Right side look · <b>HOOK</b> grapple · <b>JUMP</b> to fling off the rope</div>`
          : `<div class="pkeys"><span><b>RMB</b> / <b>E</b> grapple</span><span><b>SHIFT</b> reel in</span><span><b>SPACE</b> fling / double jump</span><span><b>LMB</b> shoot</span><span><b>CTRL</b> slide</span><span><b>F</b> slap</span></div>`) +
        `</div>`
    );
  }

  /** First click of a match: the clock starts, warm-up kills are forgotten. */
  beginMatch() {
    const m = this.match;
    if (!m || m.state !== 'warmup') return;
    m.start();
    for (const f of this.fighters) {
      f.stats = freshStats();
      f.lastStreak = 0;
    }
    const pf = this.player.fighter;
    pf.spawnProtect = Math.max(pf.spawnProtect, 1.2);
    this.state = 'playing';
    this.hud.setPrompt('');
    this.hud.bigBanner('WOBBLE!', `${m.mode.name} — first to ${m.mode.goal}`, m.mode.color);
    audio.resume();
    audio.startMusic();
    audio.setMenuMusic(false);
    audio.play('whistle', { bus: 'ui', volume: 0.8 });
    if (this.input.isTouch) this.input.setTouchVisible(true);
    sdk.gameplayStart();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    sdk.gameplayStop();
    this.input.clear();
    this.hud.show(false);
    if (this.input.isTouch) this.input.setTouchVisible(false);
    audio.setMenuMusic(true);
    audio.setLoop('wind', 0, 1, 0.05);
    audio.setLoop('reel', 0, 1, 0.05);
    audio.setLoop('spin', 0, 1, 0.05);
    this.menu.showPause();
  }

  /** Menu "resume": hide the menu and ask for pointer lock (needs the click gesture we are inside). */
  resume() {
    this.menu.hide();
    this.hud.show(true);
    if (this.input.isTouch || this.input.freeLook) {
      this.enterPlay();
      return;
    }
    this.hud.setPrompt(`<div class="pbox small"><div class="pcta">CLICK TO RESUME</div></div>`);
    this.input.requestLock();
  }

  onMatchEnd(match) {
    // short slow-motion outro, then the results screen
    this.outroT = 2.6;
    const p = this.player.fighter;
    const won = match.playerWon();
    let sub = '';
    if (match.mode.teams) sub = match.winner === -1 ? 'Draw!' : `${['BLUE', 'RED'][match.winner]} TEAM WINS`;
    else if (match.winner) sub = `${match.winner === p ? 'You' : match.winner.name} won with ${match.winner.stats.kills} splats`;
    this.hud.bigBanner(won ? 'VICTORY!' : 'MATCH OVER', sub, won ? '#ffd23a' : '#ff6a8a');
    audio.play(won ? 'fanfare' : 'whistle', { bus: 'ui', volume: 0.9 });
  }

  finishMatch() {
    const m = this.match;
    const prog = this.progression;
    const p = this.player.fighter;
    this.state = 'menu';
    sdk.gameplayStop();
    this.input.exitLock();
    this.input.clear();
    if (this.input.isTouch) this.input.setTouchVisible(false);
    const placement = m.playerPlacement();
    const won = m.playerWon();
    const bonus = won ? 500 : placement === 2 ? 300 : placement === 3 ? 200 : 100;
    const levels = prog.addXP(bonus);
    this.matchLevelUps.push(...levels);
    const coins = p.stats.kills * 6 + p.stats.headshots * 2 + (won ? 120 : placement <= 3 ? 60 : 25);
    prog.addCoins(coins);
    prog.data.stats.matches++;
    if (won) prog.track('wins', 1);
    prog.track('bestStreakMatch', p.stats.bestStreak);
    prog.data.stats.bestStreak = Math.max(prog.data.stats.bestStreak, p.stats.bestStreak);
    prog.data.firstRun = false;
    prog.save();
    const unlocks = [];
    for (const lv of this.matchLevelUps) unlocks.push(...prog.newUnlocksAt(lv));
    if (won) sdk.happytime();
    this.hud.show(false);
    this.hud.setHints('');
    audio.setMenuMusic(true);
    audio.setLoop('wind', 0, 1, 0.05);
    audio.setLoop('reel', 0, 1, 0.05);
    audio.setLoop('spin', 0, 1, 0.05);
    this.menu.showResults({ placement, won, xp: this.matchXP + bonus, coins, levelUps: this.matchLevelUps.slice(), unlocks, doubled: false });
  }

  async newMatchWithAd(modeId, mapId) {
    this.menu.hide();
    this.state = 'loading';
    sdk.gameplayStop();
    await sdk.requestAd('midgame');
    const veil = document.getElementById('veil');
    if (veil) {
      veil.querySelector('.vt').textContent = `${getMap(mapId).name.toUpperCase()}`;
      veil.classList.add('show');
    }
    await nextFrame();
    await nextFrame();
    this.startMatch(modeId, mapId);
    await this.precompile();
    if (veil) veil.classList.remove('show');
  }

  nextMatch() {
    const last = this.progression.data.last;
    const i = MAPS.findIndex((m) => m.id === (this.map && this.map.id));
    const next = MAPS[(i + 1) % MAPS.length].id;
    return this.newMatchWithAd(last.mode || 'ffa', next);
  }

  // =====================================================================================
  // spawning / grappling queries
  // =====================================================================================
  respawn(f, initial = false) {
    const spawns = this.map.spawns;
    let best = spawns[0];
    let bestScore = -Infinity;
    for (const s of spawns) {
      let minEnemy = 120;
      let mate = 0;
      for (const o of this.fighters) {
        if (o === f || !o.alive) continue;
        const d = o.pos.distanceTo(s.pos);
        if (f.isTeammate(o)) {
          if (d < 30) mate += 1;
          continue;
        }
        if (d < minEnemy) minEnemy = d;
      }
      let score = Math.min(minEnemy, 55) + Math.random() * (initial ? 30 : 14) + mate * 4;
      if (minEnemy < 6) score -= 50;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    const pos = _v.copy(best.pos);
    pos.x += rand(-0.6, 0.6);
    pos.z += rand(-0.6, 0.6);
    f.spawn(pos, this.openYaw(pos));
    if (f.isPlayer) {
      this.hud.hideDeath();
      this.viewmodel.setWeapon(f.weapon.id, true);
      this.hud.refreshWeapon();
      this.player.deathT = 0;
      this.renderer.grade.uSaturation.value = this.gradeSaturation;
    } else {
      const bot = this.bots.find((b) => b.f === f);
      if (bot) bot.onSpawn();
    }
  }

  /** Face the most open direction (biased towards the arena centre) so a spawn never stares at a wall. */
  openYaw(pos) {
    const eye = _v2.set(pos.x, pos.y + 1.4, pos.z);
    const cl = Math.hypot(pos.x, pos.z) || 1;
    let bestYaw = 0;
    let bestScore = -Infinity;
    for (let k = 0; k < 16; k++) {
      const yaw = (k / 16) * Math.PI * 2;
      _v3.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      const h = this.world.raycast(eye, _v3, 70, this._gh2);
      let free = h ? h.t : 70;
      eye.y -= 0.95; // knee height: low walls and planters count too
      const h2 = this.world.raycast(eye, _v3, 70, this._gh2);
      eye.y += 0.95;
      if (h2) free = Math.min(free, h2.t);
      const toCenter = (-pos.x * _v3.x - pos.z * _v3.z) / cl;
      const score = Math.min(free, 45) + toCenter * 18 + Math.random() * 4;
      if (score > bestScore) {
        bestScore = score;
        bestYaw = yaw;
      }
    }
    return bestYaw;
  }

  /**
   * What would a hook fired from `eye` along `dir` latch onto?  Enemies (yank) get a generous
   * cylinder, world geometry is exact and anchors provide aim assist when pointing at empty sky.
   */
  findGrappleTarget(f, eye, dir, range) {
    const out = f && f.isPlayer ? this._gtPlayer : this._gt;
    const hit = this.world.raycast(eye, dir, range, this._gh);
    const worldT = hit ? hit.t : range;
    let bestF = null;
    let bestT = Infinity;
    const yankRange = Math.min(range * 0.7, 48);
    for (const o of this.fighters) {
      if (o === f || !o.alive || (f && f.isTeammate(o))) continue;
      const c = o.centerPos(_v);
      _v2.subVectors(c, eye);
      const t = _v2.dot(dir);
      if (t < 1.2 || t > yankRange || t > worldT + 0.6) continue;
      const perp2 = _v2.lengthSq() - t * t;
      const rad = 0.75 + t * 0.012;
      if (perp2 < rad * rad && t < bestT) {
        bestT = t;
        bestF = o;
      }
    }
    if (bestF) {
      out.point.copy(bestF.centerPos(_v));
      out.normal.copy(dir).negate();
      out.fighter = bestF;
      out.surface = 'jelly';
      out.assist = false;
      return out;
    }
    if (hit && hit.collider.grapple !== false) {
      out.point.copy(hit.point);
      out.normal.copy(hit.normal);
      out.fighter = null;
      out.surface = hit.collider.surface || 'concrete';
      out.assist = false;
      return out;
    }
    if (hit && hit.t < 8) return null;
    // aim assist: snap to the best anchor inside a small cone with clear line of sight
    let best = null;
    let bestDot = Math.cos((f && f.isPlayer ? 7 : 9) * DEG);
    for (const a of this.map.anchors) {
      _v.subVectors(a, eye);
      const d = _v.length();
      if (d > range || d < 4) continue;
      const dot = _v.dot(dir) / d;
      if (dot <= bestDot) continue;
      _v.multiplyScalar(1 / d);
      const h2 = this.world.raycast(eye, _v, d + 0.5, this._gh2);
      if (h2 && h2.t < d - 1.0) continue;
      bestDot = dot;
      best = a;
      if (h2) {
        out.point.copy(h2.point);
        out.normal.copy(h2.normal);
        out.surface = h2.collider.surface || 'metal';
      } else {
        out.point.copy(a);
        out.normal.copy(_v).negate();
        out.surface = 'metal';
      }
    }
    if (!best) return null;
    out.fighter = null;
    out.assist = true;
    return out;
  }

  // =====================================================================================
  // gameplay events
  // =====================================================================================
  sfx(name, pos, volume = 1, delay = 0, rate = 1) {
    if (!audio.ready) return;
    const near = !pos || pos.distanceToSquared(this.camera.position) < 6.5;
    audio.play(name, { pos: near ? null : pos, volume, delay, rate, max: 10 });
  }

  onDamage(victim, attacker, amount, info) {
    const p = this.player.fighter;
    const kill = victim.health <= 0;
    if (attacker === p && victim !== p) {
      const head = !!info.head;
      this.hud.hitmarker(kill, head);
      const at = info.point || victim.centerPos(_v3);
      this.hud.damageNumber(at, amount, head, kill);
      this.player.onDealtDamage(amount, head, kill);
      if (!kill) audio.play(head ? 'headshot' : 'hit', { bus: 'ui', volume: head ? 0.8 : 0.55, rateVar: 0.04 });
    }
    if (victim === p && attacker !== p) {
      if (attacker) this.hud.damageFrom(attacker.pos);
      const gr = this.renderer.grade;
      gr.uDamage.value = Math.min(0.8, gr.uDamage.value + amount / 70);
      gr.uAberration.value = Math.min(1.5, (gr.uAberration.value || 0) + amount / 40);
      this.player.shake(Math.min(0.5, amount / 90));
      audio.play('hurt', { volume: 0.55, rateVar: 0.1 });
    } else if (victim !== p) {
      this.sfx('jellyHit', info.point || victim.pos, clamp(amount / 40, 0.25, 0.8), 0, rand(0.9, 1.15));
    }
    if (info.weapon === 'hook' && attacker && this.match) {
      this.match.noteYank(attacker, victim);
      if (attacker === p) this.trackPlayer('yanks', 1);
    }
  }

  trackPlayer(stat, amount) {
    const done = this.progression.track(stat, amount);
    for (const ch of done) {
      this.hud.toast(`CHALLENGE COMPLETE · ● ${ch.reward}`, '#ffd23a', true);
      audio.play('coin', { bus: 'ui' });
    }
  }

  onKill(killer, victim, info) {
    const p = this.player.fighter;
    const center = victim.centerPos(new THREE.Vector3());
    this.effects.gooBurst(center, victim.char.color, victim.vel);
    this.sfx('splat', center, 1, 0, rand(0.85, 1.1));
    if (info.type === 'void' && this.map.water !== undefined) {
      const sp = new THREE.Vector3(victim.pos.x, this.map.water, victim.pos.z);
      this.effects.splash && this.effects.splash(sp);
      this.sfx('splash', sp, 1);
    }
    this.hud.killFeed(killer, victim, info);
    const m = this.match;
    if (m && m.state === 'playing') {
      const res = m.registerKill(killer, victim, info);
      if (killer === p && victim !== p) this.rewardPlayerKill(res, info);
    }
    if (victim === p) {
      this.hud.showDeath(killer && killer !== p ? killer : null, info);
      if (m && m.state === 'playing') this.progression.track('deaths', 1);
      audio.play('splat', { volume: 0.9 });
    }
  }

  rewardPlayerKill(res, info) {
    const p = this.player.fighter;
    audio.play('kill', { bus: 'ui', volume: 0.85 });
    let delay = 0;
    let streakSound = false;
    for (const md of res.medals) {
      setTimeout(() => this.hud.medal(md.name, md.xp, md.big), delay);
      delay += 320;
      if (md.streak || md.big) streakSound = true;
    }
    if (streakSound) audio.play(res.medals.some((m) => m.streak) ? 'streakBig' : 'streak', { bus: 'ui', volume: 0.8 });
    this.hud.xp(res.xp);
    this.matchXP += res.xp;
    const levels = this.progression.addXP(res.xp);
    if (levels.length) {
      this.matchLevelUps.push(...levels);
      const lv = levels[levels.length - 1];
      setTimeout(() => {
        this.hud.bigBanner(`LEVEL ${lv}`, 'New items unlocked in the locker', '#7dff9a');
        audio.play('levelup', { bus: 'ui' });
      }, delay + 200);
    }
    // lifetime stats + daily challenges
    this.trackPlayer('kills', 1);
    const names = new Set(res.medals.map((m) => m.name));
    if (info.head) this.trackPlayer('headshots', 1);
    if (names.has('YEETED!')) this.trackPlayer('voidKills', 1);
    if (names.has('SWING KILL')) this.trackPlayer('swingKills', 1);
    if (names.has('AIRBORNE')) this.trackPlayer('airKills', 1);
    if (info.melee || info.weapon === 'slap') this.trackPlayer('slapKills', 1);
    if (info.splash || EXPLOSIVE.has(info.weapon)) this.trackPlayer('explosiveKills', 1);
    this.trackPlayer('bestStreakMatch', p.stats.streak);
  }

  // =====================================================================================
  // settings / cosmetics / locker
  // =====================================================================================
  applySettings(initial = false) {
    const s = this.progression.data.settings;
    audio.volumes.master = s.master;
    audio.volumes.music = s.music;
    audio.volumes.sfx = s.sfx;
    audio.applyVolumes();
    const ps = this.player.settings;
    ps.sensitivity = s.sensitivity;
    ps.invertY = s.invertY;
    ps.fov = s.fov;
    ps.shake = s.shake;
    this.thirdPerson = !!s.thirdPerson;
    const pf = this.player.fighter;
    if (pf.alive) pf.char.setVisible(this.thirdPerson);
    if (s.quality && s.quality !== this.renderer.qualityKey) {
      this.renderer.setQuality(s.quality);
      this.renderer.resize();
      this.quality = this.renderer.quality;
      this.atmosphere.setShadowMapSize(this.quality.shadows);
    }
    if (!initial) this.progression.markDirty();
  }

  applyCosmetics() {
    const cos = this.progression.cosmetics();
    this.player.fighter.setCosmetics(cos);
    this.viewmodel.setCosmetics(cos.color, cos.rope);
    const rope = this.ropes.get(this.player.fighter);
    if (rope) rope.setColor(cos.rope);
    if (this.showcase) this.showcase.setCosmetics(cos);
  }

  buildLocker() {
    const g = new THREE.Group();
    g.position.copy(LOCKER_POS);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.4, 64), MAT.metalDark);
    base.position.y = -0.2;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.06, 64), MAT.rubber);
    top.position.y = 0.02;
    top.receiveShadow = true;
    g.add(top);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x103040, emissive: 0x4ad8ff, emissiveIntensity: 1.4, roughness: 0.3 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.03, 12, 96), ringMat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const under = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.0, 1.4, 48), MAT.chrome);
    under.position.y = -1.1;
    g.add(under);
    // studio backdrop: a soft vertical gradient dome so the showcase never stares into the sun
    const cv = document.createElement('canvas');
    cv.width = 4;
    cv.height = 256;
    const cx = cv.getContext('2d');
    const grad = cx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2a1650');
    grad.addColorStop(0.45, '#5a2a78');
    grad.addColorStop(0.62, '#8a3a6a');
    grad.addColorStop(1, '#140a24');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(14, 48, 24), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, toneMapped: false }));
    dome.position.y = 1;
    g.add(dome);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(13.5, 64), new THREE.MeshStandardMaterial({ color: 0x1a0e2c, roughness: 0.35, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.8;
    floor.receiveShadow = true;
    g.add(floor);
    const key = new THREE.SpotLight(0xfff0e0, 12, 14, 0.7, 0.6, 1.6);
    key.position.set(2.5, 5, 3.5);
    key.target.position.set(0, 0.8, 0);
    g.add(key, key.target);
    const rim = new THREE.PointLight(0x8ad8ff, 4, 8, 1.6);
    rim.position.set(-2.2, 2.4, -2.4);
    g.add(rim);
    g.visible = false;
    this.scene.add(g);
    this.lockerGroup = g;
    this.showcase = new JellyCharacter({ ...this.progression.cosmetics(), transmission: this.quality.transmission, shadow: true });
    this.showcase.root.position.copy(LOCKER_POS);
    this.showcase.setVisible(false);
    this.scene.add(this.showcase.root);
    this.showcaseVel = new THREE.Vector3();
  }

  setLockerView(on) {
    if (on === this.lockerView) return;
    this.lockerView = on;
    this.lockerGroup.visible = on;
    this.showcase.setVisible(on);
    if (on) {
      this.savedCamFov = this.camera.fov;
      this.showcase.kickSquash(-5);
      this.lockerAngle = 0.35;
    } else {
      this.camera.fov = this.savedCamFov || this.camera.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  updateLocker(dt) {
    this.lockerAngle += dt * 0.25;
    const a = this.lockerAngle;
    const cam = this.camera;
    const c = LOCKER_POS;
    cam.position.set(c.x + Math.sin(a) * 4.2, c.y + 1.55, c.z + Math.cos(a) * 4.2);
    // look slightly left of the jelly so it stands on the right, beside the locker panel
    const off = window.innerWidth > 800 ? 1.15 : 0;
    cam.lookAt(c.x - Math.cos(a) * off, c.y + 0.85, c.z + Math.sin(a) * off);
    if (cam.fov !== 50) {
      cam.fov = 50;
      cam.updateProjectionMatrix();
    }
    // the jelly turns to look at the camera, bouncing happily
    const yaw = Math.atan2(cam.position.x - c.x, cam.position.z - c.z) + Math.PI + Math.sin(this.realTime * 0.8) * 0.4;
    const ch = this.showcase;
    ch.root.position.copy(c);
    if (Math.random() < dt * 0.6) ch.kickSquash(rand(-4, 4));
    ch.update(dt, { vel: this.showcaseVel, onGround: true, yaw, pitch: 0, grapplePoint: null, sliding: false });
    this.viewmodel.root.visible = false;
    const gr = this.renderer.grade;
    gr.uSpeed.value = 0;
    gr.uDamage.value = 0;
    gr.uLowHealth.value = 0;
    gr.uSaturation.value = damp(gr.uSaturation.value, this.gradeSaturation, 4, dt);
  }

  // =====================================================================================
  // frame loop
  // =====================================================================================
  frame(now) {
    requestAnimationFrame(this.frame);
    let dt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 20);
    this.realTime += dt;
    try {
      this.tick(dt);
    } catch (e) {
      console.error(e);
    }
    this.input.endFrame();
  }

  tick(dt) {
    const inp = this.input;
    const running = this.state === 'playing';
    if (this.state !== 'loading') this.renderer.adapt(dt);

    // global keys
    if (running && inp.pressed('pause') && this.match.state !== 'ended') {
      if (inp.locked) inp.exitLock();
      else if (this.match.state === 'playing') this.pause();
    }
    if (running && inp.pressed('view')) {
      const s = this.progression.data.settings;
      s.thirdPerson = !s.thirdPerson;
      this.applySettings();
      this.hud.toast(s.thirdPerson ? 'THIRD PERSON' : 'FIRST PERSON', '#fff');
    }
    // touch pause button (if the touch UI exposes one through the 'pause' action it is handled above)

    let sdt = 0;
    if (running) {
      let scale = 1;
      const pl = this.player;
      if (pl.hitstop > 0) {
        pl.hitstop -= dt;
        scale = 0.1;
      }
      if (this.outroT > 0) {
        this.outroT -= dt;
        scale *= 0.3;
        if (this.outroT <= 0) {
          this.outroT = 0;
          this.finishMatch();
        }
      }
      sdt = dt * scale;
      if (this.state === 'playing') this.simulate(sdt, dt);
    }

    if (this.lockerView) {
      this.updateLocker(dt);
    } else if (this.state === 'playing') {
      this.player.update(dt);
      this.updateViewmodelLight(dt);
    } else if (this.state === 'menu') {
      // results: slow cinematic drift around the arena
      this.orbitCamera(dt);
    }

    // visuals that keep moving with simulation time
    if (sdt > 0) {
      WIND_TIME.value += sdt;
      this.effects.update(sdt);
      if (this.dynamicLayer && this.dynamicLayer.update) this.dynamicLayer.update(sdt);
      this.updateCharacters(sdt);
    }
    if (running || this.state === 'paused') this.updateRopes(sdt);
    if (this.state === 'playing') {
      this.hud.update(dt);
      this.updateHints(dt);
    }
    this.progression.update(dt);
    this.atmosphere.follow(this.camera.position, dt, this.realTime);
    const gr = this.renderer.grade;
    gr.uAberration.value = Math.max(0, (gr.uAberration.value || 0) - dt * 2.5);
    this.renderer.render(dt, this.realTime);
  }

  simulate(sdt, dt) {
    this.time += sdt;
    for (const b of this.bots) b.update(sdt);
    this.player.readInput(dt);
    for (const f of this.fighters) f.update(sdt);
    this.combat.update(sdt);
    this.pickups.update(sdt);
    if (this.match) this.match.update(sdt);
    if (this.match && this.match.state === 'playing') {
      const pf = this.player.fighter;
      if (pf.alive && pf.grapple.state === 2) {
        const sp = pf.vel.length();
        this.swingAcc = (this.swingAcc || 0) + sp * sdt;
        if (this.swingAcc > 25) {
          this.trackPlayer('swingDistance', Math.round(this.swingAcc));
          this.swingAcc = 0;
        }
      }
    }
  }

  updateCharacters(dt) {
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const ch = f.char;
      ch.root.position.copy(f.pos);
      const g = f.grapple;
      const gp = g.state === 2 ? g.anchor : g.state === 1 ? g.hook : null;
      ch.update(dt, { vel: f.vel, onGround: f.onGround, yaw: f.yaw, pitch: f.pitch, grapplePoint: gp, sliding: f.sliding });
    }
  }

  updateRopes(dt) {
    const pf = this.player.fighter;
    for (const f of this.fighters) {
      const rope = this.ropes.get(f);
      if (!rope) continue;
      let start;
      if (f === pf) start = this.player.getHookOrigin(_v);
      else start = f.char.getHookOrigin(_v);
      rope.update(dt, f, start);
    }
  }

  /** The first-person arms are lit by a sun copy; dim it when the player stands in shadow. */
  updateViewmodelLight(dt) {
    const pf = this.player.fighter;
    if (!pf.alive) return;
    const eye = pf.eyePos(_v);
    const inShadow = !!this.world.raycast(eye, this.atmosphere.sunDir, 160, this._sunHit);
    this.vmSunFactor = damp(this.vmSunFactor, inShadow ? 0.18 : 1, 6, dt);
    this.vmSun.intensity = (this.vmSunBase || 3) * this.vmSunFactor;
  }

  orbitCamera(dt) {
    this.menuOrbit = (this.menuOrbit || 0) + dt * 0.04;
    const cam = this.camera;
    const a = this.menuOrbit;
    const ctr = this.map && this.map.spawns.length ? this.map.spawns[0].pos : _v2.set(0, 30, 0);
    const R = 70;
    _v.set(ctr.x + Math.cos(a) * R, ctr.y + 26, ctr.z + Math.sin(a) * R);
    cam.position.lerp(_v, 1 - Math.exp(-dt * 0.8));
    const m = new THREE.Matrix4().lookAt(cam.position, _v3.set(0, ctr.y, 0), new THREE.Vector3(0, 1, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    cam.quaternion.slerp(q, 1 - Math.exp(-dt * 1.2));
    if (Math.abs(cam.fov - 70) > 0.1) {
      cam.fov = damp(cam.fov, 70, 2, dt);
      cam.updateProjectionMatrix();
    }
    this.viewmodel.root.visible = false;
    const gr = this.renderer.grade;
    gr.uSpeed.value = 0;
    gr.uLowHealth.value = 0;
    gr.uDamage.value = 0;
    gr.uSaturation.value = damp(gr.uSaturation.value, this.gradeSaturation, 3, dt);
  }

  updateHints(dt) {
    if (this.hintT <= 0 || !this.match || this.match.state !== 'playing') {
      if (this.hintsShown) {
        this.hud.setHints('');
        this.hintsShown = false;
      }
      return;
    }
    this.hintT -= dt;
    const pf = this.player.fighter;
    let html;
    if (this.input.isTouch) html = 'Tap <b>HOOK</b> while aiming at a building · <b>JUMP</b> to fling off the rope';
    else if (pf.grapple.state === 2) html = 'Hold <b>SHIFT</b> to reel in · <b>SPACE</b> to fling yourself off · release <b>RMB</b> to let go';
    else if (pf.grapple.state === 0 && !pf.onGround) html = 'Aim at a ledge and hold <b>RMB</b> to grapple — the ring lights up when it will stick';
    else html = 'Hold <b>RMB</b> (or <b>E</b>) on a wall or ledge to grapple · <b>LMB</b> shoot · hook an enemy to <b>YANK</b> them';
    if (html !== this.lastHint) {
      this.hud.setHints(html);
      this.lastHint = html;
    }
    this.hintsShown = true;
  }
}
