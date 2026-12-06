// Entry point: CrazyGames SDK init, loading screen, game boot.
import './styles.css';
import { Game } from './game/game.js';
import { sdk } from './game/sdk.js';

const TIPS = [
  'Release the rope at the bottom of a swing and jump — you keep ALL of that speed.',
  'Hook an enemy jelly to YANK them towards you. Follow up with a slap for style points.',
  'Knock enemies off the map for a YEET! medal. Rocket knockback is your friend.',
  'Hold SHIFT while swinging to reel in and slingshot yourself.',
  'Slide (CTRL) down slopes and off ledges to keep your momentum.',
  'Rocket jumping is a thing. Your jelly is surprisingly resilient to your own rockets.',
  'Kills while swinging award the SWING KILL medal and bonus XP.',
  'Explosive barrels chain-react. Lure enemies near a stack of them.',
  'The grapple ring turns green when your hook will stick — red when it will yank a jelly.',
  'Daily challenges award coins. Spend them on hats in the locker!',
];

const loading = document.getElementById('loading');
const bar = loading.querySelector('.lbar i');
const label = loading.querySelector('.llabel');
const tip = loading.querySelector('.ltip');
tip.textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
let shown = 0;
function progress(p, text) {
  shown = Math.max(shown, p);
  bar.style.width = `${Math.round(shown * 100)}%`;
  if (text) label.textContent = text;
}

function fail(msg) {
  label.textContent = msg;
  label.classList.add('err');
  bar.parentElement.style.display = 'none';
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch (e) {
    return false;
  }
}

async function boot() {
  progress(0.01, 'Starting');
  await sdk.init();
  sdk.loadingStart();
  if (!webglAvailable()) {
    fail('Your browser does not support WebGL 2 — try a recent Chrome, Edge or Firefox.');
    return;
  }
  const game = new Game(document.getElementById('game'), document.getElementById('ui'));
  window.__game = game;
  try {
    await game.init(progress);
  } catch (e) {
    console.error(e);
    fail('Something went splat while loading. Please refresh the page.');
    return;
  }
  sdk.loadingStop();
  game.start();
  loading.classList.add('done');
  setTimeout(() => loading.remove(), 900);
}

boot();
