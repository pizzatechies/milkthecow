import test from 'node:test';
import assert from 'node:assert/strict';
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
  return { ctx, count, out: node(), hiss: {}, clips: { moo7: {}, moo8: {} }, loopNoise: node };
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
