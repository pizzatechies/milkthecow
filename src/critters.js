// The barn cat, who wants milk, and the flies, who want a word with the cow.
import * as THREE from 'three';
import { matte, mesh, clay, rig, pin, damp, clamp, lerp, V } from './kit.js';

const CAT_BONES = [
  { name: 'body', at: [0, 0.1, 0] },
  { name: 'head', at: [0.07, 0.31, 0], parent: 'body' },
];
const CAT = [
  { egg: [-0.05, 0.1, 0], r: [0.125, 0.1, 0.108] },
  { from: [-0.03, 0.13, 0], to: [0.055, 0.27, 0], r: [0.092, 0.062], k: 0.06 },
  { ball: [0.075, 0.19, 0], r: 0.058, k: 0.05, tint: 1 },
  { from: [0.09, 0.19, 0.036], to: [0.105, 0.03, 0.04], r: [0.032, 0.026], k: 0.03 },
  { from: [0.09, 0.19, -0.036], to: [0.105, 0.03, -0.04], r: [0.032, 0.026], k: 0.03 },
  { ball: [0.122, 0.022, 0.041], r: 0.028, k: 0.015, tint: 1 },
  { ball: [0.122, 0.022, -0.041], r: 0.028, k: 0.015, tint: 1 },
  { egg: [0.09, 0.385, 0], r: [0.092, 0.08, 0.1], k: 0.03, bone: 1 },
  { egg: [0.165, 0.356, 0.024], r: [0.032, 0.026, 0.032], k: 0.02, bone: 1, tint: 1 },
  { egg: [0.165, 0.356, -0.024], r: [0.032, 0.026, 0.032], k: 0.02, bone: 1, tint: 1 },
];
// Beside her front leg, clear of your sleeve: a good long squirt from the udder.
const SPOT = V(1.23, 0, 0.42), OFF = V(2.6, 0, -0.5);

export class Cat {
  constructor(scene) {
    this.root = new THREE.Group();
    this.hop = new THREE.Group();
    this.root.add(this.hop);
    const material = matte({ userData: { rim: 0.45 } }, {
      vertex: { head: 'attribute float tint; varying vec3 vRest; varying float vTint;', body: 'vRest = position; vTint = tint;' },
      fragment: {
        head: 'varying vec3 vRest; varying float vTint;',
        body: `
          float band = sin((vRest.y > .32 ? vRest.x * 1.0 + abs(vRest.z) * .55 : vRest.y * 1.1 - vRest.x * .5) * 105.);
          vec3 fur = mix(vec3(.88, .43, .1), vec3(.66, .25, .05), smoothstep(.15, .5, band) * .8);
          diffuseColor.rgb = mix(fur, vec3(.97, .93, .86), smoothstep(.4, .6, vTint));`,
      },
    });
    const { skin, bones } = rig(clay(CAT, { cell: 0.0125, soft: 0.02 }), material, CAT_BONES);
    this.hop.add(skin);
    this.b = bones;
    const ginger = matte({ color: '#e0701c' }), pink = matte({ color: '#f29b98' });
    const black = matte({ color: '#171416', roughness: 0.2 }), green = matte({ color: '#a7d84a', roughness: 0.25 });
    const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (const s of [1, -1]) {
      const ear = new THREE.Group();
      ear.add(mesh(new THREE.ConeGeometry(0.036, 0.075, 4, 1), ginger, { turn: [0, 0.4, 0], scale: [0.6, 1, 1] }));
      ear.add(mesh(new THREE.ConeGeometry(0.023, 0.052, 4, 1), pink, { at: [0.011, -0.007, 0], turn: [0, 0.4, 0], scale: [0.6, 1, 1], cast: false }));
      ear.rotation.x = s * 0.36;
      pin(bones.head, ear, 0.082, 0.468, s * 0.058);
      const eye = new THREE.Group();
      eye.add(mesh(new THREE.SphereGeometry(0.0205, 16, 12), green, { cast: false }));
      eye.add(mesh(new THREE.SphereGeometry(0.0155, 14, 10), black, { at: [0.0083, 0, 0], cast: false }));
      eye.add(mesh(new THREE.SphereGeometry(0.0046, 8, 6), shine, { at: [0.022, 0.007, 0.002], cast: false }));
      eye.rotation.y = -s * 0.32;
      pin(bones.head, eye, 0.158, 0.4, s * 0.041);
    }
    pin(bones.head, mesh(new THREE.SphereGeometry(0.0095, 10, 8), pink, { scale: [0.8, 0.8, 1.2], cast: false }), 0.195, 0.373, 0);
    this.maw = mesh(new THREE.SphereGeometry(0.021, 14, 10), matte({ color: '#a83440' }), { cast: false });
    pin(bones.head, this.maw, 0.178, 0.332, 0);
    this.tail = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(-0.08, 0.0, 0.05), V(-0.1, 0.06, 0.12), V(-0.05, 0.15, 0.15), V(-0.08, 0.23, 0.14)]), 24, 0.021, 9), ginger);
    pin(bones.body, this.tail, -0.13, 0.06, 0);
    this.root.visible = false;
    this.root.position.copy(OFF);
    this.root.scale.setScalar(1.08);
    scene.add(this.root);
    this.here = 0;
    this.open = 0;
    this.gulp = 0;
    this.t = 0;
  }

  mouth(out) { return this.maw.getWorldPosition(out); }

  update(dt, wanted) {
    this.t += dt;
    this.here = clamp(this.here + (wanted ? dt : -dt) / 1.1);
    this.root.visible = this.here > 0.001;
    if (!this.root.visible) return;
    const moving = this.here < 1;
    this.root.position.lerpVectors(OFF, SPOT, this.here);
    // +X is forward: trot in towards the cow, sit down facing the milker, trot out again.
    const facing = moving ? (wanted ? Math.PI + 0.52 : 0.52) : Math.PI + 0.95;
    this.root.rotation.y = damp(this.root.rotation.y, facing, 9, dt);
    this.hop.position.y = moving ? Math.abs(Math.sin(this.here * Math.PI * 4)) * 0.07 : 0;
    this.hop.rotation.z = moving ? Math.cos(this.here * Math.PI * 8) * 0.12 : 0;
    this.gulp = Math.max(0, this.gulp - dt);
    this.open = damp(this.open, !moving ? 0.55 + 0.45 * Math.sin(this.t * 5) ** 2 : 0, 10, dt);
    this.maw.scale.set(0.5, 0.2 + this.open * 0.95, 0.75);
    this.b.head.rotation.z = lerp(0, 0.3, this.open) + (this.gulp > 0 ? Math.sin(this.gulp * 26) * 0.1 : 0);
    this.b.head.rotation.x = Math.sin(this.t * 1.7) * 0.07;
    this.tail.rotation.x = Math.sin(this.t * 2.6) * 0.22;
  }
}

const PERCH = [V(0.16, 1.2, 0.5), V(-0.42, 1.32, 0.47), V(0.5, 1.33, 0.44), V(-0.02, 1.42, 0.36)];

export class Flies {
  constructor(scene) {
    const body = matte({ color: '#1c1a24', roughness: 0.35 }), eyes = matte({ color: '#e2413a', roughness: 0.3 });
    const wing = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
    this.pool = [0, 1, 2].map(() => {
      const g = new THREE.Group();
      g.add(mesh(new THREE.SphereGeometry(0.026, 12, 10), body, { scale: [1.35, 1, 1] }));
      g.add(mesh(new THREE.SphereGeometry(0.018, 10, 8), body, { at: [0.036, 0.004, 0] }));
      for (const s of [1, -1]) g.add(mesh(new THREE.SphereGeometry(0.0105, 8, 6), eyes, { at: [0.044, 0.01, s * 0.011] }));
      const wings = [1, -1].map((s) => {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.036, 14).scale(0.62, 1, 1).translate(0, 0.036, 0), wing);
        w.position.set(-0.004, 0.018, s * 0.008);
        w.userData.s = s;
        g.add(w);
        return w;
      });
      g.visible = false;
      scene.add(g);
      return { g, wings, id: null, spot: 0, life: 0, gone: 0 };
    });
    this.t = 0;
  }

  land(fly) {
    const f = this.pool.find((x) => x.id === null) || this.pool[0];
    Object.assign(f, { id: fly.id, spot: fly.spot, life: 0, gone: 0 });
    f.g.visible = true;
  }
  leave(id) {
    const f = this.pool.find((x) => x.id === id);
    if (f) { f.id = null; f.gone = 0.0001; }
  }
  clear() { this.pool.forEach((f) => { if (f.id !== null) this.leave(f.id); }); }
  active() { return this.pool.filter((f) => f.id !== null); }

  update(dt) {
    this.t += dt;
    for (const f of this.pool) {
      if (!f.g.visible) continue;
      f.life += dt;
      const base = PERCH[f.spot], t = this.t * 5 + f.spot * 2;
      const settle = clamp(f.life / 0.9);
      const wide = lerp(0.9, 0.1, settle);
      f.g.position.set(
        base.x + Math.sin(t) * wide,
        base.y + Math.sin(t * 1.7 + 1) * wide * 0.6 + (1 - settle) * 0.5,
        base.z + 0.05 + Math.abs(Math.cos(t * 0.8)) * 0.07 + (1 - settle) * 0.5,
      );
      f.g.rotation.y = Math.cos(t) > 0 ? 0.3 : Math.PI - 0.3;
      if (f.gone) {
        f.gone += dt;
        f.g.position.add(V(f.gone * 2.2, f.gone * 2.6, f.gone * 0.8));
        if (f.gone > 1.1) { f.g.visible = false; f.gone = 0; }
      }
      f.wings.forEach((w) => { w.rotation.set(w.userData.s * (0.75 + Math.sin(this.t * 90) * 0.55), 0, 0.35); });
    }
  }
}
