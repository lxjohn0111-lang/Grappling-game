// Player progression: XP / levels, coins, cosmetic unlocks, daily challenges, lifetime stats, settings.
// Saved through the CrazyGames data module (or localStorage when unavailable).
import { sdk } from './sdk.js';
import { COLORS, HATS, EYES, ROPES, findItem } from './cosmetics.js';

const SAVE_KEY = 'save-v1';

const CHALLENGES = [
  { id: 'kills', text: 'Splat {n} jellies', stat: 'kills', min: 12, max: 25, reward: 150 },
  { id: 'headshots', text: 'Land {n} headshot kills', stat: 'headshots', min: 4, max: 9, reward: 200 },
  { id: 'airKills', text: 'Get {n} kills while airborne', stat: 'airKills', min: 5, max: 10, reward: 200 },
  { id: 'swingKills', text: 'Get {n} kills while swinging', stat: 'swingKills', min: 3, max: 6, reward: 250 },
  { id: 'voidKills', text: 'YEET {n} enemies into the void', stat: 'voidKills', min: 3, max: 6, reward: 250 },
  { id: 'wins', text: 'Win {n} match', stat: 'wins', min: 1, max: 1, reward: 300 },
  { id: 'streak', text: 'Reach a {n} kill streak', stat: 'bestStreakMatch', min: 5, max: 7, reward: 250, max_stat: true },
  { id: 'yanks', text: 'Yank enemies with your hook {n} times', stat: 'yanks', min: 6, max: 12, reward: 150 },
  { id: 'rocketKills', text: 'Get {n} explosive kills', stat: 'explosiveKills', min: 5, max: 10, reward: 200 },
  { id: 'distance', text: 'Swing {n} metres', stat: 'swingDistance', min: 1500, max: 3000, reward: 150, round: 100 },
  { id: 'slaps', text: 'Slap {n} enemies', stat: 'slapKills', min: 2, max: 4, reward: 200 },
];

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function defaultSave() {
  return {
    v: 1,
    xp: 0,
    level: 1,
    coins: 0,
    owned: { colors: [], hats: [], eyes: [], ropes: [] },
    equipped: { color: 'cherry', hat: 'none', eyes: 'googly', rope: 'orange' },
    settings: { sensitivity: 1, fov: 92, invertY: false, master: 0.8, music: 0.55, sfx: 0.9, quality: null, thirdPerson: false, shake: 1, difficulty: 'normal' },
    stats: { kills: 0, deaths: 0, matches: 0, wins: 0, headshots: 0, voidKills: 0, airKills: 0, swingKills: 0, bestStreak: 0, swingDistance: 0, playTime: 0, yanks: 0, explosiveKills: 0, slapKills: 0 },
    challenges: { day: '', list: [] },
    last: { mode: 'ffa', map: 'skyline' },
    firstRun: true,
  };
}

export class Progression {
  constructor() {
    this.data = defaultSave();
    this.saveT = 0;
    this.dirty = false;
    this.listeners = [];
  }

  load() {
    try {
      const raw = sdk.getItem(SAVE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        const def = defaultSave();
        this.data = { ...def, ...d, owned: { ...def.owned, ...(d.owned || {}) }, equipped: { ...def.equipped, ...(d.equipped || {}) }, settings: { ...def.settings, ...(d.settings || {}) }, stats: { ...def.stats, ...(d.stats || {}) }, last: { ...def.last, ...(d.last || {}) } };
      }
    } catch (e) {
      console.warn('save load failed', e);
    }
    this.refreshChallenges();
  }

  save() {
    try {
      sdk.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch (e) {}
    this.dirty = false;
  }

  markDirty() {
    this.dirty = true;
  }

  update(dt) {
    this.data.stats.playTime += dt;
    this.saveT += dt;
    if (this.dirty && this.saveT > 5) {
      this.saveT = 0;
      this.save();
    }
  }

  // ---------- levels ----------
  xpToNext(level = this.data.level) {
    return 600 + (level - 1) * 220;
  }

  addXP(amount) {
    const d = this.data;
    d.xp += Math.round(amount);
    const levels = [];
    while (d.xp >= this.xpToNext(d.level)) {
      d.xp -= this.xpToNext(d.level);
      d.level++;
      levels.push(d.level);
    }
    this.markDirty();
    return levels;
  }

  addCoins(n) {
    this.data.coins += Math.round(n);
    this.markDirty();
  }

  // ---------- cosmetics ----------
  listFor(cat) {
    return { colors: COLORS, hats: HATS, eyes: EYES, ropes: ROPES }[cat];
  }

  isOwned(cat, item) {
    if (item.price === 0) return this.data.level >= item.level;
    return this.data.owned[cat].includes(item.id);
  }

  canBuy(cat, item) {
    return !this.isOwned(cat, item) && item.price > 0 && this.data.level >= item.level && this.data.coins >= item.price;
  }

  buy(cat, item) {
    if (!this.canBuy(cat, item)) return false;
    this.data.coins -= item.price;
    this.data.owned[cat].push(item.id);
    this.markDirty();
    this.save();
    return true;
  }

  equip(cat, item) {
    if (!this.isOwned(cat, item)) return false;
    const key = { colors: 'color', hats: 'hat', eyes: 'eyes', ropes: 'rope' }[cat];
    this.data.equipped[key] = item.id;
    this.markDirty();
    this.save();
    return true;
  }

  cosmetics() {
    const e = this.data.equipped;
    return { color: e.color, hat: e.hat, eyes: e.eyes, rope: findItem(ROPES, e.rope).color };
  }

  newUnlocksAt(level) {
    const out = [];
    for (const [cat, list] of [['colors', COLORS], ['hats', HATS], ['eyes', EYES], ['ropes', ROPES]]) {
      for (const it of list) if (it.level === level) out.push({ cat, item: it });
    }
    return out;
  }

  // ---------- challenges ----------
  refreshChallenges() {
    const c = this.data.challenges;
    if (c.day === today() && c.list.length) return;
    c.day = today();
    const pool = [...CHALLENGES];
    c.list = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const t = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      let n = Math.round(t.min + Math.random() * (t.max - t.min));
      if (t.round) n = Math.round(n / t.round) * t.round;
      c.list.push({ id: t.id, text: t.text.replace('{n}', n), stat: t.stat, goal: n, progress: 0, reward: t.reward, done: false, maxStat: !!t.max_stat });
    }
    this.markDirty();
  }

  /** Called with per-event stat increments. Returns challenges completed by this call. */
  track(stat, amount = 1) {
    const s = this.data.stats;
    if (stat in s) s[stat] += amount;
    const done = [];
    for (const ch of this.data.challenges.list) {
      if (ch.done || ch.stat !== stat) continue;
      if (ch.maxStat) ch.progress = Math.max(ch.progress, amount);
      else ch.progress += amount;
      if (ch.progress >= ch.goal) {
        ch.progress = ch.goal;
        ch.done = true;
        this.addCoins(ch.reward);
        done.push(ch);
      }
    }
    this.markDirty();
    return done;
  }
}
