// One cow: sculpted body, painted coat, and all the ways she moves.
// She faces +X. The milker sits on her right, at +Z.
import * as THREE from 'three';
import { matte, mesh, clay, rig, pin, damp, clamp, lerp, scatter, V } from './kit.js';

const BONES = [
  { name: 'body', at: [0, 1.1, 0] },
  { name: 'neck', at: [0.55, 1.25, 0], parent: 'body' },
  { name: 'head', at: [0.99, 1.56, 0], parent: 'neck' },
  { name: 'jaw', at: [1.1, 1.43, 0], parent: 'head' },
  { name: 'udder', at: [-0.33, 0.88, 0], parent: 'body' },
  ...[['foreNear', 0.46, 0.2], ['foreFar', 0.46, -0.2], ['hindNear', -0.72, 0.21], ['hindFar', -0.72, -0.21]].flatMap(
    ([name, x, z]) => [
      { name, at: [x, 0.92, z], parent: 'body' },
      { name: `${name}Shin`, at: [x, 0.48, z], parent: name },
    ],
  ),
];
const bone = Object.fromEntries(BONES.map((b, i) => [b.name, i]));

const leg = (name, x, z, hind) => [
  { from: [x + (hind ? 0.04 : 0), 0.98, z * 0.95], to: [x, 0.52, z], r: hind ? [0.21, 0.092] : [0.16, 0.088], k: 0.12, bone: bone[name] },
  { from: [x, 0.5, z], to: [x, 0.14, z], r: [0.086, 0.074], k: 0.05, bone: bone[`${name}Shin`] },
  { ball: [x, 0.13, z], r: 0.088, k: 0.04, bone: bone[`${name}Shin`] },
];

const BODY = [
  { from: [-0.62, 1.13, 0], to: [0, 1.06, 0], r: [0.38, 0.43], bone: bone.body },
  { from: [0, 1.06, 0], to: [0.48, 1.13, 0], r: [0.43, 0.37], k: 0.1, bone: bone.body },
  { ball: [-0.76, 1.3, 0.16], r: 0.16, k: 0.16, bone: bone.body },
  { ball: [-0.76, 1.3, -0.16], r: 0.16, k: 0.16, bone: bone.body },
  { ball: [0.42, 1.4, 0], r: 0.15, k: 0.2, bone: bone.body },
  { from: [0.52, 1.2, 0], to: [0.98, 1.55, 0], r: [0.28, 0.18], k: 0.16, bone: bone.neck },
  { from: [0.66, 0.98, 0], to: [0.96, 1.36, 0], r: [0.07, 0.05], k: 0.14, bone: bone.neck },
  { from: [1.0, 1.61, 0], to: [1.24, 1.5, 0], r: [0.2, 0.15], k: 0.08, bone: bone.head },
  { ball: [0.97, 1.71, 0], r: 0.11, k: 0.1, bone: bone.head },
  { egg: [1.37, 1.455, 0], r: [0.15, 0.13, 0.172], k: 0.07, bone: bone.head, tint: 1 },
  { egg: [1.27, 1.365, 0], r: [0.15, 0.07, 0.115], k: 0.04, bone: bone.jaw, tint: 0.75 },
  ...leg('foreNear', 0.46, 0.2),
  ...leg('foreFar', 0.46, -0.2),
  ...leg('hindNear', -0.72, 0.21, true),
  ...leg('hindFar', -0.72, -0.21, true),
  { egg: [-0.34, 0.76, 0], r: [0.27, 0.17, 0.215], k: 0.07, bone: bone.udder, tint: 1 },
];

export const TEATS = [
  { x: -0.485, z: 0.125 }, // left hand
  { x: -0.205, z: 0.125 }, // right hand
];
const TEAT_TOP = 0.64;
export const TEAT_LENGTH = 0.15;

const PATTERN = { patches: 0, jersey: 1, belt: 2, plain: 3, points: 4 };

const COAT = {
  head: `
    uniform vec3 coatA, coatB, skin; uniform float seed; uniform int pattern;
    varying vec3 vRest; varying float vTint;
    float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    float noise3(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float edge(float v, float at) { float w = max(fwidth(v), .004); return smoothstep(at - w, at + w, v); }`,
  body: `
    vec3 p = vRest;
    float wob = noise3(p * 9. + seed) * .06;
    float mark = 0.;
    if (pattern == 0) {
      float n = noise3(p * 2.3 + seed * 7.7) * .72 + noise3(p * 5.1 + seed * 3.1) * .28;
      n += smoothstep(.62, 1.02, p.x) * .55;              // dark head, melting into the neck
      n -= smoothstep(.72, .5, p.y) * .6;                 // white socks
      n -= smoothstep(1.02, 1.1, p.x) * smoothstep(.1, .04, abs(p.z)) * smoothstep(1.44, 1.56, p.y) * .9; // blaze
      n -= smoothstep(.3, .1, length(p - vec3(-.34, .78, 0.))) * .4;
      mark = edge(n, .5);
    } else if (pattern == 1) {
      mark = smoothstep(.75, .2, p.y) * .8 + smoothstep(1.02, 1.25, p.x) * .75;
      mark = clamp(mark + (noise3(p * 14.) - .5) * .12, 0., 1.);
      mark *= 1. - smoothstep(1.2, 1.27, p.x) * .9;
    } else if (pattern == 2) {
      mark = 1. - edge(p.x + wob, -.3) * (1. - edge(p.x + wob, .3));
    } else if (pattern == 3) {
      mark = noise3(vec3(p.x * 26., p.y * 5., p.z * 26.)) * .85;
    } else {
      mark = max(edge(.3 + wob, p.y), edge(p.x + wob, 1.31));
      mark = max(mark, edge(noise3(p * 13.), .8) * step(p.x, .9));
    }
    vec3 coat = mix(coatA, coatB, mark);
    coat *= .95 + .1 * noise3(p * 34.);
    vec3 bare = mix(skin, skin * vec3(1.06, .88, .86), noise3(p * 7.));
    if (pattern == 4 && p.x > 1.) bare = coatB * 1.25;
    diffuseColor.rgb = mix(coat, bare, smoothstep(.35, .62, vTint));`,
};

let bodyShape, earShape, tuftShape;
const eyeWhite = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const dark = matte({ color: '#1d1618', roughness: 0.22 });
const nostril = matte({ color: '#7c4346' });
const strap = matte({ color: '#1f3fb4' });
const brass = matte({ color: '#e0a52c', roughness: 0.3, metalness: 0.65 });
const iron = matte({ color: '#8d9098', roughness: 0.4, metalness: 0.6 });

export class Cow {
  constructor(data) {
    const { coat } = data;
    this.data = data;
    this.voice = data.voice;
    this.root = new THREE.Group();
    this.root.scale.setScalar(coat.size);

    bodyShape ||= clay(BODY, { cell: 0.034, soft: 0.05 });
    const skinColour = coat.pattern === 'jersey' ? '#e8a98f' : '#f4a9a6';
    this.material = matte({ userData: { rim: 0.4 } }, {
      vertex: {
        head: 'attribute float tint; varying vec3 vRest; varying float vTint;',
        body: 'vRest = position; vTint = tint;',
      },
      fragment: COAT,
      uniforms: {
        coatA: { value: new THREE.Color(coat.a) }, coatB: { value: new THREE.Color(coat.b) },
        skin: { value: new THREE.Color(skinColour) },
        seed: { value: coat.seed }, pattern: { value: PATTERN[coat.pattern] },
      },
    });
    const { skin, bones } = rig(bodyShape, this.material, BONES);
    this.skin = skin;
    this.b = bones;
    this.root.add(skin);

    this.addFace(coat);
    this.addUdder(skinColour);
    this.addLegs();
    this.addTail(coat);
    this.addCollar(coat);
    if (coat.shaggy) this.addShag(coat);
    if (coat.sash) this.addSash();

    this.t = Math.random() * 20;
    this.look = 0;         // 0 facing forward, 1 looking round at the milker
    this.graze = 0;
    this.stride = 0;       // walking phase
    this.pace = 0;
    this.mood = 0.5;
    this.full = 1;
    this.lift = 0;
    this.strike = 0;
    this.jolt = 0;
    this.blink = 2;
    this.moo = 0;
    this.want = { look: 0, graze: 0, chew: 1, beat: 0.55 };
    this.squeeze = [0, 0];
    this.fill = [1, 1];
  }

  addFace(coat) {
    const { head } = this.b;
    const lidColour = coat.pattern === 'patches' || coat.pattern === 'belt' ? coat.b : coat.pattern === 'points' ? coat.a : coat.a;
    const lidMaterial = matte({ color: lidColour });
    this.lids = [];
    this.ears = [];
    for (const side of [1, -1]) {
      const eye = new THREE.Group();
      eye.rotation.y = side * -0.62;
      eye.add(mesh(new THREE.SphereGeometry(0.058, 20, 16), dark, { cast: false }));
      eye.add(mesh(new THREE.SphereGeometry(0.016, 10, 8), eyeWhite, { at: [0.045, 0.026, side * 0.018], cast: false, receive: false }));
      eye.add(mesh(new THREE.SphereGeometry(0.008, 8, 6), eyeWhite, { at: [0.053, -0.014, side * -0.012], cast: false, receive: false }));
      const lid = mesh(new THREE.SphereGeometry(0.066, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMaterial, { cast: false });
      eye.add(lid);
      for (let i = -1; i <= 1; i++) {
        const lash = mesh(new THREE.ConeGeometry(0.007, 0.05, 5), dark, { at: [0.064, 0.012, i * 0.026], turn: [i * 0.5, 0, -1.15], cast: false });
        lid.add(lash);
      }
      this.lids.push({ lid, side });
      pin(head, eye, 1.125, 1.625, side * 0.148);

      earShape ||= (() => {
        const g = clay([
          { from: [0, 0, 0.02], to: [0, 0, 0.13], r: [0.05, 0.088] },
          { from: [0, 0, 0.13], to: [0, 0, 0.27], r: [0.088, 0.028], k: 0.05 },
        ], { cell: 0.022 });
        g.scale(0.42, 1, 1);
        return g;
      })();
      const ear = new THREE.Group();
      const outer = mesh(earShape, matte({ color: coat.pattern === 'plain' || coat.pattern === 'jersey' ? coat.a : coat.b, side: THREE.DoubleSide }));
      const inner = mesh(earShape, matte({ color: '#eea39c', side: THREE.DoubleSide }), { at: [0.014, 0.0, 0.012], scale: [0.7, 0.72, 0.86], cast: false });
      ear.add(outer, inner);
      ear.scale.z = side;
      ear.userData.side = side;
      pin(head, ear, 0.98, 1.675, side * 0.13);
      this.ears.push(ear);

      if (side === 1) {
        ear.add(mesh(new THREE.BoxGeometry(0.012, 0.075, 0.062), coat.tag, { at: [0.045, -0.05, 0.17], turn: [0.1, 0, 0.1] }));
      }
      pin(head, mesh(new THREE.SphereGeometry(0.021, 10, 8), nostril, { scale: [0.55, 1, 0.8], cast: false }), 1.502, 1.485, side * 0.07);

      if (coat.horns) {
        const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 0.02, 0.16 * side), V(0.03, 0.1, 0.31 * side), V(0.05, 0.25, 0.37 * side)]);
        const g = new THREE.TubeGeometry(curve, 16, 0.036, 9);
        const p = g.attributes.position, c = V(0, 0, 0);
        for (let i = 0; i < p.count; i++) {
          const u = Math.floor(i / 10) / 16;
          curve.getPointAt(u, c);
          const thin = 1 - u * 0.86;
          p.setXYZ(i, c.x + (p.getX(i) - c.x) * thin, c.y + (p.getY(i) - c.y) * thin, c.z + (p.getZ(i) - c.z) * thin);
        }
        g.computeVertexNormals();
        pin(head, mesh(g, '#efe0bd'), 0.97, 1.745, side * 0.08);
      }
    }
  }

  addUdder(skinColour) {
    const profile = [[0.044, 0], [0.041, -0.04], [0.036, -0.09], [0.034, -0.125], [0.024, -0.145], [0.0001, -TEAT_LENGTH]];
    const shape = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 14);
    const material = matte({ color: new THREE.Color(skinColour).multiplyScalar(0.94) });
    this.teats = [...TEATS, { x: -0.44, z: -0.12 }, { x: -0.23, z: -0.12 }].map(({ x, z }) => {
      const teat = mesh(shape, material);
      return pin(this.b.udder, teat, x, TEAT_TOP, z);
    });
    this.tips = [0, 1].map((i) => {
      const tip = new THREE.Object3D();
      tip.position.y = -TEAT_LENGTH;
      this.teats[i].add(tip);
      return tip;
    });
  }

  addLegs() {
    const hoof = new THREE.CylinderGeometry(0.08, 0.102, 0.12, 14);
    const horn = matte({ color: '#3b3034', roughness: 0.6 });
    for (const [name, x, z] of [['foreNear', 0.46, 0.2], ['foreFar', 0.46, -0.2], ['hindNear', -0.72, 0.21], ['hindFar', -0.72, -0.21]]) {
      pin(this.b[`${name}Shin`], mesh(hoof, horn), x + 0.012, 0.06, z);
    }
  }

  addTail(coat) {
    this.tail = [];
    const material = matte({ color: coat.pattern === 'patches' ? coat.a : coat.pattern === 'belt' ? coat.b : coat.a });
    let parent = this.b.body;
    for (let i = 0; i < 5; i++) {
      const joint = new THREE.Group();
      if (i === 0) pin(parent, joint, -0.93, 1.4, 0);
      else { joint.position.y = -0.17; parent.add(joint); }
      joint.add(mesh(new THREE.CapsuleGeometry(0.036 - i * 0.004, 0.17, 4, 8), material, { at: [0, -0.085, 0] }));
      this.tail.push(joint);
      parent = joint;
    }
    const brush = mesh(new THREE.SphereGeometry(0.07, 12, 10), coat.shaggy ? coat.b : coat.pattern === 'points' ? coat.a : coat.b, { at: [0, -0.24, 0], scale: [0.85, 1.9, 0.85] });
    parent.add(brush);
  }

  addCollar(coat) {
    const collar = new THREE.Group();
    collar.add(mesh(new THREE.TorusGeometry(0.262, 0.024, 10, 36), strap, { turn: [0, Math.PI / 2, 0], scale: [1, 1.04, 1.6] }));
    const bell = new THREE.Group();
    const profile = [[0.02, 0.09], [0.05, 0.08], [0.062, 0.03], [0.078, -0.05], [0.086, -0.06]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
    bell.add(mesh(new THREE.LatheGeometry(profile, 18), coat.bell ? brass : iron));
    bell.add(mesh(new THREE.SphereGeometry(0.024, 10, 8), dark, { at: [0, -0.06, 0] }));
    bell.position.set(0.06, -0.36, 0);
    collar.add(bell);
    collar.rotation.z = 0.66;
    this.bell = bell;
    pin(this.b.neck, collar, 0.73, 1.36, 0);
  }

  addShag(coat) {
    // Long Highland hair, as locks hung along her sides and over her eyes.
    tuftShape ||= (() => {
      const g = new THREE.ConeGeometry(0.05, 0.34, 6, 4);
      g.translate(0, -0.17, 0);
      g.rotateX(Math.PI);
      g.translate(0, -0.34, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 0.45 + Math.pow(-p.getY(i) / 0.34, 2) * 0.05);
      g.computeVertexNormals();
      return g;
    })();
    const material = matte({ color: '#ffffff', userData: { rim: 0.5 } });
    const lay = (parent, list) => {
      const locks = new THREE.InstancedMesh(tuftShape, material, list.length);
      const o = new THREE.Object3D(), c = new THREE.Color();
      list.forEach(([x, y, z, ry, len, tilt], i) => {
        o.position.set(x, y, z);
        o.rotation.set(tilt, ry, (Math.sin(i * 7.3) * 0.12), 'YXZ');
        o.scale.set(1, len, 1);
        o.updateMatrix();
        locks.setMatrixAt(i, o.matrix);
        locks.setColorAt(i, c.set(i % 5 ? coat.a : coat.b).multiplyScalar(0.94 + ((i * 37) % 10) / 60));
      });
      locks.castShadow = locks.receiveShadow = true;
      locks.frustumCulled = false;
      parent.add(locks);
    };
    const flank = [], r = scatter(17);
    const girth = (y) => Math.sqrt(Math.max(0.02, 1 - Math.min(1, Math.abs(y + 0.03) / 0.45) ** 2)) * 0.425;
    for (let i = 0; i < 380; i++) {
      const x = -1.0 + r() * 1.62, y = -0.17 + Math.pow(r(), 0.8) * 0.5, side = i % 2 ? 1 : -1;
      if (y < 0.06 && x < 0.0 && x > -0.68) continue; // keep the udder clear
      const taper = x < -0.75 ? 1 - (-0.75 - x) * 0.9 : x > 0.35 ? 1 - (x - 0.35) * 0.55 : 1;
      const slope = y > 0.02 ? Math.atan2(girth(y - 0.24) - girth(y), 0.24) : 0;
      flank.push([x, y, side * (girth(y) * taper - 0.012), side > 0 ? 0 : Math.PI, 0.5 + r() * 0.5, -slope - 0.1]);
    }
    lay(this.b.body, flank);
    const fringe = [];
    for (let i = 0; i < 15; i++) {
      const a = (i / 14 - 0.5) * 2.5;
      fringe.push([0.0 + Math.cos(a) * 0.1, 0.235 - Math.abs(a) * 0.02, Math.sin(a) * 0.13, Math.PI / 2 - a, 0.86 + ((i * 5) % 4) / 12, -0.42]);
    }
    lay(this.b.head, fringe);
    this.shaggy = true;
  }

  addSash() {
    const sash = mesh(new THREE.TorusGeometry(0.43, 0.012, 8, 48), matte({ color: '#1f3fb4' }), { turn: [0, Math.PI / 2, 0], scale: [1, 1, 5.5] });
    pin(this.b.body, sash, 0.2, 1.09, 0);
    const rosette = new THREE.Group();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      rosette.add(mesh(new THREE.SphereGeometry(0.034, 8, 6), '#1f3fb4', { at: [Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0], scale: [1, 1, 0.4] }));
    }
    rosette.add(mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.025, 20), brass, { at: [0, 0, 0.012], turn: [Math.PI / 2, 0, 0] }));
    pin(this.b.body, rosette, 0.2, 1.22, 0.45);
    rosette.rotation.x = -0.25;
  }

  // World position of the end of a teat.
  tip(hand, out) { return this.tips[hand].getWorldPosition(out); }
  // World position of the middle of a teat, where the hand goes.
  grip(hand, out) {
    out.set(0, -TEAT_LENGTH * 0.42, 0);
    return this.teats[hand].localToWorld(out);
  }
  mouth(out) {
    out.set(0.46, -0.06, 0);
    return this.b.head.localToWorld(out);
  }

  update(dt) {
    this.t += dt;
    const t = this.t, b = this.b, w = this.want;
    this.look = damp(this.look, w.look, 3.2, dt);
    this.graze = damp(this.graze, w.graze, 2.4, dt);
    this.jolt = damp(this.jolt, 0, 5, dt);
    this.moo = Math.max(0, this.moo - dt);

    // Body: breathing, walking, and the wobble when she is startled.
    const walk = clamp(this.pace);
    const s = this.stride;
    const breath = Math.sin(t * 1.7) * 0.007;
    b.body.scale.set(1, 1 + breath, 1 + breath * 1.6);
    b.body.position.y = b.body.userData.rest.y + Math.abs(Math.sin(s)) * 0.028 * walk + Math.sin(this.jolt * 9) * this.jolt * 0.035;
    b.body.rotation.x = Math.sin(s) * 0.025 * walk;
    b.body.rotation.z = Math.sin(this.jolt * 14) * this.jolt * 0.03;

    const swing = (name, phase) => {
      const a = Math.sin(s + phase);
      b[name].rotation.set(0, 0, a * 0.42 * walk);
      b[`${name}Shin`].rotation.z = -Math.max(0, Math.cos(s + phase)) * 0.7 * walk;
    };
    swing('foreNear', 0); swing('hindFar', 0.35); swing('foreFar', Math.PI); swing('hindNear', Math.PI + 0.35);

    // The kick: hoof up and trembling, then through.
    const up = this.lift, through = this.strike;
    if (up > 0.001 || through > 0.001) {
      const shake = Math.sin(t * 38) * 0.035 * up * (1 - through);
      b.hindNear.rotation.z += up * 0.62 + shake + through * 0.47;
      b.hindNear.rotation.x -= up * 0.2 + through * 0.14;
      b.hindNearShin.rotation.z += -up * 0.95 + through * 0.8;
    }

    // Head: forward, down in the grass, or round to see what you are up to.
    const idle = Math.sin(t * 0.7) * 0.05;
    const mooing = Math.sin(clamp(this.moo / 1.1) * Math.PI);
    const g = this.graze, l = this.look * (1 - g);
    b.neck.rotation.set(0, -l * 0.78, -g * 1.22 + idle * 0.5 + l * 0.02 + mooing * 0.12 + Math.sin(s * 2) * 0.04 * walk, 'YZX');
    b.head.rotation.set(l * 0.1 + Math.sin(t * 0.43) * 0.05 * l, -l * 0.98, g * 0.42 + idle - l * 0.12 + mooing * 0.22, 'YZX');

    // Chewing keeps the beat she likes to be milked to.
    const chew = (t / w.beat) * Math.PI;
    b.jaw.position.copy(b.jaw.userData.rest);
    b.jaw.position.y -= (Math.max(0, Math.sin(chew)) * 0.016 * w.chew) + mooing * 0.05;
    b.jaw.position.z += Math.cos(chew) * 0.02 * w.chew;
    b.jaw.rotation.z = -mooing * 0.35;

    // Face: ears and eyelids carry her mood.
    const cross = clamp((0.4 - this.mood) / 0.4), glad = clamp((this.mood - 0.6) / 0.4);
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 1.6 + Math.random() * 3.6;
    const shut = this.blink < 0 ? 1 : 0;
    for (const { lid, side } of this.lids) {
      const droop = lerp(0.1 + glad * 0.62 + cross * 0.42, 1.5, shut);
      lid.rotation.set(side * cross * -0.55, 0, -droop + 0.34, 'XZY');
    }
    for (const ear of this.ears) {
      const side = ear.userData.side;
      const flick = Math.max(0, Math.sin(t * 0.9 + side * 2) - 0.93) * 14 * Math.sin(t * 30);
      ear.rotation.set(side * (0.12 + cross * 0.7 + flick * 0.25 - glad * 0.1), side * -0.25, 0);
    }

    // Tail: lazy when content, lashing when not.
    const lash = 0.13 + cross * 0.5 + up * 0.3;
    this.tail.forEach((joint, i) => {
      const lag = t * (1.7 + cross * 4) - i * 0.55;
      joint.rotation.x = Math.sin(lag) * lash * (i ? 0.75 : 0.5);
      joint.rotation.z = i === 0 ? -0.24 - walk * 0.15 : 0.05;
    });
    this.bell.rotation.z = -0.66 + Math.sin(t * 6) * 0.1 * walk;
    this.bell.rotation.x = Math.sin(t * 7 + 1) * (0.25 * walk + this.jolt * 0.5);

    // Udder: round when full, slack when dry. Teats plump up as they refill.
    const f = this.full;
    b.udder.scale.set(lerp(0.88, 1.06, f), lerp(0.76, 1.08, f), lerp(0.84, 1.08, f));
    b.udder.rotation.x = Math.sin(s) * 0.06 * walk;
    for (let i = 0; i < 2; i++) {
      const press = this.squeeze[i], plump = this.fill[i];
      const wide = lerp(0.74, 1.14, plump) * (1 - press * 0.16);
      const inv = 1 / b.udder.scale.y;
      this.teats[i].scale.set(wide, (1 + press * 0.14 + plump * 0.04) * inv, wide);
    }
  }
}
