// The barn radio. Every station keeps time with the cow being milked, whatever else is wrong with it.
//
// A station's play(k, n, t, s, song) is called once per step: n counts steps, t is when to sound,
// s is how long a step lasts. k holds the instruments. level evens out the loudness between stations.
// One station plays records instead.

const hz = (note) => 440 * 2 ** ((note - 69) / 12);       // from a MIDI note number
const pick = (list, n) => list[((n % list.length) + list.length) % list.length];
const luck = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const STATIONS = [
  {
    id: 'moo', level: 0.52, at: '87.5', name: 'Radio Moo', does: 'Evensong, live from the cowshed',
    songs: ['Nearer, My Cud, to Thee', 'Abide with Hay', 'Grass Everlasting'], steps: 1, host: 105,
    // A hymn in four parts, sung by the congregation.
    play(k, n, t, s, song) {
      const key = [0, 2, -3][song], bar = n % 16;
      if (bar % 2) { if (bar === 7 || bar === 15) k.bell(t, hz(79 + key), 0.05); return; }
      const chord = pick([[48, 55, 64, 72], [47, 55, 62, 74], [45, 52, 60, 76], [43, 52, 59, 74], [41, 53, 57, 72], [48, 55, 64, 72], [41, 50, 57, 69], [43, 55, 59, 71]], bar / 2);
      chord.forEach((note, i) => k.moo(t + i * 0.03 + luck(n + i) * 0.03, hz(note + key), s * 1.95, [0.34, 0.26, 0.2, 0.24][i], [0, -0.45, 0.45, 0.1][i]));
      k.tone(t, hz(chord[0] + key), s * 2.1, { type: 'triangle', gain: 0.07, attack: 0.2 });
    },
  },
  {
    id: 'human', level: 0.88, at: '89.2', name: 'Human FM', does: 'Dance music about cows, sung and played by AI', host: 118,
    songs: ['Calm as a Pond', 'Little Cow, Big Cream', 'Watch Her Feet', 'Doris Will Not Be Hurried', 'Morag, Lift Up Your Hair', 'Four Time Champion'],
    // The only station with records (audio/songs, made by tools/songs). Each cow has her own, near the pace she likes.
    records: [{ cow: 'daisy', bpm: 112.5 }, { cow: 'buttercup', bpm: 140.5 }, { cow: 'pepper', bpm: 117.8 }, { cow: 'doris', bpm: 86.6 }, { cow: 'morag', bpm: 100.5 }, { cow: 'duchess', bpm: 125 }],
  },
  {
    id: 'fridge', level: 1.7, at: '90.9', name: 'Fridge FM', does: 'All hum, no talk',
    songs: ['Compressor in B Flat', 'Something at the Back', 'Door Ajar'], steps: 4, host: 0,
    // Mains hum, a shuddering motor, and two rows of milk bottles slipping slowly out of step.
    play(k, n, t, s, song) {
      const root = 34 + [0, -2, 3][song];
      if (n % 32 === 0) [0, 7, 12, 19, 22].forEach((up, i) => k.tone(t, hz(root + up) * (1 + (i - 2) * 0.0015), s * 34, { type: i < 2 ? 'sawtooth' : 'triangle', gain: 0.075 / (1 + i * 0.35), attack: s * 6, low: 420 + i * 130 }));
      const row = [0, 7, 10, 12, 5, 10, 14, 7, 0, 12, 10, 5], slip = Math.floor(n / 48);
      k.bottle(t, hz(root + 36 + pick(row, n)), 0.06, -0.5);
      if (luck(slip) < 0.9) k.bottle(t + s * 0.5 * ((slip % 4) / 4), hz(root + 48 + pick(row, n + slip)), 0.04, 0.5);
      if (n % 64 > 55) k.noise(t, 0.09, { freq: 90 + (n % 64) * 3, q: 3, gain: 0.3 });
      if (n % 64 === 63) k.kick(t, 0.5);
    },
  },
  {
    id: 'quack', level: 0.95, at: '93.3', name: 'Quack House', does: 'Non-stop duck techno',
    songs: ['Bread (Extended Mix)', 'Waddle Harder', 'Pond Life'], steps: 4, host: 260,
    play(k, n, t, s, song) {
      const step = n % 16, bar = Math.floor(n / 16), root = 33 + [0, 3, -2][song] + [0, 0, 3, -2][bar % 4];
      if (step % 4 === 0) k.kick(t, 0.5);
      if (step % 4 === 2) k.hat(t, 0.09);
      if (step === 4 || step === 12) k.clap(t, 0.16);
      const open = 260 + 1500 * (0.5 + 0.5 * Math.sin(n * 0.055));
      if (step % 4) k.tone(t, hz(root + pick([0, 0, 12, 0, 7, 12, 0, 10], step + song)), s * 0.9, { type: 'sawtooth', gain: 0.15, low: open, q: 9 });
      if (pick([[1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0], [0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1], [1, 1, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0]][song], step)) k.quack(t, pick([1, 1, 1.19, 0.89, 1, 1.33], n), 0.42, step % 3 ? 0.5 : -0.5);
      if (bar % 4 === 3 && step > 11) k.quack(t + s / 2, 1 + (step - 11) * 0.14, 0.42, 0);
      if (luck(n * 3) > 0.87) k.tone(t, 320 + luck(n) * 500, 0.09, { to: 900 + luck(n + 1) * 700, gain: 0.06 });
    },
  },
  {
    id: 'numbers', level: 1.42, at: '96.6', name: 'The Numbers', does: 'For listeners who know',
    songs: ['Seven Seven Cow Four', 'Message for Gerald', 'Message for Gerald (Urgent)'], steps: 2, host: 0,
    // A music box, a voice reading digits to somebody, and a bossa nova that knows too much.
    play(k, n, t, s, song) {
      const step = n % 8, bar = Math.floor(n / 8), root = 45 + [0, 1, 6][bar % 3] + [0, -2, 1][song];
      if (step === 0 || step === 3 || step === 4 || step === 7) k.tone(t, hz(root - (step === 4 || step === 7 ? 5 : 0)), s * 1.1, { type: 'triangle', gain: 0.24 });
      if ([1, 2, 4, 6, 7].includes(step)) [0, 3, 6, 10].forEach((up) => k.pluck(t, hz(root + 12 + up), 0.16, 0.05));
      k.hat(t, step % 2 ? 0.02 : 0.045);
      if (bar % 2) k.box(t, hz(root + 36 + pick([0, 3, 6, 11, 10, 6, 3, 1], n * (song + 1))) * (1 + 0.006 * Math.sin(n)), 0.085);
      else if (step % 2 === 0) k.digit(t, Math.floor(luck(Math.floor(bar / 2) * 7 + (step >> 1) * (song === 2 ? 1 : 0) + song) * 10), song === 2 ? 128 : 112, 0.4);
    },
  },
  {
    id: 'veg', level: 1.5, at: '99.9', name: 'Vegetable Orchestra', does: 'Grown, washed and played',
    songs: ['Polka for Leek and Bucket', 'Beetroot Suite, Third Helping', 'Swede Dreams'], steps: 2, host: 180,
    // Sevens. Marrow bass, celery snaps, squeaky leek, carrot flute.
    play(k, n, t, s, song) {
      const step = n % 7, bar = Math.floor(n / 7), root = 43 + pick([0, 0, 5, 7, 0, 10, 5, 0], bar) + [0, 2, -4][song];
      if (step === 0 || step === 3 || step === 5) k.tone(t, hz(root - 12 + (step === 3 ? 7 : 0)) * 1.12, 0.26, { to: hz(root - 12 + (step === 3 ? 7 : 0)), gain: 0.4 });
      else k.noise(t, 0.035, { freq: 3400 + luck(n) * 1500, q: 1.2, gain: 0.3, attack: 0.001 });
      const tune = pick([[12, 16, 19, 24, 19, 16, 14], [12, 12, 19, 17, 16, 14, 11], [24, 23, 24, 19, 16, 19, 12], [14, 17, 21, 19, 17, 14, 12]], bar + song);
      if (bar % 8 < 6) k.tone(t, hz(root + 12 + tune[step]), s * 0.85, { gain: 0.12, attack: 0.03, vib: [5.5, 9], breath: 0.03 });
      if ((bar % 4 === 1 && step > 3) || bar % 8 > 5) k.squeak(t, 500 + luck(n * 5) * 900, s * 0.8, 0.1);
    },
  },
  {
    id: 'back', level: 0.62, at: '102.2', name: 'oidaR', does: '.drawrof sdnuos gnihtoN',
    songs: ['yaH eht ni yawA', 'nooM eht revO', 'ecneF eht rednU'], steps: 2, host: -150,
    // A lullaby with every note played back to front.
    play(k, n, t, s, song) {
      const bar = Math.floor(n / 6), step = n % 6, root = 53 + pick([0, 5, -3, 7, 2, -5, 0, 7], bar) + [0, -2, 4][song];
      if (step === 0) [0, 4, 7, 14].forEach((up, i) => k.swell(t, hz(root + up), s * (5.7 - i * 0.5), 0.085));
      k.swell(t, hz(root + 12 + pick([[14, 12, 7, 4, 7, 11], [0, 7, 12, 16, 14, 7], [19, 16, 14, 11, 7, 4]][(bar + song) % 3], step)), s * 1.4, 0.12);
      if (step === 5) k.noise(t, s, { freq: 5200, q: 0.6, gain: 0.14, attack: s * 0.96 });
      if (step === 2) k.tone(t, 46, s, { to: 105, gain: 0.35, attack: s * 0.95 });
    },
  },
  {
    id: 'goat', level: 0.95, at: '104.4', name: 'Goatwave', does: 'Disco from higher ground',
    songs: ['Boogie on the Shed Roof', 'Ate Your Jacket', 'Headbutt Me Tonight'], steps: 4, host: 320,
    play(k, n, t, s, song) {
      const step = n % 16, bar = Math.floor(n / 16), root = 40 + pick([[0, 0, -4, -2], [0, 5, 3, -2], [0, -2, -4, 7]][song], bar);
      if (step % 4 === 0) k.kick(t, 0.42);
      if (step % 8 === 4) { k.clap(t, 0.24); k.noise(t, 0.14, { freq: 1900, q: 0.7, gain: 0.2 }); }
      k.hat(t, step % 4 === 2 ? 0.1 : 0.035, step % 4 === 2 ? 0.13 : 0.03);
      if (step % 2 === 0) k.tone(t, hz(root - 12 + (step % 4 ? 12 : 0)), s * 1.5, { type: 'sawtooth', gain: 0.2, low: 700, q: 3 });
      if ([3, 6, 11, 14].includes(step)) [12, 15, 19, 22].forEach((up) => k.pluck(t, hz(root + up), 0.13, 0.045));
      if (step === 0) [24, 27, 31].forEach((up) => k.tone(t, hz(root + up), s * 15, { type: 'sawtooth', gain: 0.016, attack: s * 3, vib: [5, 6], low: 2600 }));
      const line = [[0, , , 3, , , 7, , 5, , , 3, , , , ,], [7, , 7, , 10, , , , 7, , 5, , 3, , , ,], [0, , 0, , 0, , 3, , , , 5, , 7, , 7, ,]][song][step];
      if (bar % 4 !== 3 && line !== undefined) k.bleat(t, hz(root + 12 + line), s * 2.6, 0.8, step % 3 ? 0.3 : -0.3);
      if (bar % 4 === 3 && step === 8) k.bleat(t, hz(root + 19), s * 7, 0.95, 0);
    },
  },
  {
    id: 'mars', level: 1.45, at: '107.9', name: 'Mars Rural', does: 'Farming news and dances, 14 minutes old',
    songs: ['Low-Gravity Hoedown', 'Both Moons in My Barn', 'Dust Reel'], steps: 2, host: 90,
    // Fives, in a scale of thirteen equal steps, because that is how many fingers they have.
    play(k, n, t, s, song) {
      const mars = (d) => 110 * 2 ** ((d + [0, 3, -2][song]) / 13);
      const step = n % 10, bar = Math.floor(n / 10), root = pick([0, 0, 5, 0, 8, 5, 0, 3], bar);
      if (step % 5 === 0) k.tone(t, mars(root) * 2, 0.55, { to: mars(root) * 0.42, gain: 0.34 });
      if (step === 3 || step === 8) k.ring(t, 180, 0.1, 0.3, 437);
      const roll = pick([[13, 18, 21, 26, 21, 18, 23, 18, 21, 16], [26, 21, 18, 13, 18, 21, 26, 29, 26, 21], [13, 26, 16, 29, 18, 31, 21, 26, 18, 13]], bar + song);
      k.ring(t, mars(root + roll[step]), 0.26, 0.15, 61 + 7 * song);
      if (step % 2) k.ring(t + s / 2, mars(root + roll[(step + 3) % 10]) * 2, 0.14, 0.07, 61);
      if (bar % 4 > 1 && step % 5 === 0) k.tone(t, mars(root + 39 + pick([0, 5, 8, 3], bar + step)), s * 5, { to: mars(root + 39 + pick([5, 8, 3, 13], bar + step)), gain: 0.085, attack: 0.12, vib: [6.5, 26] });
    },
  },
];

// Mouth shapes for the presenters, as the two or three notes a throat rings at.
const VOWELS = { a: [760, 1250, 2600], e: [480, 1900, 2550], i: [310, 2250, 3000], o: [480, 860, 2500], u: [330, 780, 2300] };
const DIGITS = ['io', 'ua', 'u', 'i', 'o', 'ai', 'i', 'ee', 'ei', 'ai'].map((d) => [...d].map((c) => (VOWELS[c] ? c : 'o')));

export class Radio {
  // sound: the Sound that owns the audio context, the noise and the cows.
  constructor(sound) {
    this.sound = sound;
    this.station = null;
    this.beat = 0.6;
    this.clear = false;     // a long aerial takes the static away
    this.song = 0;
    this.cow = null;        // who is being milked
    this.soft = false;      // turned down, so that the milk can be heard going into the pail
    this.left = {};         // how far each record had got when it was taken off
  }

  // Which station, or null for off. Returns straight away; the sound follows when it can.
  tune(index) {
    if (index === this.station) return;
    this.station = index;
    this.song = 0;
    this.asked = undefined;
    if (this.sound.ctx) this.plug(true);
  }

  get now() {
    const st = STATIONS[this.station];
    return st ? { ...st, song: st.songs[this.song] } : null;
  }

  // Seconds between beats of whatever is playing.
  get pulse() {
    const record = this.deck && STATIONS[this.station]?.records?.[this.song];
    return record ? 60 / (record.bpm * this.deck.rate) : this.beat;
  }

  get volume() { return 0.42 * STATIONS[this.station].level * (this.soft ? 0.6 : 1); }

  // Build the set: a small speaker in a wooden box, and whatever the weather is doing to the signal.
  plug(turned = false) {
    const c = this.sound.ctx, t = c.currentTime;
    this.lift();
    if (this.bus) {
      const old = this.bus;
      old.gain.cancelScheduledValues(t);
      old.gain.setTargetAtTime(0, t, 0.02);
      setTimeout(() => old.disconnect(), 400);
      this.bus = null;
    }
    if (!this.speaker) {
      const low = c.createBiquadFilter(), high = c.createBiquadFilter(), box = c.createBiquadFilter(), warm = c.createWaveShaper(), g = c.createGain();
      low.type = 'highpass'; high.type = 'lowpass'; box.type = 'peaking';
      box.frequency.value = 900; box.gain.value = 4; box.Q.value = 0.8;
      warm.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 1.6) / Math.tanh(1.6));
      g.gain.value = 0.42;
      low.connect(warm).connect(box).connect(high).connect(g).connect(this.sound.out);
      this.speaker = low;
      this.level = g;
      this.ends = [low, high, box];
      this.hiss = this.sound.loopNoise('bandpass', 2600, 0.5);
    }
    const on = this.station !== null && !!STATIONS[this.station];
    // Records come through a far bigger speaker than would fit in the box. Dance music is nothing without its bass.
    const [low, high, box] = on && STATIONS[this.station].records ? [38, this.clear ? 16000 : 11000, 0] : [this.clear ? 70 : 190, this.clear ? 9000 : 4600, 4];
    this.ends[0].frequency.value = low;
    this.ends[1].frequency.value = high;
    this.ends[2].gain.value = box;
    this.hiss.gain.setTargetAtTime(on && !this.clear ? 0.006 : 0, t, 0.05);
    if (turned) this.between();
    if (!on) return;
    this.wasSoft = this.soft;
    this.level.gain.setTargetAtTime(this.volume, t + 0.4, 0.05);
    this.bus = c.createGain();
    this.bus.gain.setValueAtTime(0, t);
    this.bus.gain.linearRampToValueAtTime(1, t + (turned ? 0.75 : 0.3));
    this.bus.connect(this.speaker);
    this.step = 0;
    this.next = t + (turned ? 0.5 : 0.15);
  }

  // The noises between stations.
  between() {
    const k = this.kit(this.speaker, this.sound.ctx.currentTime);
    k.noise(0, 0.6, { type: 'bandpass', freq: 900, to: 4200, q: 0.7, gain: 0.35 });
    k.tone(0.02, 2400, 0.3, { to: 260, gain: 0.1 });
    k.tone(0.26, 340, 0.3, { to: 1900, gain: 0.07 });
  }

  // Called often. Books notes a little ahead, so a slow picture never makes the music stumble.
  tick() {
    const c = this.sound.ctx;
    if (!this.bus) { if (this.station !== null && this.sound.ctx) this.plug(); return; }
    if (this.soft !== this.wasSoft) {
      this.wasSoft = this.soft;
      this.level.gain.setTargetAtTime(this.volume, c.currentTime, 0.4);
    }
    const st = STATIONS[this.station], s = this.beat / st.steps;
    if (st.records) { this.spin(st); return; }
    if (this.next < c.currentTime - 0.4) this.next = c.currentTime + 0.05;
    const k = this.kit(this.bus);
    while (this.next < c.currentTime + 0.3) {
      const length = Math.round(56 / this.beat) * st.steps;     // a song lasts about a minute
      const n = this.step % length;
      if (n === 0 && this.step) {
        this.song = (this.song + 1) % st.songs.length;
        this.turned?.();
      }
      // The presenter, who is very pleased with that one.
      if (n === 0 && st.host) k.babble(this.next + 0.1, 2.2, Math.abs(st.host), st.host < 0);
      const lead = st.host ? Math.ceil(2.4 / s) : 0;
      if (n >= lead) st.play(k, n - lead, this.next, s, this.song);
      this.step++;
      this.next += s;
    }
  }

  // Looks after the record player. When a cow walks up her own song goes on, nudged to her exact pace.
  spin(st) {
    const now = this.sound.ctx.currentTime, all = st.records;
    if (this.cow !== this.asked) {
      this.asked = this.cow;
      const hers = all.findIndex((r) => r.cow === this.cow);
      if (hers >= 0 && !(this.deck && this.song === hers)) { this.put(st, hers); return; }
    }
    const d = this.deck;
    if (!d) { this.put(st, this.song); return; }
    if (d.source && now >= d.at) {
      d.place += (now - d.at) * d.rate;
      d.at = now;
      const record = all[this.song], rate = record.cow === this.cow ? 60 / this.beat / record.bpm : 1;
      if (rate !== d.rate) { d.source.playbackRate.setTargetAtTime(rate, now, 0.2); d.rate = rate; }
    }
    if (d.source ? d.place >= d.length : now > d.giveUp) this.put(st, (this.song + 1) % all.length);
  }

  // Puts a record on. The presenter talks while it is found.
  put(st, song) {
    const c = this.sound.ctx, bus = this.bus, t = c.currentTime;
    this.lift();
    this.song = song;
    this.turned?.();
    this.kit(bus).babble(t + 0.15, 1.3, st.host);
    const deck = this.deck = { song, rate: 1, giveUp: t + 12 };
    this.sound.record(st.records[song].cow).then((buffer) => {
      if (this.deck !== deck) return;
      const s = c.createBufferSource(), g = c.createGain(), from = this.left[song] ?? 0;
      s.buffer = buffer;
      deck.at = Math.max(c.currentTime + 0.05, t + 1.2);
      deck.place = from < buffer.duration - 15 ? from : 0;      // no use hearing only the last few seconds
      deck.length = buffer.duration;
      g.gain.setValueAtTime(0.0001, deck.at);
      g.gain.linearRampToValueAtTime(1, deck.at + 0.4);
      s.connect(g).connect(bus);
      s.start(deck.at, deck.place);
      deck.source = s;
      deck.gain = g;
    }).catch(() => { deck.giveUp = c.currentTime + 2; });
  }

  // Takes the record off, and remembers the place.
  lift() {
    const d = this.deck;
    this.deck = null;
    if (!d?.source) return;
    const t = this.sound.ctx.currentTime;
    this.left[d.song] = d.place < d.length ? Math.max(0, d.place - 1) : 0;
    d.gain.gain.cancelScheduledValues(t);
    d.gain.gain.setTargetAtTime(0, t, 0.08);
    d.source.stop(t + 0.5);
  }

  // The instruments. Times are absolute unless `from` is given.
  kit(out, from = 0) {
    const { sound } = this, c = sound.ctx;
    const place = (pan) => {
      if (!pan || !c.createStereoPanner) return out;
      const p = c.createStereoPanner();
      p.pan.value = pan;
      p.connect(out);
      return p;
    };
    const env = (t, d, gain, attack, to = out) => {
      const g = c.createGain(), a = Math.min(attack, d * 0.98);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + a);
      g.gain.exponentialRampToValueAtTime(0.0003, t + Math.max(d, a + 0.01));
      g.connect(to);
      return g;
    };
    const osc = (type, f, t, d) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.start(t); o.stop(t + d + 0.05);
      return o;
    };
    const wobble = (param, rate, depth, t, d) => {
      const o = osc('sine', rate, t, d), g = c.createGain();
      g.gain.value = depth;
      o.connect(g).connect(param);
    };
    const k = {
      tone(t, f, d, { type = 'sine', gain = 0.1, attack = 0.008, to, low, q = 1, vib, breath } = {}) {
        t += from;
        const o = osc(type, f, t, d), g = env(t, d, gain, attack);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
        if (vib) wobble(o.detune, vib[0], vib[1], t, d);
        if (low) {
          const l = c.createBiquadFilter();
          l.type = 'lowpass'; l.Q.value = q;
          l.frequency.setValueAtTime(low, t);
          l.frequency.exponentialRampToValueAtTime(Math.max(60, low * 0.45), t + d);
          o.connect(l).connect(g);
        } else o.connect(g);
        if (breath) k.noise(t - from, d, { freq: f * 2, q: 2, gain: breath, attack: 0.03 });
      },
      noise(t, d, { type = 'bandpass', freq = 1000, to = freq, q = 1, gain = 0.1, attack = 0.004 } = {}) {
        t += from;
        const s = c.createBufferSource(), l = c.createBiquadFilter();
        s.buffer = sound.hiss; s.loop = true;
        l.type = type; l.Q.value = q;
        l.frequency.setValueAtTime(freq, t);
        if (to !== freq) l.frequency.exponentialRampToValueAtTime(to, t + d);
        s.connect(l).connect(env(t, d, gain, attack));
        s.start(t, Math.random()); s.stop(t + d + 0.05);
      },
      kick(t, gain) { k.tone(t, 150, 0.24, { to: 44, gain, attack: 0.002 }); k.noise(t, 0.02, { freq: 2500, gain: gain * 0.2, attack: 0.001 }); },
      hat(t, gain, d = 0.035) { k.noise(t, d, { type: 'highpass', freq: 7200, gain, attack: 0.001 }); },
      clap(t, gain) { for (const late of [0, 0.011, 0.023]) k.noise(t + late, late > 0.02 ? 0.13 : 0.02, { freq: 1500, q: 1.1, gain, attack: 0.001 }); },
      pluck(t, f, d, gain) { k.tone(t, f, d * 1.6, { type: 'sawtooth', gain, attack: 0.002, low: f * 5 + 500 }); },
      bell(t, f, gain) { [1, 2.76, 5.4, 8.9].forEach((m, i) => k.tone(t, f * m, 2.2 / (i + 1), { gain: gain / (i * 1.4 + 1), attack: 0.002 })); },
      bottle(t, f, gain, pan) { const to = place(pan); [1, 2.93, 5.1].forEach((m, i) => { const d = 0.5 / (i + 1); osc('sine', f * m, t, d).connect(env(t, d, gain / (i * 2 + 1), 0.001, to)); }); },
      box(t, f, gain) { [1, 3, 6.2].forEach((m, i) => k.tone(t, f * m, 0.9 / (i + 1), { gain: gain / (i * 2.5 + 1), attack: 0.001 })); },
      swell(t, f, d, gain) { k.tone(t, f, d, { gain, attack: d * 0.96 }); k.tone(t, f * 3.01, d, { gain: gain * 0.16, attack: d * 0.97 }); },
      ring(t, f, d, gain, by) {
        const o = osc('sawtooth', f, t, d), m = osc('sine', by, t, d), x = c.createGain();
        x.gain.value = 0.35;
        m.connect(x.gain);
        o.connect(x).connect(env(t, d, gain, 0.002));
      },
      squeak(t, f, d, gain) { const o = osc('square', f, t, d), l = c.createBiquadFilter(); l.type = 'bandpass'; l.frequency.value = f * 2.2; l.Q.value = 6; o.frequency.linearRampToValueAtTime(f * (1.25 + Math.random() * 0.5), t + d * 0.6); o.frequency.linearRampToValueAtTime(f * 0.9, t + d); wobble(o.frequency, 27, f * 0.05, t, d); o.connect(l).connect(env(t, d, gain, 0.02)); },
      quack(t, pitch, gain, pan) {
        const d = 0.17, o = osc('sawtooth', 235 * pitch, t, d), l = c.createBiquadFilter(), l2 = c.createBiquadFilter(), g = env(t, d, gain * 2.4, 0.012, place(pan));
        o.frequency.exponentialRampToValueAtTime(165 * pitch, t + d);
        wobble(o.frequency, 55, 26, t, d);
        l.type = l2.type = 'bandpass'; l.Q.value = 5; l2.Q.value = 7;
        l.frequency.setValueAtTime(850, t); l.frequency.linearRampToValueAtTime(1500, t + 0.05); l.frequency.linearRampToValueAtTime(1000, t + d);
        l2.frequency.value = 2650;
        o.connect(l).connect(g); o.connect(l2).connect(g);
      },
      // The congregation are real cows, sung at pitch: the steady part of a moo, lengthened by a second cow joining in.
      moo(t, f, d, gain, pan = 0) {
        const cow = sound.clips.moo7;
        if (!cow) return;
        const rate = f / 168, start = 0.34, hold = 0.62 / rate;
        for (let at = 0; at < d - 0.05; at += hold * 0.72) {
          const s = c.createBufferSource(), long = Math.min(hold, d - at), g = c.createGain();
          s.buffer = cow;
          s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.008);
          g.gain.setValueAtTime(0.0001, t + at);
          g.gain.linearRampToValueAtTime(gain, t + at + long * 0.26);
          g.gain.setValueAtTime(gain, t + at + long * 0.72);
          g.gain.linearRampToValueAtTime(0.0001, t + at + long);
          s.connect(g).connect(place(pan));
          s.start(t + at, start, 0.64);
        }
      },
      // A goat is a small cow in a hurry.
      bleat(t, f, d, gain, pan) {
        const cow = sound.clips.moo8;
        if (!cow) return;
        const s = c.createBufferSource(), g = env(t, d, gain, 0.03, place(pan)), shiver = c.createGain(), l = c.createBiquadFilter();
        s.buffer = cow; s.loop = true; s.loopStart = 0.7; s.loopEnd = 1.2;
        s.playbackRate.value = (f * 2) / 188;
        shiver.gain.value = 0.6;
        wobble(shiver.gain, 8.5, 0.5, t, d);
        wobble(s.detune, 8.5, 60, t, d);
        l.type = 'peaking'; l.frequency.value = 1700; l.gain.value = 14; l.Q.value = 1;
        s.connect(l).connect(shiver).connect(g);
        s.start(t, 0.7); s.stop(t + d + 0.05);
      },
      say(t, d, pitch, vowels, gain, up = 1) {
        const o = osc('sawtooth', pitch, t, d), g = env(t, d, gain, d * 0.18);
        o.frequency.linearRampToValueAtTime(pitch * up, t + d);
        VOWELS.a.forEach((_, i) => {
          const l = c.createBiquadFilter();
          l.type = 'bandpass'; l.Q.value = 6 + i * 3;
          l.frequency.setValueAtTime(VOWELS[vowels[0]][i], t);
          l.frequency.linearRampToValueAtTime(VOWELS[vowels[vowels.length - 1]][i], t + d * 0.8);
          const v = c.createGain();
          v.gain.value = [1, 0.6, 0.3][i];
          o.connect(l).connect(v).connect(g);
        });
      },
      digit(t, n, pitch, gain) { k.noise(t, 0.05, { freq: 3600, q: 0.8, gain: gain * 0.3 }); k.say(t + 0.04, 0.34, pitch, DIGITS[n], gain * 1.6, 0.92); },
      babble(t, d, pitch, backwards) {
        const names = Object.keys(VOWELS);
        for (let at = 0; at < d;) {
          const long = 0.09 + Math.random() * 0.13, up = 1 + (Math.random() - 0.45) * 0.4;
          if (Math.random() < 0.5) k.noise(t + at, 0.035, { freq: 1200 + Math.random() * 3500, q: 1, gain: 0.12 });
          k.say(t + at + 0.02, long, pitch * (1 + (Math.random() - 0.5) * 0.3) * (at > d - 0.4 ? 0.8 : 1), [names[Math.floor(Math.random() * 5)], names[Math.floor(Math.random() * 5)]], 0.5, backwards ? 1 / up : up);
          at += long + (Math.random() < 0.2 ? 0.14 : 0.025);
        }
      },
    };
    return k;
  }
}
