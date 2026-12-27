// Ties it together: the rules (sim), the farm (world, cow, props), sound and signs.
import * as THREE from 'three';
import { Morning, RULES, tally, ribbon } from './sim.js';
import { DAYS, COWS, UPGRADES, dayPlan } from './herd.js';
import { World, height } from './world.js';
import { Cow, dressed } from './cow.js';
import { Pail, Hands, Yard, PAIL_HOME } from './props.js';
import { Milk } from './milk.js';
import { Cat, Flies } from './critters.js';
import { Sound } from './audio.js';
import { STATIONS } from './radio.js';
import { Look, LEVELS } from './look.js';
import { Sun } from './sun.js';
import { V, damp, lerp, clamp, ease, setPlain } from './kit.js';
import * as ui from './ui.js';

const { $, touch } = ui;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- What is remembered between visits ---

const KEY = 'milkthecow.v1';
const blank = () => ({ day: 0, coins: 0, owned: [], caps: [], litres: 0, seen: {}, muted: false, station: 0, dial: 9, song: 0, look: null, fit: null });
let save = blank();
try {
  const old = JSON.parse(localStorage.getItem(KEY));
  if (old && !old.dial && old.station > 0) old.station++;      // Human FM squeezed in after the first station
  save = { ...save, ...old };
} catch { /* private window: play without saving */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* as above */ } };

// --- Stage ---

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('start').textContent = 'This browser can’t draw 3D';
  $('splash').classList.add('done');
  throw e;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.info.autoReset = false;
renderer.debug.checkShaderErrors = !!window.__manual;      // asking after each shader makes a phone wait for it; playtests still do
renderer.shadowMap.enabled = true;

// In Apple's iPhone simulator, soft shadow maps came out as shade everywhere. So before building
// the farm, light a small slab with a post on it: one side must come out dark and the other bright.
function shadowsWork(type) {
  renderer.shadowMap.type = type;
  const lab = new THREE.Scene(), eye = new THREE.PerspectiveCamera(90, 1, 0.1, 10);
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2), white), post = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 0.2), white);
  const lamp = new Sun('#ffffff', 3);
  slab.receiveShadow = post.castShadow = lamp.castShadow = true;
  eye.position.z = 0.6;            // in front of the slab, behind the post
  post.position.set(-0.5, 0, 1.5); // shades the left half
  lamp.position.set(0, 0, 4);
  lamp.shadow.reach = [2, 4];
  lamp.shadow.mapSize.set(128, 128);
  lab.add(slab, post, lamp);
  const shot = new THREE.WebGLRenderTarget(8, 8), px = new Uint8Array(8 * 8 * 4);
  renderer.setRenderTarget(shot);
  renderer.render(lab, eye);
  renderer.readRenderTargetPixels(shot, 0, 0, 8, 8, px);
  renderer.setRenderTarget(null);
  const at = (x) => px[(4 * 8 + x) * 4];
  shot.dispose(); lamp.dispose(); white.dispose(); slab.geometry.dispose(); post.geometry.dispose();
  return at(1) < 60 && at(6) > 120;
}
const shadows = [['soft', THREE.PCFShadowMap], ['plain', THREE.BasicShadowMap]].find(([, type]) => shadowsWork(type))?.[0] || 'off';
if (shadows === 'off') renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 420);
const look = new Look(renderer, scene, camera);

// How good a picture to try for. A phone that draws in software gets the plain one.
const chip = (() => {
  const gl = renderer.getContext(), more = gl.getExtension('WEBGL_debug_renderer_info');
  return String(more ? gl.getParameter(more.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
})();
const drawnByHand = /swiftshader|llvmpipe|software|emulat|paravirtual/i.test(chip);
let level = 0;
let sharpness = 1;
const sound = new Sound();
sound.muted = save.muted;

sound.radio.record = save.song;
sound.radio.tune(save.station);

let world, pail, hands, yard, milk, cat, flies;
const herd = new Map();
let morning = null, plan = null, star = null;
let screen = 'loading', lesson = null, hush = 1, shake = 0, clockTime = 0;

const cowFor = (id) => {
  if (!herd.has(id)) {
    const cow = new Cow({ id, ...COWS[id] });
    cow.setFur(LEVELS[level].fur);
    cow.root.visible = false;
    scene.add(cow.root);
    shade(cow.root);
    world.light();
    herd.set(id, cow);
  }
  return herd.get(id);
};

// Where cows wait and graze, on the far side of the fence.
const PASTURE = [[-2.3, -4.7, 2.95], [3.3, -4.5, 2.75], [5.6, -6.6, 0.2], [1.2, -6.9, 3.3]];
const toPasture = (cow, i) => {
  const [x, z, turn] = PASTURE[i % PASTURE.length];
  cow.root.visible = true;
  cow.root.position.set(x, height(x, z), z);
  cow.root.rotation.y = turn;
  Object.assign(cow, { pace: 0, lift: 0, strike: 0, mood: 0.75 });
  cow.squeeze = [0, 0];
  cow.want = { look: 0, graze: 1, chew: 1, beat: 0.6 + i * 0.07 };
};

// --- Camera ---

const VIEWS = {
  title: (a) => (a > 1.6
    ? { from: V(1.55, 1.42, 3.2), at: V(-0.12, 1.16, 0), fov: 40 }
    : a > 1
    ? { from: V(1.85, 1.42, 3.05), at: V(0.28, 1.22, 0), fov: 40 }
    : { from: V(2.0, 1.45, 3.5), at: V(0.98, 1.6, 0), fov: 46 }),
  stool: (a) => {
    const mid = lerp(0.24, 0.12, clamp((a - 0.6) / 0.95)) - 0.2 * clamp((a - 1.55) / 0.5), half = 1.17, near = 3.5;
    const fov = clamp((2 * Math.atan(half / near / a) * 180) / Math.PI, 40, 62);
    const back = Math.max(near, half / (a * Math.tan((fov * Math.PI) / 360)));
    return { from: V(mid - 0.05, 1.3 + (back - near) * 0.1, back), at: V(mid, a > 1 ? 1.03 : 0.88, 0), fov };
  },
  yard: () => ({ from: V(0.9, 1.75, 4.4), at: V(-1.5, 1.15, -3), fov: 44 }),
};
let view = 'title';
const eye = { from: V(0, 0, 0), at: V(0, 0, 0), fov: 40, set: false };
const lean = { x: 0, y: 0, tx: 0, ty: 0 };

function moveCamera(dt) {
  const goal = VIEWS[view](camera.aspect);
  const glide = (now, to) => (eye.set ? damp(now, to, 2.6, dt) : to);     // straight there the first time
  for (const k of ['from', 'at']) for (const c of ['x', 'y', 'z']) eye[k][c] = glide(eye[k][c], goal[k][c]);
  eye.fov = glide(eye.fov, goal.fov);
  eye.set = true;
  lean.x = damp(lean.x, lean.tx, 3, dt);
  lean.y = damp(lean.y, lean.ty, 3, dt);
  shake = Math.max(0, shake - dt * 2.4);
  const sway = calm ? 0 : 1;
  camera.position.copy(eye.from);
  camera.position.x += sway * (lean.x * 0.1 + Math.sin(clockTime * 0.6) * 0.012 + Math.sin(clockTime * 61) * shake * 0.03);
  camera.position.y += sway * (lean.y * -0.05 + Math.sin(clockTime * 0.83) * 0.009 + Math.sin(clockTime * 53) * shake * 0.03);
  camera.lookAt(eye.at);
  if (camera.fov !== eye.fov) { camera.fov = eye.fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld(true);
}

// In the plain picture, things too small to throw a shadow you would notice do not.
function shade(root = scene) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.casts ??= o.castShadow;
    if (!o.userData.casts) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    o.castShadow = LEVELS[level].post || o.isInstancedMesh || o.isSkinnedMesh || o.geometry.boundingSphere.radius * o.getWorldScale(spot).x > 0.1;
  });
}

function setLevel(n) {
  level = clamp(n, 0, LEVELS.length - 1);
  const wanted = LEVELS[level];
  look.set(wanted);
  if (wanted.post) {
    look.focus = 3.5;
    resize();
    moveCamera(0);
    if (!look.works()) return setLevel(0);
  }
  setPlain(scene, !wanted.post);
  world.setLevel(wanted);
  for (const cow of herd.values()) cow.setFur(wanted.fur);
  shade();
  sharpness = Math.min(devicePixelRatio || 1, wanted.sharp);
  since = 0;
  tried = null;
  resize();
  $('looks').textContent = `Graphics: ${wanted.name}`;
}

function resize() {
  renderer.setPixelRatio(sharpness);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  eye.set = false;
  world.tall.value = innerHeight * sharpness;
}

const spot = V(0, 0, 0);
function onScreen(p) {
  spot.copy(p).project(camera);
  return { x: (spot.x * 0.5 + 0.5) * innerWidth, y: (0.5 - spot.y * 0.5) * innerHeight };
}

// --- Flow between screens ---

function go(name) {
  screen = name;
  ui.show(name);
}

function toTitle() {
  view = 'title';
  star = cowFor('daisy');
  star.root.visible = true;
  star.root.position.set(0, 0, 0);
  star.root.rotation.y = 0;
  star.want = { look: 1, graze: 0, chew: 1, beat: 0.55 };
  star.mood = 0.75;
  world.setTruck(0.62);
  world.setDawn(0.35);
  const going = save.day > 0;
  $('start').textContent = going ? `Carry on with ${dayPlan(save.day).name}` : 'Start milking';
  $('fresh').hidden = !going;
  go('title');
}

function toCard() {
  plan = dayPlan(save.day);
  ui.dayCard(plan);
  go('card');
  // Get today's cows ready behind the card.
  setTimeout(() => { plan.cows.forEach(cowFor); dressed().then(() => { if (screen === 'card') warm(); }); }, 60);
}

function startDay() {
  plan = dayPlan(save.day);
  morning = new Morning({ ...plan, upgrades: save.owned, seed: Math.floor(Math.random() * 1e9) });
  for (const cow of herd.values()) cow.root.visible = false;
  plan.cows.forEach((id, i) => { if (i) toPasture(cowFor(id), i - 1); });
  yard.show(save.owned);
  hands.gloves(save.owned.includes('gloves'));
  pail.level = 0;
  pail.root.scale.set(1, 1, 1);
  pail.body.scale.setScalar(save.owned.includes('pail') ? 1.12 : 1);
  flies.pool.forEach((f) => { f.id = null; f.g.visible = false; });
  lesson = save.day === 0 && !save.seen.lesson ? { step: 0 } : null;
  morning.holdClock = !!lesson;
  view = 'stool';
  hush = 1;
  ui.dayStart(plan);
  ui.coach('');
  go('play');
  react(morning.takeEvents());
}

let result = null;
function endDay() {
  result = tally(morning);
  sound.buzz(0);
  sound.horn();
  ui.coach('');
  for (const id of ['cat', 'fly', 'hoof']) ui.tag(id);
  view = 'yard';
  setTimeout(() => {
    if (screen !== 'play') return;
    const before = { coins: save.coins };
    save.coins += result.coins;
    ui.tallyCard(plan, result, morning, { canRetry: !result.cap });
    refreshShop();
    const last = save.day % DAYS.length === DAYS.length - 1;
    $('next').textContent = last ? 'On to the fair' : `On to ${dayPlan(save.day + 1).name}`;
    $('again').onclick = () => { save.coins = before.coins; startDay(); };
    go('tally');
    result.cap ? sound.cap() : sound.dud();
    for (let i = 0; i < Math.min(8, result.coins / 5); i++) sound.coin(i + 6);
  }, 1500);
}

function refreshShop() {
  ui.shop(save, (id) => {
    const item = UPGRADES.find((u) => u.id === id);
    if (save.coins < item.cost || save.owned.includes(id)) return;
    save.coins -= item.cost;
    save.owned.push(id);
    sound.coin(); sound.coin(2);
    $('again').textContent = '';   // spent money can't be un-earned
    yard.show(save.owned);
    refreshShop();
    if (!touch) $('next').focus({ preventScroll: true });
  });
}

function nextDay() {
  save.caps.push(result.cap);
  save.litres += result.litres;
  save.day++;
  const weekOver = save.day % DAYS.length === 0;
  if (weekOver) {
    const colour = ribbon(save.caps);
    ui.fairCard(colour, save.caps, save.litres, save.day / DAYS.length - 1);
    save.caps = [];
    save.litres = 0;
    keep();
    go('fair');
    sound.cap();
    return;
  }
  keep();
  toCard();
}

function pause(on) {
  // The barn radio plays on. Only leaving the game altogether turns the sound off.
  if (on && screen === 'play' && morning.phase !== 'over') { go('paused'); sound.buzz(0); letGo(); }
  else if (!on && screen === 'paused') go('play');
}

// --- The radio ---

let sign = 0;
function tune(by) {
  const n = STATIONS.length + 1, at = save.station ?? STATIONS.length;
  const next = (at + by + n) % n;
  save.station = next === STATIONS.length ? null : next;
  keep();
  sound.radio.tune(save.station);
  sign = 4;
  ui.tuner(sound.radio.now);
}
sound.radio.turned = () => {
  ui.tuner(sound.radio.now);
  if (save.song !== sound.radio.record) { save.song = sound.radio.record; keep(); }      // Human FM carries on from here next time
};
ui.tuner(sound.radio.now);

// --- The first morning, learned by doing ---

const HOLD = touch
  ? ['Hold the left button to squeeze.', 'Now the other hand. Hold the right button.']
  : ['Hold ← to squeeze.', 'Now the other hand. Hold →.'];

function teach(dt) {
  if (!lesson || morning.phase !== 'milking') return;
  const [a, b] = morning.teats;
  morning.mood = Math.max(morning.mood, 0.45);
  if (lesson.step === 0) {
    ui.coach(HOLD[0]);
    if (a.held && a.fill <= 0.02) lesson.step = 1;
  } else if (lesson.step === 1) {
    ui.coach('Empty. Let go, and it fills up again.');
    if (!a.held && a.fill > 0.5) lesson.step = 2;
  } else if (lesson.step === 2) {
    ui.coach(HOLD[1]);
    if (b.held && b.fill <= 0.02) { lesson.step = 3; morning.streak = 0; }
  } else if (lesson.step === 3) {
    ui.coach('Take turns. Squeeze each one when it turns gold.');
    if (morning.streak >= 6) {
      lesson.step = 4; lesson.t = 3.4;
      morning.holdClock = false;
      save.seen.lesson = true;
      keep();
    }
  } else if ((lesson.t -= dt) > 0) {
    ui.coach('That’s the rhythm. Here comes the milk truck.');
  } else {
    lesson = null;
    ui.coach('');
  }
}

// The first time each surprise turns up, say what to do about it.
let tip = null;
function firstTime(id, text, seconds) {
  if (save.seen[id]) return;
  save.seen[id] = true;
  keep();
  tip = { id, t: seconds };
  ui.coach(text);
}

// --- What happened, and what it looks and sounds like ---

const a = V(0, 0, 0), b = V(0, 0, 0);
const above = (p, up = 0) => { const s = onScreen(p); return [s.x, s.y - up]; };

function react(events) {
  for (const e of events) {
    switch (e.type) {
      case 'arrive': {
        star = cowFor(e.cow.id);
        star.root.visible = true;
        star.root.rotation.y = 0;
        star.root.position.set(-5.4, 0, 0);
        star.want = { look: 0, graze: 0, chew: 0, beat: morning.beat };
        star.graze = 0; star.full = 1;
        if (Math.random() < 0.6) star.call(sound.moo(star.data, 'snort', { pan: -0.8, far: 0.25 }));
        break;
      }
      case 'ready':
        star.want.look = 1; star.want.chew = 1;
        star.call(sound.moo(star.data, 'moo'));
        nextHum = 7 + Math.random() * 6;
        break;
      case 'full':
        if (e.swapped && e.streak > 0 && e.streak % 10 === 0) {
          star.grip(e.hand, a);
          ui.note(e.streak % 20 ? 'Lovely' : 'Beautiful', ...above(a, 70), 'gold');
        }
        break;
      case 'rushed':
        star.jolt = Math.max(star.jolt, 0.35);
        star.grip(e.hand, a);
        ui.note('Too soon', ...above(a, 60), 'bad');
        break;
      case 'pinch':
        star.jolt = 0.4;
        star.grip(e.hand, a);
        ui.note('Let go', ...above(a, 60), 'bad');
        break;
      case 'pailAway': sound.whoosh(); break;
      case 'kickWarn':
        sound.warn();
        star.call(sound.moo(star.data, 'snort', { pan: 0.35, gain: 1.2 }));
        if (!save.seen.kick) hush = 0.28;
        firstTime('kick', touch ? 'Hoof up! Pull the pail away.' : 'Hoof up! Press ↓ to pull the pail away.', 1.4);
        break;
      case 'kickMiss':
        star.strike = 1;
        sound.whoosh(); sound.safe();
        ui.note('Safe', ...above(PAIL_HOME, 90), 'gold');
        break;
      case 'kickHit':
        star.strike = 1;
        shake = 1;
        pail.kicked = 1;
        sound.clang();
        a.copy(PAIL_HOME).setY(0.25);
        if (e.lost > 0.05) {
          milk.burst(a, 26 + Math.min(60, e.lost * 26), 2.6, 0.018);
          for (let i = 0; i < 4; i++) milk.puddle(PAIL_HOME.x + 0.25 + Math.random() * 0.7, 0.25 + Math.random() * 0.6, 0.12 + Math.min(0.3, e.lost * 0.08));
          ui.note(`${e.lost.toFixed(1)} litres spilled`, ...above(a, 60), 'bad');
        }
        break;
      case 'flyLand':
        flies.land(e.fly);
        firstTime('fly', touch ? 'Flies make her cross. Tap one to shoo it.' : 'Flies make her cross. Press ↑ or click one to shoo it.', 5);
        break;
      case 'flyGone': flies.leave(e.fly.id); sound.shoo(); star.jolt = 0.15; break;
      case 'catHere':
        sound.meow();
        firstTime('cat', touch ? 'He’d like some too. Tap the cat to squirt him.' : 'He’d like some too. Press ↑ to squirt him some milk.', 5);
        break;
      case 'catSquirt': {
        star.tip(e.hand, a);
        cat.mouth(b);
        for (let i = 0; i < 26; i++) {
          const late = i * 0.008, T = 0.46;
          setTimeout(() => {
            milk.arc(a, b, T, 0.0125, 'cat');
            const d = milk.drops[milk.drops.length - 1];
            if (d) d.stop = T;
          }, late * 1000);
        }
        star.squeeze[e.hand] = 1;
        sound.squirt(1, e.hand, true);
        setTimeout(() => { cat.gulp = 0.35; sound.gulp(); milk.burst(b, 5, 0.8, 0.007); }, 470);
        break;
      }
      case 'catFed':
        setTimeout(() => {
          cat.mouth(b);
          milk.love(b.setY(b.y + 0.18), 4);
          ui.note(`Fed the cat, ${e.tip} coins`, ...above(b, 60), 'gold');
          sound.purr();
        }, 650);
        flies.clear();
        setTimeout(() => { if (morning?.allow.flies) ui.note('He’ll see to the flies', ...above(b, 24)); }, 1500);
        break;
      case 'dry':
      case 'sentOff':
        star.call(sound.moo(star.data, 'moo', { pan: 0.15, gain: 0.85 }));
        if (morning.mood > 0.5) { star.b.head.getWorldPosition(a); milk.love(a.setY(a.y + 0.3), 3); }
        ui.note(e.type === 'dry' ? `${star.data.name} is dry` : `Off you go, ${star.data.name}`, innerWidth / 2, innerHeight * 0.34, 'gold');
        leave();
        break;
      case 'stormOff':
        star.call(sound.moo(star.data, 'bellow'));
        star.jolt = 1;
        ui.note(`${star.data.name} has had enough`, innerWidth / 2, innerHeight * 0.34, 'bad');
        leave();
        break;
      case 'over': endDay(); break;
    }
  }
}

function leave() {
  flies.clear();
  if (tip) { tip = null; if (!lesson) ui.coach(''); }
  star.want.look = 0;
  if (morning.pail > 0.02) { pail.pouring = 0; sound.pour(); }
}

// --- Hands on ---

function press(hand) {
  if (screen !== 'play' || morning.phase !== 'milking') return;
  const t = morning.teats[hand];
  if (t.held) return;
  const fill = t.fill;
  morning.press(hand);
  if (fill > 0.12) sound.squirt(clamp(morning.pail / 9), hand, morning.pailAway, fill);
}
const release = (hand) => { if (morning?.teats[hand].held) sound.stem(hand); morning?.release(hand); };
const letGo = () => { release(0); release(1); pointers.clear(); };
const pullPail = () => { if (screen === 'play') morning.pullPail(); };
const help = (target) => { if (screen === 'play') morning.help(target); };

const KEYS = {
  ArrowLeft: 0, KeyA: 0, KeyF: 0, ArrowRight: 1, KeyD: 1, KeyJ: 1,
  ArrowDown: 'pail', KeyS: 'pail', Space: 'pail', ArrowUp: 'help', KeyW: 'help',
  Enter: 'away', KeyN: 'away', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyR: 'radio',
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const does = KEYS[e.code];
  if (does === undefined) return;
  if (does === 'mute') { if (!e.repeat) $('mute').click(); return; }
  if (does === 'radio') { if (!e.repeat) { sound.start(); tune(1); } return; }
  if (does === 'pause') { if (!e.repeat) pause(screen === 'play'); return; }
  if (screen !== 'play') return;
  e.preventDefault();
  if (e.repeat) return;
  if (typeof does === 'number') press(does);
  else if (does === 'pail') pullPail();
  else if (does === 'help') help();
  else morning.sendOff();
});
addEventListener('keyup', (e) => { if (typeof KEYS[e.code] === 'number') release(KEYS[e.code]); });

const pointers = new Map();
function touchedHand(x, y) {
  star.grip(0, a); star.grip(1, b);
  const l = onScreen(a), r = onScreen(b);
  const mid = (l.x + r.x) / 2, reach = Math.max(110, (r.x - l.x) * 1.4);
  const close = Math.abs(x - mid) < reach && Math.abs(y - l.y) < reach * 1.2;
  return x < (close ? mid : innerWidth / 2) ? 0 : 1;
}
const ray = new THREE.Raycaster(), finger = new THREE.Vector2();
const pointsAt = (e, thing) => {
  finger.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(finger, camera);
  return ray.intersectObject(thing, true).length > 0;
};
$('view').addEventListener('pointerdown', (e) => {
  if (screen !== 'paused' && pointsAt(e, yard.dial)) { sound.start(); tune(1); return; }
  if (screen !== 'play' || morning.phase !== 'milking') return;
  e.preventDefault();
  const reach = touch ? 62 : 46;
  const near = (p, extra = 0) => { const s = onScreen(p); return Math.hypot(s.x - e.clientX, s.y - e.clientY) < reach + extra; };
  if (flies.active().some((f) => near(f.g.position))) return help('fly');
  if (morning.cat && cat.here >= 1 && near(cat.mouth(a), 26)) return help('cat');
  if (morning.kick && near(b.copy(PAIL_HOME).setY(0.14), 30)) return pullPail();
  const hand = touchedHand(e.clientX, e.clientY);
  pointers.set(e.pointerId, hand);
  try { $('view').setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
  press(hand);
});
document.querySelectorAll('.pad').forEach((pad) => {
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const hand = Number(pad.dataset.hand);
    pointers.set(e.pointerId, hand);
    try { pad.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
    press(hand);
  });
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, (e) => {
    if (!pointers.has(e.pointerId)) return;
    release(pointers.get(e.pointerId));
    pointers.delete(e.pointerId);
  });
}
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  lean.tx = (e.clientX / innerWidth) * 2 - 1;
  lean.ty = (e.clientY / innerHeight) * 2 - 1;
});
addEventListener('contextmenu', (e) => e.preventDefault());

$('pail').addEventListener('pointerdown', (e) => { e.preventDefault(); pullPail(); });
// Say hello to Daisy.
$('title').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button') || !pointsAt(e, star.chest)) return;
  sound.start();
  if (!star.calling) star.call(sound.moo(star.data, 'moo', { pan: 0.2 }));
});
const on = (id, f) => {
  const button = $(id), act = () => { sound.start(); sound.click(); f(); };
  button.addEventListener('click', act);
  // Android takes a slow press for a long one and never sends the click, so act when the finger lifts.
  let long = false;
  button.addEventListener('pointerdown', () => { long = false; });
  button.addEventListener('contextmenu', () => { long = true; });
  button.addEventListener('pointerup', (e) => {
    const r = button.getBoundingClientRect();
    const over = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
    if (long && over && e.pointerType === 'touch') act();
    long = false;
  });
};
on('start', () => toCard());
on('fresh', () => { const { muted, seen, station, song, look: chosen, fit: found } = save; save = { ...blank(), muted, seen, station, song, look: chosen, fit: found }; keep(); toCard(); });
on('go', startDay);
on('next', nextDay);
on('onward', toCard);
on('resume', () => pause(false));
on('quit', startDay);
on('looks', () => { setLevel((level + 1) % LEVELS.length); save.look = level; warm(); remember(); });
on('radioUp', () => tune(1));
on('radioDown', () => tune(-1));
$('radio').addEventListener('click', () => { sound.start(); tune(1); $('radio').blur(); });
$('away').addEventListener('click', () => morning.sendOff());
$('pause').addEventListener('click', () => pause(true));
$('mute').addEventListener('click', () => {
  save.muted = !save.muted;
  sound.setMuted(save.muted);
  $('mute').classList.toggle('silent', save.muted);
  $('mute').setAttribute('aria-label', save.muted ? 'Turn sound on' : 'Turn sound off');
  $('mute').blur();
  keep();
});
$('mute').classList.toggle('silent', save.muted);
addEventListener('blur', () => pause(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(true);
  sound.pause(document.hidden);
});
addEventListener('resize', resize);
matchMedia('(orientation: portrait) and (pointer: coarse)').addEventListener('change', (e) => { if (e.matches) pause(true); });

// --- Every frame ---

let nextHum = 8, nextCall = 12;

function playFrame(dt) {
  const m = morning;
  hush = damp(hush, m.kick && !m.pailAway && hush < 0.9 ? 0.28 : 1, m.pailAway ? 14 : 5, dt);
  if (!m.kick) hush = Math.max(hush, damp(hush, 1, 9, dt));
  const slow = dt * hush;
  m.tick(slow);
  const here = m.cow;
  react(m.takeEvents());
  if (m.phase === 'over') { ui.hud(m); return; }

  teach(dt);
  if (tip && (tip.t -= dt) <= 0) { tip = null; if (!lesson) ui.coach(''); }

  // Walking in from the left, and out to the right.
  const cow = star;
  if (m.phase === 'arriving') {
    const p = clamp(m.phaseTime / (RULES.arrive * 0.86)), x = lerp(-5.4, 0, 1 - (1 - p) ** 1.7);
    stride(cow, x, slow);
  } else if (m.phase === 'leaving') {
    const p = clamp(m.phaseTime / RULES.leave);
    stride(cow, 6.6 * p ** 1.6, slow);
    if (m.phaseTime + slow >= RULES.leave && here === m.cow) toPasture(cow, m.index);
  } else {
    cow.pace = damp(cow.pace, 0, 10, dt);
  }

  const milking = m.phase === 'milking';
  cow.mood = damp(cow.mood, m.mood, 5, dt);
  cow.full = damp(cow.full, m.udder / m.udderMax, 4, dt);
  cow.lift = damp(cow.lift, m.kick ? 1 : 0, 11, slow);
  cow.strike = damp(cow.strike, 0, 6.5, slow);
  m.teats.forEach((t, i) => {
    cow.squeeze[i] = damp(cow.squeeze[i], t.held ? 1 : 0, 20, dt);
    cow.fill[i] = t.fill;
    if (milking && t.held && t.fill > 0) {
      cow.tip(i, a);
      b.set(pail.root.position.x + (i ? 0.035 : -0.035), Math.max(0.03, pail.surfaceY), pail.root.position.z);
      if (m.pailAway) b.set(PAIL_HOME.x, 0, PAIL_HOME.z);
      milk.jet(i, slow, a, b, m.mood);
    }
  });

  world.setTruck(1 - m.timeLeft / m.seconds, save.owned.includes('bumps'));
  world.setDawn(ease(1 - m.timeLeft / m.seconds));
  // Content cows talk to themselves; the others call across the meadow.
  if (milking && m.mood > 0.68 && !m.kick && (nextHum -= slow) < 0) {
    if (!cow.calling) cow.call(sound.moo(cow.data, 'hum', { pan: 0.35, gain: 0.8 }));
    nextHum = 9 + Math.random() * 9;
  }
  sound.buzz(flies.active().length);
  ui.hud(m);

  const flying = flies.active()[0];
  ui.tag('fly', touch ? 'Tap' : 'Shoo', '↑', flying && milking ? shift(onScreen(flying.g.position), 0, -58) : null);
  ui.tag('cat', touch ? 'Tap' : 'Squirt', '↑', m.cat && cat.here >= 1 && !flying ? shift(onScreen(cat.mouth(a)), 0, -86) : null);
}
const shift = (p, x, y) => ({ x: p.x + x, y: p.y + y });

function stride(cow, x, dt) {
  const moved = x - cow.root.position.x;
  cow.root.position.x = x;
  cow.pace = damp(cow.pace, clamp((moved / Math.max(dt, 1e-4)) / 1.6), 9, dt);
  const before = Math.floor(cow.stride / (Math.PI / 2));
  cow.stride += moved * 3.6;
  if (Math.floor(cow.stride / (Math.PI / 2)) !== before) sound.hoof(0.09);
}

function update(dt) {
  clockTime += dt;
  const m = morning, playing = screen === 'play' && m;
  // Radio played by code changes to her rhythm as she walks up, in time to be some use. Records play as they are.
  const busy = m && (playing || screen === 'paused') && (m.phase === 'arriving' || m.phase === 'milking');
  sound.radio.beat = busy ? m.beat : 0.6;
  sound.radio.soft = !!busy && m.phase === 'milking';
  sound.radio.clear = save.owned.includes('radio');
  sound.tick();
  if (sign > 0 && (sign -= dt) <= 0) sign = 0;
  $('tuner').classList.toggle('show', sign > 0);
  if (screen === 'paused') return;
  if (playing && m.phase !== 'over') playFrame(dt);

  const milking = playing && m.phase === 'milking';
  const wantPail = playing ? clamp(m.pail / 8.5) * 0.95 : 0;
  // Keep the pail looking full until it has actually been tipped.
  const shown = pail.pouring !== null && pail.pouring < 0.36 ? pail.level : pail.pouring !== null ? 0 : wantPail;
  if (star) {
    star.root.updateMatrixWorld(true);
    hands.update(dt, star, milking ? m.teats.map((t) => t.held) : [0, 0], milking ? 0 : 1, camera);
  }
  hands.root.visible = !!playing;
  pail.root.visible = view !== 'title';
  pail.update(dt, shown, playing && m.pailAway);
  if (pail.pouring !== null && pail.pouring > 0.44 && pail.pouring < 0.72) {
    a.copy(pail.root.position).add(b.set(-0.2, 0.1, -0.06));
    milk.arc(a, b.set(-1.72, 0.72, -0.95), 0.16, 0.03, 'pour');
    milk.drops[milk.drops.length - 1].stop = 0.16;
  }
  for (const cow of herd.values()) if (cow.root.visible) cow.update(dt * (cow === star ? hush : 1));
  milk.update(dt * hush, pail);
  cat.update(dt, playing && !!m.cat);
  flies.update(dt);
  yard.update(clockTime, sound.radio.pulse, save.station);
  if ((nextCall -= dt) < 0) {
    nextCall = 13 + Math.random() * 18;
    const away = [...herd.values()].filter((cow) => cow !== star && cow.root.visible);
    const cow = away[Math.floor(Math.random() * away.length)];
    if (cow) cow.call(sound.moo(cow.data, 'moo', { pan: clamp(cow.root.position.x / 6, -0.8, 0.8), far: 0.55, gain: 0.8 }));
  }
  world.update(dt);
  moveCamera(dt);
}
let frame = 0;
const draw = () => {
  renderer.info.reset();
  world.sun.shadow.needsUpdate = frame++ % LEVELS[level].still === 0;
  look.focus = damp(look.focus, eye.from.distanceTo(eye.at) + (view === 'yard' ? 1 : 0), 4, 1 / 60);
  look.draw();
};

// Draws everything there is once, hidden things too, while nobody is watching. Building shaders and handing over
// pictures takes a phone long enough to notice, so it must not happen as a cow walks in.
function warm() {
  const hidden = [], loose = [];
  scene.traverse((o) => {
    if (o.isLight) return;
    if (!o.visible) { hidden.push(o); o.visible = true; }
    if (o.frustumCulled) { loose.push(o); o.frustumCulled = false; }
  });
  frame = 0;
  draw();
  for (const o of hidden) o.visible = false;
  for (const o of loose) o.frustumCulled = true;
  frame = 0;
  draw();
}

// How long one picture takes, in seconds, waiting until it is really finished.
function cost() {
  const gl = renderer.getContext(), dot = new Uint8Array(4), took = [];
  const done = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); };
  done();
  for (let i = 0; i < 7 && took.reduce((x, y) => x + y, 0) < 0.6; i++) {
    const t = performance.now();
    draw();
    done();
    took.push((performance.now() - t) / 1000);
  }
  return took.sort((x, y) => x - y)[took.length >> 1];
}

// Finds the best picture this device can draw in good time, by trying, and remembers it for next time.
// It starts with the plain one, so that a slow phone never has to struggle through a better one.
const GOOD = 0.012, LEAST = 0.6;
function fit() {
  const best = save.look ?? (drawnByHand ? 0 : touch ? 1 : 2), known = save.fit;
  if (known && (save.look === null || known.level === save.look)) {
    setLevel(known.level);
    sharpness = Math.min(sharpness, known.sharp);
    resize();
    warm();
    return;
  }
  setLevel(save.look ?? 0);
  warm();
  let took = cost();
  while (save.look === null && level < best && took < GOOD * 0.4) {
    const was = level;
    setLevel(level + 1);
    if (level === was) break;      // it claims to manage, but shows black
    warm();
    took = cost();
    if (took > GOOD * 1.2) { setLevel(level - 1); warm(); took = cost(); break; }
  }
  if (took > GOOD) sharpness = Math.max(LEAST, sharpness * Math.sqrt(GOOD / took));
  resize();
  remember();
}
const remember = () => { save.fit = { level, sharp: +sharpness.toFixed(2) }; keep(); };

// If it still struggles, once the phone is hot say, soften the picture. When that is no help, something else is holding
// it up: too much to draw, or a phone saving its battery. Then the picture goes back, and between days gets plainer.
let then = 0, pace = 1 / 60, since = 0, tried = null, tooMuch = false;
function keepUp(real) {
  if (real > 0.5) return;       // a hiccup, or back from another app
  pace += (real - pace) * 0.08;
  if (++since < 45) return;
  since = 0;
  if (tooMuch && screen !== 'play') { tooMuch = false; setLevel(level - 1); warm(); remember(); return; }
  if (tried) {
    const helped = pace < tried.pace * 0.93;
    if (!helped) { sharpness = tried.sharp; resize(); tooMuch = level > 0 && save.look === null; since = -1800; }
    tried = null;
    if (!helped) return;
    remember();
  }
  if (pace < 1 / 45 || sharpness <= LEAST) return;
  tried = { pace, sharp: sharpness };
  sharpness = Math.max(LEAST, sharpness * clamp(Math.sqrt(1 / 58 / pace), 0.65, 0.9));
  resize();
}

function loop(now) {
  requestAnimationFrame(loop);
  const real = (now - then) / 1000;
  then = now;
  if (window.__manual || document.hidden) return;
  // However slowly the pictures come, a second of milking lasts a second.
  for (let left = Math.min(real, 0.3); left > 0; left -= 1 / 20) update(Math.min(left, 1 / 20));
  draw();
  keepUp(real);
}

// --- Open the gate ---

function open() {
  world = new World(scene, renderer, { fine: drawnByHand ? 256 : 512, blades: touch ? 42000 : 60000 });
  yard = new Yard(scene);
  pail = new Pail();
  hands = new Hands();
  scene.add(pail.root, hands.root);
  milk = new Milk(scene);
  cat = new Cat(scene);
  flies = new Flies(scene);
  yard.show(save.owned);
  world.sun.shadow.autoUpdate = false;
  toTitle();
  fit();
  for (let i = 0; i < 60; i++) star.update(1 / 30);
  $('start').disabled = false;
  document.activeElement?.blur();
  requestAnimationFrame((t) => { then = t; loop(t); });
}
// Get the splash on screen before the heavy lifting starts, and leave it up long enough to read.
const SPLASH = 2400;
Promise.all([...$('splash').children].map((img) => img.decode().catch(() => {}))).then(() => {
  const shown = performance.now();
  requestAnimationFrame(() => setTimeout(() => {
    open();
    const patience = new Promise((done) => setTimeout(done, 9000));
    Promise.race([dressed(), patience]).then(() => setTimeout(() => $('splash').classList.add('done'), Math.max(0, shown + SPLASH - performance.now())));
  }, 30));
});

// For automated playtests: step time by hand and read the state.
window.__game = {
  update, draw, press, release, pullPail, help,
  get morning() { return morning; }, get screen() { return screen; }, get save() { return save; }, set save(v) { save = v; },
  get info() { return renderer.info.render; },
  shadows, setLevel, tune, sound, chip, cowFor, scene, camera, look, pause, get world() { return world; },
  get level() { return LEVELS[level].name; }, get radio() { return sound.radio.now; },
};
