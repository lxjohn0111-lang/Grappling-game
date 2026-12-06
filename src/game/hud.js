// DOM HUD: crosshair + grapple indicator, hit markers, damage numbers, vitals, ammo, kill feed,
// medals, match score, damage direction, nameplates, scoreboard, toasts and the death overlay.
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { TEAM_COLORS, TEAM_NAMES } from './match.js';
import { formatTime } from '../engine/util.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

const WEAPON_LABEL = { void: 'VOID', slap: 'SLAP', hook: 'HOOK', bonk: 'BONK', barrel: 'BARREL', handnade: 'GRENADE' };

export class HUD {
  constructor(game, root) {
    this.game = game;
    this.root = el('div', 'hud', root);
    this.icons = {};
    // crosshair
    this.cross = el('div', 'xhair', this.root);
    this.crossLines = ['t', 'b', 'l', 'r'].map((d) => el('i', 'xl xl-' + d, this.cross));
    el('i', 'xdot', this.cross);
    this.ring = el('div', 'xring', this.cross);
    this.ringFill = el('div', 'xring-fill', this.cross);
    this.hitm = el('div', 'hitm', this.root, '<i></i><i></i><i></i><i></i>');
    this.gmark = el('div', 'gmark', this.root, '<b></b>');
    this.speed = el('div', 'speed', this.root);
    this.scope = el('div', 'scope', this.root, '<div class="scope-ret"></div>');
    // vitals
    const vit = el('div', 'vitals', this.root);
    this.hpWrap = el('div', 'bar hp', vit, '<div class="fill"></div><div class="ghost"></div><span></span>');
    this.arWrap = el('div', 'bar ar', vit, '<div class="fill"></div><span></span>');
    this.hpFill = this.hpWrap.querySelector('.fill');
    this.hpGhost = this.hpWrap.querySelector('.ghost');
    this.hpText = this.hpWrap.querySelector('span');
    this.arFill = this.arWrap.querySelector('.fill');
    this.arText = this.arWrap.querySelector('span');
    this.powers = el('div', 'powers', vit);
    // weapon
    const wp = el('div', 'weapon', this.root);
    this.wIcon = el('img', 'wicon', wp);
    this.wName = el('div', 'wname', wp);
    this.wAmmo = el('div', 'wammo', wp);
    this.wReload = el('div', 'wreload', wp, '<div></div>');
    this.wSlots = el('div', 'wslots', wp);
    this.nades = el('div', 'nades', wp);
    // top
    this.top = el('div', 'topbar', this.root);
    this.timer = el('div', 'timer', this.top);
    this.score = el('div', 'score', this.top);
    // feed + medals + toasts
    this.feed = el('div', 'feed', this.root);
    this.medals = el('div', 'medals', this.root);
    this.banner = el('div', 'banner', this.root);
    this.toasts = el('div', 'toasts', this.root);
    this.dmgDirs = el('div', 'dmgdirs', this.root);
    this.nums = el('div', 'nums', this.root);
    this.plates = el('div', 'plates', this.root);
    this.board = el('div', 'board', this.root);
    this.death = el('div', 'death', this.root);
    this.prompt = el('div', 'prompt', this.root);
    this.hints = el('div', 'hints', this.root);
    this.xpPop = el('div', 'xppop', this.root);
    this.numPool = [];
    for (let i = 0; i < 28; i++) {
      const n = el('div', 'num', this.nums);
      n.style.display = 'none';
      this.numPool.push({ el: n, t: 0, pos: new THREE.Vector3(), vy: 0, active: false });
    }
    this.platePool = [];
    for (let i = 0; i < 10; i++) {
      const p = el('div', 'plate', this.plates, '<span></span><div class="pbar"><div></div></div>');
      p.style.display = 'none';
      this.platePool.push({ el: p, name: p.querySelector('span'), bar: p.querySelector('.pbar div'), f: null, vis: false, losT: 0, los: false });
    }
    this.dirPool = [];
    for (let i = 0; i < 6; i++) {
      const d = el('div', 'dmgdir', this.dmgDirs, '<i></i>');
      d.style.opacity = 0;
      this.dirPool.push({ el: d, t: 0, from: new THREE.Vector3(), active: false });
    }
    this.hitT = 0;
    this.hitKill = false;
    this.ghostHP = 100;
    this.last = {};
    this.spread = 0;
    this.attachT = 0;
    this.visible = true;
    this.boardOpen = false;
    this.lastWeaponKey = '';
  }

  setIcons(icons) {
    this.icons = icons;
    this.refreshWeapon();
  }

  show(v) {
    this.visible = v;
    this.root.style.display = v ? '' : 'none';
  }

  // ---------- events ----------
  onFire(d) {
    this.spread = Math.min(1, this.spread + d.recoil * 0.12);
  }

  grappleAttach() {
    this.attachT = 1;
  }

  hitmarker(kill, head) {
    this.hitT = 1;
    this.hitKill = kill;
    this.hitm.classList.toggle('kill', kill);
    this.hitm.classList.toggle('head', !!head && !kill);
    this.hitm.classList.remove('pop');
    void this.hitm.offsetWidth;
    this.hitm.classList.add('pop');
  }

  damageNumber(pos, amount, head, kill) {
    const n = this.numPool.find((x) => !x.active) || this.numPool[0];
    n.active = true;
    n.t = 0;
    n.pos.copy(pos);
    n.vy = 1.6;
    n.el.textContent = Math.max(1, Math.round(amount));
    n.el.className = 'num' + (head ? ' head' : '') + (kill ? ' kill' : '');
    n.el.style.display = '';
    n.dx = (Math.random() - 0.5) * 40;
  }

  damageFrom(pos) {
    const d = this.dirPool.find((x) => !x.active) || this.dirPool[0];
    d.active = true;
    d.t = 1.2;
    d.from.copy(pos);
  }

  toast(text, color = '#fff', big = false) {
    const t = el('div', 'toast' + (big ? ' big' : ''), this.toasts, text);
    t.style.color = color;
    setTimeout(() => t.classList.add('out'), big ? 1600 : 1200);
    setTimeout(() => t.remove(), big ? 2100 : 1700);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
  }

  medal(name, xp, big) {
    const m = el('div', 'medal' + (big ? ' big' : ''), this.medals, `<b>${name}</b>${xp ? `<span>+${xp}</span>` : ''}`);
    setTimeout(() => m.classList.add('out'), 1700);
    setTimeout(() => m.remove(), 2200);
    while (this.medals.children.length > 5) this.medals.firstChild.remove();
  }

  bigBanner(text, sub = '', color = '#ffd23a') {
    this.banner.innerHTML = `<b style="color:${color}">${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
    this.banner.classList.remove('show');
    void this.banner.offsetWidth;
    this.banner.classList.add('show');
    clearTimeout(this.bannerTO);
    this.bannerTO = setTimeout(() => this.banner.classList.remove('show'), 2400);
  }

  xp(amount) {
    this.xpPop.textContent = `+${amount} XP`;
    this.xpPop.classList.remove('show');
    void this.xpPop.offsetWidth;
    this.xpPop.classList.add('show');
  }

  nameColor(f) {
    const p = this.game.player && this.game.player.fighter;
    if (f === p) return '#ffe066';
    if (f.team >= 0) return TEAM_COLORS[f.team];
    return '#ffffff';
  }

  killFeed(killer, victim, info) {
    const w = info.weapon || 'void';
    const icon = this.icons[w] ? `<img src="${this.icons[w]}">` : `<em>${WEAPON_LABEL[w] || w.toUpperCase()}</em>`;
    const p = this.game.player.fighter;
    const mine = killer === p || victim === p;
    const k = killer && killer !== victim ? `<span style="color:${this.nameColor(killer)}">${killer.name}</span>` : '';
    const badge = (info.head ? '<i class="hs">✦</i>' : '') + (w === 'void' ? '<i class="yeet">YEET</i>' : '');
    const row = el('div', 'kf' + (mine ? ' mine' : ''), this.feed, `${k}${icon}${badge}<span style="color:${this.nameColor(victim)}">${victim.name}</span>`);
    setTimeout(() => row.classList.add('out'), 5500);
    setTimeout(() => row.remove(), 6000);
    while (this.feed.children.length > 6) this.feed.firstChild.remove();
  }

  refreshWeapon() {
    this.lastWeaponKey = '';
  }

  showDeath(killer, info) {
    const w = info && info.weapon;
    const how = w === 'void' ? 'YEETED INTO THE VOID' : w === 'slap' ? 'SLAPPED SILLY' : info && info.head ? 'HEADSHOT' : 'SPLATTED';
    this.death.innerHTML = `<div class="dt">${how}</div>${killer && killer !== this.game.player.fighter ? `<div class="dk">by <b style="color:${this.nameColor(killer)}">${killer.name}</b>${killer.alive ? ` <small>(${Math.ceil(killer.health)} hp left)</small>` : ''}</div>` : ''}<div class="dr">Respawning in <b>3</b></div>`;
    this.death.classList.add('show');
  }

  hideDeath() {
    this.death.classList.remove('show');
  }

  setPrompt(html) {
    this.prompt.innerHTML = html || '';
    this.prompt.style.display = html ? '' : 'none';
  }

  setHints(html) {
    this.hints.innerHTML = html || '';
    this.hints.style.display = html ? '' : 'none';
  }

  // ---------- per frame ----------
  project(pos, out) {
    const cam = this.game.camera;
    _v.copy(pos).project(cam);
    if (_v.z > 1) return null;
    out.x = (_v.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
    return out;
  }

  update(dt) {
    if (!this.visible) return;
    const game = this.game;
    const pl = game.player;
    const f = pl.fighter;
    const w = f.weapon;
    const d = WEAPONS[w.id];
    // crosshair spread
    const move = Math.min(1, Math.hypot(f.vel.x, f.vel.z) / 9) * d.moveSpread + (f.onGround ? 0 : 0.6);
    const sp = (d.spread + move + w.bloom) * (f.zoomed ? 0.4 : 1);
    this.spread = Math.max(0, this.spread - dt * 4);
    const gap = 6 + sp * 5 + this.spread * 12;
    const lines = this.crossLines;
    lines[0].style.transform = `translate(-50%, ${-gap - 8}px)`;
    lines[1].style.transform = `translate(-50%, ${gap}px)`;
    lines[2].style.transform = `translate(${-gap - 8}px, -50%)`;
    lines[3].style.transform = `translate(${gap}px, -50%)`;
    const scoped = f.zoomed && d.zoom >= 3;
    this.scope.style.display = scoped ? 'block' : 'none';
    this.cross.style.opacity = scoped ? 0 : f.alive ? 1 : 0;
    // grapple readiness ring
    const gt = pl.grappleTarget;
    const g = f.grapple;
    const ready = !!gt && g.cooldown <= 0;
    this.attachT = Math.max(0, this.attachT - dt * 3);
    this.ring.className = 'xring' + (ready ? (gt.fighter ? ' enemy' : ' ok') : '') + (g.state === 2 ? ' attached' : '') + (this.attachT > 0 ? ' pulse' : '');
    if (ready && !scoped) {
      const s = this.project(gt.point, _v2);
      if (s) {
        this.gmark.style.display = 'block';
        this.gmark.style.transform = `translate(${s.x}px, ${s.y}px)`;
        this.gmark.classList.toggle('enemy', !!gt.fighter);
      } else this.gmark.style.display = 'none';
    } else if (g.state === 2 && !g.fighter) {
      const s = this.project(g.anchor, _v2);
      if (s) {
        this.gmark.style.display = 'block';
        this.gmark.style.transform = `translate(${s.x}px, ${s.y}px)`;
        this.gmark.classList.add('locked');
      } else this.gmark.style.display = 'none';
    } else this.gmark.style.display = 'none';
    if (g.state !== 2) this.gmark.classList.remove('locked');
    // rail charge fill
    const charge = d.charge ? w.charge / d.charge : d.spinup ? w.spin : 0;
    this.ringFill.style.opacity = charge > 0.01 ? 1 : 0;
    this.ringFill.style.background = `conic-gradient(rgba(80,240,255,0.95) ${charge * 360}deg, transparent 0)`;
    // hitmarker
    this.hitT = Math.max(0, this.hitT - dt * 3.5);
    this.hitm.style.opacity = this.hitT;
    // speed
    const speed = f.vel.length();
    if (speed > 15 && f.alive) {
      this.speed.style.opacity = Math.min(1, (speed - 15) / 10);
      this.speed.textContent = `${Math.round(speed)} m/s`;
      this.speed.classList.toggle('fast', speed > 40);
    } else this.speed.style.opacity = 0;
    // vitals
    const hp = Math.max(0, Math.ceil(f.health));
    if (this.last.hp !== hp) {
      this.hpFill.style.width = hp + '%';
      this.hpText.textContent = hp;
      this.hpWrap.classList.toggle('low', hp < 35);
      this.last.hp = hp;
    }
    this.ghostHP = Math.max(f.health, this.ghostHP - dt * 40);
    this.hpGhost.style.width = Math.max(0, this.ghostHP) + '%';
    const ar = Math.ceil(f.armor);
    if (this.last.ar !== ar) {
      this.arFill.style.width = ar + '%';
      this.arText.textContent = ar;
      this.arWrap.style.opacity = ar > 0 ? 1 : 0.35;
      this.last.ar = ar;
    }
    const pw = `${f.powerups.damage > 0 ? Math.ceil(f.powerups.damage) : 0}|${f.powerups.haste > 0 ? Math.ceil(f.powerups.haste) : 0}`;
    if (this.last.pw !== pw) {
      this.last.pw = pw;
      this.powers.innerHTML = (f.powerups.damage > 0 ? `<span class="pw dmg">x2 DMG ${Math.ceil(f.powerups.damage)}</span>` : '') + (f.powerups.haste > 0 ? `<span class="pw haste">HASTE ${Math.ceil(f.powerups.haste)}</span>` : '');
    }
    // weapon panel
    const key = `${w.id}|${w.ammo}|${w.reserve}|${f.slot}|${f.weapons[1] ? f.weapons[1].id : ''}|${f.grenades}`;
    if (key !== this.lastWeaponKey) {
      this.lastWeaponKey = key;
      if (this.icons[w.id]) this.wIcon.src = this.icons[w.id];
      this.wName.textContent = d.name.toUpperCase();
      this.wName.style.color = '#' + new THREE.Color(d.color).getHexString();
      const res = w.reserve === Infinity ? '∞' : w.reserve;
      this.wAmmo.innerHTML = `<b class="${w.ammo <= Math.ceil(d.mag * 0.25) ? 'low' : ''}">${w.ammo}</b><span>/ ${res}</span>`;
      const s1 = f.weapons[1];
      this.wSlots.innerHTML = `<span class="${f.slot === 0 ? 'on' : ''}">1 PISTOL</span>${s1 ? `<span class="${f.slot === 1 ? 'on' : ''}">2 ${WEAPONS[s1.id].name.toUpperCase()}</span>` : ''}`;
      this.nades.innerHTML = `<span>G</span>${'<i></i>'.repeat(f.grenades)}${'<i class="e"></i>'.repeat(Math.max(0, 2 - f.grenades))}`;
    }
    if (w.reloading) {
      this.wReload.style.opacity = 1;
      this.wReload.firstChild.style.width = Math.round((1 - w.reloadT / d.reload) * 100) + '%';
    } else this.wReload.style.opacity = 0;
    // top bar
    const m = game.match;
    if (m) {
      const tt = formatTime(Math.ceil(m.time));
      if (this.last.time !== tt) {
        this.timer.textContent = tt;
        this.timer.classList.toggle('low', m.time < 30 && m.state === 'playing');
        this.last.time = tt;
      }
      let sc;
      if (m.mode.teams) sc = `<span style="color:${TEAM_COLORS[0]}">${TEAM_NAMES[0]} ${m.teamScores[0]}</span><em>/${m.mode.goal}</em><span style="color:${TEAM_COLORS[1]}">${m.teamScores[1]} ${TEAM_NAMES[1]}</span>`;
      else {
        const lead = m.leader();
        const youLead = lead === f;
        sc = `<span class="you">YOU ${f.stats.kills}</span><em>/${m.mode.goal}</em><span>${youLead ? 'LEADING' : `${lead.name} ${lead.stats.kills}`}</span>`;
      }
      if (this.last.sc !== sc) {
        this.score.innerHTML = sc;
        this.last.sc = sc;
      }
    }
    // damage numbers
    for (const n of this.numPool) {
      if (!n.active) continue;
      n.t += dt;
      n.pos.y += n.vy * dt;
      n.vy = Math.max(0.2, n.vy - dt * 3);
      const s = this.project(n.pos, _v2);
      if (!s || n.t > 0.9) {
        n.active = false;
        n.el.style.display = 'none';
        continue;
      }
      const sc = n.t < 0.1 ? 1.5 - n.t * 5 : 1;
      n.el.style.transform = `translate(${s.x + n.dx * n.t}px, ${s.y}px) translate(-50%,-50%) scale(${sc})`;
      n.el.style.opacity = n.t > 0.6 ? 1 - (n.t - 0.6) / 0.3 : 1;
    }
    // damage direction arcs
    const cam = game.camera;
    for (const dd of this.dirPool) {
      if (!dd.active) continue;
      dd.t -= dt;
      if (dd.t <= 0) {
        dd.active = false;
        dd.el.style.opacity = 0;
        continue;
      }
      _v.subVectors(dd.from, cam.position);
      const yaw = Math.atan2(-_v.x, -_v.z);
      const rel = yaw - f.yaw;
      dd.el.style.transform = `translate(-50%,-50%) rotate(${-rel}rad)`;
      dd.el.style.opacity = Math.min(1, dd.t);
    }
    this.updatePlates(dt);
    // scoreboard
    const wantBoard = (game.input.down('score') || m?.state === 'ended') && game.state === 'playing';
    if (wantBoard !== this.boardOpen || (wantBoard && Math.random() < 0.1)) {
      this.boardOpen = wantBoard;
      this.board.style.display = wantBoard ? 'block' : 'none';
      if (wantBoard) this.renderBoard();
    }
    // death countdown
    if (!f.alive && this.death.classList.contains('show')) {
      const b = this.death.querySelector('.dr b');
      if (b) b.textContent = Math.max(1, Math.ceil(f.respawnT));
    }
  }

  updatePlates(dt) {
    const game = this.game;
    const p = game.player.fighter;
    const cam = game.camera;
    // pick nearest visible fighters
    const cands = game.fighters.filter((f) => f !== p && f.alive).map((f) => ({ f, d: f.pos.distanceTo(cam.position) })).filter((x) => x.d < 70).sort((a, b) => a.d - b.d).slice(0, this.platePool.length);
    const used = new Set();
    for (const c of cands) {
      let slot = this.platePool.find((s) => s.f === c.f) || this.platePool.find((s) => !s.f && !used.has(s));
      if (!slot) continue;
      used.add(slot);
      if (slot.f !== c.f) {
        slot.f = c.f;
        slot.name.textContent = c.f.name;
        slot.name.style.color = this.nameColor(c.f);
        slot.losT = 0;
      }
      slot.losT -= dt;
      if (slot.losT <= 0) {
        slot.losT = 0.25 + Math.random() * 0.1;
        slot.los = game.world.lineOfSight(cam.position, c.f.eyePos(_v));
      }
      const head = c.f.eyePos(_v).add(_v2.set(0, 0.75, 0));
      const s = this.project(head, _v2);
      const show = s && slot.los && !(game.player.fighter.zoomed && c.d > 40);
      if (!show) {
        slot.el.style.display = 'none';
        continue;
      }
      slot.el.style.display = '';
      const sc = Math.max(0.55, Math.min(1, 16 / c.d));
      slot.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%,-100%) scale(${sc})`;
      slot.bar.style.width = Math.max(0, c.f.health) + '%';
      slot.el.classList.toggle('mate', p.isTeammate(c.f));
    }
    for (const s of this.platePool) {
      if (!used.has(s)) {
        s.f = null;
        s.el.style.display = 'none';
      }
    }
  }

  renderBoard() {
    const game = this.game;
    const m = game.match;
    if (!m) return;
    const p = game.player.fighter;
    const rows = m.standings().map((f, i) => `<tr class="${f === p ? 'me' : ''}"><td>${i + 1}</td><td style="color:${this.nameColor(f)}">${f.name}</td><td>${f.stats.kills}</td><td>${f.stats.deaths}</td><td>${f.stats.headshots}</td><td>${f.stats.bestStreak}</td></tr>`).join('');
    this.board.innerHTML = `<div class="bh">${m.mode.name}<span>${formatTime(Math.ceil(m.time))}</span></div><table><tr><th>#</th><th>JELLY</th><th>SPLATS</th><th>DEATHS</th><th>HEADSHOTS</th><th>BEST STREAK</th></tr>${rows}</table>`;
  }
}
