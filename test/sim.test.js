import test from 'node:test';
import assert from 'node:assert/strict';
import { Morning, RULES, tally, ribbon } from '../src/sim.js';
import { COWS, DAYS, UPGRADES, dayPlan } from '../src/herd.js';

const STEP = 1 / 60;

function run(m, seconds) {
  const events = [];
  for (let t = 0; t < seconds; t += STEP) {
    m.tick(STEP);
    events.push(...m.takeEvents());
  }
  return events;
}

function calm(overrides = {}) {
  const m = new Morning({
    cows: ['daisy', 'buttercup'], seconds: 120, quota: 7,
    kicks: false, cat: false, flies: false, seed: 3, ...overrides,
  });
  run(m, RULES.arrive + 0.05);
  assert.equal(m.phase, 'milking');
  return m;
}

const types = (events) => events.map((e) => e.type);

test('a cow walks in before she can be milked', () => {
  const m = new Morning({ cows: ['daisy'], seconds: 60, quota: 1, seed: 1 });
  assert.equal(m.phase, 'arriving');
  m.press(0);
  run(m, 0.3);
  assert.equal(m.pail, 0);
  run(m, RULES.arrive);
  assert.equal(m.phase, 'milking');
});

test('squeezing moves milk from the udder to the pail and empties the teat', () => {
  const m = calm();
  const before = m.udder;
  m.press(0);
  run(m, RULES.drain + 0.05);
  assert.ok(m.pail > 0.05);
  assert.ok(Math.abs(before - m.udder - m.pail) < 1e-9);
  assert.equal(m.teats[0].fill, 0);
  const got = m.pail;
  run(m, 0.2);
  assert.equal(m.pail, got, 'an empty teat gives nothing');
});

test('a released teat refills at the pace of that cow', () => {
  const m = calm();
  m.press(0);
  run(m, RULES.drain + 0.03);
  m.release(0);
  run(m, COWS.daisy.refill * 0.5);
  assert.ok(m.teats[0].fill > 0.4 && m.teats[0].fill < 0.6);
  run(m, COWS.daisy.refill * 0.6);
  assert.equal(m.teats[0].fill, 1);
});

test('alternating full pulls builds a streak and contentment', () => {
  const m = calm();
  const mood = m.mood;
  for (let i = 0; i < 8; i++) {
    m.press(i % 2);
    run(m, RULES.drain + 0.02);
    m.release(i % 2);
    run(m, 0.35);
  }
  assert.ok(m.streak >= 7);
  assert.ok(m.mood > mood);
});

test('rushing a half-empty teat breaks the streak and annoys her', () => {
  const m = calm();
  m.press(0); run(m, 0.36); m.release(0); run(m, 0.4);
  m.press(1); run(m, 0.36); m.release(1);
  assert.equal(m.streak, 2);
  const mood = m.mood;
  run(m, 0.05);
  m.press(1);
  assert.equal(m.streak, 0);
  assert.ok(m.mood < mood);
  assert.ok(types(m.takeEvents()).includes('rushed'));
});

test('a beginner who mashes gets time to learn before she walks off', () => {
  const m = calm();
  let t = 0, hand = 0;
  while (m.phase === 'milking' && t < 30) {
    m.release(hand); hand ^= 1; m.press(hand);
    run(m, 0.14);
    t += 0.14;
  }
  assert.ok(t > 8, `she left after ${t.toFixed(1)}s`);
});

test('hanging on to an empty teat pinches', () => {
  const m = calm();
  m.press(0);
  run(m, RULES.drain + RULES.grace - 0.05);
  const mood = m.mood;
  const events = run(m, 0.6);
  assert.equal(types(events).filter((t) => t === 'pinch').length, 1);
  assert.ok(m.mood < mood);
});

test('a contented cow gives more per pull than a grumpy one', () => {
  const pull = (mood) => {
    const m = calm();
    m.mood = mood;
    m.press(0);
    run(m, RULES.drain + 0.02);
    return m.pail;
  };
  assert.ok(pull(0.95) > pull(0.2) * 1.5);
});

test('a kick is announced, and spills the pail when it is left in place', () => {
  const m = calm();
  m.pail = 4;
  m.startKick();
  const events = run(m, RULES.kickWarn + 0.05);
  assert.deepEqual(types(events).filter((t) => t.startsWith('kick')), ['kickWarn', 'kickHit']);
  assert.ok(Math.abs(m.pail - 4 * (1 - RULES.spill)) < 1e-9);
  assert.ok(m.spilled > 0);
});

test('one tap during the warning keeps the pail safe until the hoof is down', () => {
  const m = calm();
  m.pail = 4;
  m.startKick();
  run(m, 0.05);
  m.pullPail();
  const events = run(m, RULES.kickWarn + 0.05);
  assert.ok(types(events).includes('kickMiss'));
  assert.equal(m.pail, 4);
  run(m, RULES.pailOut + 0.1);
  assert.equal(m.pailAway, false);
});

test('milk squeezed while the pail is away is wasted', () => {
  const m = calm();
  m.pullPail();
  m.press(0);
  run(m, 0.2);
  assert.equal(m.pail, 0);
  assert.ok(m.udder < m.udderMax);
});

test('a cow whose mood runs out leaves with the rest of her milk', () => {
  const m = calm();
  m.pail = 2;
  m.mood = 0.01;
  m.teats[0].fill = 0.1;
  m.press(0);
  const events = run(m, 0.1);
  assert.ok(types(events).includes('stormOff'));
  assert.equal(m.phase, 'leaving');
  run(m, RULES.leave + 0.1);
  assert.ok(m.churn >= 2, 'what is in the pail still counts');
  assert.equal(m.cow.id, 'buttercup');
});

test('a dry cow leaves by herself, and the last cow ends the morning', () => {
  const m = calm({ cows: ['daisy'] });
  m.udder = 0.03;
  m.press(0);
  const events = run(m, RULES.leave + 1);
  assert.ok(types(events).includes('dry'));
  assert.equal(m.phase, 'over');
  assert.ok(types(events).includes('over'));
});

test('she can be sent off early only once she is nearly dry', () => {
  const m = calm();
  m.sendOff();
  assert.equal(m.phase, 'milking');
  m.udder = m.udderMax * 0.2;
  m.sendOff();
  assert.equal(m.phase, 'leaving');
});

test('the truck ends the morning and counts the milk in the pail', () => {
  const m = calm({ seconds: 5 });
  m.pail = 1.5;
  const events = run(m, 6);
  assert.equal(m.phase, 'over');
  assert.equal(m.timeLeft, 0);
  assert.equal(m.litres, 1.5);
  assert.equal(types(events).filter((t) => t === 'over').length, 1);
});

test('the truck waits while the clock is held for the lesson', () => {
  const m = calm();
  const t = m.timeLeft;
  m.holdClock = true;
  run(m, 3);
  assert.equal(m.timeLeft, t);
});

test('three squirts feed the cat, who then keeps the flies off', () => {
  const m = calm({ flies: true });
  m.callCat();
  m.flies = [];
  for (let i = 0; i < RULES.catWants; i++) {
    m.teats[0].fill = m.teats[1].fill = 1;
    m.help('cat');
    run(m, 0.1);
  }
  assert.equal(m.catFed, true);
  assert.equal(m.tips, RULES.catTip);
  m.addFly();
  assert.equal(m.flies.length, 0);
});

test('a fly drains contentment until it is shooed', () => {
  const m = calm({ flies: true });
  m.addFly();
  const mood = m.mood;
  run(m, 1);
  assert.ok(m.mood < mood - 0.02);
  m.help();
  assert.equal(m.flies.length, 0);
});

test('upgrades change the rules they say they change', () => {
  const plain = calm();
  assert.ok(calm({ upgrades: ['clover'] }).udderMax > plain.udderMax);
  assert.ok(calm({ upgrades: ['balm'] }).mood > plain.mood);
  assert.equal(calm({ upgrades: ['bumps'] }).seconds, plain.seconds + 15);
  const deep = calm({ upgrades: ['pail'] });
  deep.pail = 4;
  deep.startKick();
  run(deep, RULES.kickWarn + 0.05);
  assert.ok(deep.pail > 3);
});

test('tally pays for milk, richness, tips and time in hand, and awards caps', () => {
  const m = calm();
  m.churn = 8; m.value = 9; m.tips = 5; m.timeLeft = 20; m.phase = 'over';
  const t = tally(m);
  assert.equal(t.milkPay, 18);
  assert.equal(t.tips, 5);
  assert.equal(t.early, 4);
  assert.equal(t.coins, 27);
  assert.equal(t.cap, 'silver');
  m.churn = 6.9;
  assert.equal(tally(m).cap, null);
  m.churn = m.gold;
  assert.equal(tally(m).cap, 'gold');
});

test('the ribbon follows the week of caps', () => {
  assert.equal(ribbon(Array(7).fill('gold')), 'blue');
  assert.equal(ribbon(Array(7).fill('silver')), 'red');
  assert.equal(ribbon([null, 'silver', null, null, null, null, null]), 'white');
});

// --- Players -------------------------------------------------------------

function lcg(seed) {
  let s = seed;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

function playSteady(m, { slack = 0.09, alert = 0.85, seed = 5 } = {}) {
  const rand = lcg(seed);
  let hand = 0, holding = false, wait = 0, kickSeen = false, flyFor = 0;
  let guard = 0;
  while (m.phase !== 'over' && guard++ < 60 * 400) {
    m.tick(STEP);
    m.takeEvents();
    if (m.phase !== 'milking') { holding = false; continue; }
    if (m.kick && !kickSeen) { kickSeen = true; if (rand() < alert) m.pullPail(); }
    if (!m.kick) kickSeen = false;
    if (m.flies.length) { flyFor += STEP; if (flyFor > 1.5) { m.help('fly'); flyFor = 0; } }
    if (m.cat && m.teats[hand].fill > 0.9) m.help('cat');
    if (wait > 0) { wait -= STEP; continue; }
    if (m.kick) continue;
    if (!holding && m.teats[hand].fill >= 0.93) { wait = rand() * slack; m.press(hand); holding = true; }
    else if (holding && m.teats[hand].fill <= 0) { m.release(hand); holding = false; hand ^= 1; wait = rand() * slack; }
  }
  return m;
}

function playMasher(m) {
  let t = 0, hand = 0, guard = 0;
  while (m.phase !== 'over' && guard++ < 60 * 400) {
    m.tick(STEP);
    m.takeEvents();
    t += STEP;
    if (t > 0.14) { t = 0; m.release(hand); hand ^= 1; m.press(hand); }
  }
  return m;
}

test('every morning is winnable by a steady player and lost by a masher', () => {
  for (let d = 0; d < DAYS.length; d++) {
    // A modest shopper: one thing bought every other day.
    const upgrades = UPGRADES.map((u) => u.id).slice(0, Math.floor(d / 2));
    const steady = playSteady(new Morning({ ...dayPlan(d), upgrades, seed: 11 + d }));
    const masher = playMasher(new Morning({ ...dayPlan(d), upgrades, seed: 11 + d }));
    if (process.env.BALANCE) {
      const sloppy = playSteady(new Morning({ ...dayPlan(d), upgrades, seed: 31 + d }), { slack: 0.35, alert: 0.6 });
      console.log('   sloppy', sloppy.litres.toFixed(1), 'left', sloppy.timeLeft.toFixed(0), 'cap', tally(sloppy).cap);
      const avail = DAYS[d].cows.reduce((s, c) => s + COWS[c].litres, 0);
      console.log(DAYS[d].name, 'avail', avail, 'quota', steady.quota, 'gold', steady.gold.toFixed(1),
        'steady', steady.litres.toFixed(1), 'left', steady.timeLeft.toFixed(0), 'coins', tally(steady).coins,
        '| masher', masher.litres.toFixed(1), 'left', masher.timeLeft.toFixed(0));
    }
    assert.ok(steady.litres >= steady.quota, `${DAYS[d].name}: steady got ${steady.litres.toFixed(1)} of ${steady.quota}`);
    assert.ok(masher.litres < masher.quota, `${DAYS[d].name}: masher got ${masher.litres.toFixed(1)} of ${masher.quota}`);
  }
});

test('gold is within reach of a sharp player on every day', () => {
  for (let d = 0; d < DAYS.length; d++) {
    const upgrades = UPGRADES.map((u) => u.id).slice(0, d);
    const m = playSteady(new Morning({ ...dayPlan(d), upgrades, seed: 21 + d }), { slack: 0.03, alert: 1 });
    assert.ok(m.litres >= m.gold, `${DAYS[d].name}: sharp got ${m.litres.toFixed(1)} of ${m.gold.toFixed(1)}`);
  }
});

test('the second week asks for more than the first', () => {
  assert.ok(dayPlan(7).quota > dayPlan(0).quota);
  assert.equal(dayPlan(7).name, 'Monday');
});
