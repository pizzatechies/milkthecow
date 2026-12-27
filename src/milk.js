// Loose milk: jets from the teat, splashes, spills and puddles. Also the odd heart.
import * as THREE from 'three';
import { matte, V, clamp } from './kit.js';
import { milkWhite } from './props.js';

const G = 9.8;
const MAX = 520;

export class Milk {
  constructor(scene) {
    this.drops = [];
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), milkWhite, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);

    const blob = new THREE.CircleGeometry(1, 36);
    const p = blob.attributes.position;
    for (let i = 1; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i)), r = 0.82 + 0.13 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5);
      p.setXY(i, Math.cos(a) * r, Math.sin(a) * r);
    }
    blob.rotateX(-Math.PI / 2);
    this.puddles = Array.from({ length: 14 }, (_, i) => {
      const m = new THREE.Mesh(blob, matte({ color: '#fffaf0', roughness: 0.25, transparent: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false }));
      m.position.y = 0.012 + i * 0.0006;
      m.rotation.y = i * 1.7;
      m.userData = { size: 0, life: 0 };
      m.visible = false;
      scene.add(m);
      return m;
    });
    this.nextPuddle = 0;

    const heart = new THREE.Shape();
    heart.moveTo(0, -0.9);
    heart.bezierCurveTo(-1.5, 0.1, -0.95, 1.15, 0, 0.45);
    heart.bezierCurveTo(0.95, 1.15, 1.5, 0.1, 0, -0.9);
    const shape = new THREE.ExtrudeGeometry(heart, { depth: 0.35, bevelSize: 0.14, bevelThickness: 0.14, bevelSegments: 3, curveSegments: 14 });
    shape.center();
    const red = matte({ color: '#ff5d5d', roughness: 0.35, emissive: '#ff3d4d', emissiveIntensity: 0.25 });
    this.hearts = Array.from({ length: 9 }, () => {
      const m = new THREE.Mesh(shape, red);
      m.visible = false;
      m.userData = { life: 0 };
      scene.add(m);
      return m;
    });

    this.o = new THREE.Object3D();
    this.up = V(0, 1, 0);
    this.dir = V(0, 0, 0);
    this.due = [0, 0];
  }

  drop(from, velocity, size, goal = null) {
    if (this.drops.length < MAX) this.drops.push({ p: from.clone(), v: velocity.clone(), size, goal, age: 0, stop: 2.5 });
  }

  // A steady jet: many long drops that read as one stream.
  jet(hand, dt, from, to, strength) {
    this.due[hand] += dt * 150;
    const T = 0.12 + from.distanceTo(to) * 0.12;
    while (this.due[hand] >= 1) {
      this.due[hand] -= 1;
      const v = to.clone().sub(from).divideScalar(T);
      v.y += 0.5 * G * T;
      v.x += (Math.random() - 0.5) * 0.09;
      v.z += (Math.random() - 0.5) * 0.09;
      this.drop(from, v, 0.0068 + strength * 0.0042, 'pail');
      const d = this.drops[this.drops.length - 1];
      if (d) { const lag = (this.due[hand] / 150); d.p.addScaledVector(v, lag); }
    }
  }

  arc(from, to, T, size, goal) {
    const v = to.clone().sub(from).divideScalar(T);
    v.y += 0.5 * G * T;
    this.drop(from, v, size, goal);
  }

  burst(at, count, power, size = 0.012, goal = null) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = power * (0.35 + Math.random() * 0.65);
      this.drop(at, V(Math.cos(a) * s * 0.6, s * (0.7 + Math.random() * 0.6), Math.sin(a) * s * 0.6), size * (0.5 + Math.random()), goal);
    }
  }

  puddle(x, z, size) {
    const near = this.puddles.find((q) => q.userData.life > 0.3 && Math.hypot(q.position.x - x, q.position.z - z) < q.userData.size * 0.8 + 0.05);
    const m = near || this.puddles[this.nextPuddle++ % this.puddles.length];
    if (!near) {
      m.position.x = x; m.position.z = z;
      m.scale.setScalar(0.001);
      m.userData.size = 0;
    }
    m.userData.size = Math.min(0.85, Math.hypot(m.userData.size, size));
    m.userData.life = 1;
    m.visible = true;
  }

  love(at, count) {
    for (let i = 0; i < count; i++) {
      const m = this.hearts.find((h) => h.userData.life <= 0);
      if (!m) return;
      m.userData.life = 1 + i * 0.12;
      m.position.copy(at).add(V((Math.random() - 0.5) * 0.3, i * 0.05, 0.1 + Math.random() * 0.15));
      m.userData.x = m.position.x;
    }
  }

  update(dt, pail) {
    const keep = [];
    for (const d of this.drops) {
      d.age += dt;
      d.v.y -= G * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.goal === 'pail' && d.v.y < 0 && d.p.y <= pail.surfaceY + 0.01) {
        const inside = Math.hypot(d.p.x - pail.root.position.x, d.p.z - pail.root.position.z) < pail.radius * 1.08;
        if (inside) {
          if (Math.random() < 0.2) {
            pail.hit(d.p.x, d.p.z);
            d.p.y = pail.surfaceY + 0.012;
            this.burst(d.p, 1, 0.85, 0.007, 'splash');
          }
          continue;
        }
      }
      if (d.goal === 'splash' && d.v.y < 0 && d.p.y < pail.surfaceY) continue;
      if (d.age > d.stop) continue;
      if (d.p.y < 0.01) {
        if (d.goal !== 'splash') this.puddle(d.p.x, d.p.z, d.size * 2.6);
        continue;
      }
      keep.push(d);
    }
    this.drops = keep;

    this.mesh.count = keep.length;
    keep.forEach((d, i) => {
      const speed = d.v.length();
      this.o.position.copy(d.p);
      this.o.quaternion.setFromUnitVectors(this.up, this.dir.copy(d.v).divideScalar(speed || 1));
      const long = d.goal === 'pail' || d.goal === 'cat' ? Math.min(4.6, 1 + speed * 1.4) : Math.min(2, 1 + speed * 0.2);
      this.o.scale.set(d.size, d.size * long, d.size);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;

    for (const m of this.puddles) {
      if (!m.visible) continue;
      const u = m.userData;
      u.life -= dt * 0.055;
      const s = m.scale.x + (u.size - m.scale.x) * Math.min(1, dt * 7);
      m.scale.set(s, 1, s);
      m.material.opacity = clamp(u.life * 2) * 0.94;
      if (u.life <= 0) m.visible = false;
    }
    for (const h of this.hearts) {
      const u = h.userData;
      if (u.life <= 0) { h.visible = false; continue; }
      u.life -= dt * 0.62;
      h.visible = u.life < 1;
      if (!h.visible) continue;
      const a = 1 - u.life;
      h.position.y += dt * 0.42;
      h.position.x = u.x + Math.sin(a * 7) * 0.05;
      h.rotation.y = Math.sin(a * 5) * 0.5;
      h.scale.setScalar(0.052 * Math.sin(clamp(a * 1.1 + 0.06) * Math.PI) ** 0.5 || 0.001);
    }
  }
}
