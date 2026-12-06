// Menus (only shown once the player leaves gameplay): pause, play/mode select, locker, settings and
// end-of-match results with XP/coin rewards and the rewarded double-coins ad.
import { MODES } from './match.js';
import { MAPS } from './maps/index.js';
import { COLORS, HATS, EYES, ROPES } from './cosmetics.js';
import { QUALITY } from '../engine/renderer.js';
import { audio } from '../engine/audio.js';
import { sdk } from './sdk.js';

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

function hex(c) {
  return '#' + c.toString(16).padStart(6, '0');
}

const CATS = [
  ['colors', 'JELLY', COLORS],
  ['hats', 'HATS', HATS],
  ['eyes', 'EYES', EYES],
  ['ropes', 'ROPES', ROPES],
];

export class Menu {
  constructor(game, root) {
    this.game = game;
    this.root = el('div', 'menu', root);
    this.root.style.display = 'none';
    this.screen = null;
    this.lockerCat = 'colors';
    this.sel = { mode: 'ffa', map: 'skyline', difficulty: 'normal' };
    this.root.addEventListener('mouseover', (e) => {
      if (e.target.closest('button, .card, .item')) audio.play('uiHover', { bus: 'ui', volume: 0.5 });
    });
  }

  get open() {
    return this.screen !== null;
  }

  click() {
    audio.play('uiClick', { bus: 'ui', volume: 0.6 });
  }

  hide() {
    this.screen = null;
    this.root.style.display = 'none';
    this.root.innerHTML = '';
    this.game.setLockerView(false);
  }

  header() {
    const p = this.game.progression;
    const d = p.data;
    const pct = Math.round((d.xp / p.xpToNext()) * 100);
    return `<div class="mhead"><div class="logo">WOBBLE<b>HOOK</b></div><div class="prof"><div class="lvl">${d.level}</div><div class="xpb"><div style="width:${pct}%"></div><span>${d.xp} / ${p.xpToNext()} XP</span></div><div class="coins">● ${d.coins}</div></div></div>`;
  }

  challengesHTML() {
    const list = this.game.progression.data.challenges.list;
    return `<div class="chal"><h3>DAILY CHALLENGES</h3>${list.map((c) => `<div class="ch ${c.done ? 'done' : ''}"><div class="ct">${c.text}</div><div class="cb"><div style="width:${Math.round((c.progress / c.goal) * 100)}%"></div></div><div class="cr">${c.done ? '✔' : `● ${c.reward}`}</div></div>`).join('')}</div>`;
  }

  // ---------- pause ----------
  showPause() {
    this.screen = 'pause';
    this.root.style.display = '';
    const m = this.game.match;
    this.root.innerHTML = `${this.header()}
      <div class="mbody pause">
        <div class="col main">
          <div class="mtitle">PAUSED</div>
          <div class="msub">${m ? `${m.mode.name} · ${this.game.map.name}` : ''}</div>
          <button class="big primary" data-a="resume">RESUME</button>
          <button class="big" data-a="play">NEW MATCH</button>
          <button class="big" data-a="locker">LOCKER</button>
          <button class="big" data-a="settings">SETTINGS</button>
          <div class="keys"><b>LMB</b> shoot · <b>RMB / E</b> grapple · <b>SHIFT</b> reel in · <b>SPACE</b> jump / double jump / jump off rope · <b>CTRL</b> slide · <b>Z</b> aim · <b>R</b> reload · <b>Q / wheel</b> swap · <b>F</b> slap · <b>G</b> grenade · <b>V</b> camera · <b>TAB</b> scores</div>
        </div>
        <div class="col side">${this.challengesHTML()}</div>
      </div>`;
    this.bind({
      resume: () => this.game.resume(),
      play: () => this.showModes(),
      locker: () => this.showLocker(),
      settings: () => this.showSettings('pause'),
    });
  }

  bind(actions) {
    this.root.querySelectorAll('[data-a]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const a = b.getAttribute('data-a');
        if (actions[a]) {
          this.click();
          actions[a](b);
        }
      });
    });
  }

  // ---------- mode select ----------
  showModes(back = 'pause') {
    this.screen = 'modes';
    this.root.style.display = '';
    const s = this.sel;
    s.difficulty = this.game.progression.data.settings.difficulty || 'normal';
    const modes = Object.values(MODES).map((m) => `<div class="card mode ${s.mode === m.id ? 'on' : ''}" data-mode="${m.id}" style="--c:${m.color}"><div class="cn">${m.name}</div><div class="cd">${m.desc}</div></div>`).join('');
    const maps = MAPS.map((m) => `<div class="card map map-${m.id} ${s.map === m.id ? 'on' : ''}" data-map="${m.id}"><div class="cn">${m.name}</div><div class="cd">${m.desc}</div></div>`).join('');
    const diffs = ['easy', 'normal', 'hard'].map((d) => `<button class="pill ${s.difficulty === d ? 'on' : ''}" data-diff="${d}">${d.toUpperCase()}</button>`).join('');
    this.root.innerHTML = `${this.header()}
      <div class="mbody modes">
        <div class="mtitle">CHOOSE YOUR CHAOS</div>
        <h3>MODE</h3><div class="cards">${modes}</div>
        <h3>ARENA</h3><div class="cards">${maps}</div>
        <h3>BOT SKILL</h3><div class="pills">${diffs}</div>
        <div class="row"><button class="big" data-a="back">BACK</button><button class="big primary" data-a="go">PLAY!</button></div>
      </div>`;
    this.root.querySelectorAll('[data-mode]').forEach((c) =>
      c.addEventListener('click', () => {
        this.click();
        s.mode = c.dataset.mode;
        this.showModes(back);
      })
    );
    this.root.querySelectorAll('[data-map]').forEach((c) =>
      c.addEventListener('click', () => {
        this.click();
        s.map = c.dataset.map;
        this.showModes(back);
      })
    );
    this.root.querySelectorAll('[data-diff]').forEach((c) =>
      c.addEventListener('click', () => {
        this.click();
        s.difficulty = c.dataset.diff;
        this.game.progression.data.settings.difficulty = s.difficulty;
        this.game.progression.markDirty();
        this.showModes(back);
      })
    );
    this.bind({
      back: () => (back === 'results' ? this.showResults(this.lastResults) : this.showPause()),
      go: () => this.game.newMatchWithAd(s.mode, s.map),
    });
  }

  // ---------- locker ----------
  showLocker() {
    this.screen = 'locker';
    this.root.style.display = '';
    this.game.setLockerView(true);
    this.renderLocker();
  }

  renderLocker() {
    const prog = this.game.progression;
    const eq = prog.data.equipped;
    const key = { colors: 'color', hats: 'hat', eyes: 'eyes', ropes: 'rope' };
    const cat = CATS.find((c) => c[0] === this.lockerCat);
    const tabs = CATS.map(([id, name]) => `<button class="tab ${id === this.lockerCat ? 'on' : ''}" data-cat="${id}">${name}</button>`).join('');
    const items = cat[2]
      .map((it) => {
        const owned = prog.isOwned(cat[0], it);
        const equipped = eq[key[cat[0]]] === it.id;
        const lockedLvl = prog.data.level < it.level;
        const swatch = it.color !== undefined ? `<div class="sw" style="background:${it.rainbow ? 'linear-gradient(135deg,#ff4a4a,#ffd23a,#4aff7a,#4ab0ff,#c04aff)' : hex(it.color)}"></div>` : `<div class="sw ic">${it.icon || it.name[0]}</div>`;
        const state = equipped ? '<em>EQUIPPED</em>' : owned ? '<em class="eq">EQUIP</em>' : lockedLvl ? `<em class="lk">LVL ${it.level}</em>` : `<em class="buy ${prog.data.coins >= it.price ? '' : 'poor'}">● ${it.price}</em>`;
        return `<div class="item ${equipped ? 'on' : ''} ${owned ? '' : 'locked'}" data-item="${it.id}">${swatch}<div class="in">${it.name}</div>${state}</div>`;
      })
      .join('');
    this.root.innerHTML = `${this.header()}
      <div class="mbody locker">
        <div class="lpanel">
          <div class="mtitle">LOCKER</div>
          <div class="tabs">${tabs}</div>
          <div class="items">${items}</div>
          <div class="row"><button class="big primary" data-a="back">DONE</button></div>
        </div>
      </div>`;
    this.root.querySelectorAll('[data-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        this.click();
        this.lockerCat = b.dataset.cat;
        this.renderLocker();
      })
    );
    this.root.querySelectorAll('[data-item]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = cat[2].find((x) => x.id === b.dataset.item);
        if (prog.isOwned(cat[0], it)) {
          prog.equip(cat[0], it);
          audio.play('pickup', { bus: 'ui' });
        } else if (prog.canBuy(cat[0], it)) {
          prog.buy(cat[0], it);
          prog.equip(cat[0], it);
          audio.play('coin', { bus: 'ui' });
        } else {
          audio.play('denied', { bus: 'ui' });
          return;
        }
        this.game.applyCosmetics();
        this.renderLocker();
      })
    );
    this.bind({ back: () => (this.game.match && this.game.match.state === 'ended' ? this.showResults(this.lastResults) : this.showPause()) });
  }

  // ---------- settings ----------
  showSettings(back = 'pause') {
    this.screen = 'settings';
    this.root.style.display = '';
    const s = this.game.progression.data.settings;
    const q = this.game.renderer.qualityKey;
    const slider = (id, label, min, max, step, val, fmt = (v) => v) => `<label class="sl"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-s="${id}"><b>${fmt(val)}</b></label>`;
    const toggle = (id, label, val) => `<label class="tg"><span>${label}</span><input type="checkbox" data-t="${id}" ${val ? 'checked' : ''}><i></i></label>`;
    this.root.innerHTML = `${this.header()}
      <div class="mbody settings">
        <div class="mtitle">SETTINGS</div>
        <div class="grid">
          <div class="grp"><h3>CONTROLS</h3>
            ${slider('sensitivity', 'Mouse sensitivity', 0.2, 3, 0.05, s.sensitivity, (v) => Number(v).toFixed(2))}
            ${slider('fov', 'Field of view', 70, 110, 1, s.fov)}
            ${toggle('invertY', 'Invert Y', s.invertY)}
            ${toggle('thirdPerson', 'Third-person camera', s.thirdPerson)}
            ${slider('shake', 'Screen shake', 0, 1.5, 0.05, s.shake, (v) => Math.round(v * 100) + '%')}
          </div>
          <div class="grp"><h3>AUDIO</h3>
            ${slider('master', 'Master', 0, 1, 0.01, s.master, (v) => Math.round(v * 100) + '%')}
            ${slider('music', 'Music', 0, 1, 0.01, s.music, (v) => Math.round(v * 100) + '%')}
            ${slider('sfx', 'Effects', 0, 1, 0.01, s.sfx, (v) => Math.round(v * 100) + '%')}
          </div>
          <div class="grp"><h3>GRAPHICS</h3>
            <div class="pills">${Object.entries(QUALITY).map(([k, v]) => `<button class="pill ${q === k ? 'on' : ''}" data-q="${k}">${v.name.toUpperCase()}</button>`).join('')}</div>
            <p class="note">Quality adapts automatically if the frame rate drops.</p>
          </div>
        </div>
        <div class="row"><button class="big primary" data-a="back">BACK</button></div>
      </div>`;
    const fmts = { sensitivity: (v) => Number(v).toFixed(2), master: (v) => Math.round(v * 100) + '%', music: (v) => Math.round(v * 100) + '%', sfx: (v) => Math.round(v * 100) + '%', shake: (v) => Math.round(v * 100) + '%' };
    this.root.querySelectorAll('[data-s]').forEach((inp) =>
      inp.addEventListener('input', () => {
        const k = inp.dataset.s;
        s[k] = parseFloat(inp.value);
        inp.nextElementSibling.textContent = (fmts[k] || ((v) => v))(s[k]);
        this.game.applySettings();
      })
    );
    this.root.querySelectorAll('[data-t]').forEach((inp) =>
      inp.addEventListener('change', () => {
        s[inp.dataset.t] = inp.checked;
        this.click();
        this.game.applySettings();
      })
    );
    this.root.querySelectorAll('[data-q]').forEach((b) =>
      b.addEventListener('click', () => {
        this.click();
        s.quality = b.dataset.q;
        this.game.renderer.autoQuality = false;
        this.game.applySettings();
        this.showSettings(back);
      })
    );
    this.bind({ back: () => (back === 'results' ? this.showResults(this.lastResults) : this.showPause()) });
  }

  // ---------- results ----------
  showResults(r) {
    this.lastResults = r;
    this.screen = 'results';
    this.root.style.display = '';
    const game = this.game;
    const m = game.match;
    const p = game.player.fighter;
    const place = r.placement;
    const title = r.won ? 'VICTORY!' : m.mode.teams ? (m.winner === -1 ? 'DRAW' : 'DEFEAT') : `${place}${['ST', 'ND', 'RD'][place - 1] || 'TH'} PLACE`;
    const top = m.standings().slice(0, 8);
    const rows = top.map((f, i) => `<div class="rrow ${f === p ? 'me' : ''}"><span class="rp">${i + 1}</span><span class="rn" style="color:${game.hud.nameColor(f)}">${f.name}</span><span>${f.stats.kills} / ${f.stats.deaths}</span></div>`).join('');
    const prog = game.progression;
    const lvlPct = Math.round((prog.data.xp / prog.xpToNext()) * 100);
    this.root.innerHTML = `${this.header()}
      <div class="mbody results">
        <div class="col main">
          <div class="mtitle ${r.won ? 'win' : ''}">${title}</div>
          <div class="msub">${m.mode.name} · ${game.map.name}</div>
          <div class="podium">${rows}</div>
        </div>
        <div class="col side">
          <div class="rewards">
            <div class="rw"><span>SPLATS</span><b>${p.stats.kills}</b></div>
            <div class="rw"><span>BEST STREAK</span><b>${p.stats.bestStreak}</b></div>
            <div class="rw"><span>HEADSHOTS</span><b>${p.stats.headshots}</b></div>
            <div class="rw xp"><span>XP EARNED</span><b>+${r.xp}</b></div>
            <div class="lvlbar"><div class="lv">LVL ${prog.data.level}</div><div class="xpb"><div style="width:${lvlPct}%"></div></div></div>
            ${r.levelUps.length ? `<div class="lvup">LEVEL UP! ${r.unlocks.length ? `Unlocked: ${r.unlocks.map((u) => u.item.name).join(', ')}` : ''}</div>` : ''}
            <div class="rw coins"><span>COINS</span><b class="cn">● ${r.coins}</b></div>
            ${r.doubled ? '<div class="dbl done">COINS DOUBLED!</div>' : `<button class="big ad" data-a="double">▶ WATCH AD: DOUBLE COINS</button>`}
          </div>
          ${this.challengesHTML()}
        </div>
      </div>
      <div class="row bottom"><button class="big" data-a="locker">LOCKER</button><button class="big" data-a="modes">CHANGE MODE</button><button class="big primary" data-a="next">NEXT MATCH ▸</button></div>`;
    this.bind({
      double: async (b) => {
        b.disabled = true;
        b.textContent = 'LOADING AD...';
        const ok = await sdk.requestAd('rewarded');
        if (ok && !r.doubled) {
          r.doubled = true;
          prog.addCoins(r.coins);
          r.coins *= 2;
          prog.save();
          audio.play('coin', { bus: 'ui' });
        } else if (!ok) {
          game.hud.toast('No ad available right now', '#ffb0b0');
        }
        this.showResults(r);
      },
      locker: () => this.showLocker(),
      modes: () => this.showModes('results'),
      next: () => game.nextMatch(),
    });
  }
}
