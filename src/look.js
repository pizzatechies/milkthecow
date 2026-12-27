// The camera's eye: turns the plain drawing of the farm into a picture. The scene is drawn in high
// dynamic range, then gets contact shadows, a soft background, sunbeams, glow, and film.
import * as THREE from 'three';
import { air } from './kit.js';

const hours = (n) => Array.from({ length: n }, (_, i) => i / (n - 1));

// How much work each picture is. `main.js` finds the best one the device can draw in time.
//   still  shadows are redrawn every so many pictures
//   sky    how sharply the sky is caught for lighting things, and at which hours (0 is first light, 1 is full morning)
export const LEVELS = [
  { name: 'Fast', post: false, sharp: 1.5, samples: 0, shadow: 1024, reach: 45, still: 3, sky: { size: 32, at: [0.4] }, fur: 0, grass: 0.09, leaves: 0.4 },
  { name: 'Balanced', post: true, sharp: 1.5, samples: 2, ao: 7, blur: 0, beams: 12, crisp: 0.2, shadow: 1024, reach: 70, still: 2, sky: { size: 64, at: hours(8) }, fur: 10, grass: 0.32, leaves: 0.7 },
  { name: 'Full', post: true, sharp: 2, samples: 4, ao: 14, blur: 18, beams: 24, crisp: 0.28, shadow: 2048, reach: 85, still: 1, sky: { size: 256, at: hours(14) }, fur: 20, grass: 1, leaves: 1 },
];

const VERTEX = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = `
  uniform sampler2D depths; uniform vec2 lens; uniform vec2 range;
  float farAt(vec2 p) { float d = texture2D(depths, p).r; return range.x * range.y / (range.y - d * (range.y - range.x)); }
  vec3 spotAt(vec2 p) { float z = farAt(p); return vec3((p * 2. - 1.) * lens * z, -z); }
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

const PASSES = {
  // Contact shadow: how closed-in is each point by what is around it? (After Morgan McGuire's "SAO".)
  contact: `${DEPTH} varying vec2 at; uniform vec2 texel;
    void main() {
      vec3 p = spotAt(at);
      if (-p.z > 60.) { gl_FragColor = vec4(1., -p.z, 0., 1.); return; }
      vec3 l = spotAt(at - vec2(texel.x, 0.)), r = spotAt(at + vec2(texel.x, 0.)), d = spotAt(at - vec2(0., texel.y)), u = spotAt(at + vec2(0., texel.y));
      vec3 x = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, y = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p;
      vec3 n = normalize(cross(x, y));
      float reach = .3 + .02 * -p.z, wide = min(.16, reach / (-p.z * lens.y) * .5), turn = dither(gl_FragCoord.xy) * 6.283, sum = 0.;
      for (int i = 0; i < TAPS; i++) {
        float a = (float(i) + .5) / float(TAPS), t = turn + float(i) * 2.399963;
        vec3 v = spotAt(at + vec2(cos(t) * lens.y / lens.x, sin(t)) * wide * a) - p;
        float vv = dot(v, v), f = max(reach * reach - vv, 0.);
        sum += f * f * f * max((dot(v, n) - .012 - .0012 * -p.z) / (vv + .004), 0.);
      }
      gl_FragColor = vec4(max(0., 1. - sum * 5.5 / (pow(reach, 6.) * float(TAPS)) * reach), -p.z, 0., 1.);
    }`,
  smooth: `varying vec2 at; uniform sampler2D from; uniform vec2 way;
    void main() {
      vec2 c = texture2D(from, at).rg; float sum = c.r * .2, w = .2;
      for (int i = -3; i <= 3; i++) if (i != 0) {
        vec2 s = texture2D(from, at + way * float(i)).rg;
        float k = (.19 - .035 * abs(float(i))) * max(0., 1. - abs(s.g - c.g) / (c.g * .045 + .02));
        sum += s.r * k; w += k;
      }
      gl_FragColor = vec4(sum / w, c.g, 0., 1.);
    }`,
  // Background blur. Things in focus never smear into it.
  blur: `${DEPTH} varying vec2 at; uniform sampler2D from; uniform float focus, shape;
    float soft(float z) { return smoothstep(focus + 2., focus + 34., z); }
    void main() {
      float mine = soft(farAt(at)), turn = dither(gl_FragCoord.xy) * 6.283, w = .0001; vec3 sum = vec3(0.);
      if (mine < .004) { gl_FragColor = vec4(min(texture2D(from, at).rgb, 30.), 0.); return; }
      for (int i = 0; i < TAPS; i++) {
        float r = sqrt((float(i) + .5) / float(TAPS)), t = turn + float(i) * 2.399963;
        vec2 p = at + vec2(cos(t) / shape, sin(t)) * r * .0085 * mine;
        float k = smoothstep(.0, .06, soft(farAt(p)));
        vec3 c = min(texture2D(from, p).rgb, 30.);
        k *= 1. + dot(c, vec3(.12));
        sum += c * k; w += k;
      }
      gl_FragColor = vec4(sum / w, mine);
    }`,
  // Sunbeams: march towards the sun and see how much open sky is on the way.
  beams: `${DEPTH} varying vec2 at; uniform vec2 sunSpot; uniform float shape;
    void main() {
      vec2 way = sunSpot - at; float open = 0., jitter = dither(gl_FragCoord.xy);
      for (int i = 0; i < TAPS; i++) {
        vec2 p = at + way * min(1., .9 / max(length(way), .001)) * (float(i) + jitter) / float(TAPS);
        open += (p.x < 0. || p.x > 1. || p.y > 1.) ? .55 : step(70., farAt(p)) * (1. - .5 * float(i) / float(TAPS));
      }
      float near = exp(-length(way * vec2(shape, 1.)) * 1.15);
      gl_FragColor = vec4(vec3(open / float(TAPS) * near), 1.);
    }`,
  // Glow, by halving the picture again and again, then building it back up. (After Jimenez, 2014.)
  down: `varying vec2 at; uniform sampler2D from; uniform vec2 texel; uniform float first;
    vec3 tap(float x, float y) { vec3 c = min(texture2D(from, at + texel * vec2(x, y)).rgb, 60.); return first > .5 ? c / (1. + dot(c, vec3(.3))) : c; }
    void main() {
      vec3 c = tap(0., 0.) * .125 + (tap(-1., -1.) + tap(1., -1.) + tap(-1., 1.) + tap(1., 1.)) * .125
        + (tap(-2., 0.) + tap(2., 0.) + tap(0., -2.) + tap(0., 2.)) * .0625 + (tap(-2., -2.) + tap(2., -2.) + tap(-2., 2.) + tap(2., 2.)) * .03125;
      gl_FragColor = vec4(first > .5 ? c / max(.05, 1. - dot(c, vec3(.3))) : c, 1.);
    }`,
  up: `varying vec2 at; uniform sampler2D from, with_; uniform vec2 texel; uniform float keep;
    vec3 tap(float x, float y) { return texture2D(from, at + texel * vec2(x, y)).rgb; }
    void main() {
      vec3 c = tap(0., 0.) * .25 + (tap(-1., 0.) + tap(1., 0.) + tap(0., -1.) + tap(0., 1.)) * .125 + (tap(-1., -1.) + tap(1., -1.) + tap(-1., 1.) + tap(1., 1.)) * .0625;
      gl_FragColor = vec4(mix(texture2D(with_, at).rgb, c, keep), 1.);
    }`,
  // Everything together, then onto film.
  film: `${DEPTH} varying vec2 at; uniform sampler2D from, contact, soft, beam, glow; uniform vec2 texel, half_; uniform vec3 beamTint;
    uniform float shape, time, crisp, blurred;
    #include <common>
    #include <tonemapping_pars_fragment>
    vec3 pic(vec2 p) { return texture2D(from, p).rgb; }
    float shut(vec2 p, float z) {
      float sum = 0., w = .0001;
      for (int i = 0; i < 4; i++) {
        vec2 s = texture2D(contact, p + half_ * vec2(i < 2 ? -.5 : .5, (i == 0 || i == 2) ? -.5 : .5)).rg;
        float k = 1. / (.02 + abs(s.g - z) / z * 8.);
        sum += s.r * k; w += k;
      }
      return sum / w;
    }
    void main() {
      float z = farAt(at); vec2 off = at - .5; vec3 c = pic(at);
      // A real lens is a touch sharper in the middle and splits colours a hair at the corners.
      float edge = dot(off, off);
      if (crisp > .25) { vec2 split = off * edge * .0035; c.r = pic(at + split).r; c.b = pic(at - split).b; }
      vec3 n = pic(at + vec2(0., texel.y)), s = pic(at - vec2(0., texel.y)), e = pic(at + vec2(texel.x, 0.)), w = pic(at - vec2(texel.x, 0.));
      vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
      c = clamp(c + (c - (n + s + e + w) * .25) * crisp, lo, hi);
      if (z < 60.) { float a = shut(at, z); c *= mix(vec3(1.), mix(vec3(.13, .09, .1), vec3(1.), a), smoothstep(60., 25., z) * .85); }
      if (blurred > .5) { vec4 b = texture2D(soft, at); c = mix(c, b.rgb, smoothstep(.02, .3, b.a)); }
      c = mix(c, texture2D(glow, at).rgb, .085);
      c += beamTint * texture2D(beam, at).r;
      c *= 1. - edge * .55;
      c = ACESFilmicToneMapping(c);
      // The grade: warm lights, cool shadows, a little more colour.
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, 1.13);
      c *= mix(vec3(.93, .985, 1.07), vec3(1.035, 1.005, .955), smoothstep(.03, .55, l));
      c = max(c, 0.);
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022;
    }`,
};

export class Look {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera });
    this.level = LEVELS[0];
    this.focus = 3.5;
    this.time = 0;
    this.sheet = new THREE.Mesh(new THREE.BufferGeometry(), null);
    this.sheet.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.sheet.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.sheet.frustumCulled = false;
    this.flat = new THREE.Camera();
    this.size = new THREE.Vector2();
    this.spot = new THREE.Vector3();
    this.lens = { depths: { value: null }, lens: { value: new THREE.Vector2() }, range: { value: new THREE.Vector2() }, shape: { value: 1 } };
  }

  set(level) {
    this.level = level;
    this.clear();
    if (!level.post) return;
    const pass = (name, uniforms, taps) => new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: PASSES[name], depthTest: false, depthWrite: false, toneMapped: false,
      defines: taps ? { TAPS: taps } : {},
      uniforms: { ...this.lens, ...Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])) },
    });
    const two = () => new THREE.Vector2();
    this.pass = {
      contact: pass('contact', { texel: two() }, level.ao),
      smooth: pass('smooth', { from: null, way: two() }),
      beams: pass('beams', { sunSpot: two() }, level.beams),
      down: pass('down', { from: null, texel: two(), first: 0 }),
      up: pass('up', { from: null, with_: null, texel: two(), keep: 0.6 }),
      film: pass('film', { from: null, contact: null, soft: null, beam: null, glow: null, texel: two(), half_: two(), beamTint: new THREE.Color(), time: 0, crisp: level.crisp, blurred: level.blur ? 1 : 0 }),
    };
    if (level.blur) this.pass.blur = pass('blur', { from: null, focus: 3.5 }, level.blur);
  }

  clear() {
    for (const t of Object.values(this.sheets || {}).flat()) { t.depthTexture?.dispose(); t.dispose(); }
    for (const p of Object.values(this.pass || {})) p.dispose();
    this.sheets = this.pass = null;
    this.size.set(0, 0);
  }

  // Paper to draw on, cut to the size of the window.
  cut(w, h) {
    for (const t of Object.values(this.sheets || {}).flat()) { t.depthTexture?.dispose(); t.dispose(); }
    const make = (part, options = {}) => new THREE.WebGLRenderTarget(Math.max(2, Math.ceil(w / part)), Math.max(2, Math.ceil(h / part)), { type: THREE.HalfFloatType, depthBuffer: false, ...options });
    const full = make(1, { depthBuffer: true, samples: this.level.samples });
    full.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const steps = Math.min(6, Math.max(3, Math.floor(Math.log2(h)) - 4));
    this.sheets = {
      full, contact: [make(2), make(2)], beam: make(4),
      down: Array.from({ length: steps }, (_, i) => make(2 ** (i + 1))), up: Array.from({ length: steps - 1 }, (_, i) => make(2 ** (i + 1))),
      ...(this.level.blur ? { soft: make(2) } : {}),
    };
  }

  run(material, target, values = {}) {
    for (const [k, v] of Object.entries(values)) {
      const u = material.uniforms[k];
      if (v?.isVector2 || v?.isColor) u.value.copy(v); else u.value = v;
    }
    this.sheet.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.sheet, this.flat);
  }

  draw() {
    const { renderer, scene, camera, level } = this;
    if (!level.post) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!size.equals(this.size)) { this.cut(size.x, size.y); this.size.copy(size); }
    const { pass, sheets } = this, { full, contact, beam, down, up, soft } = sheets;
    const per = (t) => new THREE.Vector2(1 / t.width, 1 / t.height);
    const tall = Math.tan((camera.fov * Math.PI) / 360);
    this.lens.lens.value.set(tall * camera.aspect, tall);
    this.lens.range.value.set(camera.near, camera.far);
    this.lens.shape.value = camera.aspect;
    this.lens.depths.value = full.depthTexture;

    renderer.setRenderTarget(full);
    renderer.render(scene, camera);
    const drawn = { ...renderer.info.render };

    this.run(pass.contact, contact[0], { texel: per(contact[0]) });
    this.run(pass.smooth, contact[1], { from: contact[0].texture, way: new THREE.Vector2(1 / contact[0].width, 0) });
    this.run(pass.smooth, contact[0], { from: contact[1].texture, way: new THREE.Vector2(0, 1 / contact[0].height) });
    if (soft) this.run(pass.blur, soft, { from: full.texture, focus: this.focus });

    // Where the sun would be on the picture, even when that is off the edge of it.
    const s = this.spot.copy(air.airSun.value).multiplyScalar(100).add(camera.position).applyMatrix4(camera.matrixWorldInverse);
    const ahead = -s.z > 1 ? 1 : 0;
    const sunSpot = new THREE.Vector2(0.5 + (0.5 * s.x) / (Math.max(1, -s.z) * tall * camera.aspect), 0.5 + (0.5 * s.y) / (Math.max(1, -s.z) * tall));
    if (ahead) this.run(pass.beams, beam, { sunSpot });

    down.forEach((to, i) => this.run(pass.down, to, { from: i ? down[i - 1].texture : full.texture, texel: per(i ? down[i - 1] : full), first: i ? 0 : 1 }));
    for (let i = up.length - 1; i >= 0; i--) {
      const small = i === up.length - 1 ? down[i + 1] : up[i + 1];
      this.run(pass.up, up[i], { from: small.texture, with_: down[i].texture, texel: per(small), keep: 0.62 });
    }
    this.time = (this.time + 7.13) % 97;
    this.run(pass.film, null, {
      from: full.texture, contact: contact[0].texture, soft: soft?.texture ?? null, beam: beam.texture, glow: up[0].texture,
      texel: per(full), half_: per(contact[0]), time: this.time,
      beamTint: air.airGlow.value.clone().multiplyScalar(ahead * 0.55),
    });
    Object.assign(renderer.info.render, drawn);
  }

  // Draw one frame and look at it. Some phones claim to manage this and then show black.
  works() {
    this.draw();
    const { renderer, sheets } = this;
    if (!sheets) return true;
    const test = new THREE.WebGLRenderTarget(32, 32), px = new Uint8Array(32 * 32 * 4);
    this.run(this.pass.film, test);
    renderer.readRenderTargetPixels(test, 0, 0, 32, 32, px);
    renderer.setRenderTarget(null);
    test.dispose();
    let sum = 0, low = 255, high = 0;
    for (let i = 0; i < px.length; i += 4) { const l = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += l; low = Math.min(low, l); high = Math.max(high, l); }
    const mean = sum / 1024;
    return mean > 25 && mean < 235 && high - low > 40;
  }
}
