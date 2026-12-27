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

// Every solid thing uses this: matte, with a soft lit edge like morning haze.
export const rimColour = { value: new THREE.Color('#ffd9b8') };

export function matte(options = {}, { vertex = {}, fragment = {}, uniforms = {} } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, ...options });
  const rim = options.userData?.rim ?? 0.35;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { rimColour, rimPower: { value: rim } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertex.head || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex.body || ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 rimColour; uniform float rimPower;\n${fragment.head || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragment.body || ''}`)
      .replace('#include <opaque_fragment>', `
        float rimEdge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
        outgoingLight += rimColour * rimPower * rimEdge * (0.35 + 0.65 * saturate(normal.y + 0.35));
        #include <opaque_fragment>`);
  };
  const key = [vertex.head, vertex.body, fragment.head, fragment.body].join('|');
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
