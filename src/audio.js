// All the sound. The cows are recordings of real ones; everything else is made on the spot.
// Milk rings on an empty pail and hushes as it fills, the way it does in a real barn.
import { Radio } from './radio.js';

// Real calls (see the README for who recorded them). open and shut are the seconds at which her
// mouth opens and closes, so that the cow on screen can match; level evens out the loudness.
const CALLS = {
  moo1: { open: 0.52, shut: 1.71, level: 0.95 }, moo2: { open: 0.52, shut: 1.41, level: 0.8 }, moo3: { open: 0.66, shut: 1.39, level: 1 },
  moo4: { open: 0.34, shut: 1.41, level: 0.7 }, moo5: { open: 0.5, shut: 1.35, level: 0.85 }, moo6: { open: 0.4, shut: 1.27, level: 0.85 },
  moo7: { open: 0.24, shut: 1.03, level: 1 }, moo8: { open: 0.3, shut: 1.29, level: 1.4 }, moo9: { open: 0.32, shut: 1.19, level: 1.25 },
  hum: { open: 9, shut: 9, level: 1.5 }, snort: { open: 9, shut: 9, level: 1.2 },
};
// Each cow has her own two calls, and her size sets how deep they come out.
const VOICES = {
  daisy: ['moo2', 'moo5'], buttercup: ['moo7', 'moo8'], pepper: ['moo6', 'moo9'],
  doris: ['moo3', 'moo1'], morag: ['moo1', 'moo3'], duchess: ['moo4', 'moo8'],
};

// Ten real squirts into a real pail, one after another in squirts.wav, this many seconds apart.
const SQUIRTS = 10, APART = 0.6;

const wrap = (f) => function (...a) { if (this.ctx && !this.muted) f.apply(this, a); };

// Fetches a sound file. In the iPhone app they come straight from the phone with no status at all, 0 rather than 200.
async function load(file) {
  const got = await fetch(new URL(`../audio/${file}`, import.meta.url)), bytes = await got.arrayBuffer();
  if (!(got.ok || got.status === 0) || !bytes.byteLength) throw new Error(`${file} did not load: ${got.status}, ${bytes.byteLength} bytes`);
  return bytes;
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.clips = {};
    this.radio = new Radio(this);
    this.jets = [];
    this.files = [...Object.keys(CALLS), 'squirts'].map(async (name) => {
      return [name, await load(`${name}.wav`)];
    });
    this.files.forEach((f) => f.catch((e) => console.warn(e.message)));      // she stays quiet; the game goes on
  }

  // Browsers only allow this from a click or key press.
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try { this.ctx = new Audio(); } catch { return; }
    const c = this.ctx;
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    const squash = c.createDynamicsCompressor();
    this.out.connect(squash).connect(c.destination);
    this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.files.forEach((f) => f.then(async ([name, bytes]) => { this.clips[name] = await c.decodeAudioData(bytes); }).catch((e) => console.warn(`${e}`)));

    // Her voice comes back off the barn a moment later.
    this.yard = c.createConvolver();
    const long = Math.floor(c.sampleRate * 1.1), room = c.createBuffer(2, long, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const e = room.getChannelData(ch);
      let soft = 0;
      for (let i = 0; i < long; i++) {
        const u = i / long;
        soft += ((Math.random() * 2 - 1) * (1 - u) ** 5 * 0.25 - soft) * (0.5 - u * 0.35);
        e[i] = i < c.sampleRate * 0.02 ? 0 : soft;
      }
      for (const [at, g] of [[0.031, 0.35], [0.058, 0.26], [0.094, 0.3], [0.143, 0.16]]) e[Math.floor((at + ch * 0.0035) * c.sampleRate)] += g;
    }
    this.yard.buffer = room;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    this.yard.connect(wet).connect(this.out);

    const wind = this.loopNoise('lowpass', 420, 0.5);
    wind.gain.value = 0.022;
    this.wings = c.createGain();
    this.wings.gain.value = 0;
    const saw = c.createOscillator(), sweep = c.createOscillator(), depth = c.createGain(), soft = c.createBiquadFilter();
    saw.type = 'sawtooth'; saw.frequency.value = 205;
    sweep.frequency.value = 3.1; depth.gain.value = 26;
    soft.type = 'lowpass'; soft.frequency.value = 1300;
    sweep.connect(depth).connect(saw.frequency);
    saw.connect(soft).connect(this.wings).connect(this.out);
    saw.start(); sweep.start();
    this.nextBird = c.currentTime + 1;
  }

  // A record for the radio, unpacked only when it is wanted: each is a dozen megabytes once open.
  async record(name) {
    this.records ??= {};
    this.records[name] ??= load(`songs/${name}.mp3`);
    try { return await this.ctx.decodeAudioData((await this.records[name]).slice(0)); } catch (e) { delete this.records[name]; console.warn(`${name}: ${e}`); throw e; }
  }

  setMuted(on) {
    this.muted = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }
  pause(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }

  loopNoise(type, freq, q) {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.hiss; s.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(g).connect(this.out);
    s.start();
    return g;
  }

  noise({ at = 0, dur = 0.2, type = 'bandpass', from = 1000, to = from, q = 1, gain = 0.2, attack = 0.01, out = this.out }) {
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.hiss;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 1.4, dur + 0.05);
  }

  tone({ at = 0, dur = 0.2, type = 'sine', from = 440, to = from, gain = 0.1, attack = 0.005, out = this.out }) {
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
}

const sounds = {
  // Milk going into the pail. Each squirt is a real one. While the bottom is bare the metal rings with it,
  // and as the milk rises so does the note, like a bottle under a tap, until it is deep enough to bubble.
  squirt(fill, hand, away, share = 1) {
    const c = this.ctx, buffer = this.clips.squirts, t = c.currentTime + 0.03;
    if (!buffer) { this.noise({ dur: 0.3, from: 3200, to: 1900, q: 0.8, gain: 0.2, attack: 0.02 }); return; }
    const s = c.createBufferSource(), jet = c.createGain(), side = c.createStereoPanner?.() ?? c.createGain();
    // Never the same squirt twice running.
    this.squirted = ((this.squirted ?? 0) + 1 + Math.floor(Math.random() * (SQUIRTS - 1))) % SQUIRTS;
    s.buffer = buffer;
    s.playbackRate.value = 0.96 + Math.random() * 0.08;
    if (side.pan) side.pan.value = hand ? 0.22 : -0.22;
    s.connect(jet);
    side.connect(this.out);
    if (share < 0.9) jet.gain.setTargetAtTime(0, t + share * 0.34, 0.035);      // half a teatful is half a squirt
    s.start(t, this.squirted * APART, APART - 0.02);
    this.jets[hand] = jet;
    const filter = (type, freq, q, gain = 0) => {
      const f = c.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain;
      return f;
    };
    const to = (level, ...chain) => {
      const g = c.createGain();
      g.gain.value = level;
      [...chain, g, side].reduce((a, b) => a.connect(b), jet);
    };
    if (away) { to(0.4, filter('highpass', 1500, 0.7)); return; }       // on to the grass, or into the cat
    const note = 330 * 4.6 ** fill;
    to(0.8, filter('peaking', 440, 1, -9), filter('peaking', note, 4.5, 20), filter('lowpass', 9500 - 5500 * fill, 0.5));
    const bare = Math.max(0, 1 - fill * 4.5);
    if (bare) [1, 2.31, 3.87, 5.2].forEach((m, i) => to((9 * bare) / (1 + i * 0.4), filter('bandpass', (hand ? 1320 : 1170) * m, 90)));
    const deep = Math.min(1, Math.max(0, fill * 2.2 - 0.3));
    for (let i = 0; i < deep * 5; i++) {
      const f = 420 + Math.random() * 900;
      this.tone({ at: 0.08 + Math.random() * 0.36, dur: 0.05 + Math.random() * 0.04, from: f, to: f * 1.5, gain: 0.05 * deep, attack: 0.004, out: side });
    }
  },
  // She was let go before the teat was empty.
  stem(hand) { this.jets[hand]?.gain.setTargetAtTime(0, this.ctx.currentTime + 0.03, 0.035); },
  hoof(gain = 0.13) { this.noise({ dur: 0.08, from: 420, to: 170, q: 2.4, gain, attack: 0.002 }); },
  warn() {
    this.noise({ dur: 0.26, from: 520, to: 1500, q: 1.1, gain: 0.22, attack: 0.03 });
    for (const at of [0, 0.13, 0.26]) this.tone({ at, dur: 0.1, type: 'square', from: 494, gain: 0.05 });
  },
  clang() {
    [1, 1.52, 2.37, 3.4, 4.7].forEach((m, i) => this.tone({ dur: 0.75 - i * 0.1, from: 520 * m, gain: 0.13 / (i + 1) }));
    this.tone({ at: 0.28, dur: 0.4, from: 700, gain: 0.06 });
    this.tone({ at: 0.46, dur: 0.3, from: 830, gain: 0.04 });
    this.noise({ at: 0.05, dur: 0.6, type: 'lowpass', from: 2400, to: 300, gain: 0.3 });
  },
  whoosh() { this.noise({ dur: 0.24, from: 500, to: 1900, q: 0.9, gain: 0.13, attack: 0.08 }); },
  safe() { [659, 880].forEach((f, i) => this.tone({ at: i * 0.08, dur: 0.16, type: 'triangle', from: f, gain: 0.1 })); },
  pour() {
    this.noise({ at: 0.75, dur: 1.05, type: 'lowpass', from: 2300, to: 480, q: 2, gain: 0.26, attack: 0.18 });
  },
  meow() {
    const f = (at, a, b, d, gain) => { this.tone({ at, dur: d, type: 'sawtooth', from: a, to: b, gain, attack: 0.05, out: this.catThroat() }); };
    f(0, 480, 820, 0.2, 0.16); f(0.17, 820, 430, 0.36, 0.16);
  },
  gulp() { this.tone({ dur: 0.12, from: 300, to: 560, gain: 0.16 }); this.tone({ at: 0.12, dur: 0.1, from: 260, to: 480, gain: 0.12 }); },
  purr() { for (let i = 0; i < 26; i++) this.noise({ at: 0.1 + i * 0.052, dur: 0.05, type: 'lowpass', from: 210, to: 120, gain: 0.3 * Math.sin((i / 26) * Math.PI) }); },
  shoo() { this.noise({ dur: 0.16, from: 1500, to: 3000, q: 0.8, gain: 0.13, attack: 0.03 }); },
  horn() { for (const at of [0, 0.42]) for (const f of [311, 392]) this.tone({ at, dur: at ? 0.62 : 0.28, type: 'sawtooth', from: f, gain: 0.055, attack: 0.02 }); },
  coin(i = 0) { this.tone({ at: i * 0.08, dur: 0.1, type: 'square', from: 988, gain: 0.03 }); this.tone({ at: i * 0.08 + 0.06, dur: 0.24, type: 'square', from: 1319, gain: 0.03 }); },
  cap() { [523, 659, 784, 1047].forEach((f, i) => this.tone({ at: i * 0.1, dur: 0.42, type: 'triangle', from: f, gain: 0.11 })); },
  dud() { [330, 277, 220].forEach((f, i) => this.tone({ at: i * 0.17, dur: 0.34, type: 'triangle', from: f, gain: 0.1 })); },
  click() { this.tone({ dur: 0.05, type: 'triangle', from: 620, gain: 0.09 }); },
};
for (const [name, f] of Object.entries(sounds)) Sound.prototype[name] = wrap(f);

Sound.prototype.catThroat = function () {
  const f = this.ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 1250; f.Q.value = 1.6;
  f.connect(this.out);
  return f;
};

Sound.prototype.buzz = function (n) {
  if (this.ctx) this.wings.gain.setTargetAtTime(n * 0.02, this.ctx.currentTime, 0.08);
};

// A real cow. Returns how long she calls for and when her mouth moves, for the cow on screen.
// how: 'moo', 'bellow', 'hum' or 'snort'. pan: -1 to 1. far: 0 beside you, 1 across the meadow.
Sound.prototype.moo = function (cow, how = 'moo', { pan = 0, far = 0, gain = 1 } = {}) {
  const name = how === 'hum' || how === 'snort' ? how : VOICES[cow.id][Math.random() < 0.5 ? 0 : 1];
  const { open, shut, level } = CALLS[name];
  const rate = cow.voice ** 0.75 * (how === 'bellow' ? 0.93 : 1) * (0.975 + Math.random() * 0.05);
  const call = { long: (this.clips[name]?.duration ?? 1.5) / rate, open: open / rate, shut: shut / rate };
  const buffer = this.clips[name];
  if (!this.ctx || this.muted || !buffer) return call;
  const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), air = c.createBiquadFilter(), send = c.createGain();
  s.buffer = buffer;
  s.playbackRate.value = rate;
  g.gain.value = level * gain * (how === 'bellow' ? 0.85 : how === 'moo' ? 0.55 : 0.5) * (1 - far * 0.8);
  air.type = 'lowpass';
  air.frequency.value = 11000 * (1 - far) ** 2 + 900;
  send.gain.value = 0.28 + far * 0.9;
  let end = s.connect(air).connect(g);
  if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; end = end.connect(p); }
  end.connect(this.out);
  end.connect(send).connect(this.yard);
  s.start();
  return call;
};

Sound.prototype.tick = function () {
  if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
  const now = this.ctx.currentTime;
  if (now > this.nextBird) {
    const f = 2300 + Math.random() * 1700, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.tone({ at: i * 0.12, dur: 0.09, from: f, to: f * (0.75 + Math.random() * 0.6), gain: 0.014 });
    this.nextBird = now + 1.5 + Math.random() * 4;
  }
  this.radio.tick();
};
