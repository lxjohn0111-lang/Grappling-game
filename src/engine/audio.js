// Procedural audio: every sound effect and the music track are synthesized at load time with
// OfflineAudioContext into AudioBuffers, then played back cheaply with 3D panning.
const SR = 44100;

function makeNoise(seconds, kind = 'white', seed = 1) {
  const len = Math.floor(seconds * SR);
  const buf = new AudioBuffer({ length: len, sampleRate: SR, numberOfChannels: 1 });
  const d = buf.getChannelData(0);
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = rnd();
    if (kind === 'white') d[i] = w;
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  }
  return buf;
}

let NOISE_W, NOISE_P, NOISE_B;

function render(duration, build, channels = 1) {
  const ctx = new OfflineAudioContext(channels, Math.ceil(duration * SR), SR);
  const out = ctx.createGain();
  out.connect(ctx.destination);
  build(ctx, out);
  return ctx.startRendering();
}

// ---------- tiny synth helpers ----------
function noise(ctx, buf = NOISE_W, t0 = 0, dur = 1, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.playbackRate.value = rate;
  s.loop = true;
  s.start(t0, Math.random() * 2);
  s.stop(t0 + dur);
  return s;
}
function filt(ctx, type, freq, Q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  return f;
}
function gain(ctx, v = 1) {
  const g = ctx.createGain();
  g.gain.value = v;
  return g;
}
// percussive envelope
function perc(g, t0, attack, peak, decay) {
  g.gain.setValueAtTime(0.00001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.00001, t0 + attack + decay);
}
function osc(ctx, type, f0, t0, dur, f1 = null, glide = dur) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + glide);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
  return o;
}
function shaper(ctx, amount = 20) {
  const ws = ctx.createWaveShaper();
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  ws.curve = curve;
  return ws;
}
function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[nodes.length - 1];
}
// simple synthetic reverb impulse
function impulse(seconds, decay = 3, seed = 7) {
  const len = Math.floor(seconds * SR);
  const buf = new AudioBuffer({ length: len, sampleRate: SR, numberOfChannels: 2 });
  let s = seed;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) {
      s = (s * 16807) % 2147483647;
      const w = (s / 2147483647) * 2 - 1;
      d[i] = w * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}
let IR_SMALL, IR_BIG;

// ---------- Sound designs ----------
function gunSound(p) {
  return render(p.len || 0.9, (ctx, out) => {
    const t = 0.0;
    const dist = shaper(ctx, p.drive || 8);
    const master = gain(ctx, p.gain || 0.9);
    chain(dist, master, out);
    // transient crack
    const n1 = noise(ctx, NOISE_W, t, 0.08);
    const g1 = gain(ctx);
    perc(g1, t, 0.0005, 1.0, p.crackDecay || 0.03);
    chain(n1, filt(ctx, 'highpass', p.crackHP || 2500), g1, dist);
    // body
    const n2 = noise(ctx, NOISE_W, t, 0.5);
    const g2 = gain(ctx);
    perc(g2, t, 0.001, p.bodyGain || 0.9, p.bodyDecay || 0.12);
    const bp = filt(ctx, 'bandpass', p.body || 900, 0.9);
    bp.frequency.setValueAtTime(p.body * 1.6, t);
    bp.frequency.exponentialRampToValueAtTime(p.body * 0.6, t + (p.bodyDecay || 0.12));
    chain(n2, bp, g2, dist);
    // low thump
    const o = osc(ctx, 'sine', p.thump0 || 160, t, 0.3, p.thump1 || 45, 0.09);
    const g3 = gain(ctx);
    perc(g3, t, 0.002, p.thumpGain || 1.0, p.thumpDecay || 0.14);
    chain(o, g3, dist);
    // mechanical click
    if (p.mech) {
      const m = osc(ctx, 'square', p.mech, t + 0.01, 0.02, p.mech * 0.7, 0.02);
      const gm = gain(ctx);
      perc(gm, t + 0.008, 0.0005, 0.15, 0.025);
      chain(m, filt(ctx, 'highpass', 1500), gm, master);
    }
    // outdoor tail through reverb
    const n3 = noise(ctx, NOISE_P, t, 0.6);
    const g4 = gain(ctx);
    perc(g4, t + 0.005, 0.01, p.tailGain || 0.35, p.tail || 0.4);
    const conv = ctx.createConvolver();
    conv.buffer = IR_SMALL;
    chain(n3, filt(ctx, 'lowpass', p.tailLP || 1200), g4, conv, master);
    // laser/zap layer for energy weapons
    if (p.zap) {
      const z = osc(ctx, 'sawtooth', p.zap, t, 0.4, p.zap * 0.15, p.zapLen || 0.3);
      const gz = gain(ctx);
      perc(gz, t, 0.002, 0.5, p.zapLen || 0.3);
      chain(z, filt(ctx, 'lowpass', 5000), gz, master);
      const z2 = osc(ctx, 'sine', p.zap * 2.01, t, 0.4, p.zap * 0.3, p.zapLen || 0.3);
      const gz2 = gain(ctx);
      perc(gz2, t, 0.002, 0.3, p.zapLen || 0.3);
      chain(z2, gz2, master);
      const c2 = ctx.createConvolver();
      c2.buffer = IR_BIG;
      const gw = gain(ctx, 0.3);
      chain(gz, c2, gw, master);
    }
  });
}

function explosionSound(big = true) {
  return render(big ? 2.6 : 1.4, (ctx, out) => {
    const master = gain(ctx, 1.0);
    const ds = shaper(ctx, 12);
    chain(ds, master, out);
    const o = osc(ctx, 'sine', big ? 90 : 140, 0, 1.8, 28, big ? 1.2 : 0.6);
    const g = gain(ctx);
    perc(g, 0, 0.004, 1.2, big ? 1.4 : 0.6);
    chain(o, g, ds);
    const n = noise(ctx, NOISE_B, 0, 2.2);
    const lp = filt(ctx, 'lowpass', 4000, 0.5);
    lp.frequency.setValueAtTime(5000, 0);
    lp.frequency.exponentialRampToValueAtTime(180, big ? 1.8 : 0.9);
    const g2 = gain(ctx);
    perc(g2, 0, 0.003, 1.4, big ? 1.8 : 0.9);
    chain(n, lp, g2, ds);
    const n2 = noise(ctx, NOISE_W, 0, 0.3);
    const g3 = gain(ctx);
    perc(g3, 0, 0.001, 0.8, 0.08);
    chain(n2, filt(ctx, 'highpass', 1800), g3, master);
    // debris crackle
    for (let i = 0; i < (big ? 26 : 12); i++) {
      const tt = 0.05 + Math.random() * (big ? 1.4 : 0.7);
      const nn = noise(ctx, NOISE_W, tt, 0.03);
      const gg = gain(ctx);
      perc(gg, tt, 0.001, 0.15 + Math.random() * 0.2, 0.02 + Math.random() * 0.03);
      chain(nn, filt(ctx, 'bandpass', 1500 + Math.random() * 4000, 2), gg, master);
    }
    const conv = ctx.createConvolver();
    conv.buffer = IR_BIG;
    const gw = gain(ctx, 0.35);
    chain(g2, conv, gw, master);
  });
}

function boing(f0 = 280, f1 = 620, len = 0.35) {
  return render(len + 0.1, (ctx, out) => {
    const o = osc(ctx, 'sine', f0, 0, len, f1, len * 0.4);
    const lfo = osc(ctx, 'sine', 28, 0, len);
    const lg = gain(ctx, f0 * 0.08);
    chain(lfo, lg);
    lg.connect(o.frequency);
    const g = gain(ctx);
    perc(g, 0, 0.005, 0.6, len);
    chain(o, g, out);
    const n = noise(ctx, NOISE_W, 0, 0.1);
    const g2 = gain(ctx);
    perc(g2, 0, 0.002, 0.25, 0.06);
    chain(n, filt(ctx, 'lowpass', 700), g2, out);
  });
}

function squish(len = 0.18, f = 500, gainV = 0.7, low = 120) {
  return render(len + 0.1, (ctx, out) => {
    const n = noise(ctx, NOISE_W, 0, len);
    const bp = filt(ctx, 'bandpass', f, 2.5);
    bp.frequency.setValueAtTime(f * 1.8, 0);
    bp.frequency.exponentialRampToValueAtTime(f * 0.5, len);
    const g = gain(ctx);
    perc(g, 0, 0.003, gainV, len);
    chain(n, bp, g, out);
    const o = osc(ctx, 'sine', low * 1.6, 0, len, low * 0.6, len);
    const g2 = gain(ctx);
    perc(g2, 0, 0.003, gainV * 0.8, len * 0.8);
    chain(o, g2, out);
  });
}

function tick(f = 1900, len = 0.05, v = 0.5, type = 'sine') {
  return render(len + 0.05, (ctx, out) => {
    const o = osc(ctx, type, f, 0, len);
    const g = gain(ctx);
    perc(g, 0, 0.001, v, len);
    chain(o, g, out);
    const o2 = osc(ctx, 'triangle', f * 2.02, 0, len * 0.6);
    const g2 = gain(ctx);
    perc(g2, 0, 0.001, v * 0.35, len * 0.6);
    chain(o2, g2, out);
  });
}

function ping(freqs, len = 0.4, v = 0.4) {
  return render(len + 0.1, (ctx, out) => {
    for (const [f, a] of freqs) {
      const o = osc(ctx, 'sine', f, 0, len);
      const g = gain(ctx);
      perc(g, 0, 0.001, v * a, len);
      chain(o, g, out);
    }
  });
}

function arpeggio(notes, step = 0.07, len = 0.5, type = 'triangle', v = 0.3, reverb = true) {
  const total = notes.length * step + len + 0.6;
  return render(total, (ctx, out) => {
    const master = gain(ctx, 1);
    master.connect(out);
    let conv = null;
    if (reverb) {
      conv = ctx.createConvolver();
      conv.buffer = IR_BIG;
      const gw = gain(ctx, 0.25);
      chain(conv, gw, out);
    }
    notes.forEach((f, i) => {
      const t = i * step;
      const o = osc(ctx, type, f, t, len);
      const o2 = osc(ctx, 'sine', f * 2, t, len * 0.5);
      const g = gain(ctx);
      perc(g, t, 0.003, v, len);
      const g2 = gain(ctx);
      perc(g2, t, 0.003, v * 0.3, len * 0.5);
      chain(o, g, master);
      chain(o2, g2, master);
      if (conv) g.connect(conv);
    });
  });
}

function whoosh(len = 0.35, f0 = 400, f1 = 2400, v = 0.5, q = 1.2) {
  return render(len + 0.1, (ctx, out) => {
    const n = noise(ctx, NOISE_P, 0, len);
    const bp = filt(ctx, 'bandpass', f0, q);
    bp.frequency.setValueAtTime(f0, 0);
    bp.frequency.exponentialRampToValueAtTime(f1, len * 0.6);
    const g = gain(ctx);
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.linearRampToValueAtTime(v, len * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, len);
    chain(n, bp, g, out);
  });
}

function grappleFire() {
  return render(0.5, (ctx, out) => {
    // pneumatic thwip
    const n = noise(ctx, NOISE_W, 0, 0.3);
    const bp = filt(ctx, 'bandpass', 3500, 1.5);
    bp.frequency.setValueAtTime(4000, 0);
    bp.frequency.exponentialRampToValueAtTime(700, 0.18);
    const g = gain(ctx);
    perc(g, 0, 0.002, 0.8, 0.2);
    chain(n, bp, g, out);
    // metallic clack
    const o = osc(ctx, 'square', 1800, 0, 0.05, 900, 0.03);
    const g2 = gain(ctx);
    perc(g2, 0, 0.0005, 0.12, 0.04);
    chain(o, filt(ctx, 'highpass', 1200), g2, out);
    // cable zing
    const z = osc(ctx, 'sawtooth', 1200, 0.02, 0.35, 2600, 0.3);
    const gz = gain(ctx);
    perc(gz, 0.02, 0.01, 0.06, 0.3);
    chain(z, filt(ctx, 'bandpass', 2400, 4), gz, out);
  });
}

function grappleHit() {
  return render(0.5, (ctx, out) => {
    const o = osc(ctx, 'sine', 220, 0, 0.2, 70, 0.12);
    const g = gain(ctx);
    perc(g, 0, 0.001, 0.9, 0.16);
    chain(o, g, out);
    const n = noise(ctx, NOISE_W, 0, 0.06);
    const g2 = gain(ctx);
    perc(g2, 0, 0.0005, 0.6, 0.04);
    chain(n, filt(ctx, 'highpass', 1500), g2, out);
    for (const f of [2210, 3330, 4710]) {
      const p = osc(ctx, 'sine', f, 0, 0.35);
      const gp = gain(ctx);
      perc(gp, 0, 0.001, 0.07, 0.3);
      chain(p, gp, out);
    }
  });
}

function ratchetLoop() {
  return render(1.0, (ctx, out) => {
    for (let i = 0; i < 40; i++) {
      const t = i / 40;
      const n = noise(ctx, NOISE_W, t, 0.012);
      const g = gain(ctx);
      perc(g, t, 0.0005, 0.35, 0.01);
      chain(n, filt(ctx, 'bandpass', 2600, 3), g, out);
    }
    const o = osc(ctx, 'sawtooth', 110, 0, 1.0);
    const g = gain(ctx, 0.05);
    chain(o, filt(ctx, 'lowpass', 600), g, out);
  });
}

function windLoop() {
  return render(4.0, (ctx, out) => {
    const n = noise(ctx, NOISE_P, 0, 4.0);
    const bp = filt(ctx, 'bandpass', 600, 0.6);
    const g = gain(ctx, 0.9);
    chain(n, bp, g, out);
    const n2 = noise(ctx, NOISE_W, 0, 4.0);
    const hp = filt(ctx, 'bandpass', 2400, 1.5);
    const g2 = gain(ctx, 0.12);
    chain(n2, hp, g2, out);
  });
}

function slideWhistle() {
  return render(1.3, (ctx, out) => {
    const o = osc(ctx, 'sine', 1400, 0, 1.2, 180, 1.1);
    const vib = osc(ctx, 'sine', 7, 0, 1.2);
    const vg = gain(ctx, 25);
    chain(vib, vg);
    vg.connect(o.frequency);
    const g = gain(ctx);
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.linearRampToValueAtTime(0.35, 0.05);
    g.gain.setValueAtTime(0.35, 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, 1.2);
    chain(o, g, out);
    const n = noise(ctx, NOISE_W, 0, 1.2);
    const gn = gain(ctx, 0.02);
    chain(n, filt(ctx, 'bandpass', 1400, 2), gn, out);
  });
}

function splat() {
  return render(0.8, (ctx, out) => {
    const n = noise(ctx, NOISE_B, 0, 0.5);
    const lp = filt(ctx, 'lowpass', 2500, 1.5);
    lp.frequency.setValueAtTime(3000, 0);
    lp.frequency.exponentialRampToValueAtTime(200, 0.35);
    const g = gain(ctx);
    perc(g, 0, 0.002, 1.2, 0.4);
    chain(n, lp, g, out);
    const o = osc(ctx, 'sine', 260, 0, 0.3, 50, 0.2);
    const g2 = gain(ctx);
    perc(g2, 0, 0.002, 0.9, 0.25);
    chain(o, g2, out);
    for (let i = 0; i < 9; i++) {
      const t = 0.05 + Math.random() * 0.5;
      const f = 400 + Math.random() * 900;
      const d = osc(ctx, 'sine', f, t, 0.06, f * 2.2, 0.05);
      const gd = gain(ctx);
      perc(gd, t, 0.002, 0.15, 0.05);
      chain(d, gd, out);
    }
  });
}

function impactSound(kind) {
  return render(0.4, (ctx, out) => {
    const n = noise(ctx, NOISE_W, 0, 0.1);
    const g = gain(ctx);
    perc(g, 0, 0.0005, 0.6, kind === 'metal' ? 0.03 : 0.05);
    chain(n, filt(ctx, kind === 'wood' ? 'bandpass' : 'highpass', kind === 'wood' ? 900 : 2000, 1), g, out);
    if (kind === 'metal') {
      const f = 2400 + Math.random() * 1800;
      for (const m of [1, 1.47, 2.09]) {
        const o = osc(ctx, 'sine', f * m, 0, 0.3);
        const go = gain(ctx);
        perc(go, 0, 0.001, 0.08, 0.25);
        chain(o, go, out);
      }
    } else {
      const o = osc(ctx, 'sine', 180, 0, 0.06, 80, 0.05);
      const go = gain(ctx);
      perc(go, 0, 0.001, 0.4, 0.05);
      chain(o, go, out);
    }
  });
}

function ricochet() {
  return render(0.45, (ctx, out) => {
    const f = 2600 + Math.random() * 1500;
    const o = osc(ctx, 'sine', f, 0, 0.4, f * 0.55, 0.35);
    const g = gain(ctx);
    perc(g, 0, 0.003, 0.18, 0.35);
    chain(o, g, out);
    const n = noise(ctx, NOISE_W, 0, 0.3);
    const bp = filt(ctx, 'bandpass', f, 6);
    const g2 = gain(ctx);
    perc(g2, 0, 0.003, 0.15, 0.25);
    chain(n, bp, g2, out);
  });
}

function whiz() {
  return render(0.25, (ctx, out) => {
    const n = noise(ctx, NOISE_W, 0, 0.25);
    const bp = filt(ctx, 'bandpass', 3500, 4);
    bp.frequency.setValueAtTime(5000, 0);
    bp.frequency.exponentialRampToValueAtTime(1500, 0.2);
    const g = gain(ctx);
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.linearRampToValueAtTime(0.4, 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, 0.2);
    chain(n, bp, g, out);
  });
}

function mechClick(parts) {
  // parts: [time, freq, gain, decay, hp]
  const len = Math.max(...parts.map((p) => p[0] + p[3])) + 0.1;
  return render(len, (ctx, out) => {
    for (const [t, f, v, d, hp] of parts) {
      const n = noise(ctx, NOISE_W, t, d + 0.02);
      const g = gain(ctx);
      perc(g, t, 0.0005, v, d);
      chain(n, filt(ctx, 'bandpass', f, 2), g, out);
      if (hp) {
        const o = osc(ctx, 'square', f * 0.5, t, d, f * 0.3, d);
        const go = gain(ctx);
        perc(go, t, 0.0005, v * 0.15, d);
        chain(o, filt(ctx, 'highpass', 800), go, out);
      }
    }
  });
}

function spinLoop() {
  return render(1.0, (ctx, out) => {
    const o = osc(ctx, 'sawtooth', 70, 0, 1.0);
    const am = osc(ctx, 'sine', 30, 0, 1.0);
    const ag = gain(ctx, 0.5);
    const g = gain(ctx, 0.5);
    chain(am, ag);
    ag.connect(g.gain);
    chain(o, filt(ctx, 'lowpass', 900), g, out);
    const n = noise(ctx, NOISE_W, 0, 1.0);
    const gn = gain(ctx, 0.08);
    chain(n, filt(ctx, 'bandpass', 3000, 2), gn, out);
  });
}

function chargeSound() {
  return render(0.8, (ctx, out) => {
    const o = osc(ctx, 'sawtooth', 200, 0, 0.75, 1800, 0.7);
    const trem = osc(ctx, 'sine', 18, 0, 0.75, 40, 0.7);
    const tg = gain(ctx, 0.3);
    const g = gain(ctx, 0.0);
    g.gain.setValueAtTime(0.0, 0);
    g.gain.linearRampToValueAtTime(0.3, 0.7);
    chain(trem, tg);
    tg.connect(g.gain);
    chain(o, filt(ctx, 'lowpass', 3000), g, out);
  });
}

function heartbeat() {
  return render(0.7, (ctx, out) => {
    for (const t of [0, 0.22]) {
      const o = osc(ctx, 'sine', 70, t, 0.2, 40, 0.15);
      const g = gain(ctx);
      perc(g, t, 0.005, t ? 0.6 : 0.9, 0.18);
      chain(o, g, out);
    }
  });
}

function splash() {
  return render(1.2, (ctx, out) => {
    const n = noise(ctx, NOISE_W, 0, 1.0);
    const lp = filt(ctx, 'lowpass', 3000);
    lp.frequency.exponentialRampToValueAtTime(400, 0.9);
    const g = gain(ctx);
    perc(g, 0, 0.005, 0.9, 0.9);
    chain(n, lp, g, out);
    for (let i = 0; i < 14; i++) {
      const t = 0.1 + Math.random() * 0.8;
      const f = 500 + Math.random() * 1200;
      const o = osc(ctx, 'sine', f, t, 0.05, f * 1.8, 0.04);
      const go = gain(ctx);
      perc(go, t, 0.002, 0.12, 0.04);
      chain(o, go, out);
    }
  });
}

function riser() {
  return render(1.0, (ctx, out) => {
    for (const d of [0, 7, 12]) {
      const f = 220 * Math.pow(2, d / 12);
      const o = osc(ctx, 'sawtooth', f, 0, 0.9, f * 2, 0.8);
      const g = gain(ctx);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.12, 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.95);
      chain(o, filt(ctx, 'lowpass', 2500), g, out);
    }
  });
}

function stab(chord, v = 0.3) {
  return render(1.2, (ctx, out) => {
    const lp = filt(ctx, 'lowpass', 3000, 2);
    lp.frequency.setValueAtTime(5000, 0);
    lp.frequency.exponentialRampToValueAtTime(500, 0.5);
    const g = gain(ctx);
    perc(g, 0, 0.005, v, 0.7);
    const conv = ctx.createConvolver();
    conv.buffer = IR_BIG;
    const gw = gain(ctx, 0.3);
    chain(lp, g, out);
    chain(g, conv, gw, out);
    for (const f of chord) {
      for (const det of [-6, 6]) {
        const o = osc(ctx, 'sawtooth', f, 0, 0.8);
        o.detune.value = det;
        o.connect(lp);
      }
    }
    const sub = osc(ctx, 'sine', chord[0] / 2, 0, 0.5, chord[0] / 4, 0.4);
    const gs = gain(ctx);
    perc(gs, 0, 0.005, 0.5, 0.45);
    chain(sub, gs, out);
  });
}

// ---------- Music ----------
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
function musicTrack() {
  const bpm = 122;
  const beat = 60 / bpm;
  const bars = 16;
  const len = bars * 4 * beat;
  return render(len + 0.01, (ctx, out) => {
    const master = gain(ctx, 0.55);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    chain(master, comp, out);
    const rev = ctx.createConvolver();
    rev.buffer = IR_BIG;
    const revG = gain(ctx, 0.18);
    chain(rev, revG, master);
    // delay for lead
    const dl = ctx.createDelay(1);
    dl.delayTime.value = beat * 0.75;
    const fb = gain(ctx, 0.3);
    const dlOut = gain(ctx, 0.25);
    chain(dl, fb, dl);
    chain(dl, dlOut, master);

    const prog = [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [48, 52, 55], // C
      [55, 59, 62], // G
    ];
    const bassRoots = [45, 41, 48, 43];
    for (let bar = 0; bar < bars; bar++) {
      const t0 = bar * 4 * beat;
      const ci = bar % 4;
      const section = bar < 4 ? 0 : bar < 12 ? 1 : 2;
      // kick
      for (let b = 0; b < 4; b++) {
        const t = t0 + b * beat;
        const k = osc(ctx, 'sine', 155, t, 0.35, 42, 0.11);
        const g = gain(ctx);
        perc(g, t, 0.002, 0.95, 0.3);
        chain(k, g, master);
        const kc = noise(ctx, NOISE_W, t, 0.01);
        const gc = gain(ctx);
        perc(gc, t, 0.0005, 0.15, 0.008);
        chain(kc, filt(ctx, 'highpass', 3000), gc, master);
      }
      // clap on 2 & 4
      if (section > 0 || bar % 2 === 1) {
        for (const b of [1, 3]) {
          const t = t0 + b * beat;
          for (const off of [0, 0.008, 0.016]) {
            const n = noise(ctx, NOISE_W, t + off, 0.2);
            const g = gain(ctx);
            perc(g, t + off, 0.001, 0.35, 0.12);
            chain(n, filt(ctx, 'bandpass', 1500, 1.2), g, master);
            g.connect(rev);
          }
        }
      }
      // hats
      for (let s = 0; s < 8; s++) {
        const t = t0 + s * beat * 0.5;
        const open = s % 2 === 1;
        const n = noise(ctx, NOISE_W, t, 0.15);
        const g = gain(ctx);
        perc(g, t, 0.001, open ? 0.14 : 0.08, open ? 0.09 : 0.03);
        chain(n, filt(ctx, 'highpass', 8000), g, master);
      }
      // 16th shaker in later sections
      if (section === 2) {
        for (let s = 0; s < 16; s++) {
          const t = t0 + s * beat * 0.25;
          const n = noise(ctx, NOISE_W, t, 0.05);
          const g = gain(ctx);
          perc(g, t, 0.001, s % 4 === 2 ? 0.06 : 0.03, 0.02);
          chain(n, filt(ctx, 'bandpass', 6000, 1), g, master);
        }
      }
      // bass: funky offbeat octave pattern
      const root = bassRoots[ci];
      const pattern = [0, 0, 12, 0, 0, 12, 0, 10];
      for (let s = 0; s < 8; s++) {
        const t = t0 + s * beat * 0.5 + (s % 2 ? 0.02 : 0);
        const f = NOTE(root + pattern[s]);
        const o = osc(ctx, 'sawtooth', f, t, beat * 0.45);
        const o2 = osc(ctx, 'square', f * 0.5, t, beat * 0.45);
        const lp = filt(ctx, 'lowpass', 300, 6);
        lp.frequency.setValueAtTime(1400, t);
        lp.frequency.exponentialRampToValueAtTime(220, t + beat * 0.4);
        const g = gain(ctx);
        perc(g, t, 0.004, 0.32, beat * 0.42);
        o.connect(lp);
        const g2 = gain(ctx, 0.4);
        chain(o2, g2, lp);
        chain(lp, g, master);
      }
      // chord stabs (offbeats)
      if (section >= 1) {
        for (const s of [1, 3, 4, 6]) {
          const t = t0 + s * beat * 0.5;
          const lp = filt(ctx, 'lowpass', 2200, 1);
          const g = gain(ctx);
          perc(g, t, 0.003, 0.07, beat * 0.3);
          chain(lp, g, master);
          g.connect(rev);
          for (const n of prog[ci]) {
            const o = osc(ctx, 'sawtooth', NOTE(n + 12), t, beat * 0.35);
            o.detune.value = (Math.random() - 0.5) * 14;
            o.connect(lp);
          }
        }
      }
      // pad
      {
        const lp = filt(ctx, 'lowpass', 900, 0.5);
        const g = gain(ctx);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.05, t0 + beat);
        g.gain.linearRampToValueAtTime(0.0001, t0 + 4 * beat);
        chain(lp, g, master);
        g.connect(rev);
        for (const n of prog[ci]) {
          for (const det of [-9, 9]) {
            const o = osc(ctx, 'sawtooth', NOTE(n), t0, 4 * beat);
            o.detune.value = det;
            o.connect(lp);
          }
        }
      }
      // lead arpeggio / melody
      if (section >= 1) {
        const mel = section === 1 ? [0, 2, 1, 2, 0, 2, 1, 2] : [2, 1, 0, 1, 2, 2, 1, 0];
        for (let s = 0; s < 8; s++) {
          if (section === 1 && s % 4 === 3) continue;
          const t = t0 + s * beat * 0.5;
          const n = prog[ci][mel[s]] + 24;
          const o = osc(ctx, 'square', NOTE(n), t, beat * 0.3);
          const o2 = osc(ctx, 'triangle', NOTE(n + 12), t, beat * 0.3);
          const lp = filt(ctx, 'lowpass', 3500, 2);
          const g = gain(ctx);
          perc(g, t, 0.003, 0.05, beat * 0.28);
          o.connect(lp);
          const g2 = gain(ctx, 0.5);
          chain(o2, g2, lp);
          chain(lp, g, master);
          g.connect(dl);
        }
      }
      // fill crash on section starts
      if (bar === 4 || bar === 12) {
        const n = noise(ctx, NOISE_W, t0, 2);
        const g = gain(ctx);
        perc(g, t0, 0.002, 0.18, 1.6);
        chain(n, filt(ctx, 'highpass', 4500), g, master);
        g.connect(rev);
      }
    }
  }, 2);
}

function ambienceLoop(kind) {
  return render(8.0, (ctx, out) => {
    if (kind === 'city') {
      const n = noise(ctx, NOISE_B, 0, 8);
      const g = gain(ctx, 0.5);
      chain(n, filt(ctx, 'lowpass', 350), g, out);
      const n2 = noise(ctx, NOISE_P, 0, 8);
      const g2 = gain(ctx, 0.06);
      chain(n2, filt(ctx, 'bandpass', 1200, 0.5), g2, out);
      for (let i = 0; i < 2; i++) {
        const t = 1 + i * 4 + Math.random();
        const o = osc(ctx, 'sawtooth', 340, t, 0.5);
        const o2 = osc(ctx, 'sawtooth', 428, t, 0.5);
        const gg = gain(ctx);
        perc(gg, t, 0.02, 0.012, 0.45);
        chain(o, filt(ctx, 'lowpass', 1200), gg, out);
        o2.connect(gg);
      }
    } else if (kind === 'sea') {
      const n = noise(ctx, NOISE_P, 0, 8);
      const lp = filt(ctx, 'lowpass', 700);
      const g = gain(ctx, 0.2);
      const lfo = osc(ctx, 'sine', 0.25, 0, 8);
      const lg = gain(ctx, 0.18);
      chain(lfo, lg);
      lg.connect(g.gain);
      chain(n, lp, g, out);
      for (let i = 0; i < 3; i++) {
        const t = 0.5 + i * 2.6 + Math.random();
        for (let k = 0; k < 3; k++) {
          const tt = t + k * 0.18;
          const o = osc(ctx, 'sine', 1900, tt, 0.16, 1100, 0.14);
          const gg = gain(ctx);
          perc(gg, tt, 0.01, 0.025, 0.14);
          chain(o, gg, out);
        }
      }
    } else {
      const n = noise(ctx, NOISE_P, 0, 8);
      const bp = filt(ctx, 'bandpass', 500, 0.5);
      const lfo = osc(ctx, 'sine', 0.12, 0, 8);
      const lg = gain(ctx, 300);
      chain(lfo, lg);
      lg.connect(bp.frequency);
      const g = gain(ctx, 0.25);
      chain(n, bp, g, out);
      for (let i = 0; i < 5; i++) {
        const t = Math.random() * 7.5;
        for (let k = 0; k < 4; k++) {
          const tt = t + k * 0.09;
          const f = 3000 + Math.random() * 1500;
          const o = osc(ctx, 'sine', f, tt, 0.07, f * 1.3, 0.06);
          const gg = gain(ctx);
          perc(gg, tt, 0.005, 0.015, 0.06);
          chain(o, gg, out);
        }
      }
    }
  });
}

// ---------- Engine ----------
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.muted = false;
    this.adMuted = false;
    this.volumes = { master: 0.8, music: 0.45, sfx: 0.9 };
    this.active = {};
    this.loops = {};
    this.listener = { x: 0, y: 0, z: 0 };
    this.ready = false;
  }

  async init(onProgress) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || typeof OfflineAudioContext === 'undefined') return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch (e) {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.knee.value = 8;
    this.comp.ratio.value = 6;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.15;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.uiBus = ctx.createGain();
    this.uiBus.connect(this.master);
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 20000;
    this.musicBus = ctx.createGain();
    this.musicFilter.connect(this.musicBus);
    this.musicBus.connect(this.master);
    this.applyVolumes();

    NOISE_W = makeNoise(3, 'white', 3);
    NOISE_P = makeNoise(3, 'pink', 5);
    NOISE_B = makeNoise(3, 'brown', 9);
    IR_SMALL = impulse(0.9, 3.5, 11);
    IR_BIG = impulse(2.4, 2.5, 13);

    const jobs = {
      pistol: () => gunSound({ body: 1300, thump0: 190, thump1: 60, bodyDecay: 0.08, crackHP: 3000, mech: 2400, gain: 0.7, tail: 0.3 }),
      smg: () => gunSound({ body: 1600, thump0: 170, thump1: 70, bodyDecay: 0.05, crackDecay: 0.02, gain: 0.55, tail: 0.18, thumpDecay: 0.08, len: 0.5 }),
      rifle: () => gunSound({ body: 1000, thump0: 150, thump1: 48, bodyDecay: 0.09, gain: 0.75, tail: 0.35, drive: 12 }),
      shotgun: () => gunSound({ body: 600, thump0: 120, thump1: 35, bodyDecay: 0.22, bodyGain: 1.1, thumpGain: 1.3, thumpDecay: 0.25, gain: 1.0, tail: 0.6, tailGain: 0.5, drive: 18, len: 1.1 }),
      sniper: () => gunSound({ body: 800, thump0: 130, thump1: 30, bodyDecay: 0.18, thumpGain: 1.4, thumpDecay: 0.3, gain: 1.0, tail: 0.9, tailGain: 0.55, crackHP: 4000, drive: 20, len: 1.4 }),
      minigun: () => gunSound({ body: 1800, thump0: 180, thump1: 90, bodyDecay: 0.035, crackDecay: 0.015, gain: 0.45, tail: 0.1, thumpDecay: 0.05, len: 0.3 }),
      rail: () => gunSound({ body: 2200, thump0: 200, thump1: 40, bodyDecay: 0.1, gain: 0.8, tail: 0.8, zap: 2400, zapLen: 0.45, len: 1.5 }),
      launcher: () => gunSound({ body: 400, thump0: 110, thump1: 40, bodyDecay: 0.25, gain: 0.8, tail: 0.5, crackHP: 1200, drive: 6, len: 1.0 }),
      grenadeLaunch: () => gunSound({ body: 500, thump0: 140, thump1: 60, bodyDecay: 0.1, gain: 0.7, tail: 0.3, crackHP: 900, drive: 4, mech: 900 }),
      explosion: () => explosionSound(true),
      explosionSmall: () => explosionSound(false),
      jump: () => boing(260, 560, 0.3),
      jump2: () => boing(380, 900, 0.28),
      land: () => squish(0.2, 380, 0.8, 110),
      step1: () => squish(0.09, 650, 0.25, 160),
      step2: () => squish(0.09, 520, 0.25, 140),
      step3: () => squish(0.09, 760, 0.25, 170),
      hit: () => tick(1900, 0.05, 0.45),
      headshot: () => ping([[2500, 1], [3720, 0.6], [5100, 0.3]], 0.35, 0.35),
      kill: () => arpeggio([1047, 1319, 1568, 2093], 0.05, 0.35, 'triangle', 0.28),
      jellyHit: () => squish(0.07, 1300, 0.5, 400),
      splat: () => splat(),
      hurt: () => squish(0.22, 300, 0.9, 90),
      impactConcrete: () => impactSound('concrete'),
      impactMetal: () => impactSound('metal'),
      impactWood: () => impactSound('wood'),
      ricochet: () => ricochet(),
      whiz: () => whiz(),
      shell: () => ping([[4800, 1], [6600, 0.5]], 0.12, 0.12),
      grappleFire: () => grappleFire(),
      grappleHit: () => grappleHit(),
      grappleRelease: () => whoosh(0.25, 1500, 400, 0.25, 2),
      reel: () => ratchetLoop(),
      wind: () => windLoop(),
      whistle: () => slideWhistle(),
      magOut: () => mechClick([[0, 1800, 0.35, 0.03, true], [0.05, 900, 0.2, 0.08, false]]),
      magIn: () => mechClick([[0, 1200, 0.5, 0.04, true], [0.03, 2600, 0.3, 0.02, true]]),
      rack: () => mechClick([[0, 2000, 0.45, 0.03, true], [0.12, 1500, 0.5, 0.04, true]]),
      pump: () => mechClick([[0, 900, 0.5, 0.06, true], [0.16, 1100, 0.55, 0.05, true]]),
      shellIn: () => mechClick([[0, 1700, 0.4, 0.035, true]]),
      dry: () => mechClick([[0, 3000, 0.3, 0.02, true]]),
      bolt: () => mechClick([[0, 1400, 0.4, 0.04, true], [0.14, 1900, 0.45, 0.04, true], [0.3, 1300, 0.5, 0.05, true]]),
      pickup: () => arpeggio([880, 1320], 0.06, 0.18, 'square', 0.12, false),
      health: () => arpeggio([523, 659, 784, 1047, 1319], 0.04, 0.2, 'sine', 0.25),
      armor: () => arpeggio([392, 494, 587, 784], 0.05, 0.35, 'triangle', 0.22),
      powerup: () => riser(),
      uiHover: () => tick(2400, 0.025, 0.12, 'triangle'),
      uiClick: () => boing(500, 900, 0.12),
      streak: () => stab([NOTE(69), NOTE(73), NOTE(76)], 0.28),
      streakBig: () => stab([NOTE(62), NOTE(66), NOTE(69), NOTE(74)], 0.32),
      beep: () => tick(880, 0.12, 0.3),
      beepHi: () => tick(1320, 0.3, 0.35),
      fanfare: () => arpeggio([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.11, 0.6, 'triangle', 0.25),
      levelup: () => arpeggio([523, 784, 1047, 1319, 1568, 2093], 0.06, 0.5, 'sine', 0.25),
      coin: () => ping([[1975, 1], [2637, 0.8]], 0.25, 0.25),
      spin: () => spinLoop(),
      charge: () => chargeSound(),
      slap: () => squish(0.12, 900, 1.0, 220),
      swing: () => whoosh(0.22, 500, 2000, 0.35, 1.5),
      bonk: () => boing(200, 140, 0.15),
      heartbeat: () => heartbeat(),
      splash: () => splash(),
      denied: () => tick(220, 0.15, 0.3, 'square'),
      ambCity: () => ambienceLoop('city'),
      ambSea: () => ambienceLoop('sea'),
      ambSky: () => ambienceLoop('sky'),
    };
    const names = Object.keys(jobs);
    let done = 0;
    await Promise.all(
      names.map((n) =>
        jobs[n]()
          .then((b) => {
            this.buffers[n] = b;
          })
          .catch((e) => console.warn('sfx fail', n, e))
          .finally(() => {
            done++;
            onProgress && onProgress(done / (names.length + 4));
          })
      )
    );
    // music rendered last (biggest)
    try {
      this.buffers.music = await musicTrack();
    } catch (e) {
      console.warn('music fail', e);
    }
    onProgress && onProgress(1);
    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  applyVolumes() {
    if (!this.ctx) return;
    const m = this.muted || this.adMuted ? 0 : this.volumes.master;
    this.master.gain.setTargetAtTime(m, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.value = this.volumes.sfx;
    this.uiBus.gain.value = this.volumes.sfx;
    this.musicBus.gain.value = this.volumes.music;
  }

  setMuted(m) {
    this.muted = m;
    this.applyVolumes();
  }

  setAdMuted(m) {
    this.adMuted = m;
    this.applyVolumes();
    if (this.ctx) {
      if (m) this.ctx.suspend().catch(() => {});
      else this.ctx.resume().catch(() => {});
    }
  }

  setListener(pos, fwd, up) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    this.listener.x = pos.x;
    this.listener.y = pos.y;
    this.listener.z = pos.z;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(fwd.x, t);
      l.forwardY.setValueAtTime(fwd.y, t);
      l.forwardZ.setValueAtTime(fwd.z, t);
      l.upX.setValueAtTime(up.x, t);
      l.upY.setValueAtTime(up.y, t);
      l.upZ.setValueAtTime(up.z, t);
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  /**
   * play(name, { pos, volume, rate, rateVar, bus, max, maxDist })
   */
  play(name, o = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return null;
    const buf = this.buffers[name];
    if (!buf) return null;
    const max = o.max || 8;
    const act = this.active[name] || (this.active[name] = []);
    const now = this.ctx.currentTime;
    // prune finished
    for (let i = act.length - 1; i >= 0; i--) if (act[i].end < now) act.splice(i, 1);
    if (act.length >= max) {
      const old = act.shift();
      try {
        old.src.stop();
      } catch (e) {}
    }
    let vol = o.volume ?? 1;
    if (o.pos) {
      const dx = o.pos.x - this.listener.x;
      const dy = o.pos.y - this.listener.y;
      const dz = o.pos.z - this.listener.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > (o.maxDist || 140)) return null;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const rate = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * (o.rateVar ?? 0.06));
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    let node = src;
    node.connect(g);
    let last = g;
    if (o.pos) {
      const p = this.ctx.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = o.ref || 5;
      p.rolloffFactor = o.rolloff || 1.1;
      p.maxDistance = 400;
      if (p.positionX) {
        p.positionX.value = o.pos.x;
        p.positionY.value = o.pos.y;
        p.positionZ.value = o.pos.z;
      } else p.setPosition(o.pos.x, o.pos.y, o.pos.z);
      g.connect(p);
      last = p;
    }
    last.connect(o.bus === 'ui' ? this.uiBus : this.sfxBus);
    src.start(now + (o.delay || 0));
    act.push({ src, end: now + buf.duration / rate + (o.delay || 0) });
    return { src, gain: g };
  }

  // looping sound with controllable gain/rate
  loop(name, bus = 'sfx') {
    if (!this.ctx || this.loops[name]) return this.loops[name];
    const buf = this.buffers[name];
    if (!buf) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g);
    if (bus === 'music') g.connect(this.musicFilter);
    else g.connect(bus === 'ui' ? this.uiBus : this.sfxBus);
    src.start();
    this.loops[name] = { src, gain: g };
    return this.loops[name];
  }

  setLoop(name, vol, rate = 1, smooth = 0.08) {
    const l = this.loops[name] || this.loop(name);
    if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(vol, t, smooth);
    l.src.playbackRate.setTargetAtTime(rate, t, smooth);
  }

  stopLoop(name) {
    const l = this.loops[name];
    if (!l) return;
    try {
      l.src.stop();
    } catch (e) {}
    delete this.loops[name];
  }

  startMusic() {
    if (!this.buffers.music) return;
    this.loop('music', 'music');
    this.setLoop('music', 1, 1, 0.5);
  }

  setMenuMusic(menu) {
    if (!this.ctx) return;
    this.musicFilter.frequency.setTargetAtTime(menu ? 700 : 20000, this.ctx.currentTime, 0.25);
  }

  setAmbience(name) {
    for (const a of ['ambCity', 'ambSea', 'ambSky']) if (a !== name) this.stopLoop(a);
    if (name) this.setLoop(name, 0.5, 1, 1);
  }
}

export const audio = new AudioEngine();
