// Things within arm's reach: the pail, your hands, the churns, and what you buy at the shop.
import * as THREE from 'three';
import { matte, mesh, clay, canvasTexture, damp, lerp, clamp, ease, scatter, V } from './kit.js';

export const PAIL_HOME = V(-0.345, 0, 0.215);
const CHURN = V(-1.72, 0, -0.95);

const enamel = matte({ color: '#fbfdfa', roughness: 0.22 });
const cobalt = matte({ color: '#1f3fb4', roughness: 0.25 });
const steel = matte({ color: '#b9c2cc', roughness: 0.35, metalness: 0.55 });
export const milkWhite = matte({ color: '#fffdf6', roughness: 0.3, emissive: '#fff6e6', emissiveIntensity: 0.12, userData: { rim: 0.2 } });

const lathe = (points, segments = 40) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);

export class Pail {
  constructor() {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.body.add(mesh(lathe([[0.0001, 0.012], [0.128, 0.012], [0.134, 0.02], [0.186, 0.262]]), enamel));
    this.body.add(mesh(lathe([[0.18, 0.262], [0.127, 0.026], [0.0001, 0.022]]), matte({ color: '#8fa6cc', roughness: 0.3 }), { cast: false }));
    this.body.add(mesh(new THREE.TorusGeometry(0.184, 0.0095, 10, 48), cobalt, { at: [0, 0.264, 0], turn: [Math.PI / 2, 0, 0] }));
    this.body.add(mesh(new THREE.TorusGeometry(0.131, 0.008, 8, 40), cobalt, { at: [0, 0.016, 0], turn: [Math.PI / 2, 0, 0] }));
    this.body.add(mesh(new THREE.TorusGeometry(0.187, 0.006, 8, 30, Math.PI), steel, { at: [0, 0.24, 0], turn: [-1.92, 0, 0] }));
    for (const s of [1, -1]) this.body.add(mesh(new THREE.SphereGeometry(0.017, 10, 8), cobalt, { at: [s * 0.187, 0.24, 0] }));

    this.milk = new THREE.Group();
    this.surface = mesh(new THREE.CircleGeometry(1, 40), milkWhite, { turn: [-Math.PI / 2, 0, 0], cast: false });
    this.milk.add(this.surface);
    const bubble = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const froth = matte({ color: '#ffffff', roughness: 0.5 });
    this.foam = Array.from({ length: 26 }, (_, i) => {
      const a = i * 2.4, r = i < 15 ? 0.82 + (i % 3) * 0.05 : 0.2 + ((i * 7) % 10) / 20;
      const b = mesh(bubble, froth, { at: [Math.cos(a) * r, 0, Math.sin(a) * r], cast: false });
      b.userData.size = 0.045 + ((i * 11) % 7) / 90;
      this.milk.add(b);
      return b;
    });
    this.rings = Array.from({ length: 8 }, () => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 28), new THREE.MeshBasicMaterial({ color: '#c9d2dc', transparent: true, opacity: 0, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.002;
      ring.userData.age = 1;
      this.milk.add(ring);
      return ring;
    });
    this.body.add(this.milk);
    this.root.position.copy(PAIL_HOME);
    this.level = 0;
    this.froth = 0;
    this.away = 0;
    this.kicked = 0;
    this.pouring = null;
  }

  get surfaceY() { return this.root.position.y + this.milk.position.y * this.body.scale.y; }
  get radius() { return this.milk.scale.x; }

  hit(x, z) {
    const ring = this.rings.find((r) => r.userData.age >= 1);
    if (ring) {
      const s = this.milk.scale.x;
      ring.position.x = clamp((x - this.root.position.x) / s, -0.8, 0.8);
      ring.position.z = clamp((z - this.root.position.z) / s, -0.8, 0.8);
      ring.userData.age = 0;
    }
    this.froth = Math.min(1, this.froth + 0.012);
  }

  update(dt, fill, isAway) {
    this.level = damp(this.level, fill, 7, dt);
    const l = clamp(this.level);
    this.milk.visible = l > 0.004;
    this.milk.position.y = lerp(0.03, 0.238, l);
    this.milk.scale.setScalar(lerp(0.13, 0.18, l));
    this.froth = damp(this.froth, l > 0.02 ? 0.35 : 0, 0.25, dt);
    this.foam.forEach((b, i) => {
      const s = b.userData.size * clamp(this.froth * 1.7 - (i % 5) * 0.12);
      b.scale.set(s, s * 0.55, s);
      b.visible = s > 0.002;
    });
    for (const ring of this.rings) {
      ring.userData.age = Math.min(1, ring.userData.age + dt * 2.2);
      const a = ring.userData.age;
      ring.scale.setScalar(0.05 + a * 0.45);
      ring.material.opacity = (1 - a) * 0.75;
    }

    this.away = damp(this.away, isAway ? 1 : 0, isAway ? 16 : 9, dt);
    this.kicked = Math.max(0, this.kicked - dt * 1.15);
    const k = 1 - this.kicked, tumble = this.kicked > 0 ? Math.sin(k * Math.PI) : 0;
    this.root.position.set(
      PAIL_HOME.x + this.away * 0.05 + tumble * 0.34,
      this.away * 0.07 + Math.abs(Math.sin(k * Math.PI * 2)) * tumble * 0.2,
      PAIL_HOME.z + this.away * 0.62 + tumble * 0.3,
    );
    // Tipped towards you, as if held between your knees, so you can watch it fill.
    this.root.position.y += 0.032;
    this.body.rotation.set(0.27 - this.away * 0.12, 0, this.kicked > 0 ? -tumble * 1.25 : 0);

    if (this.pouring !== null) {
      this.pouring += dt / 2.0;
      const p = this.pouring;
      const go = ease(clamp(p / 0.36)), back = ease(clamp((p - 0.74) / 0.26));
      const there = go - back;
      this.body.rotation.x *= 1 - there;
      this.root.position.lerpVectors(PAIL_HOME, V(CHURN.x + 0.24, 0.98, CHURN.z + 0.12), there);
      this.root.position.y += Math.sin(clamp(there) * Math.PI) * 0.3;
      this.body.rotation.z = ease(clamp((p - 0.34) / 0.14)) * (1 - back) * 1.85;
      if (p >= 1) this.pouring = null;
    }
  }
}

// --- Hands ----------------------------------------------------------------

const palmParts = [
  { from: [0.056, 0.036, 0.03], to: [0.056, -0.05, 0.034], r: [0.034, 0.03] },
  { from: [0.05, 0.0, 0.052], to: [0.05, -0.02, 0.058], r: [0.034, 0.034], k: 0.03 },
  { from: [0.056, 0.0, 0.05], to: [0.115, -0.012, 0.16], r: [0.036, 0.03], k: 0.03 },
  { from: [0.044, 0.046, 0.05], to: [-0.006, 0.054, 0.063], r: [0.02, 0.0175], k: 0.02 },
  { from: [-0.006, 0.054, 0.063], to: [-0.044, 0.046, 0.044], r: [0.0175, 0.0145], k: 0.01 },
];
const fingerParts = (() => {
  const at = (deg, y) => [Math.cos((deg * Math.PI) / 180) * 0.052, y, Math.sin((deg * Math.PI) / 180) * 0.052];
  const stops = [15, -35, -85, -135, -180, -218];
  return stops.slice(0, -1).map((a, i) => ({ from: at(a, 0), to: at(stops[i + 1], 0), r: [0.0172 - i * 0.0006, 0.0166 - i * 0.0006], k: 0.008 }));
})();

export class Hands {
  constructor() {
    this.skin = matte({ color: '#c78661', userData: { rim: 0.45 } });
    const nail = matte({ color: '#f0c3a8', roughness: 0.4 });
    const gingham = canvasTexture(64, 64, (c) => {
      c.fillStyle = '#f7faff'; c.fillRect(0, 0, 64, 64);
      c.fillStyle = 'rgba(31,63,180,.62)';
      c.fillRect(0, 0, 32, 64); c.fillRect(0, 0, 64, 32);
    }, { repeat: [7, 27] });
    const cuffCloth = gingham.clone();
    cuffCloth.repeat.set(8, 2);
    const cloth = matte({ map: gingham }), cuff = matte({ map: cuffCloth });
    const palm = clay(palmParts, { cell: 0.0088 }), finger = clay(fingerParts, { cell: 0.0062 });
    const forearm = new THREE.CylinderGeometry(0.046, 0.032, 0.34, 18).rotateX(Math.PI / 2).translate(0, 0, 0.17);
    const sleeve = new THREE.CylinderGeometry(0.098, 0.06, 2.6, 22, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.55);
    const roll = lathe([[0.05, -0.052], [0.068, -0.055], [0.078, -0.03], [0.078, 0.03], [0.07, 0.052], [0.05, 0.05]], 24).rotateX(Math.PI / 2).translate(0, 0, 0.27);

    this.root = new THREE.Group();
    this.corner = V(0, 0, 0);
    this.hands = [-1, 1].map((side) => {
      const hand = new THREE.Group();
      hand.scale.set(1.3 * side, 1.3, 1.3);
      hand.add(mesh(palm, this.skin));
      hand.add(mesh(new THREE.SphereGeometry(0.0095, 10, 8), nail, { at: [-0.045, 0.053, 0.055], scale: [1.1, 0.5, 0.9], cast: false }));
      const fingers = [0, 1, 2, 3].map((i) => {
        const f = mesh(finger, this.skin, { at: [0, 0.03 - i * 0.0275, 0] });
        hand.add(f);
        return f;
      });
      const wrist = new THREE.Object3D();
      wrist.position.set(0.11, -0.011, 0.15);
      hand.add(wrist);
      const arm = new THREE.Group();
      arm.add(mesh(forearm, this.skin), mesh(sleeve, cloth), mesh(roll, cuff));
      this.root.add(hand, arm);
      return { side, hand, fingers, wrist, arm, squeeze: 0, target: V(0, 0, 0), out: 1 };
    });
  }

  gloves(on) { this.skin.color.set(on ? '#ffc21f' : '#c78661'); }

  // squeeze: 0 or 1 for each hand. away: 0 when hands are on the cow, 1 when out of the way.
  // camera: arms always run off the bottom corners of the picture, whatever its shape.
  update(dt, cow, held, away, camera) {
    this.hands.forEach((h, i) => {
      h.squeeze = damp(h.squeeze, held[i] ? 1 : 0, held[i] ? 22 : 12, dt);
      h.out = damp(h.out, away, 5, dt);
      cow.grip(i, h.target);
      const s = h.squeeze;
      const p = h.hand.position.copy(h.target);
      p.y += 0.022 - s * 0.034 - h.out * 0.5;
      p.z += h.out * 1.1;
      p.x += h.side * h.out * 0.5;
      h.hand.rotation.set(-s * 0.05, h.side * -0.12, h.side * (-0.08 + s * 0.05));
      h.fingers.forEach((f, n) => {
        const mine = clamp(s * 1.9 - n * 0.26);   // top finger closes first
        const open = lerp(1.17, 0.93, mine);
        f.scale.set(open, 1.04, open);
      });
      h.hand.updateMatrixWorld(true);
      h.wrist.getWorldPosition(h.arm.position);
      this.corner.set(h.side * 0.82, -1.3, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(0.95).add(camera.position);
      h.arm.lookAt(this.corner);
      h.arm.scale.z = Math.max(1, h.arm.position.distanceTo(this.corner) / 2.3);
    });
  }
}

// --- The yard ---------------------------------------------------------------

function churn(open) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0.0001, 0], [0.2, 0], [0.21, 0.02], [0.21, 0.46], [0.19, 0.52], [0.125, 0.62], [0.12, 0.7], [0.155, 0.74], [0.15, 0.755], [0.11, 0.72], [0.1, 0.62]], 34), steel));
  g.add(mesh(new THREE.TorusGeometry(0.211, 0.011, 8, 36), steel, { at: [0, 0.1, 0], turn: [Math.PI / 2, 0, 0] }));
  g.add(mesh(new THREE.CylinderGeometry(0.2125, 0.2125, 0.11, 36, 1, true), cobalt, { at: [0, 0.31, 0] }));
  for (const s of [1, -1]) g.add(mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 18, Math.PI), steel, { at: [s * 0.15, 0.59, 0], turn: [0, 0, s * -1.05] }));
  if (!open) g.add(mesh(lathe([[0.0001, 0.05], [0.06, 0.05], [0.07, 0.035], [0.15, 0.03], [0.155, 0], [0.0001, 0]], 30), steel, { at: [0, 0.75, 0] }));
  return g;
}

export class Yard {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    const put = (o, x, y, z, turn = 0) => { o.position.set(x, y, z); o.rotation.y = turn; this.root.add(o); return o; };
    put(churn(true), CHURN.x, 0, CHURN.z, 0.4);
    put(churn(false), -2.24, 0, -1.2, 1.1);
    put(churn(false), -2.06, 0, -0.74, 0.2);

    const straw = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#d9a83f'; c.fillRect(0, 0, 128, 128);
      const r = scatter(3);
      for (let i = 0; i < 700; i++) {
        c.strokeStyle = ['#f3cf6a', '#b98526', '#e9bd52', '#caa03a'][i % 4];
        const x = r() * 128, y = r() * 128;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 8 + r() * 10, y + r() * 5 - 2.5); c.stroke();
      }
    });
    const bale = (map) => {
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(0.95, 0.42, 0.48, 1, 1, 1), matte({ map })));
      for (const x of [-0.24, 0.24]) g.add(mesh(new THREE.BoxGeometry(0.02, 0.43, 0.49), matte({ color: '#1f3fb4' }), { at: [x, 0, 0] }));
      return g;
    };
    put(bale(straw), 2.1, 0.21, -1.35, 0.25);
    put(bale(straw), 2.95, 0.21, -1.15, -0.35);
    put(bale(straw), 2.45, 0.63, -1.28, 0.05);

    this.extra = {};
    const radio = new THREE.Group();
    radio.add(mesh(new THREE.BoxGeometry(0.34, 0.22, 0.13), matte({ color: '#d8432f', roughness: 0.45 })));
    radio.add(mesh(new THREE.CylinderGeometry(0.073, 0.073, 0.02, 24), '#f7ead0', { at: [-0.075, -0.005, 0.066], turn: [Math.PI / 2, 0, 0] }));
    radio.add(mesh(new THREE.BoxGeometry(0.11, 0.05, 0.02), '#f7ead0', { at: [0.085, 0.045, 0.064] }));
    for (const x of [0.055, 0.115]) radio.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 12), '#26242b', { at: [x, -0.045, 0.07], turn: [Math.PI / 2, 0, 0] }));
    radio.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.36, 6), steel, { at: [0.13, 0.27, 0], turn: [0, 0, -0.35] }));
    this.extra.radio = put(radio, -2.06, 0.92, -0.74, 0.5);

    const hay = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#6d9a35'; c.fillRect(0, 0, 128, 128);
      const r = scatter(8);
      for (let i = 0; i < 700; i++) {
        c.fillStyle = i % 23 === 0 ? '#e58bc0' : ['#8fbf48', '#4f7f28', '#a8cf5c'][i % 3];
        c.fillRect(r() * 128, r() * 128, i % 23 === 0 ? 5 : 9, i % 23 === 0 ? 5 : 2);
      }
    });
    this.extra.clover = put(bale(hay), 1.75, 0.21, -1.85, -0.2);

    const balm = new THREE.Group();
    balm.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 26), '#7cc9a6', { at: [0, 0.035, 0] }));
    balm.add(mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.022, 26), '#fbfdfa', { at: [0, 0.08, 0] }));
    this.extra.balm = put(balm, 0.36, 0, 0.62);

    const strip = new THREE.Group();
    const curl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => V(Math.cos(i * 1.1) * 0.03, -i * 0.045, Math.sin(i * 1.1) * 0.03))), 40, 0.016, 5);
    strip.add(mesh(curl, matte({ color: '#eab83c', roughness: 0.3 })));
    this.extra.ribbon = put(strip, 1.68, 1.12, -2.2);
  }

  show(owned) {
    for (const [id, thing] of Object.entries(this.extra)) thing.visible = owned.includes(id);
  }

  update(t, beat, playing) {
    const r = this.extra.radio;
    if (r.visible && playing) r.scale.y = 1 + Math.max(0, Math.sin((t / beat) * Math.PI * 2)) * 0.07;
  }
}
