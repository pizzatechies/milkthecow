// The farm around the cow: sky, hills, meadow, barn, and the lane the milk truck comes down.
import * as THREE from 'three';
import { matte, mesh, clay, canvasTexture, scatter, lerp, clamp, ease, rimColour, V } from './kit.js';

const smooth = (a, b, x) => ease(clamp((x - a) / (b - a)));

export function height(x, z) {
  const away = Math.hypot(x * 0.8, z - 0.5);
  const roll = 1.5 * Math.sin(x * 0.075 + 1.2) * Math.cos(z * 0.07) + 0.8 * Math.sin(x * 0.16 + z * 0.06) + 1.1;
  const ridge = smooth(-42, -78, z) * (9 + 4.5 * Math.sin(x * 0.045 + 0.6) + 2 * Math.sin(x * 0.11));
  return smooth(9, 30, away) * roll + ridge;
}

const DAWN = {
  top: ['#6d8ce6', '#3d9be6'], low: ['#ffcba6', '#d8f0ff'],
  sun: ['#ffcfa3', '#fff1d2'], hemi: ['#d3d3f2', '#d9ecff'], soil: ['#8a8a5c', '#9dbb62'],
  rim: ['#ffb894', '#fff0cf'],
};
const mix = (pair, t, out) => out.set(pair[0]).lerp(new THREE.Color(pair[1]), t);

export class World {
  constructor(scene, { blades = 9000, shadow = 2048 } = {}) {
    this.scene = scene;
    this.time = { value: 0 };
    this.addSky();
    this.addLights(shadow);
    this.addGround();
    this.addLane();
    this.addBarn();
    this.addTrees();
    this.addFence();
    this.addGrass(blades);
    this.addClouds();
    this.addTruck();
    this.setDawn(0);
    this.setTruck(0);
  }

  addSky() {
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, sunAt: { value: V(-0.5, 0.1, -0.8) } },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.)).xyww; }',
      fragmentShader: `uniform vec3 top, low, sun, sunAt; varying vec3 d;
        void main() {
          vec3 n = normalize(d);
          vec3 c = mix(low, top, smoothstep(-.02, .5, n.y));
          float s = max(0., dot(n, normalize(sunAt)));
          c = mix(c, sun, pow(s, 6.) * .45);
          c = mix(c, vec3(1., .98, .9), smoothstep(.9965, .9975, s));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), this.sky);
    dome.frustumCulled = false;
    dome.renderOrder = -1;
    this.scene.add(dome);
    this.scene.fog = new THREE.Fog('#ffffff', 22, 125);
  }

  addLights(size) {
    this.hemi = new THREE.HemisphereLight('#ffffff', '#889966', 2.1);
    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.radius = 2.4;
    this.sun.shadow.normalBias = 0.035;
    Object.assign(this.sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 0.5, far: 30 });
    this.back = new THREE.DirectionalLight('#ffe2c4', 0.9);
    this.back.position.set(4, 3.5, -7);
    // Light bounced off the yard, so the underside of the cow never goes murky.
    this.bounce = new THREE.DirectionalLight('#ffe9d2', 0.95);
    this.bounce.position.set(0.5, -0.35, 4);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.back, this.bounce);
  }

  addGround() {
    const g = new THREE.PlaneGeometry(190, 130, 170, 120);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -42);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const material = matte({ roughness: 1, userData: { rim: 0.12 } }, {
      vertex: { head: 'varying vec3 vGround;', body: 'vGround = position;' },
      fragment: {
        head: `varying vec3 vGround;
          float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.), f.x), f.y); }`,
        body: `
          vec2 q = vGround.xz;
          float broad = n2(q * .11), fine = n2(q * 2.6), grain = n2(q * 19.);
          vec3 c = mix(vec3(.17, .36, .075), vec3(.34, .52, .11), broad * .7 + fine * .3);
          // Fields on the far hills, each its own crop, with hedges between.
          vec2 cell = q * .062 + vec2(n2(q * .05) * .7, 0.);
          vec2 id = floor(cell), f = abs(fract(cell) - .5);
          float crop = h2(id + 3.);
          vec3 field = crop < .3 ? vec3(.78, .62, .12) : crop < .55 ? vec3(.42, .56, .16) : crop < .8 ? vec3(.24, .44, .13) : vec3(.6, .47, .24);
          field *= .92 + .16 * step(.5, fract((crop > .5 ? q.x : q.y) * .55));
          float far = smoothstep(-24., -33., q.y);
          c = mix(c, field, far * .85);
          c = mix(c, vec3(.1, .24, .08), far * smoothstep(.465, .485, max(f.x, f.y)));
          // Trodden earth and straw where the milking happens.
          float worn = 1. - smoothstep(.55, 1.15, length((q - vec2(-.15, .15)) / vec2(2.5, 1.5)) + (fine - .5) * .35);
          c = mix(c, mix(vec3(.47, .33, .18), vec3(.76, .58, .28), grain * .6 + fine * .4), worn);
          diffuseColor.rgb = c * (.93 + .14 * grain);`,
      },
    });
    const ground = new THREE.Mesh(g, material);
    ground.receiveShadow = true;
    this.scene.add(ground);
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
    const lane = new THREE.Mesh(g, matte({ color: '#d9bd8c', side: THREE.DoubleSide, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    lane.receiveShadow = true;
    this.scene.add(lane);
  }

  addBarn() {
    const barn = new THREE.Group();
    const planks = canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = '#b8392b'; c.fillRect(0, 0, w, h);
      const r = scatter(9);
      for (let i = 0; i < 16; i++) {
        c.fillStyle = `rgba(${r() > 0.5 ? '255,190,150' : '60,0,0'},${0.05 + r() * 0.1})`;
        c.fillRect(i * 16, 0, 16, h);
        c.fillStyle = 'rgba(60,8,4,.5)';
        c.fillRect(i * 16, 0, 1.6, h);
      }
    }, { repeat: [1 / 3, 1 / 3] });
    const red = matte({ map: planks });
    const white = matte({ color: '#f6f2e6' });
    const roofing = matte({ color: '#5c6b86' });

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
    silo.add(mesh(new THREE.CylinderGeometry(1.25, 1.25, 6.6, 26), '#dfe5ea', { at: [0, 3.3, 0] }));
    silo.add(mesh(new THREE.SphereGeometry(1.29, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), roofing, { at: [0, 6.6, 0] }));
    for (let i = 1; i < 6; i++) silo.add(mesh(new THREE.TorusGeometry(1.26, 0.035, 6, 30), '#aab4c0', { at: [0, i * 1.1, 0], turn: [Math.PI / 2, 0, 0] }));
    silo.position.set(-5, 0, -3.4);
    barn.add(silo);

    barn.position.set(-9.4, 0.1, -14);
    barn.rotation.y = 0.5;
    this.scene.add(barn);
  }

  addTrees() {
    const r = scatter(41);
    const shapes = [0, 1, 2].map((k) => clay(
      Array.from({ length: 13 }, (_, i) => {
        const a = i * 2.4 + k, up = i / 12, wide = 0.85 * Math.sin(0.55 + up * 2.4);
        return { ball: [Math.cos(a) * wide, 1.25 + up * 1.55, Math.sin(a) * wide], r: 0.4 + r() * 0.17, k: 0.09 };
      }),
      { cell: 0.15 },
    ));
    const trunk = new THREE.CylinderGeometry(0.13, 0.2, 1.5, 8);
    const places = [
      [7.4, -16, 1.25], [9.4, -17.5, 1.5], [14.5, -14, 1.5], [-3.4, -26, 1.3], [17.5, -20, 1.8], [-18, -12, 1.9], [-16.5, -17, 1.6],
      [13, -30, 1.5], [1.6, -36, 1.4], [-7, -33, 1.6], [-15, -36, 2], [28, -34, 2.5], [-26, -30, 2.4], [30, -20, 2.2],
    ];
    while (places.length < 80) {
      const x = (r() - 0.5) * 130, z = -38 - r() * 55;
      places.push([x, z, 1.2 + r() * 1.1]);
    }
    const leaf = matte({ color: '#ffffff', userData: { rim: 0.3 } });
    const o = new THREE.Object3D(), c = new THREE.Color();
    const greens = ['#4f9a3a', '#6cae3f', '#3d8443', '#86b743', '#5aa552'];
    shapes.forEach((shape, k) => {
      const mine = places.filter((_, i) => i % 3 === k);
      const crowns = new THREE.InstancedMesh(shape, leaf, mine.length);
      const trunks = new THREE.InstancedMesh(trunk, matte({ color: '#7a5638' }), mine.length);
      mine.forEach(([x, z, s], i) => {
        o.position.set(x, height(x, z) - 0.1, z);
        o.rotation.set(0, r() * 6, 0);
        o.scale.set(s, s * (0.9 + r() * 0.35), s);
        o.updateMatrix();
        crowns.setMatrixAt(i, o.matrix);
        crowns.setColorAt(i, c.set(greens[Math.floor(r() * greens.length)]));
        o.position.y += 0.7 * s;
        o.updateMatrix();
        trunks.setMatrixAt(i, o.matrix);
      });
      crowns.frustumCulled = trunks.frustumCulled = false;
      this.scene.add(crowns, trunks);
    });
  }

  addFence() {
    const wood = matte({ color: '#f3ede0' });
    const r = scatter(77);
    const fence = new THREE.Group();
    for (let x = -11; x <= 12; x += 1.9) {
      fence.add(mesh(new THREE.BoxGeometry(0.13, 1.16, 0.13), wood, { at: [x, 0.55, -2.35], turn: [(r() - 0.5) * 0.04, (r() - 0.5) * 0.1, (r() - 0.5) * 0.05] }));
      for (const y of [0.44, 0.86]) {
        fence.add(mesh(new THREE.BoxGeometry(1.98, 0.12, 0.05), wood, { at: [x + 0.95, y + (r() - 0.5) * 0.03, -2.27], turn: [0, 0, (r() - 0.5) * 0.025] }));
      }
    }
    this.scene.add(fence);
  }

  addGrass(count) {
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.013, 0, 0, 0.013, 0, 0, -0.009, 0.5, 0.03, 0.009, 0.5, 0.03, 0, 1, 0.12], 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0.25, 0, 1, 0.25, 0, 1, 0.25, 0, 1, 0.25, 0, 1, 0.25], 3));
    blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const material = matte({ side: THREE.DoubleSide, roughness: 0.9, userData: { rim: 0 } }, {
      uniforms: { time: this.time },
      vertex: {
        head: 'uniform float time; varying float vUp;',
        body: `vUp = position.y;
          #ifdef USE_INSTANCING
          vec4 root = instanceMatrix * vec4(0., 0., 0., 1.);
          float gust = sin(root.x * .9 + time * 1.6) * .5 + sin(root.x * 2.3 + root.z * 1.7 + time * 2.7) * .3;
          transformed.z += gust * .2 * position.y * position.y;
          #endif`,
      },
      fragment: { head: 'varying float vUp;', body: 'diffuseColor.rgb *= mix(vec3(.36, .44, .3), vec3(1.12, 1.08, .92), vUp);' },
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
    const greens = ['#7fbe3f', '#97cd4d', '#69ab3a', '#a9d25a', '#5c9c3c'];
    const spot = () => {
      for (;;) {
        const near = r() < 0.55;
        const z = near ? 1.9 - r() * 4.6 : -2 - Math.pow(r(), 0.8) * 9;
        const x = (r() - 0.5) * (near ? 9 : 19);
        const worn = Math.hypot((x + 0.15) / 2.35, (z - 0.15) / 1.4);
        if (worn > 1 || r() < (worn - 0.72) * 1.2) return [x, z, clamp(worn - 0.55, 0.35, 1)];
      }
    };
    for (let i = 0; i < count; i++) {
      const [x, z, tall] = spot();
      o.position.set(x, height(x, z) - 0.01, z);
      o.rotation.set(0, r() * Math.PI * 2, 0);
      o.scale.set(1.1 + r() * 0.7, (0.13 + r() * 0.17) * tall, 0.7 + r() * 0.8);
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
    this.grass = grass;
    this.scene.add(grass, flower, hearts);
  }

  addClouds() {
    const r = scatter(5);
    const material = matte({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.28, fog: false, userData: { rim: 0.2 } });
    this.clouds = Array.from({ length: 9 }, (_, i) => {
      const parts = Array.from({ length: 6 }, (_, j) => ({ ball: [(j - 2.5) * 1.35 + r() * 0.6, r() * 0.7, (r() - 0.5) * 1.2], r: 0.75 + Math.sin((j / 5) * Math.PI) * 0.75 + r() * 0.2, k: 0.5 }));
      const cloud = mesh(clay(parts, { cell: 0.3 }), material, { cast: false, receive: false });
      cloud.position.set(-70 + i * 17 + r() * 8, 27 + r() * 16, -72 - r() * 26);
      cloud.scale.set(2 + r() * 1.4, 1.1 + r() * 0.5, 1.6);
      this.scene.add(cloud);
      return cloud;
    });
  }

  addTruck() {
    const truck = new THREE.Group();
    const cream = matte({ color: '#fdf6e4', roughness: 0.4 });
    const blue = matte({ color: '#1f3fb4', roughness: 0.4 });
    const tyre = matte({ color: '#26242b' });
    const chrome = matte({ color: '#dfe6ee', roughness: 0.2, metalness: 0.5 });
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
    const u = this.sky.uniforms;
    mix(DAWN.top, t, u.top.value);
    mix(DAWN.low, t, u.low.value);
    mix(DAWN.sun, t, u.sun.value);
    u.sunAt.value.set(-0.62, lerp(0.06, 0.52, t), -0.8);
    this.scene.fog.color.copy(u.low.value).lerp(u.top.value, 0.12);
    mix(DAWN.sun, t, this.sun.color);
    this.sun.intensity = lerp(2.7, 2.95, t);
    this.sun.position.set(lerp(-7.5, -5, t), lerp(4.4, 8.5, t), lerp(5.2, 5.8, t));
    this.sun.target.position.set(0, 0.4, -0.6);
    mix(DAWN.hemi, t, this.hemi.color);
    mix(DAWN.soil, t, this.hemi.groundColor);
    this.hemi.intensity = lerp(1.75, 1.95, t);
    mix(DAWN.rim, t, rimColour.value);
  }

  update(dt) {
    this.time.value += dt;
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.35;
      if (cloud.position.x > 85) cloud.position.x = -85;
    }
  }
}
