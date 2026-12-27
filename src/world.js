// The farm around the cow: sky, hills, meadow, barn, and the lane the milk truck comes down.
import * as THREE from 'three';
import { matte, mesh, glue, clay, canvasTexture, scatter, lerp, clamp, ease, rimColour, air, AIR, NOISE, surface, speckle, shade, blend, V, craft } from './kit.js';
import { Sun } from './sun.js';

const smooth = (a, b, x) => ease(clamp((x - a) / (b - a)));

export function height(x, z) {
  const away = Math.hypot(x * 0.8, z - 0.5);
  const roll = 1.5 * Math.sin(x * 0.075 + 1.2) * Math.cos(z * 0.07) + 0.8 * Math.sin(x * 0.16 + z * 0.06) + 1.1;
  const ridge = smooth(-42, -78, z) * (9 + 4.5 * Math.sin(x * 0.045 + 0.6) + 2 * Math.sin(x * 0.11));
  return smooth(9, 30, away) * roll + ridge;
}

// First light on the left, full morning on the right.
const DAWN = {
  top: ['#2f55a8', '#1f66c4'], haze: ['#b9c4e6', '#c3dcf2'], glow: ['#ff9d5c', '#ffe3ae'],
  sun: ['#ffb27a', '#fff0d2'], rim: ['#ffb27e', '#fff0cf'],
};
const mix = (pair, t, out) => out.set(pair[0]).lerp(new THREE.Color(pair[1]), t);

const SKY = `
  uniform vec3 top; uniform float time, disc; varying vec3 d;
  ${AIR} ${NOISE}
  float puff(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.3; a *= .5; } return s; }
  void main() {
    vec3 n = normalize(d), c = skyEdge(n);
    float s = max(dot(n, normalize(airSun)), 0.), up = max(n.y, 0.);
    c = mix(c, top, 1. - exp(-up * 3.6));
    c += airGlow * (pow(s, 5.) * .22 + pow(s, 40.) * .9);
    if (n.y > .01) {
      vec2 p = n.xz / (n.y + .16) * 1.15 + vec2(time * .005, 0.);
      float thick = puff(p + puff(p * .6 + 4.) * .7), ahead = puff(p + normalize(airSun.xz) * .16 + puff(p * .6 + 4.) * .7);
      float cover = smoothstep(.5, .74, thick), lit = clamp(.55 + (thick - ahead) * 3.2, 0., 1.);
      vec3 body = mix(mix(airHaze, top, .35) * .85, mix(vec3(1.12, 1.08, 1.04), airGlow * 1.5, .3 + .45 * s), lit);
      body += airGlow * pow(s, 9.) * (1. - cover) * 1.6;
      c = mix(c, body, cover * smoothstep(.01, .15, n.y) * .92);
    } else c = mix(c, vec3(.13, .15, .05), smoothstep(0., -.12, n.y) * (1. - disc));
    c += disc * airGlow * smoothstep(.99915, .99965, s) * 30.;
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Boards: `boards` across, grain running along v, paint worn through to bare wood.
function boards({ paint, bare, count, seed, wear }) {
  const n = speckle(seed), P = shade(paint), B = shade(bare), D = shade('#1a0f0c');
  return (u, v, o) => {
    const b = Math.floor(u * count), f = u * count - b, tone = 0.86 + n(b / count + 0.01, 0.3, count, 3) * 0.26;
    const grain = n(u, v, count * 9, 5) * 0.6 + n(u, v, count * 22, 11) * 0.4;
    const gap = clamp(Math.min(f, 1 - f) * 16), knot = clamp((n(u, v, count * 2, 7) - 0.86) * 9);
    const peel = clamp((n(u, v, 23, 9) * 0.45 + n(u, v, 61, 24) * 0.3 + grain * 0.32 + (1 - clamp(v * 5)) * 0.1 - (1 - wear)) * 9);
    const wood = blend(B, D, 0.15 + (1 - grain) * 0.45 + knot * 0.3);
    o.c = blend(D, blend(P.map((x) => x * tone * (0.88 + grain * 0.2)), wood, peel), 0.12 + 0.88 * gap);
    o.h = gap * 1.1 + grain * 0.3 - peel * 0.22 - knot * 0.3;
    o.r = lerp(0.58 + grain * 0.14, 0.94, peel);
  };
}
// Bare or whitewashed timber, grain running along u.
function timber({ paint, bare, seed, wear }) {
  const n = speckle(seed), P = shade(paint), B = shade(bare), D = shade('#2a2018');
  return (u, v, o) => {
    const grain = n(u, v, 5, 26) * 0.55 + n(u, v, 13, 64) * 0.45, crack = clamp((n(u, v, 7, 34) - 0.87) * 8);
    const peel = clamp((n(u, v, 16, 8) * 0.5 + n(u, v, 48, 22) * 0.25 + grain * 0.3 - (1 - wear)) * 8);
    o.c = blend(blend(P.map((x) => x * (0.84 + grain * 0.18)), blend(B, D, (1 - grain) * 0.5), peel), D, crack * 0.75);
    o.h = grain * 0.5 - crack * 0.9 - peel * 0.25;
    o.r = lerp(0.62, 0.95, peel);
  };
}

// Several shapes as one, so that a tree is a single thing to draw.
function fuse(shapes) {
  const g = new THREE.BufferGeometry(), flat = shapes.map((s) => (s.index ? s.toNonIndexed() : s));
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const all = new Float32Array(flat.reduce((n, s) => n + s.attributes[name].array.length, 0));
    let at = 0;
    for (const s of flat) { all.set(s.attributes[name].array, at); at += s.attributes[name].array.length; }
    g.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  return g;
}

export class World {
  constructor(scene, renderer, { fine = 512, blades = 52000 } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.fine = fine;
    this.time = { value: 0 };
    this.skies = [];
    this.thick = [];         // things drawn in bulk, which a slower phone can have fewer of
    this.addSky();
    this.addLights();
    this.addGround();
    this.addLane();
    this.addBarn();
    this.addTrees();
    this.addFence();
    this.addGrass(blades);
    this.addStraw();
    this.addMotes();
    this.addTruck();
    this.setDawn(0);
    this.setTruck(0);
  }

  // How much of everything to draw. See LEVELS in look.js.
  setLevel(level) {
    if (this.sky !== level.sky) { this.sky = level.sky; this.catchSky(level.sky); }
    for (const { mesh: m, all, by } of this.thick) m.count = Math.max(1, Math.round(all * level[by]));
    const { shadow } = this.sun;
    shadow.reach[1] = level.reach;
    if (shadow.mapSize.x !== level.shadow) {
      shadow.mapSize.set(level.shadow, level.shadow);
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.motes.visible = level.post;
    this.light();
  }

  addSky() {
    const { airSun, airGlow, airHaze, airMist } = air;
    const paint = (disc) => new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: this.top ||= { value: new THREE.Color() }, time: this.time, disc: { value: disc }, airSun, airGlow, airHaze, airMist },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.)).xyww; }',
      fragmentShader: SKY,
    });
    const shape = new THREE.SphereGeometry(200, 32, 20), dome = new THREE.Mesh(shape, paint(1));
    dome.frustumCulled = false;
    dome.renderOrder = 1;      // last of the solid things, so hidden sky costs nothing
    this.scene.add(dome);
    // The same sky, without the sun itself, lights everything and shows in anything shiny.
    this.above = new THREE.Scene();
    this.above.add(new THREE.Mesh(shape, paint(0)));
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
  }

  // Photographs the sky at every hour this picture wants, for lighting things. One photograph can hold a phone up for
  // long enough to miss a beat, so they are all taken before play.
  catchSky({ size, at }) {
    for (const { shot } of this.skies) shot.dispose();
    this.skies = [];
    const now = this.dawn;
    for (const t of at) {
      this.setDawn(t);
      this.skies.push({ t, shot: this.pmrem.fromScene(this.above, 0.02, 1, 400, { size }) });
    }
    this.caught = null;
    this.setDawn(now);
  }

  addLights() {
    this.sun = new Sun('#ffffff', 5);
    this.sun.castShadow = true;
    this.sun.shadow.radius = 2.2;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.028;
    // Light bounced off the yard, so the underside of the cow never goes murky.
    this.bounce = new THREE.DirectionalLight('#ffd7ac', 0.85);
    this.bounce.position.set(0.5, -0.6, 4);
    // The plain picture's stand-in for light from the whole sky.
    this.dome = new THREE.HemisphereLight('#ffffff', '#6b5a3a', 0);
    this.dome.visible = false;
    this.scene.add(this.sun, this.bounce, this.dome);
  }

  // Light from the sky: all of it, properly, or in the plain picture just an average, with the true
  // reflection kept for what is shiny.
  light() {
    const sky = this.caught?.texture ?? null, { plain } = craft;
    this.scene.environment = plain ? null : sky;
    this.dome.visible = plain;
    this.scene.traverse(({ material: m }) => {
      if (!m?.userData.crafted) return;
      const shiny = plain && (m.metalness > 0.5 || m.clearcoat > 0 || m.roughness < 0.3) ? sky : null;
      if (!m.envMap !== !shiny) m.needsUpdate = true;
      m.envMap = shiny;
      m.envMapIntensity = plain ? this.scene.environmentIntensity : 1;
    });
  }

  addGround() {
    const g = new THREE.PlaneGeometry(190, 130, 190, 130);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -42);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    // Close detail, as one small tile: r is lumps, g is stones, b is bits of straw.
    const size = this.fine, bits = new Uint8Array(size * size * 4), n = speckle(21), r = scatter(5);
    const straw = new Float32Array(size * size);
    for (let k = 0; k < 420; k++) {
      let x = r() * size, y = r() * size;
      const a = r() * 6.28, long = size * (0.02 + r() * 0.05), light = 0.5 + r() * 0.5;
      for (let i = 0; i < long; i++) { x += Math.cos(a + i * 0.01); y += Math.sin(a + i * 0.01); straw[(Math.floor(y + size) % size) * size + (Math.floor(x + size) % size)] = light; }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, u = x / size, v = y / size;
      const lumps = n(u, v, 6) * 0.4 + n(u, v, 17) * 0.28 + n(u, v, 43) * 0.2 + n(u, v, 101) * 0.12;
      bits[i * 4] = lumps * 255;
      bits[i * 4 + 1] = clamp((n(u, v, 31) - 0.76) * 6) * 255;
      bits[i * 4 + 2] = straw[i] * 255;
      bits[i * 4 + 3] = 255;
    }
    const detail = new THREE.DataTexture(bits, size, size);
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
    detail.magFilter = THREE.LinearFilter; detail.minFilter = THREE.LinearMipmapLinearFilter;
    detail.generateMipmaps = true; detail.anisotropy = 8; detail.needsUpdate = true;
    const material = matte({ roughness: 1, userData: { rim: 0.05 } }, {
      uniforms: { detail: { value: detail } },
      vertex: { head: 'varying vec3 vGround;', body: 'vGround = position;' },
      fragment: {
        head: `varying vec3 vGround; uniform sampler2D detail; ${NOISE}
          float gWorn, gWet, gFar; vec3 gBits;`,
        body: `
          vec2 q = vGround.xz;
          float broad = n2(q * .11), fine = n2(q * 2.6);
          gBits = texture2D(detail, q * .62).rgb;
          vec3 wide = texture2D(detail, q * .083 + .3).rgb;
          gBits.r = mix(gBits.r, wide.r, .35);
          vec3 c = mix(vec3(.05, .105, .018), vec3(.13, .2, .035), broad * .6 + gBits.r * .5);
          c = mix(c, vec3(.2, .19, .06), smoothstep(.55, .8, wide.r) * .4);
          // Fields on the far hills, each its own crop, with hedges between.
          vec2 cell = q * .062 + vec2(n2(q * .05) * .7, 0.);
          vec2 id = floor(cell), f = abs(fract(cell) - .5);
          float crop = h2(id + 3.);
          vec3 field = crop < .3 ? vec3(.52, .36, .06) : crop < .55 ? vec3(.2, .3, .06) : crop < .8 ? vec3(.09, .19, .045) : vec3(.3, .2, .09);
          field *= .8 + .3 * smoothstep(.35, .65, fract((crop > .5 ? q.x : q.y) * .55)) * (.6 + .8 * wide.r);
          gFar = smoothstep(-24., -33., q.y);
          c = mix(c, field, gFar * .85);
          c = mix(c, vec3(.025, .06, .02), gFar * smoothstep(.465, .485, max(f.x, f.y)));
          // Trodden earth where the milking happens, still wet in the hollows.
          gWorn = 1. - smoothstep(.62, 1.12, length((q - vec2(-.15, .15)) / vec2(2.5, 1.5)) + (fine - .5) * .3 + (gBits.r - .5) * .5);
          float hollow = n2(q * 1.15 + 11.) + (wide.r - .5) * .5;
          gWet = gWorn * smoothstep(.56, .7, hollow) * smoothstep(1.5, .5, length((q - vec2(.95, .95)) / vec2(1.5, .75)));
          gWet = max(gWet, gWorn * smoothstep(.6, .72, hollow) * smoothstep(1.4, .4, length((q - vec2(-1.75, .85)) / vec2(.8, .6))));
          vec3 earth = mix(vec3(.105, .062, .034), vec3(.3, .2, .115), smoothstep(.25, .75, gBits.r));
          earth = mix(earth, vec3(.32, .27, .21), gBits.g * .7);
          earth = mix(earth, vec3(.62, .43, .16), gBits.b * .85 * (1. - gWet));
          earth *= mix(1., .32, gWet);
          c = mix(c, earth, gWorn);
          diffuseColor.rgb = c;`,
        rough: 'roughnessFactor = mix(mix(.96, .74, gWorn * (1. - gBits.r)), .035, smoothstep(.35, .8, gWet));',
        bump: 'rise = (gBits.r * .05 + gBits.g * .018 + gBits.b * .008) * mix(.55, 1., gWorn) * (1. - smoothstep(.3, .75, gWet)) * (1. - gFar);',
        glow: `
#ifdef PLAIN
          vec3 down = (vec4(-vViewPosition, 0.) * viewMatrix).xyz;
          outgoingLight = mix(outgoingLight, skyEdge(normalize(down * vec3(1., -1., 1.))), smoothstep(.35, .8, gWet) * (.12 + .7 * pow(1. - saturate(normalize(-down).y), 4.)));
#endif`,
      },
    });
    const ground = new THREE.Mesh(g, material);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.detail = detail;
  }

  addLane() {
    this.lane = new THREE.CatmullRomCurve3([
      V(40, 0, -62), V(22, 0, -52), V(6, 0, -44), V(16, 0, -34), V(22, 0, -26), V(10, 0, -19), V(1, 0, -14), V(-4.4, 0, -9.6),
    ], false, 'catmullrom', 0.6);
    const n = 220, width = 1.05, position = [], index = [], a = V(0, 0, 0), d = V(0, 0, 0);
    for (let i = 0; i <= n; i++) {
      this.lane.getPointAt(i / n, a);
      this.lane.getTangentAt(i / n, d);
      const nx = -d.z, nz = d.x, l = Math.hypot(nx, nz);
      for (const s of [-1, 1]) {
        const x = a.x + (nx / l) * width * s, z = a.z + (nz / l) * width * s;
        position.push(x, height(x, z) + 0.05, z);
      }
      if (i < n) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const lane = new THREE.Mesh(g, matte({ side: THREE.DoubleSide, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, userData: { rim: 0 } }, {
      uniforms: { detail: { value: this.detail } },
      vertex: { head: 'varying vec3 vGround;', body: 'vGround = position;' },
      fragment: {
        head: 'varying vec3 vGround; uniform sampler2D detail;',
        body: 'float lump = texture2D(detail, vGround.xz * .4).r; diffuseColor.rgb = mix(vec3(.24, .16, .085), vec3(.52, .4, .25), lump);',
        bump: 'rise = lump * .05;',
      },
    }));
    lane.receiveShadow = true;
    this.scene.add(lane);
  }

  addBarn() {
    const barn = new THREE.Group();
    const tile = { repeat: [1 / 3, 1 / 3] };
    const red = matte(surface(this.fine, boards({ paint: '#a3261a', bare: '#8d7a66', count: 15, seed: 9, wear: 0.42 }), { ...tile, depth: 2.4 }));
    const white = matte(surface(this.fine / 2, timber({ paint: '#efe9dc', bare: '#8f7e69', seed: 31, wear: 0.38 }), { depth: 1.4 }));
    const n = speckle(61), tin = shade('#8b97a3'), rust = shade('#7c4a2c');
    const roofing = matte({
      ...surface(this.fine, (u, v, o) => {
        const rot = clamp((n(u, v, 7) * 0.5 + n(u, v, 29) * 0.3 + n(u, v, 3, 70) * 0.25 - 0.6) * 5);
        o.c = blend(tin.map((x) => x * (0.85 + n(u, v, 5, 60) * 0.25)), rust, rot);
        o.h = Math.sin(u * Math.PI * 2 * 26) * 0.9 + n(u, v, 60) * 0.12;
        o.r = lerp(0.42, 0.9, rot);
      }, { depth: 1.7 }), metalness: 0.45,
    });

    const W = 3.3, H = 3.1;
    const outline = new THREE.Shape([[-W, 0], [W, 0], [W, H], [W * 0.66, H + 1.55], [0, H + 2.5], [-W * 0.66, H + 1.55], [-W, H]].map(([x, y]) => new THREE.Vector2(x, y)));
    barn.add(mesh(new THREE.ExtrudeGeometry(outline, { depth: 7, bevelEnabled: false }), red, { at: [0, 0, -7] }));
    const slab = (x0, y0, x1, y1) => {
      const l = Math.hypot(x1 - x0, y1 - y0);
      barn.add(mesh(new THREE.BoxGeometry(l + 0.16, 0.14, 7.7), roofing, { at: [(x0 + x1) / 2, (y0 + y1) / 2 + 0.05, -3.5], turn: [0, 0, Math.atan2(y1 - y0, x1 - x0)] }));
      barn.add(mesh(new THREE.BoxGeometry(l + 0.2, 0.2, 0.1), white, { at: [(x0 + x1) / 2, (y0 + y1) / 2 + 0.02, 0.36], turn: [0, 0, Math.atan2(y1 - y0, x1 - x0)] }));
    };
    slab(W * 1.08, H - 0.2, W * 0.66, H + 1.55); slab(W * 0.66, H + 1.55, 0, H + 2.5);
    slab(-W * 1.08, H - 0.2, -W * 0.66, H + 1.55); slab(-W * 0.66, H + 1.55, 0, H + 2.5);
    const board = (w, h, x, y, a = 0) => barn.add(mesh(new THREE.BoxGeometry(w, h, 0.08), white, { at: [x, y, 0.06], turn: [0, 0, a] }));
    board(0.18, H, -W + 0.09, H / 2); board(0.18, H, W - 0.09, H / 2);
    for (const x of [-0.85, 0.85]) {
      board(0.13, 2.4, x - 0.78, 1.2); board(0.13, 2.4, x + 0.78, 1.2);
      board(1.6, 0.13, x, 2.36); board(1.6, 0.13, x, 0.07);
      board(0.12, 2.75, x, 1.2, 0.58); board(0.12, 2.75, x, 1.2, -0.58);
    }
    barn.add(mesh(new THREE.BoxGeometry(1.1, 1.1, 0.06), '#3a1712', { at: [0, H + 1.05, 0.03] }));
    board(1.3, 0.12, 0, H + 1.62); board(1.3, 0.12, 0, H + 0.48); board(0.12, 1.2, -0.6, H + 1.05); board(0.12, 1.2, 0.6, H + 1.05);

    const silo = new THREE.Group();
    silo.add(mesh(new THREE.CylinderGeometry(1.25, 1.25, 6.6, 40), matte({
      ...surface(this.fine / 2, (u, v, o) => {
        const streak = n(u, v, 60, 3), seam = clamp(Math.min((v * 12) % 1, 1 - ((v * 12) % 1)) * 20);
        o.c = blend(shade('#c3cad0'), shade('#8a7a68'), clamp((streak - 0.62) * 2.4) * 0.7 + (1 - seam) * 0.3);
        o.h = seam * 0.6 + n(u, v, 30, 90) * 0.1;
        o.r = 0.4 + streak * 0.2;
      }, { depth: 1.2 }), metalness: 0.35,
    }), { at: [0, 3.3, 0] }));
    silo.add(mesh(new THREE.SphereGeometry(1.29, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), roofing, { at: [0, 6.6, 0] }));
    for (let i = 1; i < 6; i++) silo.add(mesh(new THREE.TorusGeometry(1.26, 0.035, 6, 30), '#aab4c0', { at: [0, i * 1.1, 0], turn: [Math.PI / 2, 0, 0] }));
    silo.position.set(-5, 0, -3.4);
    barn.add(silo);

    barn.position.set(-9.4, 0.1, -14);
    barn.rotation.y = 0.5;
    this.scene.add(glue(barn));
  }

  addTrees() {
    const r = scatter(41);
    // A spray of leaves on a clear card. A crown is hundreds of these, facing every way.
    const spray = canvasTexture(256, 256, (c) => {
      const q = scatter(77);
      c.clearRect(0, 0, 256, 256);
      const leaf = (x, y, a, l, tone) => {
        c.save(); c.translate(x, y); c.rotate(a);
        c.fillStyle = `rgb(${tone},${tone},${tone * 0.94})`;
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.42, -l * 0.42, l, 0); c.quadraticCurveTo(l * 0.42, l * 0.42, 0, 0); c.fill();
        c.strokeStyle = 'rgba(40,50,20,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(l * 0.9, 0); c.stroke();
        c.restore();
      };
      for (let twig = 0; twig < 9; twig++) {
        const a = (twig / 9) * 6.28 + q() * 0.5;
        for (let k = 0; k < 9; k++) {
          const far = 12 + k * 11 + q() * 6;
          leaf(128 + Math.cos(a) * far, 128 + Math.sin(a) * far, a + (k % 2 ? 0.8 : -0.8) + (q() - 0.5) * 0.6, 24 + q() * 13, 150 + q() * 105);
        }
      }
    });
    spray.generateMipmaps = true;
    const crown = (k, cards, big) => {
      const blobs = Array.from({ length: 9 }, (_, i) => {
        const a = i * 2.4 + k, up = i / 8, wide = 0.78 * Math.sin(0.5 + up * 2.3);
        return { c: V(Math.cos(a) * wide, 1.25 + up * 1.5, Math.sin(a) * wide), r: 0.5 + r() * 0.2 };
      });
      const position = [], normal = [], uv = [], index = [], deep = [], way = V(0, 0, 0), at = V(0, 0, 0), x = V(0, 0, 0), y = V(0, 0, 0), heart = V(0, 1.75, 0), out = V(0, 0, 0);
      for (let i = 0; i < cards; i++) {
        const b = blobs[i % blobs.length];
        way.set(r() - 0.5, r() - 0.42, r() - 0.5).normalize();
        const shell = 0.62 + r() * 0.42;
        at.copy(b.c).addScaledVector(way, b.r * shell);
        out.copy(at).sub(heart).normalize().multiplyScalar(0.55).addScaledVector(way, 0.6).normalize();
        x.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(way).normalize();
        y.crossVectors(x, way).addScaledVector(way, (r() - 0.5) * 1.1).normalize();
        const s = (0.24 + r() * 0.16) * big, k0 = position.length / 3;
        const dark = clamp((shell - 0.6) * 1.8 + way.y * 0.35 + (at.y - 1.2) * 0.12, 0.12, 1);
        for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          position.push(at.x + (x.x * a + y.x * c) * s, at.y + (x.y * a + y.y * c) * s, at.z + (x.z * a + y.z * c) * s);
          normal.push(out.x, out.y, out.z);
          uv.push(a / 2 + 0.5, c / 2 + 0.5);
          deep.push(dark);
        }
        index.push(k0, k0 + 1, k0 + 2, k0, k0 + 2, k0 + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
      g.setIndex(index);
      return g;
    };
    const limb = (from, to, a, b) => {
      const g = new THREE.CylinderGeometry(b, a, from.distanceTo(to), 9, 3), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 1 + 0.12 * Math.sin(i * 5.1); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), to.clone().sub(from).normalize()));
      g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
      g.computeVertexNormals();
      return g;
    };
    const wood = fuse([
      limb(V(0, -0.1, 0), V(0.05, 0.9, 0.02), 0.2, 0.12), limb(V(0.05, 0.85, 0.02), V(-0.05, 2.1, 0), 0.12, 0.05),
      limb(V(0.04, 0.8, 0), V(0.55, 1.6, 0.2), 0.075, 0.03), limb(V(0.03, 0.95, 0), V(-0.5, 1.75, 0.25), 0.07, 0.025),
      limb(V(0, 1.1, 0), V(0.1, 1.9, -0.55), 0.06, 0.025), limb(V(0.02, 0.7, 0), V(-0.35, 1.4, -0.4), 0.055, 0.02),
    ]);
    const n = speckle(51), bark = matte({
      ...surface(this.fine / 2, (u, v, o) => {
        const ridge = Math.abs(n(u, v, 14, 5) * 0.6 + n(u, v, 37, 12) * 0.4 - 0.5) * 2;
        o.c = blend(shade('#2c2119'), shade('#8a745c'), ridge);
        o.h = ridge * 1.6; o.r = 0.95;
      }, { depth: 2 }), userData: { rim: 0.1 },
    });

    const near = [
      [7.4, -16, 1.25], [9.4, -17.5, 1.5], [14.5, -14, 1.5], [-3.4, -26, 1.3], [17.5, -20, 1.8], [-18, -12, 1.9], [-16.5, -17, 1.6],
      [13, -30, 1.5], [1.6, -36, 1.4], [-7, -33, 1.6], [-15, -36, 2], [28, -34, 2.5], [-26, -30, 2.4], [30, -20, 2.2],
    ];
    const far = [];
    while (far.length < 90) far.push([(r() - 0.5) * 140, -38 - r() * 55, 1.2 + r() * 1.2]);

    const leaf = matte({ map: spray, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.62, userData: { rim: 0 } }, {
      uniforms: { time: this.time },
      vertex: {
        head: 'attribute float deep; varying float vDeep; uniform float time;',
        body: `vDeep = deep;
          #ifdef USE_INSTANCING
          vec4 root = instanceMatrix * vec4(0., 0., 0., 1.);
          float sway = sin(time * 1.1 + root.x) * .5 + sin(time * 2.3 + position.x * 4. + root.z) * .25;
          transformed.x += sway * .035 * position.y; transformed.y += sin(time * 3.1 + position.z * 7. + root.x) * .012;
          #endif`,
      },
      fragment: {
        head: 'varying float vDeep;',
        // Leaves thin out with distance as the card shrinks; this keeps their edges.
        body: `diffuseColor.a = clamp((diffuseColor.a - .4) / max(fwidth(diffuseColor.a), .0001) + .55, 0., 1.);
          diffuseColor.rgb *= mix(.22, 1.05, vDeep);`,
        glow: `vec3 toSun = normalize((viewMatrix * vec4(sunBeam, 0.)).xyz);
          outgoingLight += diffuseColor.rgb * vec3(1.25, 1.2, .35) * sunTint * vDeep * (.18 + 1.1 * pow(saturate(dot(toEye, -toSun)), 2.));`,
      },
    });
    const o = new THREE.Object3D(), c = new THREE.Color();
    const greens = ['#4a7a22', '#6b9427', '#35661f', '#829c2c', '#577f2a'];
    const plant = (places, shape, cast) => {
      const crowns = new THREE.InstancedMesh(shape, leaf, places.length), trunks = new THREE.InstancedMesh(wood, bark, places.length);
      places.forEach(([x, z, s], i) => {
        o.position.set(x, height(x, z) - 0.1, z);
        o.rotation.set(0, r() * 6, 0);
        o.scale.set(s, s * (0.95 + r() * 0.35), s);
        o.updateMatrix();
        crowns.setMatrixAt(i, o.matrix);
        trunks.setMatrixAt(i, o.matrix);
        crowns.setColorAt(i, c.set(greens[Math.floor(r() * greens.length)]));
      });
      crowns.castShadow = trunks.castShadow = crowns.receiveShadow = trunks.receiveShadow = cast;
      crowns.frustumCulled = trunks.frustumCulled = false;
      this.scene.add(crowns, trunks);
    };
    [0, 1, 2].forEach((k) => plant(near.filter((_, i) => i % 3 === k), crown(k, 620, 1), true));
    [0, 1].forEach((k) => plant(far.filter((_, i) => i % 2 === k), crown(k + 5, 130, 1.75), false));
  }

  addFence() {
    const wood = matte(surface(this.fine / 2, timber({ paint: '#e9e3d6', bare: '#a39580', seed: 12, wear: 0.36 }), { wide: 2, depth: 1.6 }));
    const r = scatter(77);
    const fence = new THREE.Group();
    for (let x = -11; x <= 12; x += 1.9) {
      fence.add(mesh(new THREE.BoxGeometry(0.13, 1.16, 0.13), wood, { at: [x, 0.55, -2.35], turn: [(r() - 0.5) * 0.04, (r() - 0.5) * 0.1, (r() - 0.5) * 0.05] }));
      for (const y of [0.44, 0.86]) {
        fence.add(mesh(new THREE.BoxGeometry(1.98, 0.12, 0.05), wood, { at: [x + 0.95, y + (r() - 0.5) * 0.03, -2.27], turn: [0, 0, (r() - 0.5) * 0.025] }));
      }
    }
    this.scene.add(glue(fence));
  }

  addGrass(count) {
    const blade = new THREE.BufferGeometry(), rows = 4, position = [], normal = [], index = [];
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, w = 0.0125 * (1 - u ** 2.2) + 0.0006, bend = u * u * 0.3;
      for (const side of i < rows ? [-1, 1] : [0]) { position.push(side * w, u * (1 - u * 0.12), bend); normal.push(side * 0.45, 0.72, 0.5 - u * 0.4); }
      if (i < rows - 1) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    index.push(rows * 2 - 2, rows * 2 - 1, rows * 2);
    blade.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    blade.setIndex(index);
    const material = matte({ side: THREE.DoubleSide, roughness: 0.5, userData: { rim: 0 } }, {
      uniforms: { time: this.time },
      vertex: {
        head: 'uniform float time; varying float vUp;',
        body: `vUp = position.y;
          #ifdef USE_INSTANCING
          vec4 root = instanceMatrix * vec4(0., 0., 0., 1.);
          float gust = sin(root.x * .7 + root.z * .3 + time * 1.5) * .5 + sin(root.x * 2.3 + root.z * 1.7 + time * 2.7) * .25 + sin(root.x * 9. + time * 5.) * .06;
          transformed.z += gust * .24 * position.y * position.y;
          #endif`,
      },
      fragment: {
        head: 'varying float vUp;',
        body: 'diffuseColor.rgb *= mix(vec3(.16, .2, .12), vec3(1.15, 1.1, .85), vUp * vUp * .6 + vUp * .4);',
        glow: `vec3 toSun = normalize((viewMatrix * vec4(sunBeam, 0.)).xyz);
          outgoingLight += diffuseColor.rgb * vec3(1.2, 1.15, .3) * sunTint * vUp * (.12 + 1.3 * pow(saturate(dot(toEye, -toSun)), 2.));`,
      },
    });
    const grass = new THREE.InstancedMesh(blade, material, count);
    const daisies = 190;
    const petals = new THREE.CircleGeometry(0.036, 16);
    const pp = petals.attributes.position;
    for (let i = 1; i < pp.count; i++) if (i % 2) pp.setXYZ(i, pp.getX(i) * 0.55, pp.getY(i) * 0.55, 0.004);
    petals.rotateX(-Math.PI / 2);
    const flower = new THREE.InstancedMesh(petals, matte({ side: THREE.DoubleSide, userData: { rim: 0 } }), daisies);
    const hearts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 8, 6), matte({ color: '#ffc531' }), daisies);

    const r = scatter(1234), o = new THREE.Object3D(), c = new THREE.Color();
    const greens = ['#5f8f26', '#7ba332', '#4a7a22', '#94a83c', '#3f6d22', '#a59a48'];
    const spot = () => {
      for (;;) {
        const near = r() < 0.46;
        const z = near ? 2.1 - r() * 5 : -2 - Math.pow(r(), 0.75) * 17;
        const x = (r() - 0.5) * (near ? 10 : 14 - z * 1.25);
        const worn = Math.hypot((x + 0.15) / 2.35, (z - 0.15) / 1.4);
        if (worn > 1 || r() < (worn - 0.72) * 1.2) return [x, z, clamp(worn - 0.55, 0.35, 1)];
      }
    };
    for (let i = 0; i < count; i++) {
      const [x, z, tall] = spot();
      o.position.set(x, height(x, z) - 0.01, z);
      o.rotation.set(0, r() * Math.PI * 2, 0);
      const clump = 0.6 + 0.8 * Math.sin(x * 1.9 + Math.sin(z * 1.3) * 2) ** 2, away = 1 + Math.max(0, -z - 4) * 0.11;
      o.scale.set((0.8 + r() * 0.6) * away, (0.1 + r() * 0.17 * clump) * tall * (1 + (away - 1) * 0.3), 0.13 + r() * 0.2);
      o.updateMatrix();
      grass.setMatrixAt(i, o.matrix);
      grass.setColorAt(i, c.set(greens[Math.floor(r() * greens.length)]));
    }
    for (let i = 0; i < daisies; i++) {
      const [x, z] = spot();
      o.position.set(x, height(x, z) + 0.13 + r() * 0.1, z);
      o.rotation.set((r() - 0.3) * 0.7, r() * 6, 0);
      o.scale.setScalar(0.9 + r() * 0.7);
      o.updateMatrix();
      flower.setMatrixAt(i, o.matrix);
      flower.setColorAt(i, c.set(r() < 0.72 ? '#ffffff' : '#ffd84a'));
      o.position.y += 0.008;
      o.updateMatrix();
      hearts.setMatrixAt(i, o.matrix);
    }
    grass.receiveShadow = flower.receiveShadow = true;
    grass.frustumCulled = flower.frustumCulled = hearts.frustumCulled = false;
    this.thick.push({ mesh: grass, all: count, by: 'grass' });
    this.scene.add(grass, flower, hearts);
  }

  // Loose straw trodden into the yard.
  addStraw() {
    const count = 520, r = scatter(303), o = new THREE.Object3D(), c = new THREE.Color();
    const straw = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 1), matte({ roughness: 0.6, userData: { rim: 0 } }), count);
    for (let i = 0; i < count; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * 1.12;
      o.position.set(-0.15 + Math.cos(a) * d * 2.5, 0.006 + r() * 0.008, 0.15 + Math.sin(a) * d * 1.5);
      o.rotation.set((r() - 0.5) * 0.16, r() * 6.28, (r() - 0.5) * 0.12);
      o.scale.set(0.05 + r() * 0.11, 0.005, 0.0035);
      o.updateMatrix();
      straw.setMatrixAt(i, o.matrix);
      straw.setColorAt(i, c.set(['#d8b463', '#b98d3c', '#e6cb85', '#9c7a3a'][i % 4]));
    }
    straw.receiveShadow = straw.castShadow = true;
    straw.frustumCulled = false;
    this.scene.add(straw);
    this.thick.push({ mesh: straw, all: count, by: 'leaves' });
  }

  // Dust and seeds adrift in the sun.
  addMotes() {
    const count = 150, r = scatter(99), g = new THREE.BufferGeometry(), at = [], seed = [];
    for (let i = 0; i < count; i++) { at.push((r() - 0.5) * 9, 0.1 + r() * 2.8, 2.2 - r() * 7); seed.push(r()); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: this.time, airGlow: air.airGlow, tall: this.tall = { value: 700 } },
      vertexShader: `attribute float seed; uniform float time, tall; varying float vLit;
        void main() {
          vec3 p = position + vec3(sin(time * .21 + seed * 40.) * .5 + time * .05, sin(time * .33 + seed * 70.) * .22, cos(time * .17 + seed * 20.) * .4);
          p.x = mod(p.x + 4.5, 9.) - 4.5;
          vec4 m = modelViewMatrix * vec4(p, 1.);
          vLit = (.35 + .65 * pow(.5 + .5 * sin(time * 1.3 + seed * 90.), 3.)) * smoothstep(.5, 1.5, -m.z);
          gl_Position = projectionMatrix * m;
          gl_PointSize = tall * (.0028 + seed * .0042) / -m.z;
        }`,
      fragmentShader: `uniform vec3 airGlow; varying float vLit;
        void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(airGlow * 1.5, pow(max(0., 1. - d), 1.8) * vLit * .55); }`,
    }));
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
  }

  addTruck() {
    const truck = new THREE.Group();
    const cream = matte({ color: '#f3ead2', roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12 });
    const blue = matte({ color: '#16339c', roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.1 });
    const tyre = matte({ color: '#26242b' });
    const chrome = matte({ color: '#c9d0d8', roughness: 0.22, metalness: 1 });
    truck.add(mesh(clay([
      { from: [-0.05, 0.05, -0.2], to: [-0.05, 0.05, 0.2], r: [0.42, 0.42] },
      { from: [0.0, 0.62, -0.2], to: [0.0, 0.62, 0.2], r: [0.36, 0.36], k: 0.2 },
      { from: [0.5, 0.0, -0.2], to: [0.5, 0.0, 0.2], r: [0.32, 0.32], k: 0.2 },
    ], { cell: 0.075 }), blue, { at: [1.35, 0.72, 0] }));
    truck.add(mesh(new THREE.BoxGeometry(0.1, 0.42, 0.78), matte({ color: '#bfe4f5', roughness: 0.15 }), { at: [1.69, 1.42, 0], turn: [0, 0, 0.12] }));
    const tank = mesh(new THREE.CapsuleGeometry(0.66, 1.7, 8, 26), cream, { at: [-0.35, 1.24, 0], turn: [0, 0, Math.PI / 2] });
    truck.add(tank);
    for (const x of [-1.05, 0.35]) truck.add(mesh(new THREE.TorusGeometry(0.67, 0.035, 8, 32), blue, { at: [x, 1.24, 0], turn: [0, Math.PI / 2, 0] }));
    truck.add(mesh(new THREE.BoxGeometry(2.9, 0.16, 0.9), chrome, { at: [-0.2, 0.52, 0] }));
    // A drop of milk on each side, so you know what it is here for.
    for (const s of [1, -1]) {
      truck.add(mesh(new THREE.SphereGeometry(0.2, 18, 14), blue, { at: [-0.35, 1.18, s * 0.62], scale: [1, 1, 0.3] }));
      truck.add(mesh(new THREE.ConeGeometry(0.168, 0.3, 18), blue, { at: [-0.35, 1.45, s * 0.6], scale: [1, 1, 0.3], turn: [s * -0.12, 0, 0] }));
    }
    this.wheels = [];
    for (const x of [-1.15, -0.55, 1.35]) for (const z of [0.48, -0.48]) {
      const w = new THREE.Group();
      w.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 20), tyre, { turn: [Math.PI / 2, 0, 0] }));
      w.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 12), chrome, { turn: [Math.PI / 2, 0, 0] }));
      w.position.set(x, 0.3, z);
      truck.add(w);
      this.wheels.push(w);
    }
    for (const z of [0.24, -0.24]) truck.add(mesh(new THREE.SphereGeometry(0.075, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff6c8' }), { at: [2.14, 0.8, z], cast: false }));
    glue(truck, this.wheels);
    truck.scale.setScalar(1.15);
    this.truck = truck;
    this.scene.add(truck);
  }

  // 0 is over the hill, 1 is at the gate.
  setTruck(progress, bumpy = false) {
    const u = lerp(0.07, 1, clamp(progress));
    const p = this.lane.getPointAt(u), q = this.lane.getPointAt(Math.min(1, u + 0.012)), o = this.lane.getPointAt(Math.max(0, u - 0.012));
    const yq = height(q.x, q.z), yo = height(o.x, o.z);
    this.truck.position.set(p.x, height(p.x, p.z) + 0.05, p.z);
    const dx = q.x - o.x, dz = q.z - o.z;
    this.truck.rotation.set(0, Math.atan2(-dz, dx), Math.atan2(yq - yo, Math.hypot(dx, dz)), 'YZX');
    this.truck.position.y += Math.abs(Math.sin(u * 260)) * 0.02;
    if (bumpy) for (const at of [0.45, 0.62, 0.8, 0.92]) this.truck.position.y += Math.max(0, 1 - Math.abs(u - at) * 90) * 0.3;
    this.wheels.forEach((w) => { w.rotation.z = -u * 340; });
  }

  // 0 is first light, 1 is full morning.
  setDawn(t) {
    mix(DAWN.top, t, this.top.value);
    mix(DAWN.haze, t, air.airHaze.value).multiplyScalar(lerp(0.72, 0.95, t));
    mix(DAWN.glow, t, air.airGlow.value).multiplyScalar(lerp(1.35, 1.3, t));
    air.airSun.value.set(-0.86, lerp(0.13, 0.5, t), -0.5).normalize();
    air.airMist.value = lerp(0.62, 0.1, t);
    this.sun.position.set(lerp(-7.5, -5, t), lerp(3.9, 8.2, t), lerp(3.6, 5, t));
    mix(DAWN.sun, t, this.sun.color);
    this.sun.intensity = lerp(5.2, 5.4, t);
    this.bounce.intensity = lerp(0.6, 0.8, t);
    air.sunBeam.value.copy(this.sun.position).normalize();
    air.sunTint.value.copy(this.sun.color);
    mix(DAWN.rim, t, rimColour.value);
    this.scene.environmentIntensity = lerp(0.95, 0.85, t);
    this.dome.color.copy(this.top.value).lerp(air.airHaze.value, 0.62);
    this.dome.intensity = Math.PI * this.scene.environmentIntensity;
    this.dawn = t;
    if (!this.skies.length) return;
    const { shot } = this.skies.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    if (shot !== this.caught) { this.caught = shot; this.light(); }
  }

  update(dt) { this.time.value += dt; }
}
