import test from 'node:test';
import assert from 'node:assert/strict';
import { sculpt } from '../src/sdf.js';

const parts = [
  { ball: [0, 0, 0], r: 0.5, bone: 0 },
  { from: [0.3, 0, 0], to: [1.2, 0.2, 0], r: [0.25, 0.12], k: 0.1, bone: 1, tint: 1 },
  { egg: [-0.5, 0.1, 0], r: [0.3, 0.2, 0.25], k: 0.1, bone: 0 },
];

test('a sculpted mesh is closed: every edge has exactly two faces, wound opposite ways', () => {
  const { index } = sculpt(parts, { cell: 0.06 });
  const seen = new Map();
  for (let i = 0; i < index.length; i += 3)
    for (let e = 0; e < 3; e++) {
      const key = `${index[i + e]}>${index[i + ((e + 1) % 3)]}`;
      seen.set(key, (seen.get(key) || 0) + 1);
    }
  assert.ok(seen.size > 500);
  for (const [key, n] of seen) {
    const [a, b] = key.split('>');
    assert.equal(n, 1);
    assert.equal(seen.get(`${b}>${a}`), 1);
  }
});

test('faces and normals point outward', () => {
  const { position: p, normal: n, index } = sculpt(parts, { cell: 0.06 });
  const v = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  let bad = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [v(index[i]), v(index[i + 1]), v(index[i + 2])];
    const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const m = [0, 1, 2].map((k) => n[index[i] * 3 + k]);
    if (f[0] * m[0] + f[1] * m[1] + f[2] * m[2] < 0) bad++;
  }
  assert.equal(bad, 0);
});

test('skin weights add up and follow the nearest part', () => {
  const { position: p, skinIndex, skinWeight, tint } = sculpt(parts, { cell: 0.06 });
  for (let i = 0; i < p.length / 3; i++) {
    const sum = skinWeight.slice(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-5);
    if (p[i * 3] > 1.1) {
      assert.equal(skinIndex[i * 4], 1);
      assert.ok(skinWeight[i * 4] > 0.95);
      assert.ok(tint[i] > 0.9);
    }
  }
});
