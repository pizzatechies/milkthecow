// All the sound, made on the spot. Milk rings on an empty pail and hushes as it fills,
// the way it does in a real barn.
const wrap = (f) => function (...a) { if (this.ctx && !this.muted) f.apply(this, a); };

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.song = null; }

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
  squirt(fill, hand, away) {
    this.noise({ dur: 0.3, from: 3200, to: 1900, q: 0.8, gain: 0.09, attack: 0.02 });
    if (away) return;
    const bare = Math.max(0, 1 - fill * 3.2), deep = Math.min(1, fill * 2.4);
    const base = hand ? 1320 : 1170;
    if (bare > 0) [1, 2.31, 3.87, 5.2].forEach((m, i) => this.tone({ at: 0.06, dur: 0.24 - i * 0.03, from: base * m, gain: 0.05 * bare / (i + 1) }));
    this.noise({ at: 0.05, dur: 0.32, type: 'lowpass', from: 1500 - fill * 500, to: 520, q: 1.4, gain: 0.17 * deep, attack: 0.05 });
  },
  ready(hand) { this.tone({ dur: 0.09, type: 'triangle', from: hand ? 784 : 659, gain: 0.045 }); },
  rushed() { this.noise({ dur: 0.14, from: 700, to: 380, q: 2.4, gain: 0.16 }); },
  moo(voice = 1, length = 1.15, gain = 0.3) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain(), low = c.createBiquadFilter(), nose = c.createBiquadFilter(), mix = c.createGain();
    const shake = c.createOscillator(), depth = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(118 * voice, t);
    o.frequency.linearRampToValueAtTime(168 * voice, t + length * 0.3);
    o.frequency.linearRampToValueAtTime(150 * voice, t + length * 0.7);
    o.frequency.linearRampToValueAtTime(98 * voice, t + length);
    shake.frequency.value = 6.2; depth.gain.value = 3.2;
    shake.connect(depth).connect(o.frequency);
    low.type = 'lowpass'; low.Q.value = 5;
    low.frequency.setValueAtTime(240, t);
    low.frequency.linearRampToValueAtTime(760 * voice, t + length * 0.38);
    low.frequency.linearRampToValueAtTime(420, t + length);
    nose.type = 'peaking'; nose.frequency.value = 980 * voice; nose.gain.value = 9; nose.Q.value = 3;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.12);
    g.gain.setValueAtTime(gain, t + length * 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(low).connect(nose).connect(mix).connect(g).connect(this.out);
    o.start(t); shake.start(t); o.stop(t + length + 0.05); shake.stop(t + length + 0.05);
  },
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

// The barn radio: an easy two-step whose tempo is the cow's own rhythm.
const CHORDS = [[196, 247, 294], [196, 247, 294], [262, 330, 392], [196, 247, 294], [294, 370, 440], [262, 330, 392], [196, 247, 294], [294, 370, 440]];
const TUNE = [587, 0, 494, 587, 659, 587, 494, 0, 659, 0, 784, 659, 587, 0, 494, 440, 440, 494, 587, 0, 659, 587, 494, 440, 392, 0, 494, 587, 494, 440, 392, 0];

Sound.prototype.radio = function (beat) {
  if (!this.ctx) return;
  if (!beat) { this.song = null; return; }
  if (this.song) { this.song.beat = beat; return; }
  const tinny = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
  tinny.type = 'bandpass'; tinny.frequency.value = 1150; tinny.Q.value = 0.55;
  g.gain.value = 0.55;
  tinny.connect(g).connect(this.out);
  this.song = { beat, step: 0, next: this.ctx.currentTime + 0.1, out: tinny };
};

Sound.prototype.tick = function () {
  if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
  const now = this.ctx.currentTime;
  if (now > this.nextBird) {
    const f = 2300 + Math.random() * 1700, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.tone({ at: i * 0.12, dur: 0.09, from: f, to: f * (0.75 + Math.random() * 0.6), gain: 0.014 });
    this.nextBird = now + 1.5 + Math.random() * 4;
  }
  const s = this.song;
  if (!s) return;
  if (s.next < now - 0.5) s.next = now;
  while (s.next < now + 0.12) {
    const at = Math.max(0, s.next - now), chord = CHORDS[Math.floor(s.step / 4) % CHORDS.length], q = s.step % 4;
    if (q % 2 === 0) this.tone({ at, dur: 0.3, type: 'triangle', from: chord[q ? 2 : 0] / 2 * (q ? 1 : 1), gain: 0.3, out: s.out });
    else chord.forEach((f, i) => this.tone({ at: at + i * 0.008, dur: 0.16, type: 'triangle', from: f * 2, gain: 0.07, out: s.out }));
    const note = TUNE[s.step % TUNE.length];
    if (note && Math.floor(s.step / 32) % 3 !== 2) this.tone({ at, dur: s.beat * 0.95, type: 'square', from: note, gain: 0.05, attack: 0.012, out: s.out });
    s.step++;
    s.next += s.beat;
  }
};
