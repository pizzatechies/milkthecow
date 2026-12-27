// One cow: a real cow's shape and hide on a skeleton, and all the ways she moves.
// She faces +X. The milker sits on her right, at +Z.
//
// The shape is "Cow Skin" by GSCreations (CC BY 4.0), rigged and repainted by tools/cow, which
// writes art/cow.json and the hides.
import * as THREE from 'three';
import { matte, mesh, rig, pin, damp, clamp, lerp, scatter, NOISE } from './kit.js';

const art = (name) => new URL(`../art/${name}`, import.meta.url).href;

// --- Her shape, read once ---

const made = await (async () => {
  const got = await fetch(art('cow.json'));
  if (!got.ok) throw new Error(`The cow did not arrive: ${got.status}`);
  const { numbers, ...info } = await got.json(), text = atob(numbers), bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  const Kinds = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array };
  const raw = (name) => { const [kind, at, n] = info.layout[name]; return new Kinds[kind](bytes.buffer, at, n); };
  const n = info.points, from = raw('position'), way = raw('normal'), fur = raw('fur'), kind = raw('kind'), load = raw('skinWeight');
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), flesh = new Float32Array(n * 2), weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) { position[i * 3 + j] = info.low[j] + (from[i * 3 + j] / 65535) * info.size; normal[i * 3 + j] = way[i * 3 + j] / 127; }
    flesh[i * 2] = fur[i] / 255;
    flesh[i * 2 + 1] = kind[i] === 7 || (kind[i] === 1 && position[i * 3] > 1.95) ? 1 : 0; // the wet parts: mouth and nose
    const all = load[i * 4] + load[i * 4 + 1] + load[i * 4 + 2] + load[i * 4 + 3];
    for (let j = 0; j < 4; j++) weight[i * 4 + j] = load[i * 4 + j] / all;
  }
  const shared = {
    position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 3), uv: new THREE.BufferAttribute(raw('uv'), 2, true),
    skinIndex: new THREE.BufferAttribute(raw('skinIndex'), 4), skinWeight: new THREE.BufferAttribute(weight, 4), flesh: new THREE.BufferAttribute(flesh, 2),
  };
  const cut = (name) => {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(shared)) g.setAttribute(k, a);
    g.setIndex(new THREE.BufferAttribute(raw(name), 1));
    return g;
  };
  return { info, fine: cut('fine'), coarse: cut('coarse'), horn: cut('horn'), teat: cut('teat') };
})();
const { bones: BONES, teats: TEATS } = made.info;
const TEAT_LENGTH = 0.15, SINK = 0.014;

// One teat, standing on its own and flaring where it joins her.
const teatShape = (() => {
  const g = made.teat.toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, box = new THREE.Box3().setFromBufferAttribute(p);
  const mid = box.getCenter(new THREE.Vector3()), tall = (TEAT_LENGTH + SINK) / (box.max.y - box.min.y), wide = 1.42;
  for (let i = 0; i < p.count; i++) {
    const y = (p.getY(i) - box.max.y) * tall + SINK, flare = 1 + 0.5 * clamp((y + 0.022) / 0.036) ** 2;
    p.setXYZ(i, (p.getX(i) - mid.x) * wide * flare, y, (p.getZ(i) - mid.z) * wide * flare);
    n.setXYZ(i, n.getX(i) / wide, n.getY(i) / tall, n.getZ(i) / wide);
  }
  g.normalizeNormals();
  return g;
})();

// --- Her hide ---

const hides = new Map(), coming = new Set();
// Hides are 2048 dots square. The plain picture gets by on a quarter of that. Until hers arrives, a cow
// wears the other size if that is here already, or else one plain colour.
function hide(name, small, colour = '#8080ff') {
  const key = `${name}${small ? '-small' : ''}`;
  if (hides.has(key)) return hides.get(key);
  const dot = document.createElement('canvas'), ink = dot.getContext('2d');
  dot.width = dot.height = 1;
  ink.fillStyle = colour;
  ink.fillRect(0, 0, 1, 1);
  const other = hides.get(small ? name : `${name}-small`);
  const texture = new THREE.CanvasTexture(other?.userData.here ? other.image : dot), img = new Image();
  texture.flipY = false;
  texture.anisotropy = 8;
  if (name !== 'lie') texture.colorSpace = THREE.SRGBColorSpace;
  hides.set(key, texture);
  img.src = art(`hide-${name}.webp`);
  const job = img.decode().then(() => {
    let picture = img;
    if (small) {
      picture = document.createElement('canvas');
      picture.width = picture.height = 1024;
      picture.getContext('2d').drawImage(img, 0, 0, 1024, 1024);
    }
    texture.dispose();       // the new picture is another size
    texture.image = picture;
    texture.needsUpdate = texture.userData.here = true;
  }).catch((e) => console.warn(`No hide for ${name}`, e)).finally(() => coming.delete(job));
  coming.add(job);
  return texture;
}
// Settles once every hide asked for so far has arrived.
export const dressed = () => Promise.all(coming);

// The way the hair lies: back along the body, down the legs, away from the nose.
const LIE = `vec3 lie(vec3 p) { return normalize(p.y < .72 ? vec3(-.15, -1., 0.) : p.x > 1.55 ? vec3(-1., .55, 0.) : vec3(-1., -.5, 0.)); }`;
// The little cobbles on a wet nose: how far each point is from the groove between two of them.
const PEBBLE = `float pebble(vec3 p) {
  vec3 i = floor(p - .5); float a = 9., b = 9.;
  for (int k = 0; k < 8; k++) {
    vec3 c = i + vec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 to = c + .5 + (vec3(h3(c), h3(c + 31.7), h3(c + 73.1)) - .5) * .8 - p; float d = dot(to, to);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return smoothstep(0., .34, sqrt(b) - sqrt(a));
}`;
const SKIN = {
  vertex: { head: 'attribute vec2 flesh; varying vec3 vRest; varying vec2 vFlesh;', body: 'vRest = position; vFlesh = flesh;' },
  fragment: {
    head: `varying vec3 vRest; varying vec2 vFlesh; float furry, wet, grain; ${NOISE} ${LIE} ${PEBBLE}`,
    body: `
      vec3 p = vRest;
      furry = smoothstep(.3, .7, vFlesh.x);
      wet = vFlesh.y * (1. - furry);
      vec3 flow = lie(p), across = normalize(cross(flow, vec3(.13, .2, 1.)));
      grain = .5;
#ifndef PLAIN
      vec3 comb = vec3(dot(p, flow) * 30., dot(p, across) * 420., p.z * 320.);
      float close = 1. - smoothstep(.25, .9, length(fwidth(comb.yz)));    // single hairs, only when near enough to see them
      if (close > .01) grain = mix(.5, n3(comb) * .6 + n3(comb * vec3(1.7, 2.1, 2.1) + 9.) * .4, close);
      diffuseColor.rgb *= mix(1., .74 + .52 * grain, furry);
      diffuseColor.rgb *= 1. - .16 * (1. - furry) * close * n3(p * 160.);
#endif`,
    rough: 'roughnessFactor = mix(mix(.52, .2, wet), .66 - grain * .22, furry);',
    bump: `
      rise = grain * .0016 * furry;
      if (furry < 1.) rise += (1. - furry) * (n3(vRest * 170.) * .0003 + (wet > .02 ? wet * pebble(vRest * 125. + n3(vRest * 60.) * .5) * .0005 : 0.));`,
    glow: `
      vec3 toSun = normalize((viewMatrix * vec4(sunBeam, 0.)).xyz);
      // Light caught in the ends of the hair, and light coming through bare skin.
      float brim = pow(1. - saturate(dot(toEye, normal)), 2.6), side = dot(normal, toSun);
      outgoingLight += diffuseColor.rgb * sunTint * furry * brim * (.25 + 1.5 * saturate(side * .5 + .5) * pow(saturate(dot(toEye, -toSun) * .5 + .5), 2.));
      // No light comes back out of her nostrils.
      vec3 pit = (vec3(vRest.xy, abs(vRest.z)) - vec3(2.04, 1.146, .053)) * vec3(.6, 1.25, 1.);
      outgoingLight *= 1. - .985 * smoothstep(.039, .024, length(pit));
      // Under her, it is her own shade and bare earth, not the green of the field.
      float under = smoothstep(.1, -.8, (vec4(normal, 0.) * viewMatrix).y);
      outgoingLight *= mix(vec3(1.), vec3(.88, .66, .62), under);
      outgoingLight += diffuseColor.rgb * vec3(.55, .14, .09) * sunTint * (1. - furry) * (1. - .6 * wet) * smoothstep(-.55, .1, side) * smoothstep(.55, .05, side) * .55;`,
  },
};

const dark = matte({ color: '#1d1618', roughness: 0.22 });
// A cow's eye: nearly black, a brown iris, a wide flat pupil, and wet.
const wet = matte({ color: '#ffffff', roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, userData: { rim: 0.1 } }, {
  vertex: { head: 'varying vec3 vEye;', body: 'vEye = normalize(position);' },
  fragment: {
    head: `varying vec3 vEye; ${NOISE}`,
    glow: `
      // The bright sky behind you, small in her eye.
      vec3 spark = normalize(toEye * .8 + (viewMatrix * vec4(.0, .55, .0, 0.)).xyz + normalize((viewMatrix * vec4(sunBeam, 0.)).xyz) * .25);
      float shine = dot(normal, normalize(spark + toEye * .6));
      outgoingLight += vec3(1., .96, .9) * (smoothstep(.991, .9955, shine) * 1.3 + smoothstep(.8, 1., shine) * .035);`,
    body: `
      vec2 e = vEye.zy; float ring = length(e), ang = atan(e.y, e.x);
      vec3 iris = mix(vec3(.16, .07, .025), vec3(.045, .02, .01), n2(vec2(ang * 9., ring * 5.))) * (1.2 - ring);
      float pupil = smoothstep(.62, .46, length(e * vec2(.72, 1.3)));
      vec3 c = mix(iris, vec3(.003, .003, .008), pupil);
      c = mix(c, vec3(.004), smoothstep(.7, .78, ring) * (1. - smoothstep(.86, .93, ring)));
      diffuseColor.rgb = mix(c, vec3(.5, .42, .38), smoothstep(.88, .97, ring) * step(vEye.x, .6));`,
  },
});
const strap = matte({ color: '#ffffff', roughness: 0.6 }, {
  vertex: { head: 'attribute vec2 weave; varying vec2 vWeave;', body: 'vWeave = weave;' },
  fragment: {
    head: `varying vec2 vWeave; ${NOISE}`,
    body: `float rib = sin(vWeave.x * 900.) * sin(vWeave.y * 700.);
      diffuseColor.rgb *= mix(vec3(.016, .045, .24), vec3(.62, .62, .58), smoothstep(.0075, .006, abs(abs(vWeave.y) - .015)) * step(.5, fract(vWeave.x * 55.)) * step(abs(vWeave.y), .02) * .8) * (.85 + .2 * rib) * (.75 + .4 * n2(vWeave * 60.));`,
    bump: 'rise = sin(vWeave.x * 900.) * sin(vWeave.y * 700.) * .0004;',
  },
});
const satin = matte({ color: '#1f3fb4', roughness: 0.32 });
const brass = matte({ color: '#d79a2b', roughness: 0.24, metalness: 1 });
const iron = matte({ color: '#84878d', roughness: 0.42, metalness: 0.9 });

let lockShape;
const O = new THREE.Object3D(), M = new THREE.Matrix4();

// A band round her that follows her shape and moves with her skin.
function band({ normal, ring }, wide, thick, material, skeleton, bind) {
  const n = ring.length, across = new THREE.Vector3(...normal), mid = new THREE.Vector3();
  ring.forEach((r) => mid.add(O.position.set(...r.at)));
  mid.divideScalar(n);
  const profile = [[-1, 0], [-1, 0.75], [-0.85, 1], [0.85, 1], [1, 0.75], [1, 0]];
  const position = [], index = [], weave = [], skinIndex = [], skinWeight = [], out = new THREE.Vector3(), p = new THREE.Vector3(), at = new THREE.Vector3();
  let run = 0;
  for (let i = 0; i <= n; i++) {
    const r = ring[i % n];
    if (i) run += at.distanceTo(p.set(...r.at));
    at.set(...r.at);
    out.copy(at).sub(mid).normalize();
    for (const [a, b] of profile) {
      p.copy(at).addScaledVector(across, a * wide).addScaledVector(out, 0.005 + b * thick);
      position.push(p.x, p.y, p.z); weave.push(run, a * wide); skinIndex.push(...r.i); skinWeight.push(...r.w);
    }
    if (i < n) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a + 6; index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('weave', new THREE.Float32BufferAttribute(weave, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  material.side = THREE.DoubleSide;
  const m = new THREE.SkinnedMesh(g, material);
  m.bind(skeleton, bind);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

export class Cow {
  constructor(data) {
    const { coat } = data;
    this.data = data;
    this.voice = data.voice;
    this.root = new THREE.Group();
    this.root.scale.setScalar(coat.size);

    this.material = matte({ side: THREE.DoubleSide, userData: { rim: 0.1 } }, SKIN);
    this.material.shadowSide = THREE.FrontSide;
    const { skin, bones } = rig(made.fine, this.material, BONES);
    this.skin = skin;
    this.b = bones;
    this.root.add(skin);
    // Something simple to tap on.
    this.chest = mesh(new THREE.SphereGeometry(1, 10, 8), dark, { at: [0.45, 1.15, 0], scale: [1.35, 0.6, 0.55], cast: false });
    this.chest.visible = false;
    this.root.add(this.chest);

    this.addMouth();
    this.addFace(coat);
    this.addUdder();
    this.addTail(coat);
    this.addCollar(coat);
    if (coat.shaggy) this.addHair(coat);
    if (coat.horns) this.addHorns();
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
    this.calling = null;   // a moo under way: how long, and when her mouth opens and shuts
    this.effort = 0;
    this.want = { look: 0, graze: 0, chew: 1, beat: 0.55 };
    this.squeeze = [0, 0];
    this.fill = [1, 1];
  }

  // How closely she is drawn. `fur` is real hair, as thin layers of skin each with fewer hairs left
  // standing; 0 leaves the hide as it is painted, on a simpler shape.
  // For portraits, `fine` makes the hairs thinner than a phone could show, and `grown` makes them longer.
  setFur(layers, fine = 1, grown = 1) {
    if (layers === this.layers) return;
    this.layers = layers;
    const plain = !layers;
    this.skin.geometry = plain ? made.coarse : made.fine;
    this.material.map = hide(this.data.id, plain, this.data.coat.hair);
    this.material.normalMap = hide('lie', plain);
    if (this.fur) { this.root.remove(this.fur); this.fur.geometry.dispose(); this.fur.material.dispose(); this.fur = null; }
    if (!layers) return;
    const g = new THREE.InstancedBufferGeometry(), from = made.coarse;
    for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
    g.setIndex(from.index);
    g.instanceCount = layers;
    const { vertex, fragment } = SKIN, shaggy = !!this.data.coat.shaggy, long = (shaggy ? 0.03 : 0.0075) * grown;
    const material = matte({ map: this.material.map, userData: { rim: 0.04 } }, {
      vertex: {
        head: `${vertex.head} varying float vHigh; ${LIE}
          float hairs(vec3 p, float t) { return smoothstep(.45, .95, t) * smoothstep(.12, .3, p.y) * (p.x > 1.55 ? .4 : 1.); }`,
        body: `${vertex.body}
          vHigh = (float(gl_InstanceID) + 1.) / ${layers.toFixed(1)};
          vec3 lay = lie(position);
          lay = normalize(lay - normal * dot(lay, normal) + normal * .001);
          float len = ${long} * hairs(position, flesh.x);
          transformed += normal * len * vHigh * (1. - vHigh * .45) + lay * len * vHigh * vHigh * 2.2;`,
      },
      fragment: {
        ...fragment,
        head: `${fragment.head} varying float vHigh;`,
        body: `${fragment.body}
          // Each hair stands on its own small patch of skin; the patches are long in the way it lies.
          vec3 drift = vec3(n3(p * 37.), n3(p * 41. + 5.), n3(p * 43. + 9.)) * .05;
          vec3 q = p + drift, cell = vec3(dot(q, flow) * ${shaggy ? '46.' : '90.'}, dot(q, across) * ${shaggy ? '150.' : '300.'}, q.z * ${shaggy ? '120.' : '260.'}) * ${fine.toFixed(2)};
          vec3 id = floor(cell), at = fract(cell) - .5 - (vec3(h3(id), h3(id + 7.), h3(id + 13.)) - .5) * .5;
          float tall = h3(id + 3.) * .8 + .2, face = saturate(dot(normalize(vViewPosition), normalize(vNormal)));
          if (length(at) > .7 * (1. - vHigh / tall) * mix(1.1, ${shaggy ? '.95' : '.55'}, face) || furry < .5) discard;
          diffuseColor.rgb *= .84 + .24 * vHigh;`,
        bump: '',
      },
    });
    const fur = this.fur = new THREE.SkinnedMesh(g, material);
    fur.bind(this.skin.skeleton, this.skin.bindMatrix);
    fur.frustumCulled = false;
    fur.receiveShadow = true;
    this.root.add(fur);
  }

  addMouth() {
    const { jaw } = this.b;
    const gum = matte({ color: '#a85f5c', roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.12 }, { fragment: { bump: 'rise = 0.;' } });
    const shape = new THREE.SphereGeometry(1, 24, 14), p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - Math.max(0, p.getY(i)) * Math.exp(-((p.getZ(i) / 0.25) ** 2)) * 0.45); // a crease down the middle
    shape.computeVertexNormals();
    this.tongue = mesh(shape, gum, { scale: [0.075, 0.014, 0.036], cast: false });
    pin(jaw, this.tongue, 1.955, 1.066, 0);
    this.tongue.userData.rest = this.tongue.position.clone();
    // Cows have front teeth on the bottom only.
    const tooth = new THREE.SphereGeometry(1, 10, 8), ivory = matte({ color: '#d9cba4', roughness: 0.25 });
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.24;
      pin(jaw, mesh(tooth, ivory, { scale: [0.0045, 0.011, 0.0068], turn: [0, -a, -0.35], cast: false }), 1.985 + Math.cos(a) * 0.045, 1.064, Math.sin(a) * 0.05);
    }
  }

  addFace(coat) {
    const { head } = this.b, { eyes, lashes } = made.info;
    const lidColour = matte({ color: coat.lid, roughness: 0.6 }), hair = matte({ color: coat.lash || '#17110f', roughness: 0.5 });
    this.lids = [];
    const strand = new THREE.ConeGeometry(0.0009, 1, 4, 4), sp = strand.attributes.position;
    strand.translate(0, 0.5, 0);
    for (let i = 0; i < sp.count; i++) sp.setZ(i, sp.getZ(i) + sp.getY(i) ** 2 * 0.28);   // a curl
    eyes.forEach(({ at, r }, e) => {
      const side = at[2] > 0 ? 1 : -1, eye = new THREE.Group();
      eye.rotation.y = side * -1.06;
      eye.add(mesh(new THREE.SphereGeometry(r, 32, 24), wet, { cast: false }));
      const lid = mesh(new THREE.SphereGeometry(r * 1.045, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidColour, { cast: false });
      eye.add(lid);
      pin(head, eye, ...at);
      // Long lashes, rooted along the edge of the upper lid.
      const roots = lashes[e], fan = new THREE.InstancedMesh(strand, hair, roots.length * 4), pivot = new THREE.Group(), rnd = scatter(5);
      const c = new THREE.Vector3(...at), out = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3(), z = new THREE.Vector3();
      for (let i = 0; i < fan.count; i++) {
        const u = (i / fan.count) * (roots.length - 1), k = Math.floor(u), a = roots[k], b = roots[Math.min(k + 1, roots.length - 1)], f = u - k;
        O.position.set(lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f));
        out.copy(O.position).sub(c).normalize();
        out.x += (rnd() - 0.5) * 0.35 + 0.1; out.y = out.y * 0.35 + 0.12 + (rnd() - 0.5) * 0.2; out.z += side * 0.35;
        out.normalize();
        z.copy(up).addScaledVector(out, -up.dot(out)).normalize(); x.crossVectors(out, z);
        M.makeBasis(x, out, z);
        O.position.sub(c);
        O.quaternion.setFromRotationMatrix(M);
        O.scale.set(1, 0.02 + rnd() * 0.012, 0.03);
        O.updateMatrix();
        fan.setMatrixAt(i, O.matrix);
      }
      fan.frustumCulled = false;
      pivot.add(fan);
      pin(head, pivot, ...at);
      this.lids.push({ lid, side, lashes: pivot });
    });
    this.ears = [this.b.earNear, this.b.earFar];
    this.ears[0].userData.side = 1; this.ears[1].userData.side = -1;
    const tag = new THREE.Group(), plate = new THREE.Shape();
    plate.moveTo(-0.012, 0.03); plate.lineTo(0.012, 0.03); plate.lineTo(0.03, 0.005); plate.lineTo(0.03, -0.042); plate.lineTo(-0.03, -0.042); plate.lineTo(-0.03, 0.005);
    const plastic = matte({ color: coat.tag, roughness: 0.38 });
    tag.add(mesh(new THREE.ExtrudeGeometry(plate, { depth: 0.002, bevelSize: 0.002, bevelThickness: 0.0015, bevelSegments: 2 }), plastic));
    tag.add(mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.006, 14), plastic, { at: [0, 0.022, 0.004], turn: [Math.PI / 2, 0, 0], cast: false }));
    for (let i = 0; i < 3; i++) tag.add(mesh(new THREE.BoxGeometry(0.007, 0.022, 0.001), dark, { at: [-0.014 + i * 0.014, -0.02, 0.0042], cast: false }));
    tag.rotation.set(0.1, 1.15, 0);
    pin(this.b.earNear, tag, 1.6, 1.435, 0.3);
  }

  addHorns() {
    const horn = new THREE.SkinnedMesh(made.horn, this.material);
    horn.bind(this.skin.skeleton, this.skin.bindMatrix);
    horn.castShadow = horn.receiveShadow = true;
    horn.frustumCulled = false;
    this.root.add(horn);
  }

  addUdder() {
    this.teats = TEATS.map(([x, y, z], i) => {
      const teat = mesh(teatShape, this.material, { turn: [0, i * 1.7, 0] }), lean = new THREE.Group();
      lean.rotation.x = z > 0 ? -0.1 : 0.1;                    // they point outwards a little
      lean.add(teat);
      pin(this.b.udder, lean, x, y, z);
      return teat;
    });
    this.tips = [0, 1].map((i) => {
      const tip = new THREE.Object3D();
      tip.position.y = -TEAT_LENGTH;
      this.teats[i].add(tip);
      return tip;
    });
  }

  addTail(coat) {
    this.tail = [0, 1, 2, 3, 4].map((i) => this.b[`tail${i}`]);
    // The brush: a few hundred long hairs.
    const strand = new THREE.ConeGeometry(0.0034, 0.4, 3, 6), sp = strand.attributes.position, r = scatter(71);
    strand.translate(0, 0.2, 0).rotateX(Math.PI);
    for (let i = 0; i < sp.count; i++) { const u = -sp.getY(i) / 0.4; sp.setX(i, sp.getX(i) + Math.sin(u * 5) * 0.012 * u); }
    const brush = new THREE.InstancedMesh(strand, matte({ color: '#ffffff', roughness: 0.6 }), 170), c = new THREE.Color();
    for (let i = 0; i < 170; i++) {
      const a = r() * 6.28, far = Math.sqrt(r()), high = r();
      O.position.set(Math.cos(a) * far * 0.02, 0.1 - high * 0.17, Math.sin(a) * far * 0.02);
      O.rotation.set(-Math.sin(a) * far * 0.12, r() * 6.28, Math.cos(a) * far * 0.12);
      O.scale.set(1, 0.6 + r() * 0.5, 1);
      O.updateMatrix();
      brush.setMatrixAt(i, O.matrix);
      brush.setColorAt(i, c.set(coat.brush).multiplyScalar(0.7 + r() * 0.45));
    }
    brush.castShadow = brush.receiveShadow = true;
    brush.frustumCulled = false;
    pin(this.b.tail4, brush, -0.925, 0.76, 0);
  }

  addCollar(coat) {
    const { collar } = made.info, low = collar.ring.reduce((a, b) => (b.at[1] < a.at[1] ? b : a));
    this.root.add(band(collar, 0.021, 0.0045, strap, this.skin.skeleton, this.skin.bindMatrix));
    const bell = new THREE.Group();
    const profile = [[0.0001, 0.092], [0.024, 0.09], [0.047, 0.078], [0.058, 0.03], [0.071, -0.045], [0.08, -0.06], [0.076, -0.06], [0.066, -0.044]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
    bell.add(mesh(new THREE.LatheGeometry(profile, 28), coat.bell ? brass : iron, { at: [0, -0.125, 0] }));
    bell.add(mesh(new THREE.TorusGeometry(0.02, 0.0045, 8, 18), coat.bell ? brass : iron, { at: [0, -0.022, 0], turn: [0, Math.PI / 2, 0] }));
    bell.add(mesh(new THREE.SphereGeometry(0.02, 10, 8), dark, { at: [0, -0.185, 0] }));
    this.bell = bell;
    const most = low.i[low.w.indexOf(Math.max(...low.w))];
    pin(this.b[BONES[most].name], bell, low.at[0], low.at[1], 0);
  }

  // Locks of long hair, rooted on her skin, for a Highland cow.
  addHair(coat) {
    lockShape ||= (() => {
      const r = scatter(29), position = [], normal = [], index = [], rows = 5;
      for (let k = 0; k < 9; k++) {
        const x = (r() - 0.5) * 0.075, z = (r() - 0.5) * 0.02, long = 0.24 + r() * 0.13, wave = r() * 6, w = 0.005 + r() * 0.004, base = position.length / 3;
        for (let i = 0; i <= rows; i++) {
          const u = i / rows, sway = Math.sin(wave + u * 4.5) * 0.013 * u, thin = w * (1 - u ** 3) + 0.0004, pinch = 1 - u * 0.45;
          for (let side = 0; side < 3; side++) {
            const a = side * 2.094;
            position.push(x * pinch + sway + Math.sin(a) * thin, -u * long, z + u * u * 0.05 + Math.cos(a) * thin);
            normal.push(Math.sin(a) * 0.7, 0.25, 0.4 + Math.cos(a) * 0.6);
            if (i < rows) { const p = base + i * 3 + side, q = base + i * 3 + ((side + 1) % 3); index.push(p, p + 3, q, q, p + 3, q + 3); }
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setIndex(index);
      return g;
    })();
    const material = matte({ color: '#ffffff', roughness: 0.55, side: THREE.DoubleSide, userData: { rim: 0.2 } }, {
      vertex: { head: 'varying float vDown;', body: 'vDown = -position.y / .37;' },
      fragment: { head: 'varying float vDown;', body: 'diffuseColor.rgb *= mix(.5, 1.18, vDown);' },
    });
    // Pick spots on her skin, evenly by area.
    const g = made.coarse, index = g.index.array, p = g.attributes.position.array, n = g.attributes.normal.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, flesh = g.attributes.flesh.array;
    const spots = (seed, count, accept, place) => {
      const r = scatter(seed), total = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), at = new THREE.Vector3(), way = new THREE.Vector3(), list = new Map();
      let sum = 0;
      for (let i = 0; i < index.length; i += 3) {
        const [i0, i1, i2] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
        at.set((p[i0] + p[i1] + p[i2]) / 3, (p[i0 + 1] + p[i1 + 1] + p[i2 + 1]) / 3, (p[i0 + 2] + p[i1 + 2] + p[i2 + 2]) / 3);
        way.set(n[i0], n[i0 + 1], n[i0 + 2]);
        if (flesh[index[i] * 2] > 0.6 && accept(at, way)) sum += b.fromArray(p, i1).sub(a.fromArray(p, i0)).cross(c.fromArray(p, i2).sub(a)).length();
        total.push(sum);
      }
      for (let k = 0; k < count; k++) {
        const want = r() * sum;
        let lo = 0, hi = total.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (total[m] < want) lo = m + 1; else hi = m; }
        const v = [0, 1, 2].map((j) => index[lo * 3 + j]);
        let u = r(), w = r();
        if (u + w > 1) { u = 1 - u; w = 1 - w; }
        const f = [1 - u - w, u, w];
        at.set(0, 0, 0); way.set(0, 0, 0);
        v.forEach((i, j) => { at.addScaledVector(a.fromArray(p, i * 3), f[j]); way.addScaledVector(b.fromArray(n, i * 3), f[j]); });
        way.normalize();
        let best = 0;
        for (let j = 1; j < 4; j++) if (sw[v[0] * 4 + j] > sw[v[0] * 4 + best]) best = j;
        const bone = si[v[0] * 4 + best], { down, long, wide = 1 } = place(at, way, r);
        const z = way.clone().addScaledVector(down, -way.dot(down)).normalize(), y = down.clone().negate(), x = new THREE.Vector3().crossVectors(y, z);
        const rest = this.skin.skeleton.bones[bone].userData.at;
        const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(wide), y.multiplyScalar(long), z);
        m.setPosition(at.x - rest[0] - way.x * 0.006, at.y - rest[1] - way.y * 0.006, at.z - rest[2] - way.z * 0.006);
        if (!list.has(bone)) list.set(bone, []);
        list.get(bone).push(m);
      }
      const colour = new THREE.Color();
      for (const [bone, all] of list) {
        const locks = new THREE.InstancedMesh(lockShape, material, all.length);
        all.forEach((m, i) => { locks.setMatrixAt(i, m); locks.setColorAt(i, colour.set(i % 4 ? coat.hair : coat.hair2 || coat.hair).multiplyScalar(0.78 + ((i * 37) % 11) / 26)); });
        locks.castShadow = locks.receiveShadow = true;
        locks.frustumCulled = false;
        this.skin.skeleton.bones[bone].add(locks);
      }
    };
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
    // Hanging coat, kept clear of the udder and the hands.
    spots(17, 1500, (at) => at.y > 0.6 && at.x < 1.62 && at.x > -0.8 && !(at.y < 0.98 && at.x > -0.75 && at.x < 0.05) && !(at.x > 1.4 && Math.abs(at.z) > 0.17), (at, way, r) => {
      const hang = V3(-0.3, -1, Math.sign(at.z) * (at.y > 1.4 ? 0.9 : 0.05)), lay = hang.addScaledVector(way, -hang.dot(way) * 0.94).normalize();
      return { down: lay, long: (at.y > 1.35 ? 0.62 : 0.8) + r() * 0.35 };
    });
    // And the fringe she looks out from under.
    spots(57, 130, (at) => at.x > 1.52 && at.x < 1.74 && at.y > 1.53 && Math.abs(at.z) < 0.13, (at, way, r) => ({ down: V3(0.62, -0.72, at.z * 2.6 + (r() - 0.5) * 0.35), long: 0.75 + r() * 0.4 }));
    this.shaggy = true;
  }

  addSash() {
    this.root.add(band(made.info.sash, 0.05, 0.003, satin, this.skin.skeleton, this.skin.bindMatrix));
    const { ring } = made.info.sash, at = ring[Math.round(ring.length * 0.055)].at, rosette = new THREE.Group();
    for (const [n, far, size, colour] of [[16, 0.078, 0.03, '#f1ead8'], [14, 0.056, 0.027, '#1f3fb4']]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        rosette.add(mesh(new THREE.SphereGeometry(size, 10, 8), colour === '#1f3fb4' ? satin : matte({ color: colour, roughness: 0.4 }), { at: [Math.cos(a) * far, Math.sin(a) * far, far < 0.07 ? 0.008 : 0], scale: [1, 1, 0.3] }));
      }
    }
    for (const s of [-1, 1]) rosette.add(mesh(new THREE.BoxGeometry(0.036, 0.16, 0.003), satin, { at: [s * 0.026, -0.14, -0.004], turn: [0, 0, s * 0.14] }));
    rosette.add(mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.02, 28), brass, { at: [0, 0, 0.012], turn: [Math.PI / 2, 0, 0] }));
    pin(this.b.body, rosette, at[0], at[1], at[2] + 0.012);
    rosette.rotation.x = -0.2;
  }

  // Move her mouth to go with a real recording. See Sound.moo.
  call(moo) { this.calling = { ...moo, t: 0 }; }

  // World position of the end of a teat.
  tip(hand, out) { return this.tips[hand].getWorldPosition(out); }
  // World position of the middle of a teat, where the hand goes.
  grip(hand, out) {
    out.set(0, -TEAT_LENGTH * 0.42, 0);
    return this.teats[hand].localToWorld(out);
  }
  mouth(out) {
    out.set(0.53, -0.33, 0);
    return this.b.head.localToWorld(out);
  }

  update(dt) {
    this.t += dt;
    const t = this.t, b = this.b, w = this.want;
    this.look = damp(this.look, w.look, 3.2, dt);
    this.graze = damp(this.graze, w.graze, 2.4, dt);
    this.jolt = damp(this.jolt, 0, 5, dt);
    // She stretches her neck and lifts her chin before the mouth opens, and it shuts sooner than
    // it opened, which is when the sound stops.
    let mouth = 0, effort = 0;
    if (this.calling) {
      const c = this.calling;
      c.t += dt;
      const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
      mouth = smooth((c.t - c.open + 0.1) / 0.3) * (1 - smooth((c.t - c.shut + 0.02) / 0.13));
      effort = c.open > 5 ? 0.12 : smooth(c.t / Math.max(0.2, c.open + 0.15)) * (1 - smooth((c.t - c.shut) / 0.55));
      if (c.t > Math.max(c.long, c.open > 5 ? 0 : c.shut + 0.55)) this.calling = null;
    }
    this.effort = damp(this.effort, effort, 14, dt);

    // Body: breathing, walking, and the wobble when she is startled.
    const walk = clamp(this.pace);
    const s = this.stride;
    const breath = Math.sin(t * 1.7) * 0.006 + (this.effort - mouth) * 0.016 - mouth * 0.01;
    b.body.scale.set(1, 1 + breath * 0.5, 1 + breath * 1.8);
    b.body.position.y = b.body.userData.rest.y + Math.abs(Math.sin(s)) * 0.02 * walk + Math.sin(this.jolt * 9) * this.jolt * 0.035;
    b.body.rotation.x = Math.sin(s) * 0.025 * walk;
    b.body.rotation.z = Math.sin(this.jolt * 14) * this.jolt * 0.03;

    // Fore legs fold at the knee. Hind legs fold at the stifle and the hock, which bend opposite ways.
    const fore = (name, phase) => {
      const a = Math.sin(s + phase), up = Math.max(0, Math.cos(s + phase)) * walk;
      b[name].rotation.set(0, 0, a * 0.36 * walk + up * 0.12);
      b[`${name}Shin`].rotation.z = -up * 0.85;
      b[`${name}Hoof`].rotation.z = -up * 0.55 - Math.min(0, a) * 0.3 * walk;
    };
    const hind = (name, phase) => {
      const a = Math.sin(s + phase), up = Math.max(0, Math.cos(s + phase)) * walk;
      b[name].rotation.set(0, 0, a * 0.24 * walk + up * 0.18);
      b[`${name}Shank`].rotation.z = a * 0.1 * walk - up * 0.42;
      b[`${name}Shin`].rotation.z = up * 0.5;
      b[`${name}Hoof`].rotation.z = -up * 0.6 - Math.min(0, a) * 0.3 * walk;
    };
    fore('foreNear', 0); hind('hindFar', 0.35); fore('foreFar', Math.PI); hind('hindNear', Math.PI + 0.35);

    // The kick: hoof up and trembling, then through.
    const up = this.lift, through = this.strike;
    if (up > 0.001 || through > 0.001) {
      const shake = Math.sin(t * 38) * 0.03 * up * (1 - through);
      b.hindNear.rotation.z += up * 0.5 + shake + through * 0.3;
      b.hindNear.rotation.x -= up * 0.1 + through * 0.12;
      b.hindNearShank.rotation.z += -up * 0.85 + through * 0.95;
      b.hindNearShin.rotation.z += up * 0.95 - through * 0.6;
      b.hindNearHoof.rotation.z += -up * 0.9 + through * 0.5;
    }

    // Head: forward, down in the grass, or round to see what you are up to.
    const idle = Math.sin(t * 0.7) * 0.05;
    const mooing = this.effort, tremble = mouth * Math.sin(t * 47) * 0.004;
    const g = this.graze, l = this.look * (1 - g);
    const pitch = -g * 1.75 + idle * 0.5 + l * 0.05 + mooing * (0.22 + g * 0.6) + Math.sin(s * 2) * 0.04 * walk, yaw = -l * 1.3;
    b.neck1.position.y = b.neck1.userData.rest.y - g * 0.17;
    b.neck1.rotation.set(0, yaw * 0.32, pitch * 0.4, 'YZX');
    b.neck2.rotation.set(0, yaw * 0.34, pitch * 0.33, 'YZX');
    b.neck3.rotation.set(0, yaw * 0.34, pitch * 0.27, 'YZX');
    b.head.rotation.set(l * 0.1 + Math.sin(t * 0.43) * 0.05 * l, -l * 0.5, g * 0.62 + idle - l * 0.1 + mooing * (0.36 + g * 0.2) + tremble, 'YZX');

    // Chewing keeps the beat she likes to be milked to.
    const chew = (t / w.beat) * Math.PI, grind = w.chew * (1 - mooing);
    b.jaw.position.copy(b.jaw.userData.rest);
    b.jaw.position.z += Math.cos(chew) * 0.011 * grind;
    b.jaw.rotation.z = -mouth * 0.3 - Math.max(0, Math.sin(chew)) * 0.035 * grind + tremble * 2;
    this.tongue.position.y = this.tongue.userData.rest.y + mouth * 0.012;
    this.tongue.visible = mouth > 0.02;

    // Face: ears and eyelids carry her mood.
    const cross = clamp((0.4 - this.mood) / 0.4), glad = clamp((this.mood - 0.6) / 0.4);
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 1.6 + Math.random() * 3.6;
    const shut = this.blink < 0 ? 1 : 0;
    for (const { lid, side, lashes } of this.lids) {
      const droop = lerp(0.02 + glad * 0.16 + cross * 0.3, 1.25, shut);
      lid.rotation.set(side * cross * -0.35, 0, -droop + 0.42, 'XZY');
      lashes.rotation.set(side * droop * 0.42, 0, -droop * 0.24);
    }
    for (const ear of this.ears) {
      const side = ear.userData.side;
      const flick = Math.max(0, Math.sin(t * 0.9 + side * 2) - 0.93) * 14 * Math.sin(t * 30);
      ear.rotation.set(side * (-0.05 + cross * 0.4 + flick * 0.22 - glad * 0.1), side * (cross * 0.55 - mooing * 0.2), 0);
    }

    // Tail: lazy when content, lashing when not.
    const lash = 0.11 + cross * 0.45 + up * 0.28;
    this.tail.forEach((joint, i) => {
      const lag = t * (1.7 + cross * 4) - i * 0.55;
      joint.rotation.x = Math.sin(lag) * lash * (i ? 0.75 : 0.45);
      joint.rotation.z = i === 0 ? -walk * 0.12 : 0;
    });
    this.bell.rotation.z = -b.neck1.rotation.z - b.neck2.rotation.z + Math.sin(t * 6) * 0.1 * walk;
    this.bell.rotation.x = Math.sin(t * 7 + 1) * (0.25 * walk + this.jolt * 0.5);

    // Udder: round when full, slack when dry. Teats plump up as they refill.
    const f = this.full;
    b.udder.scale.set(lerp(0.93, 1.04, f), lerp(0.84, 1.06, f), lerp(0.86, 1.06, f));
    b.udder.rotation.x = Math.sin(s) * 0.06 * walk;
    for (let i = 0; i < 2; i++) {
      const press = this.squeeze[i], plump = this.fill[i];
      const wide = lerp(0.76, 1.12, plump) * (1 - press * 0.16);
      const inv = 1 / b.udder.scale.y;
      this.teats[i].scale.set(wide, (1 + press * 0.14 + plump * 0.04) * inv, wide);
    }
  }
}
