// Things within arm's reach: the pail, your hands, the churns, and what you buy at the shop.
import * as THREE from 'three';
import { STATIONS } from './radio.js';
import { matte, mesh, clay, canvasTexture, damp, lerp, clamp, ease, glue, scatter, V, NOISE, surface, speckle, shade, blend } from './kit.js';

export const PAIL_HOME = V(-0.345, 0, 0.215);
const CHURN = V(-1.72, 0, -0.95);

const enamel = matte({ color: '#f1f1ea', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, userData: { rim: 0.1 } }, {
  vertex: { head: 'varying vec3 vPot;', body: 'vPot = position;' },
  // Chipped along the foot, where it has been put down on stones for forty years.
  fragment: { head: `varying vec3 vPot; ${NOISE}`, body: `
    float chip = smoothstep(.9, .93, n3(vPot * 46.) * .8 + n3(vPot * 110.) * .2 + .2 * smoothstep(.045, .0, vPot.y) + .13 * smoothstep(.252, .264, vPot.y));
    diffuseColor.rgb = mix(diffuseColor.rgb * (.94 + .06 * n3(vPot * 12.)), vec3(.05, .035, .035), chip);` },
});
const cobalt = matte({ color: '#1a37a6', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
const steel = matte({ color: '#a9b0b8', roughness: 0.34, metalness: 1, userData: { rim: 0.05 } }, {
  vertex: { head: 'varying vec3 vTin;', body: 'vTin = position;' },
  fragment: { head: `varying vec3 vTin; ${NOISE}`,
    body: 'float worn = n3(vTin * 15.) * .6 + n3(vTin * vec3(50., 7., 50.)) * .4; diffuseColor.rgb *= .72 + .4 * worn;',
    rough: 'roughnessFactor = mix(.2, .58, smoothstep(.25, .75, worn));',
    bump: 'rise = n3(vTin * 21.) * .0035;' },
});
export const milkWhite = matte({ color: '#fffaf0', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#fff1dc', emissiveIntensity: 0.1, userData: { rim: 0.1 } });

const dark = matte({ color: '#1b1a1f', roughness: 0.5 });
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
    this.skin = matte({ color: '#c39378', roughness: 0.56, userData: { rim: 0.12 } }, {
      vertex: { head: 'varying vec3 vHand;', body: 'vHand = position;' },
      fragment: { head: `varying vec3 vHand; ${NOISE}`,
        body: 'float blush = n3(vHand * 38.); diffuseColor.rgb *= mix(vec3(.86, .82, .8), vec3(1.1, .98, .94), blush); diffuseColor.rgb *= .9 + .16 * n3(vHand * 260.);',
        bump: 'rise = n3(vHand * vec3(170., 420., 170.)) * .0011 + n3(vHand * 480.) * .0004;',
        // Blood under the skin: the edge of the shade glows a little red.
        glow: 'vec3 toSun = normalize((viewMatrix * vec4(sunBeam, 0.)).xyz); float wrap = dot(normal, toSun); outgoingLight += diffuseColor.rgb * vec3(.3, .07, .04) * sunTint * smoothstep(-.5, .0, wrap) * smoothstep(.45, .0, wrap) * 1.2;' },
    });
    const nail = matte({ color: '#dba78c', roughness: 0.3 });
    const gingham = canvasTexture(64, 64, (c) => {
      c.fillStyle = '#f7faff'; c.fillRect(0, 0, 64, 64);
      c.fillStyle = 'rgba(31,63,180,.62)';
      c.fillRect(0, 0, 32, 64); c.fillRect(0, 0, 64, 32);
    }, { repeat: [7, 27] });
    const cuffCloth = gingham.clone();
    cuffCloth.repeat.set(8, 2);
    const woven = { vertex: { head: 'varying vec2 vCloth;', body: 'vCloth = uv;' }, fragment: { head: `varying vec2 vCloth; ${NOISE}`,
      body: 'vec2 yarn = vCloth * vec2(420., 1500.); float knit = sin(yarn.x) * sin(yarn.y); diffuseColor.rgb *= .84 + .1 * knit + .12 * n2(vCloth * vec2(30., 90.));',
      bump: 'rise = n2(vCloth * vec2(9., 26.)) * .012 + n2(vCloth * vec2(23., 40.) + 5.) * .004;' } };
    const cloth = matte({ map: gingham, roughness: 0.92, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color('#8fa6dd') }, woven), cuff = matte({ map: cuffCloth, roughness: 0.92 }, woven);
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

  gloves(on) { this.skin.color.set(on ? '#e8a313' : '#c39378');
    this.skin.roughness = on ? 0.32 : 0.56; }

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
    const still = put(new THREE.Group(), 0, 0, 0);
    const stand = (o, x, y, z, turn) => still.add(put(o, x, y, z, turn));
    stand(churn(true), CHURN.x, 0, CHURN.z, 0.4);
    stand(churn(false), -2.24, 0, -1.2, 1.1);
    stand(churn(false), -2.06, 0, -0.74, 0.2);

    // Bales: thousands of stalks, drawn as relief, with loose ends sticking out.
    const stalks = (colours, dark, flower) => {
      const size = 256, high = new Float32Array(size * size), which = new Uint8Array(size * size), r = scatter(3);
      for (let k = 0; k < 2600; k++) {
        let x = r() * size, y = r() * size;
        const a = (r() - 0.5) * 0.9, long = 14 + r() * 34, up = r(), c = Math.floor(r() * colours.length);
        for (let i = 0; i < long; i++) {
          x += Math.cos(a); y += Math.sin(a);
          const at = ((Math.floor(y) + size) % size) * size + ((Math.floor(x) + size) % size);
          if (up > high[at]) { high[at] = up; which[at] = c; }
        }
      }
      const shades = colours.map(shade), low = shade(dark), petal = shade(flower || colours[0]), n = speckle(6);
      return matte({ ...surface(size, (u, v, o) => {
        const at = Math.min(size - 1, Math.floor(v * size)) * size + Math.min(size - 1, Math.floor(u * size));
        o.c = blend(low, shades[which[at]], 0.12 + 0.88 * high[at]);
        if (flower && n(u, v, 40) > 0.9) o.c = petal;
        o.h = high[at] * 1.5; o.r = 0.85;
      }, { depth: 1.6 }), userData: { rim: 0.05 } });
    };
    const loose = new THREE.BoxGeometry(1, 0.004, 0.006), twine = matte({ color: '#1f3fb4', roughness: 0.7 });
    const bale = (material, colour) => {
      const g = new THREE.Group(), r = scatter(11), o = new THREE.Object3D();
      const box = new THREE.BoxGeometry(0.95, 0.42, 0.48, 14, 7, 8), p = box.attributes.position, q = V(0, 0, 0);
      for (let i = 0; i < p.count; i++) {
        q.fromBufferAttribute(p, i);
        const pinch = Math.min(1, Math.min(Math.abs(q.x - 0.24), Math.abs(q.x + 0.24)) / 0.09);
        const lump = 1 + Math.sin(q.x * 17 + q.y * 9) * Math.sin(q.z * 15 + q.x * 5) * 0.03 - (1 - pinch) ** 2 * 0.055;
        const round = 1 - 0.09 * (Math.abs(q.y) / 0.21) ** 6 * (Math.abs(q.z) / 0.24) ** 6;
        p.setXYZ(i, q.x * (1 + (lump - 1) * 0.4), q.y * lump * round, q.z * lump * round);
      }
      box.computeVertexNormals();
      g.add(mesh(box, material));
      for (const x of [-0.24, 0.24]) g.add(mesh(new THREE.BoxGeometry(0.012, 0.424, 0.484), twine, { at: [x, 0, 0] }));
      const ends = new THREE.InstancedMesh(loose, matte({ color: colour, roughness: 0.6 }), 130);
      for (let i = 0; i < 130; i++) {
        const face = r() < 0.5;
        o.position.set((r() - 0.5) * 0.98, face ? 0.205 : (r() - 0.5) * 0.42, face ? (r() - 0.5) * 0.48 : 0.235 * (r() < 0.7 ? 1 : -1));
        o.rotation.set((r() - 0.5) * 0.5, (r() - 0.5) * 2.6, (r() - 0.5) * 0.9);
        o.scale.set(0.05 + r() * 0.1, 1, 1);
        o.updateMatrix();
        ends.setMatrixAt(i, o.matrix);
      }
      ends.castShadow = ends.receiveShadow = true;
      g.add(ends);
      return g;
    };
    const straw = stalks(['#d9b25a', '#b98c3a', '#ecd189', '#c7a04c'], '#4d3411');
    stand(bale(straw, '#e0bd6b'), 2.1, 0.21, -1.35, 0.25);
    stand(bale(straw, '#e0bd6b'), 2.95, 0.21, -1.15, -0.35);
    stand(bale(straw, '#e0bd6b'), 2.45, 0.63, -1.28, 0.05);
    glue(still);

    this.extra = {};
    // The barn radio, on the nearest churn. It has always been there. Nobody knows who tunes it.
    const radio = new THREE.Group(), box = new THREE.Group();
    const bakelite = matte({ color: '#a8261b', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 }), ivory = matte({ color: '#e9dcb8', roughness: 0.35 });
    const chrome = matte({ color: '#d5d9de', roughness: 0.15, metalness: 1 });
    const outline = new THREE.Shape(), W = 0.155, H = 0.095, R = 0.055;
    outline.moveTo(-W + R, -H);
    outline.lineTo(W - R, -H); outline.quadraticCurveTo(W, -H, W, -H + R);
    outline.lineTo(W, H - R); outline.quadraticCurveTo(W, H, W - R, H);
    outline.lineTo(-W + R, H); outline.quadraticCurveTo(-W, H, -W, H - R);
    outline.lineTo(-W, -H + R); outline.quadraticCurveTo(-W, -H, -W + R, -H);
    box.add(mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.076, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 5, curveSegments: 10 }).translate(0, 0, -0.038), bakelite));
    box.add(mesh(new THREE.BoxGeometry(0.312, 0.004, 0.004), chrome, { at: [0, -0.083, 0.056], cast: false }));
    box.add(mesh(new THREE.CylinderGeometry(0.073, 0.073, 0.02, 36), chrome, { at: [-0.075, -0.005, 0.058], turn: [Math.PI / 2, 0, 0] }));
    this.cone = mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.012, 36), matte({ color: '#3a2a20', roughness: 0.9 }, {
      vertex: { head: 'varying vec3 vMesh;', body: 'vMesh = position;' },
      fragment: { head: 'varying vec3 vMesh;', body: 'vec2 m = fract(vMesh.xz * 130.) - .5; diffuseColor.rgb = mix(vec3(.45, .34, .18), vec3(.03, .02, .02), smoothstep(.34, .24, length(m)));' },
    }), { at: [-0.075, -0.005, 0.066], turn: [Math.PI / 2, 0, 0] });
    box.add(this.cone);
    this.glass = matte({ color: '#fff1c4', roughness: 0.15, emissive: '#ffb648', emissiveIntensity: 0 });
    box.add(mesh(new THREE.BoxGeometry(0.115, 0.052, 0.02), chrome, { at: [0.085, 0.045, 0.058] }));
    box.add(mesh(new THREE.BoxGeometry(0.103, 0.04, 0.02), this.glass, { at: [0.085, 0.045, 0.061] }));
    this.needle = mesh(new THREE.BoxGeometry(0.003, 0.036, 0.004), matte({ color: '#d02818' }), { at: [0.085, 0.045, 0.0725], cast: false });
    box.add(this.needle);
    this.knobs = [0.055, 0.115].map((x) => {
      const k = mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.03, 18), ivory, { at: [x, -0.045, 0.068], turn: [Math.PI / 2, 0, 0] });
      k.add(mesh(new THREE.BoxGeometry(0.003, 0.004, 0.014), dark, { at: [0, 0.016, 0.007], cast: false }));
      box.add(k);
      return k;
    });
    box.add(mesh(new THREE.TorusGeometry(0.09, 0.008, 8, 24, Math.PI), chrome, { at: [0, 0.1, 0], scale: [1.2, 0.6, 1] }));
    this.aerial = mesh(new THREE.CylinderGeometry(0.0025, 0.004, 0.3, 8).translate(0, 0.15, 0), chrome, { at: [0.13, 0.1, -0.02], turn: [0, 0, -0.35] });
    this.aerial.add(mesh(new THREE.SphereGeometry(0.008, 10, 8), chrome, { at: [0, 0.3, 0] }));
    box.add(this.aerial);
    glue(box, [this.cone, this.needle, this.aerial, ...this.knobs]);
    radio.add(box);
    this.box = box;
    this.dial = put(radio, -2.06, 0.945, -0.74, 0.55);
    this.dial.scale.setScalar(1.25);

    const hay = stalks(['#6f9438', '#8fae4c', '#4d7426', '#a9bd66'], '#1d2f0d', '#cf74ad');
    this.extra.clover = put(bale(hay, '#93b052'), 1.75, 0.21, -1.85, -0.2);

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
    // The long aerial, bought at the shop, is a very long aerial.
    this.aerial.scale.y = owned.includes('radio') ? 3.1 : 1;
  }

  // The set jumps about in time with the music, and the needle goes to the station.
  update(t, beat, station) {
    const on = station !== null, thump = on ? Math.max(0, Math.sin((t / beat) * Math.PI * 2)) ** 3 : 0;
    this.box.scale.set(1 + thump * 0.012, 1 + thump * 0.04, 1);
    this.box.rotation.z = on ? Math.sin((t / beat) * Math.PI) * 0.018 : 0;
    this.cone.position.z = 0.066 + thump * 0.006;
    this.aerial.rotation.z = -0.35 + Math.sin(t * 9) * thump * 0.03;
    this.glass.emissiveIntensity = damp(this.glass.emissiveIntensity, on ? 1.1 : 0, 6, 1 / 60);
    this.needle.position.x = damp(this.needle.position.x, 0.04 + (on ? (station + 0.5) / STATIONS.length : 0) * 0.09, 7, 1 / 60);
    this.knobs[0].rotation.y = this.needle.position.x * 60;
  }
}
