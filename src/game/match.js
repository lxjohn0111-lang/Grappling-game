// Match rules: modes, scoring, timer, win conditions, kill streaks and medals.
export const MODES = {
  ffa: { id: 'ffa', name: 'Wobble Royale', short: 'FFA', desc: 'Free-for-all. First jelly to 25 splats wins.', goal: 25, time: 360, teams: false, bots: 7, color: '#ff4a7a' },
  tdm: { id: 'tdm', name: 'Team Jelly', short: 'TDM', desc: 'Red vs Blue, 4 vs 4. First team to 40 splats.', goal: 40, time: 420, teams: true, bots: 7, color: '#3a9bff' },
  rockets: { id: 'rockets', name: 'Rocket Party', short: 'ROCKETS', desc: 'Everyone gets rocket launchers. Pure chaos. First to 20.', goal: 20, time: 300, teams: false, bots: 7, forceWeapon: 'rocket', color: '#ffb02a' },
};

export const TEAM_NAMES = ['BLUE', 'RED'];
export const TEAM_COLORS = ['#3a9bff', '#ff4a5a'];

const STREAKS = { 3: 'ON A ROLL', 5: 'WOBBLING SPREE', 8: 'UNSTOPPABLE JELLY', 12: 'GELATINOUS GOD', 16: 'WOBBLEGEDDON' };
const MULTI = { 2: 'DOUBLE SPLAT', 3: 'TRIPLE SPLAT', 4: 'QUAD SPLAT', 5: 'JELLYPOCALYPSE' };

export class Match {
  constructor(game, modeId) {
    this.game = game;
    this.mode = MODES[modeId] || MODES.ffa;
    this.time = this.mode.time;
    this.teamScores = [0, 0];
    this.firstBlood = false;
    this.state = 'warmup';
    this.lastKillTime = new Map();
    this.multi = new Map();
    this.lastKiller = new Map(); // victim -> who killed them last (for revenge)
    this.yankTime = new Map();
    this.ended = false;
    this.winner = null;
  }

  start() {
    this.state = 'playing';
  }

  update(dt) {
    if (this.state !== 'playing') return;
    this.time -= dt;
    if (this.time <= 0) {
      this.time = 0;
      this.end();
    }
  }

  scoreOf(f) {
    return f.stats.kills;
  }

  leader() {
    const list = [...this.game.fighters].sort((a, b) => b.stats.kills - a.stats.kills || a.stats.deaths - b.stats.deaths);
    return list[0];
  }

  standings() {
    return [...this.game.fighters].sort((a, b) => b.stats.kills - a.stats.kills || a.stats.deaths - b.stats.deaths);
  }

  noteYank(attacker, victim) {
    this.yankTime.set(victim, { by: attacker, t: this.game.time });
  }

  // returns { medals: [{name, xp, big}], xp }
  registerKill(killer, victim, info) {
    const game = this.game;
    const medals = [];
    if (!killer || killer === victim) {
      // suicide / environment
      if (this.mode.teams && victim.team >= 0) {
        // no score change
      }
      victim.stats.score = Math.max(0, victim.stats.score - 1);
      return { medals, xp: 0 };
    }
    killer.stats.kills++;
    killer.stats.score++;
    killer.stats.streak++;
    killer.stats.bestStreak = Math.max(killer.stats.bestStreak, killer.stats.streak);
    if (this.mode.teams && killer.team >= 0) this.teamScores[killer.team]++;
    let xp = 100;
    if (!this.firstBlood) {
      this.firstBlood = true;
      medals.push({ name: 'FIRST BLOOD', xp: 50 });
    }
    if (info.head) {
      medals.push({ name: 'HEADSHOT', xp: 50 });
      killer.stats.headshots++;
    }
    if (info.type === 'void' || info.weapon === 'void') {
      medals.push({ name: 'YEETED!', xp: 75, big: true });
      killer.stats.voidKills++;
    }
    if (killer.grapple.state === 2 && info.weapon !== 'void') {
      medals.push({ name: 'SWING KILL', xp: 60 });
      killer.stats.swingKills++;
    } else if (!killer.onGround && killer.airTime > 0.35 && info.weapon !== 'void') {
      medals.push({ name: 'AIRBORNE', xp: 40 });
      killer.stats.airKills++;
    }
    if (info.melee || info.weapon === 'slap') medals.push({ name: 'SLAPPED!', xp: 60 });
    if (info.dist && info.dist > 65) medals.push({ name: 'LONG SHOT', xp: 40 });
    if (info.weapon === 'bonk') medals.push({ name: 'BONK!', xp: 80, big: true });
    const y = this.yankTime.get(victim);
    if (y && y.by === killer && game.time - y.t < 2.5) medals.push({ name: 'GET OVER HERE', xp: 50 });
    if (this.lastKiller.get(killer) === victim) {
      medals.push({ name: 'REVENGE', xp: 50 });
      this.lastKiller.delete(killer);
    }
    this.lastKiller.set(victim, killer);
    // shutdown
    if ((victim.lastStreak || 0) >= 5) medals.push({ name: 'SHUTDOWN', xp: 75 });
    // multi kills
    const last = this.lastKillTime.get(killer) || -99;
    let m = game.time - last < 3.5 ? (this.multi.get(killer) || 1) + 1 : 1;
    this.multi.set(killer, m);
    this.lastKillTime.set(killer, game.time);
    if (MULTI[Math.min(m, 5)] && m >= 2) medals.push({ name: MULTI[Math.min(m, 5)], xp: [0, 0, 50, 100, 150, 250][Math.min(m, 5)], big: m >= 3 });
    if (STREAKS[killer.stats.streak]) medals.push({ name: STREAKS[killer.stats.streak], xp: killer.stats.streak * 15, big: true, streak: true });
    for (const md of medals) xp += md.xp;
    // win check
    const goal = this.mode.goal;
    if (this.mode.teams) {
      if (this.teamScores[killer.team] >= goal) this.end();
    } else if (killer.stats.kills >= goal) this.end();
    return { medals, xp };
  }

  end() {
    if (this.state === 'ended') return;
    this.state = 'ended';
    if (this.mode.teams) this.winner = this.teamScores[0] === this.teamScores[1] ? -1 : this.teamScores[0] > this.teamScores[1] ? 0 : 1;
    else this.winner = this.leader();
    this.game.onMatchEnd(this);
  }

  playerPlacement() {
    const p = this.game.player.fighter;
    if (this.mode.teams) return this.winner === p.team ? 1 : this.winner === -1 ? 2 : 3;
    return this.standings().indexOf(p) + 1;
  }

  playerWon() {
    const p = this.game.player.fighter;
    if (this.mode.teams) return this.winner === p.team;
    return this.winner === p;
  }
}
