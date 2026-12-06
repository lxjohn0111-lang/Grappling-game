// CrazyGames SDK v3 wrapper. Every call is defensive: the game runs identically without the SDK
// (local dev / other portals) and falls back to localStorage for saves.
const LS_PREFIX = 'wobblehook:';

class SDKWrapper {
  constructor() {
    this.sdk = null;
    this.ready = false;
    this.environment = 'disabled';
    this.gameplayActive = false;
    this.adPlaying = false;
    this.onMuteChange = null;
    this.onAdStart = null;
    this.onAdEnd = null;
    this.adblock = false;
    this.lastMidgame = 0;
  }

  async init() {
    try {
      const CG = window.CrazyGames && window.CrazyGames.SDK;
      if (!CG) return false;
      // never let a slow / blocked SDK hold the game hostage
      await Promise.race([CG.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('sdk init timeout')), 6000))]);
      this.sdk = CG;
      this.ready = true;
      this.environment = CG.environment || 'crazygames';
      try {
        if (CG.game && CG.game.settings && this.onMuteChange) this.onMuteChange(!!CG.game.settings.muteAudio);
        if (CG.game && CG.game.addSettingsChangeListener) {
          CG.game.addSettingsChangeListener((s) => {
            if (this.onMuteChange && s && 'muteAudio' in s) this.onMuteChange(!!s.muteAudio);
          });
        }
      } catch (e) {}
      try {
        if (CG.ad && CG.ad.hasAdblock) this.adblock = await CG.ad.hasAdblock();
      } catch (e) {}
      return true;
    } catch (e) {
      console.warn('[sdk] init failed, running standalone', e);
      this.sdk = null;
      this.ready = false;
      return false;
    }
  }

  get muted() {
    try {
      return !!(this.sdk && this.sdk.game && this.sdk.game.settings && this.sdk.game.settings.muteAudio);
    } catch (e) {
      return false;
    }
  }

  call(path, ...args) {
    if (!this.sdk) return undefined;
    try {
      const parts = path.split('.');
      let o = this.sdk;
      for (let i = 0; i < parts.length - 1; i++) {
        o = o[parts[i]];
        if (!o) return undefined;
      }
      const fn = o[parts[parts.length - 1]];
      if (typeof fn === 'function') return fn.apply(o, args);
    } catch (e) {
      console.warn('[sdk]', path, e);
    }
    return undefined;
  }

  loadingStart() {
    this.call('game.loadingStart');
  }

  loadingStop() {
    this.call('game.loadingStop');
  }

  gameplayStart() {
    if (this.gameplayActive || this.adPlaying) return;
    this.gameplayActive = true;
    this.call('game.gameplayStart');
  }

  gameplayStop() {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this.call('game.gameplayStop');
  }

  happytime() {
    this.call('game.happytime');
  }

  /** type: 'midgame' | 'rewarded'. Resolves true when the ad finished (rewarded => grant reward). */
  requestAd(type) {
    return new Promise((resolve) => {
      if (!this.sdk || !this.sdk.ad || !this.sdk.ad.requestAd) {
        resolve(type === 'rewarded' ? false : true);
        return;
      }
      // keep midgames reasonably spaced
      if (type === 'midgame' && performance.now() - this.lastMidgame < 90000) {
        resolve(true);
        return;
      }
      const wasActive = this.gameplayActive;
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        this.adPlaying = false;
        if (this.onAdEnd) this.onAdEnd();
        if (wasActive) this.gameplayStart();
        resolve(ok);
      };
      try {
        this.sdk.ad.requestAd(type, {
          adStarted: () => {
            this.adPlaying = true;
            if (type === 'midgame') this.lastMidgame = performance.now();
            this.gameplayStop();
            if (this.onAdStart) this.onAdStart();
          },
          adFinished: () => done(true),
          adError: (err) => {
            console.warn('[sdk] ad error', err);
            done(false);
          },
        });
      } catch (e) {
        done(false);
      }
    });
  }

  // ---------- persistence ----------
  getItem(key) {
    try {
      if (this.sdk && this.sdk.data && this.sdk.data.getItem) {
        const v = this.sdk.data.getItem(LS_PREFIX + key);
        if (v !== null && v !== undefined) return v;
      }
    } catch (e) {}
    try {
      return localStorage.getItem(LS_PREFIX + key);
    } catch (e) {
      return null;
    }
  }

  setItem(key, value) {
    try {
      if (this.sdk && this.sdk.data && this.sdk.data.setItem) this.sdk.data.setItem(LS_PREFIX + key, value);
    } catch (e) {}
    try {
      localStorage.setItem(LS_PREFIX + key, value);
    } catch (e) {}
  }
}

export const sdk = new SDKWrapper();
