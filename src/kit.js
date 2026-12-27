// Small shared helpers for building and animating things.
import * as THREE from 'three';
import { sculpt } from './sdf.js';

export const damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const ease = (t) => t * t * (3 - 2 * t);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Repeatable scatter, so the meadow looks the same every time.
export function scatter(seed) {
  let s = seed;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

export const rimColour = { value: new THREE.Color('#ffd9b8') };

// The light and air every surface shares, so that the whole farm agrees on the weather.
export const air = {
  airSun: { value: new THREE.Vector3(-0.85, 0.2, -0.5) },      // where the sky is brightest
  airGlow: { value: new THREE.Color('#ffc58a') },              // haze, looking towards it
  airHaze: { value: new THREE.Color('#c9d6ea') },              // and away from it
  airMist: { value: 0.3 },                                     // lying in the low ground
  sunBeam: { value: new THREE.Vector3(-0.7, 0.4, 0.5) },       // the way sunlight comes from
  sunTint: { value: new THREE.Color('#ffd9b0') },
};
export const AIR = `
  uniform vec3 airSun, airGlow, airHaze; uniform float airMist;
  vec3 skyEdge(vec3 ray) { return mix(airHaze, airGlow, pow(max(dot(normalize(ray * vec3(1., .55, 1.)), normalize(airSun * vec3(1., .55, 1.))), 0.), 4.)); }
  vec3 throughAir(vec3 c, vec3 ray, float far, float high) {
    float thin = 1. - exp(-max(0., far - 7.) * .0088);
    float mist = airMist * (1. - exp(-max(0., far - 9.) * .032)) * exp(-max(0., high) * .38);
    return mix(c, skyEdge(ray), 1. - (1. - thin) * (1. - mist));
  }`;

// Cheap repeatable noise for painting surfaces in the shader.
export const NOISE = `
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.), f.x), f.y); }
  float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;

// The plain picture leaves out relief finer than a phone can show anyway.
export const craft = { plain: false };
export function setPlain(scene, plain) {
  craft.plain = plain;
  scene.traverse(({ material }) => {
    if (!material?.userData.crafted || 'PLAIN' in material.defines === plain) return;
    if (plain) material.defines.PLAIN = ''; else delete material.defines.PLAIN;
    material.needsUpdate = true;
  });
}

// Every solid thing uses this: a physical material, lit by the sun and the sky, seen through the
// morning air. The hooks add to it:
//   vertex.body    moves things about (transformed)
//   fragment.body  paints (diffuseColor)
//   fragment.rough changes roughnessFactor
//   fragment.bump  sets `rise`, a height in metres, which the light then picks out
//   fragment.glow  adds light at the end (outgoingLight)
// The plain picture looks each dot's shadow up once in place of five times, and works its shine out the short way,
// as most games for phones do. Things that mirror the sky still get the long sum.
const SHADOWS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+[\s\S]*?\) \* 0\.2;/, (long) => `
  #ifdef PLAIN
    shadow = texture(shadowMap, shadowCoord.xyz);
  #else
    ${long}
  #endif`);
const LIGHTS = `${THREE.ShaderChunk.lights_physical_pars_fragment}
  #if defined(PLAIN) && !defined(USE_ENVMAP) && !defined(USE_CLEARCOAT) && !defined(USE_SHEEN)
    void shortDirect(const in IncidentLight light, const in vec3 at, const in vec3 n, const in vec3 eye, const in vec3 coat, const in PhysicalMaterial m, inout ReflectedLight lit) {
      vec3 power = saturate(dot(n, light.direction)) * light.color, h = normalize(light.direction + eye);
      float nh = saturate(dot(n, h)), lh = saturate(dot(light.direction, h)), a = m.roughness * m.roughness, a2 = a * a, d = nh * nh * (a2 - 1.) + 1.;
      lit.directSpecular += power * m.specularColor * (a2 * RECIPROCAL_PI / (max(.1, lh * lh) * (m.roughness + .5) * d * d * 4.));
      lit.directDiffuse += power * BRDF_Lambert(m.diffuseContribution);
    }
    void shortDiffuse(const in vec3 power, const in vec3 at, const in vec3 n, const in vec3 eye, const in vec3 coat, const in PhysicalMaterial m, inout ReflectedLight lit) {
      lit.indirectDiffuse += power * BRDF_Lambert(m.diffuseContribution);
    }
    #undef RE_Direct
    #undef RE_IndirectDiffuse
    #undef RE_IndirectSpecular
    #define RE_Direct shortDirect
    #define RE_IndirectDiffuse shortDiffuse
  #endif`;

export function matte(options = {}, { vertex = {}, fragment = {}, uniforms = {} } = {}) {
  const Kind = 'clearcoat' in options || 'sheen' in options ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const material = new Kind({ roughness: 0.82, metalness: 0, ...options });
  const rim = options.userData?.rim ?? 0.35;
  material.userData.crafted = true;
  if (craft.plain) material.defines.PLAIN = '';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, air, { rimColour, rimPower: { value: rim } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertex.head || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${vertex.normal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex.body || ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 rimColour, sunBeam, sunTint; uniform float rimPower;
        ${AIR}
        vec3 raise(vec3 n, float rise) {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a = cross(py, n), b = cross(n, px);
          float det = dot(px, a);
          return normalize(abs(det) * n - sign(det) * (dFdx(rise) * a + dFdy(rise) * b));
        }
        ${fragment.head || ''}`)
      .replace('#include <shadowmap_pars_fragment>', () => SHADOWS)
      .replace('#include <lights_physical_pars_fragment>', () => LIGHTS)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragment.body || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${fragment.rough || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${fragment.bump ? `#ifndef PLAIN\n{ float rise = 0.; ${fragment.bump}\n normal = raise(normal, rise); }\n#endif` : ''}`)
      .replace('#include <opaque_fragment>', `
        vec3 toEye = normalize(vViewPosition);
        float rimEdge = pow(1.0 - saturate(dot(toEye, normal)), 4.0);
        outgoingLight += rimColour * rimPower * rimEdge * (0.25 + 0.75 * saturate(normal.y + 0.3)) * 0.55;
        ${fragment.glow || ''}
        #include <opaque_fragment>
        vec3 ray = (vec4(-vViewPosition, 0.) * viewMatrix).xyz;
        gl_FragColor.rgb = throughAir(gl_FragColor.rgb, ray, length(ray), cameraPosition.y + ray.y);`);
  };
  const key = [vertex.head, vertex.normal, vertex.body, fragment.head, fragment.body, fragment.rough, fragment.bump, fragment.glow].join('|');
  material.customProgramCacheKey = () => key;
  return material;
}

export function mesh(geometry, material, { at, turn, scale, cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geometry, typeof material === 'string' ? matte({ color: material }) : material);
  if (at) m.position.set(...at);
  if (turn) m.rotation.set(...turn);
  if (scale) m.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// Glues together the parts of a thing that never move against each other, one mesh for each material, so that a
// phone has a few jobs to do in place of dozens. Whatever does move goes in `loose`.
export function glue(root, loose = []) {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), lots = new Map(), at = new THREE.Matrix4(), tilt = new THREE.Matrix3(), v = new THREE.Vector3();
  const gather = (o) => {
    if (loose.includes(o)) return;
    for (const child of [...o.children]) gather(child);
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length || o === root) return;
    const key = [o.material.uuid, o.castShadow, o.receiveShadow].join();
    if (!lots.has(key)) lots.set(key, []);
    lots.get(key).push(o);
  };
  gather(root);
  for (const lot of lots.values()) {
    if (lot.length < 2) continue;
    const position = [], normal = [], uv = [], index = [];
    for (const { geometry: g, matrixWorld } of lot) {
      const first = position.length / 3, p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
      at.multiplyMatrices(home, matrixWorld);
      tilt.getNormalMatrix(at);
      for (let i = 0; i < p.count; i++) {
        position.push(...v.fromBufferAttribute(p, i).applyMatrix4(at));
        normal.push(...v.fromBufferAttribute(n, i).applyMatrix3(tilt).normalize());
        uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
      }
      for (let i = 0; i < (g.index?.count ?? p.count); i++) index.push(first + (g.index ? g.index.getX(i) : i));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    const [{ material, castShadow, receiveShadow }] = lot;
    root.add(mesh(g, material, { cast: castShadow, receive: receiveShadow }));
    for (const o of lot) { o.removeFromParent(); o.geometry.dispose(); }
  }
  return root;
}

export function clay(parts, options) {
  const data = sculpt(parts, options);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(data.tint, 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(data.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(data.skinWeight, 4));
  g.setIndex(new THREE.BufferAttribute(data.index, 1));
  return g;
}

// bones: [{ name, at: [world position in the resting pose], parent: name }]
export function rig(geometry, material, bones) {
  const made = {};
  const list = bones.map(({ name, at, parent }) => {
    const bone = new THREE.Bone();
    bone.name = name;
    const from = parent ? bones.find((b) => b.name === parent).at : [0, 0, 0];
    bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    bone.userData.rest = bone.position.clone();
    bone.userData.at = at;
    if (parent) made[parent].add(bone);
    made[name] = bone;
    return bone;
  });
  const skin = new THREE.SkinnedMesh(geometry, material);
  skin.add(list[0]);
  skin.updateMatrixWorld(true);
  skin.bind(new THREE.Skeleton(list));
  skin.castShadow = skin.receiveShadow = true;
  skin.frustumCulled = false;
  return { skin, bones: made };
}

// Put a child on a bone using resting-pose coordinates.
export function pin(bone, object, x, y, z) {
  const [bx, by, bz] = bone.userData.at;
  object.position.set(x - bx, y - by, z - bz);
  bone.add(object);
  return object;
}

export function canvasTexture(w, h, draw, { repeat } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

// --- Surfaces with real relief ---
// Painted pixel by pixel: paint(u, v, out) sets out.c = [r, g, b] (0..1, as you see it), out.h, a
// height, and out.r, how rough. Gives a colour map, a normal map and a roughness map that tile.
export function surface(size, paint, { depth = 1, repeat, wide = 1 } = {}) {
  const w = size * wide, h = size, n = w * h;
  const colour = new Uint8Array(n * 4), bumps = new Uint8Array(n * 4), rough = new Uint8Array(n * 4), high = new Float32Array(n);
  const out = { c: [1, 1, 1], h: 0, r: 0.8 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    paint(x / w, y / h, out);
    for (let k = 0; k < 3; k++) colour[i * 4 + k] = clamp(out.c[k]) * 255;
    colour[i * 4 + 3] = rough[i * 4 + 3] = bumps[i * 4 + 3] = 255;
    rough[i * 4 + 1] = clamp(out.r) * 255;
    high[i] = out.h;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = depth * size * 0.06;
    const dx = (high[y * w + ((x + w - 1) % w)] - high[y * w + ((x + 1) % w)]) * k, dy = (high[((y + h - 1) % h) * w + x] - high[((y + 1) % h) * w + x]) * k;
    const l = Math.hypot(dx, dy, 1);
    bumps[i * 4] = (dx / l) * 127 + 128; bumps[i * 4 + 1] = (dy / l) * 127 + 128; bumps[i * 4 + 2] = (1 / l) * 127 + 128;
  }
  const texture = (data) => {
    const t = new THREE.DataTexture(data, w, h);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8;
    if (repeat) t.repeat.set(...repeat);
    t.needsUpdate = true;
    return t;
  };
  const map = texture(colour);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap: texture(bumps), roughnessMap: texture(rough), roughness: 1 };
}

// Noise that repeats every `wrap` cells, for tiling.
export function speckle(seed) {
  const table = new Float32Array(4096), r = scatter(seed);
  for (let i = 0; i < 4096; i++) table[i] = r();
  const at = (x, y, wx, wy) => table[((((x % wx) + wx) % wx) * 57 + (((y % wy) + wy) % wy) * 131) & 4095];
  return (u, v, wx, wy = wx) => {
    const x = u * wx, y = v * wy, i = Math.floor(x), j = Math.floor(y), f = ease(x - i), g = ease(y - j);
    return lerp(lerp(at(i, j, wx, wy), at(i + 1, j, wx, wy), f), lerp(at(i, j + 1, wx, wy), at(i + 1, j + 1, wx, wy), f), g);
  };
}
export const shade = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export const blend = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
