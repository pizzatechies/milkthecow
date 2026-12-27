import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { Radio, STATIONS } from '../src/radio.js';
import { COWS } from '../src/herd.js';
import { RULES } from '../src/sim.js';

// Stands in for the browser's sound system: refuses what a browser would refuse, and counts notes.
function fakeSound() {
  const count = { started: 0 };
  const param = () => {
    const ok = (v, t = 0) => assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0, `bad value ${v} at ${t}`);
    return {
      value: 0, setValueAtTime: ok, linearRampToValueAtTime: ok, setTargetAtTime: ok, cancelScheduledValues() {},
      exponentialRampToValueAtTime(v, t) { ok(v, t); assert.ok(v > 0, 'an exponential ramp cannot reach zero'); },
    };
  };
  const node = () => new Proxy({ connect: (to) => to, disconnect() {}, start(t = 0) { assert.ok(t >= 0 && Number.isFinite(t)); count.started++; }, stop(t) { assert.ok(Number.isFinite(t)); } }, {
    get(o, k) { if (!(k in o)) o[k] = param(); return o[k]; },
  });
  const ctx = new Proxy({ currentTime: 0, sampleRate: 48000 }, { get: (o, k) => (k in o ? o[k] : String(k).startsWith('create') ? node : undefined) });
  return { ctx, count, out: node(), hiss: {}, clips: { moo7: {}, moo8: {} }, loopNoise: node, record: async () => ({ duration: 60 }) };
}

test('every station is on its own spot on the dial and has things to play', () => {
  const dial = STATIONS.map((s) => Number(s.at));
  assert.deepEqual(dial, [...dial].sort((a, b) => a - b));
  assert.equal(new Set(dial).size, STATIONS.length);
  assert.equal(new Set(STATIONS.map((s) => s.id)).size, STATIONS.length);
  const songs = STATIONS.flatMap((s) => s.songs);
  assert.equal(new Set(songs).size, songs.length);
  for (const s of STATIONS) assert.ok(s.name && s.does && s.songs.length >= 3 && s.level > 0);
});

test('every station plays every song, with every cow, without a bad note', () => {
  const beats = Object.values(COWS).map((c) => (RULES.drain + c.refill) / 2);
  STATIONS.forEach((station, i) => {
    if (station.records) return;       // tested below
    const sound = fakeSound(), radio = new Radio(sound), heard = new Set([0]);
    radio.tune(i);
    radio.turned = () => heard.add(radio.song);
    let quiet = 0, longest = 0;
    for (let t = 0; t < 200; t += 0.1) {
      sound.ctx.currentTime = t;
      radio.beat = beats[Math.floor(t / 25) % beats.length];
      const before = sound.count.started;
      radio.tick();
      quiet = sound.count.started === before ? quiet + 0.1 : 0;
      longest = Math.max(longest, quiet);
    }
    assert.equal(heard.size, station.songs.length, `${station.name} got through its songs`);
    assert.ok(longest < 4, `${station.name} went quiet for ${longest.toFixed(1)}s`);
  });
});

const human = STATIONS.findIndex((s) => s.records), { records } = STATIONS[human];

// Runs the radio for a while, a tenth of a second at a time, letting records arrive in between.
async function listen(radio, seconds) {
  const { ctx } = radio.sound;
  for (let i = 0; i < seconds * 10; i++) { ctx.currentTime += 0.1; radio.tick(); await null; await null; }
}

test('every cow has a record of her own, on the shelf and close to her pace', () => {
  assert.deepEqual(records.map((r) => r.cow).sort(), Object.keys(COWS).sort());
  assert.equal(records.length, STATIONS[human].songs.length);
  for (const r of records) {
    assert.ok(statSync(new URL(`../audio/songs/${r.cow}.mp3`, import.meta.url)).size > 100000, `${r.cow} has a record`);
    const nudge = 60 / ((RULES.drain + COWS[r.cow].refill) / 2) / r.bpm;
    assert.ok(Math.abs(nudge - 1) < 0.05, `${r.cow}'s record would have to play at ${nudge.toFixed(2)} speed`);
  }
});

test('Human FM plays through its records, and puts on the song of the cow being milked', async () => {
  const sound = fakeSound(), radio = new Radio(sound), heard = [];
  radio.turned = () => heard.push(radio.song);
  radio.tune(human);
  await listen(radio, 200);
  assert.deepEqual(heard, [0, 1, 2, 3], 'one after another, about a minute each');

  const doris = records.findIndex((r) => r.cow === 'doris');
  radio.cow = 'doris'; radio.beat = (RULES.drain + COWS.doris.refill) / 2;
  radio.tune(null); radio.tune(human);
  await listen(radio, 20);
  assert.equal(radio.song, doris);
  assert.ok(Math.abs(radio.pulse - radio.beat) < 1e-9, 'in time with her');

  radio.cow = null; radio.beat = 0.6;
  await listen(radio, 5);
  assert.equal(radio.song, doris, 'her song plays on while she walks off');
  radio.cow = 'pepper';
  await listen(radio, 5);
  assert.equal(radio.now.song, 'Watch Her Feet');
  radio.cow = 'doris';
  await listen(radio, 3);
  assert.ok(radio.deck.place > 20, 'and picks up where it left off');
});

test('Human FM moves on when a record cannot be found, and stops when the dial is turned', async () => {
  const sound = fakeSound(), radio = new Radio(sound);
  sound.record = async (name) => { if (name === records[0].cow) throw new Error('lost'); return { duration: 60 }; };
  radio.tune(human);
  await listen(radio, 10);
  assert.equal(radio.song, 1);
  assert.ok(radio.deck.source);
  radio.tune(0);
  assert.equal(radio.deck, null);
});

test('off is silent, and turning the dial changes the station and starts its first song', () => {
  const sound = fakeSound(), radio = new Radio(sound);
  for (let t = 0; t < 5; t += 0.1) { sound.ctx.currentTime = t; radio.tick(); }
  assert.equal(sound.count.started, 0);
  assert.equal(radio.now, null);
  radio.tune(3);
  assert.equal(radio.now.name, STATIONS[3].name);
  radio.song = 2;
  radio.tune(4);
  assert.equal(radio.now.song, STATIONS[4].songs[0]);
  radio.tune(null);
  assert.equal(radio.now, null);
});

test('the radio is turned down while a cow is milked, so the pail can be heard', () => {
  STATIONS.forEach((station, i) => {
    const radio = new Radio(fakeSound());
    radio.tune(i);
    const loud = radio.volume;
    radio.soft = true;
    radio.tick();
    assert.ok(radio.volume < loud * 0.7 && radio.volume > loud * 0.4, station.name);
  });
});
