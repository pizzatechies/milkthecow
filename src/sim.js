// The rules of a morning's milking. No graphics, no DOM, no clock of its own:
// call tick(dt), read the state, and drain takeEvents() for things worth showing.
//
// The heart of it is the teat. It drains while you squeeze and refills while you
// don't, so the fastest way to milk is two hands taking turns at the cow's own pace.

import { COWS } from './herd.js';

export const RULES = {
  arrive: 2.6,      // seconds for a cow to walk in
  leave: 2.4,       // seconds to pour the pail and walk out
  drain: 0.34,      // seconds of squeezing in a full teat
  grace: 0.32,      // seconds an empty teat may be held before it pinches
  full: 0.86,       // fill that counts as a full pull
  rushed: 0.5,      // fill below which a pull is too soon
  sulk: 0.4,        // seconds before another rushed pull can annoy her again
  litres: 0.128,    // litres in a full pull from a cow in a middling mood
  kickWarn: 1.25,   // seconds between hoof up and hoof through
  pailOut: 0.7,     // seconds the pail stays back after a pull
  spill: 0.45,      // share of the pail lost to a kick
  spillDeep: 0.15,  // the same, with the deep pail
  sendOffAt: 0.3,   // share of milk left at which she can be sent off early
  catWants: 3,
  catStays: 11,
  catTip: 6,
  gold: 1.27,       // gold cap, as a multiple of the quota
};

const clamp01 = (x) => Math.min(1, Math.max(0, x));

function random(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Morning {
  constructor({
    cows, seconds, quota, kicks = false, cat = false, flies = false,
    upgrades = [], temper = 1, seed = 1,
  }) {
    this.queue = cows.map((id) => ({ id, ...COWS[id] }));
    this.has = new Set(upgrades);
    this.seconds = seconds + (this.has.has('bumps') ? 15 : 0);
    this.timeLeft = this.seconds;
    this.quota = quota;
    this.gold = quota * RULES.gold;
    this.allow = { kicks, cat, flies };
    this.temperScale = temper;
    this.rand = random(seed);

    this.churn = 0;
    this.value = 0;      // litres weighted by how rich they are
    this.tips = 0;
    this.spilled = 0;
    this.bestStreak = 0;
    this.stormed = 0;
    this.holdClock = false;
    this.events = [];

    this.catFed = false;
    this.cat = null;
    this.catAt = cat ? 14 + this.rand() * Math.max(5, this.seconds * 0.45) : Infinity;
    this.elapsed = 0;

    this.index = -1;
    this.bringNext();
  }

  // --- State worth reading ---

  get litres() { return this.churn + this.pail; }
  get beat() { return (RULES.drain + this.cow.refill) / 2; }
  get canSendOff() {
    return this.phase === 'milking' && this.udder < this.udderMax * RULES.sendOffAt;
  }
  get nextCow() { return this.queue[this.index + 1] || null; }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // --- What the player does ---

  press(hand) {
    if (this.phase !== 'milking') return;
    const teat = this.teats[hand];
    if (teat.held) return;
    teat.held = true;
    teat.empty = 0;
    teat.pinched = false;
    this.idle = 0;

    if (teat.fill >= RULES.full) {
      const swapped = this.lastHand !== hand;
      if (swapped) this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.cheer(swapped ? 0.024 + Math.min(this.streak, 12) * 0.0016 : 0.006);
      this.emit('full', { hand, streak: this.streak, swapped });
    } else if (teat.fill < RULES.rushed) {
      this.streak = 0;
      if (this.sulk <= 0) {
        this.upset(0.04);
        this.sulk = RULES.sulk;
        this.emit('rushed', { hand });
      }
    } else {
      this.streak = Math.floor(this.streak / 2);
    }
    this.lastHand = hand;
  }

  release(hand) {
    const teat = this.teats[hand];
    teat.held = false;
    teat.empty = 0;
  }

  pullPail() {
    if (this.phase !== 'milking') return;
    if (!this.pailAway) this.emit('pailAway');
    this.pailAway = true;
    this.pailTimer = RULES.pailOut;
  }

  // Shoo a fly or squirt the cat. With no target named, flies come first.
  help(target) {
    if (this.phase !== 'milking') return;
    if (this.flies.length && target !== 'cat') {
      const fly = this.flies.shift();
      this.cheer(0.03);
      this.emit('flyGone', { fly });
    } else if (this.cat && target !== 'fly') {
      const hand = this.teats[0].fill >= this.teats[1].fill ? 0 : 1;
      const teat = this.teats[hand];
      if (teat.fill < 0.4) return;
      const milk = Math.min(this.udder, teat.fill * RULES.litres);
      teat.fill = 0;
      this.udder -= milk;
      this.cat.fed++;
      this.emit('catSquirt', { hand, fed: this.cat.fed });
      if (this.cat.fed >= RULES.catWants) {
        this.catFed = true;
        this.cat = null;
        this.tips += RULES.catTip;
        this.cheer(0.15);
        this.flies = [];
        this.emit('catFed', { tip: RULES.catTip });
      }
    }
  }

  sendOff() {
    if (!this.canSendOff) return;
    this.emit('sentOff');
    this.depart();
  }

  // --- What the cow does ---

  startKick() {
    this.kick = { t: 0 };
    this.emit('kickWarn');
  }

  addFly() {
    if (this.catFed || this.flies.length >= 2) return;
    const fly = { id: ++this.flyId, spot: Math.floor(this.rand() * 4) };
    this.flies.push(fly);
    this.emit('flyLand', { fly });
  }

  callCat() {
    this.cat = { t: 0, fed: 0 };
    this.catAt = Infinity;
    this.emit('catHere');
  }

  // --- Time ---

  tick(dt) {
    if (this.phase === 'over') return;
    this.elapsed += dt;
    if (!this.holdClock) this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (this.phase === 'milking') this.milk(dt);
    else this.walk(dt);

    if (this.timeLeft <= 0 && this.phase !== 'over') this.finish();
  }

  walk(dt) {
    this.phaseTime += dt;
    if (this.phase === 'arriving' && this.phaseTime >= RULES.arrive) {
      this.phase = 'milking';
      this.emit('ready');
    } else if (this.phase === 'leaving' && this.phaseTime >= RULES.leave) {
      this.pour();
      if (this.nextCow) this.bringNext();
      else this.finish();
    }
  }

  milk(dt) {
    const strip = this.udder / this.udderMax;
    const slow = strip < 0.25 ? 1 + 1.1 * (1 - strip / 0.25) : 1;

    for (let hand = 0; hand < 2; hand++) {
      const teat = this.teats[hand];
      if (!teat.held) {
        teat.fill = Math.min(1, teat.fill + dt / (this.cow.refill * slow));
      } else if (teat.fill > 0) {
        const share = Math.min(teat.fill, dt / RULES.drain);
        teat.fill -= share;
        if (teat.fill < 1e-9) teat.fill = 0;
        this.squirt(hand, share);
      } else {
        teat.empty += dt;
        if (teat.empty > RULES.grace) {
          if (!teat.pinched) {
            teat.pinched = true;
            this.streak = 0;
            this.emit('pinch', { hand });
          }
          this.upset(0.16 * dt);
        }
      }
    }

    this.pailTimer = Math.max(0, this.pailTimer - dt);
    if (this.pailTimer <= 0 && !this.kick) this.pailAway = false;

    // Left alone she drifts back to her everyday mood; flies make it worse.
    this.sulk -= dt;
    this.idle += dt;
    const fade = this.has.has('radio') ? 0.5 : 1;
    if (this.idle > 1.8 && this.mood > 0.4 && !this.holdClock) this.upset(0.03 * dt * fade);
    if (this.flies.length) this.upset(0.045 * dt * this.flies.length * fade);

    this.kicking(dt);
    this.visitors(dt);

    if (this.mood <= 0) {
      this.stormed++;
      this.emit('stormOff');
      this.depart();
    } else if (this.udder <= 0.02) {
      this.udder = 0;
      this.emit('dry');
      this.depart();
    }
  }

  squirt(hand, share) {
    const strength = 0.55 + 0.85 * this.mood;
    const gloves = this.has.has('gloves') ? 1.2 : 1;
    const milk = Math.min(this.udder, share * RULES.litres * strength * gloves);
    this.udder -= milk;
    if (this.pailAway) this.spilled += milk;
    else this.pail += milk;
  }

  kicking(dt) {
    if (this.kick) {
      this.kick.t += dt;
      if (this.kick.t < RULES.kickWarn) return;
      this.kick = null;
      if (this.pailAway) {
        this.cheer(0.05);
        this.emit('kickMiss');
      } else {
        const lost = this.pail * (this.has.has('pail') ? RULES.spillDeep : RULES.spill);
        this.pail -= lost;
        this.spilled += lost;
        this.streak = 0;
        this.upset(0.06);
        this.emit('kickHit', { lost });
      }
      this.planKick();
    } else if (this.allow.kicks && !this.holdClock) {
      this.kickAt -= dt * (this.mood < 0.35 ? 1.6 : 1);
      if (this.kickAt <= 0) this.startKick();
    }
  }

  planKick() {
    this.kickAt = (60 / this.cow.kick) * (0.6 + 0.8 * this.rand());
  }

  visitors(dt) {
    if (this.allow.flies && !this.catFed) {
      this.flyAt -= dt;
      if (this.flyAt <= 0) {
        this.addFly();
        this.flyAt = (7 + this.rand() * 7) * (this.has.has('ribbon') ? 2 : 1);
      }
    }
    if (this.cat) {
      this.cat.t += dt;
      if (this.cat.t > RULES.catStays) {
        this.cat = null;
        this.emit('catLeft');
      }
    } else if (this.elapsed > this.catAt && this.udder > this.udderMax * 0.35) {
      this.callCat();
    }
  }

  // --- Coming and going ---

  bringNext() {
    this.index++;
    this.cow = this.queue[this.index];
    this.udderMax = this.cow.litres * (this.has.has('clover') ? 1.2 : 1);
    this.udder = this.udderMax;
    this.mood = this.has.has('balm') ? 0.72 : 0.5;
    this.teats = [0, 1].map(() => ({ fill: 1, held: false, empty: 0, pinched: false }));
    this.pail = 0;
    this.pailAway = false;
    this.pailTimer = 0;
    this.kick = null;
    this.flies = [];
    this.flyId = this.flyId || 0;
    this.flyAt = 3 + this.rand() * 5;
    this.streak = 0;
    this.lastHand = -1;
    this.idle = 0;
    this.sulk = 0;
    this.planKick();
    this.kickAt = Math.min(this.kickAt, 4 + this.rand() * 14);
    this.phase = 'arriving';
    this.phaseTime = 0;
    this.emit('arrive', { cow: this.cow });
  }

  depart() {
    this.teats.forEach((t) => { t.held = false; });
    this.kick = null;
    this.flies = [];
    if (this.cat) { this.cat = null; this.emit('catLeft'); }
    this.pailAway = false;
    this.phase = 'leaving';
    this.phaseTime = 0;
  }

  pour() {
    this.churn += this.pail;
    this.value += this.pail * this.cow.price;
    if (this.pail > 0) this.emit('pour', { litres: this.pail });
    this.pail = 0;
  }

  finish() {
    this.pour();
    this.cat = null;
    this.phase = 'over';
    this.emit('over');
  }

  // --- Small helpers ---

  cheer(by) { this.mood = clamp01(this.mood + by); }
  upset(by) { this.mood = clamp01(this.mood - by * this.cow.temper * this.temperScale); }
  emit(type, data) { this.events.push({ type, ...data }); }
}

const COINS_PER_LITRE = 2;

export function tally(m) {
  const litres = Math.round(m.churn * 10) / 10;
  const cap = litres >= Math.round(m.gold * 10) / 10 ? 'gold' : litres >= m.quota ? 'silver' : null;
  const milkPay = Math.round(m.value * COINS_PER_LITRE);
  const early = Math.floor(m.timeLeft / 5);
  return { litres, cap, milkPay, tips: m.tips, early, coins: milkPay + m.tips + early };
}

// Gold caps count double. A week can earn 14.
export function ribbon(caps) {
  const points = caps.reduce((n, c) => n + (c === 'gold' ? 2 : c === 'silver' ? 1 : 0), 0);
  return points >= 11 ? 'blue' : points >= 7 ? 'red' : 'white';
}
