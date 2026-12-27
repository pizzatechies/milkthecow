// Turns a handful of blended blobs into one smooth skinned mesh.
// The animals are sculpted this way: balls, eggs and tapered limbs melted together.
//
// A part is one of:
//   { ball: [x,y,z], r }
//   { egg: [x,y,z], r: [rx,ry,rz] }
//   { from: [x,y,z], to: [x,y,z], r: [r0, r1] }
// with optional k (how softly it melts into what came before), bone and tint (0..1).

export function distanceTo(part, x, y, z) {
  if (part.ball) {
    const c = part.ball, dx = x - c[0], dy = y - c[1], dz = z - c[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - part.r;
  }
  if (part.egg) {
    const c = part.egg, r = part.r;
    const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
    const qx = px / r[0], qy = py / r[1], qz = pz / r[2];
    const k0 = Math.sqrt(px * px + py * py + pz * pz), k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k1 < 1e-6 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
  }
  const a = part.from, b = part.to;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const wx = x - a[0], wy = y - a[1], wz = z - a[2];
  const t = Math.min(1, Math.max(0, (wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz)));
  const dx = wx - ux * t, dy = wy - uy * t, dz = wz - uz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (part.r[0] + (part.r[1] - part.r[0]) * t);
}

// Returns the distance, and leaves the blended tint in `field.tint`.
const field = { tint: 0 };
function sample(parts, x, y, z) {
  let d = 1e9, tint = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i], e = distanceTo(part, x, y, z), k = part.k ?? 0.05;
    if (e >= d + k) continue;
    const h = Math.min(1, 0.5 + (0.5 * (d - e)) / k);
    d = d + (e - d) * h - k * h * (1 - h);
    tint += ((part.tint || 0) - tint) * h;
  }
  field.tint = tint;
  return d;
}

function bounds(parts, pad) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const grow = (p, r) => {
    for (let i = 0; i < 3; i++) {
      const ri = Array.isArray(r) ? r[i] : r;
      lo[i] = Math.min(lo[i], p[i] - ri - pad);
      hi[i] = Math.max(hi[i], p[i] + ri + pad);
    }
  };
  for (const p of parts) {
    if (p.ball) grow(p.ball, p.r);
    else if (p.egg) grow(p.egg, p.r);
    else { grow(p.from, p.r[0]); grow(p.to, p.r[1]); }
  }
  return [lo, hi];
}

// Naive surface nets: one vertex per cell the surface passes through.
export function sculpt(parts, { cell = 0.035, soft = 0.05 } = {}) {
  const [lo, hi] = bounds(parts, cell * 2.5);
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 1);
  const [nx, ny, nz] = n;
  const at = (i, j, k) => i + nx * (j + ny * k);
  const grid = new Float32Array(nx * ny * nz);
  // Look at the middle of each 4 x 4 x 4 block first. Only blocks near the surface need the detail.
  const B = 4, reach = (B / 2) * Math.sqrt(3) * cell * 1.8 + 0.04;
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const mid = sample(parts, lo[0] + (I + 1.5) * cell, lo[1] + (J + 1.5) * cell, lo[2] + (K + 1.5) * cell), far = Math.abs(mid) > reach;
    for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++) {
      grid[at(i, j, k)] = far ? mid : sample(parts, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    }
  }

  const position = [], normal = [], tint = [], index = [];
  const vertexOf = new Int32Array(grid.length).fill(-1);
  const gradient = (x, y, z) => {
    const e = cell * 0.4;
    const g = [
      sample(parts, x + e, y, z) - sample(parts, x - e, y, z),
      sample(parts, x, y + e, z) - sample(parts, x, y - e, z),
      sample(parts, x, y, z + e) - sample(parts, x, y, z - e),
    ];
    const l = Math.hypot(...g) || 1;
    return g.map((v) => v / l);
  };

  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const edges = [];
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) edges.push([a, a | b]);

  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const v = corners.map(([a, b, c]) => grid[at(i + a, j + b, k + c)]);
        let sx = 0, sy = 0, sz = 0, hits = 0;
        for (const [a, b] of edges) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
          sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
          sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
          hits++;
        }
        if (!hits) continue;
        let p = [lo[0] + (i + sx / hits) * cell, lo[1] + (j + sy / hits) * cell, lo[2] + (k + sz / hits) * cell];
        let g = gradient(...p);
        const d = Math.max(-cell / 2, Math.min(cell / 2, sample(parts, ...p)));
        p = p.map((c, q) => c - g[q] * d);
        g = gradient(...p);
        sample(parts, ...p);
        vertexOf[at(i, j, k)] = position.length / 3;
        position.push(...p);
        normal.push(...g);
        tint.push(field.tint);
      }

  // One quad for every grid edge that crosses the surface.
  const step = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const c = at(i, j, k);
        for (let axis = 0; axis < 3; axis++) {
          const inside = grid[c] < 0;
          if (inside === grid[c + step[axis]] < 0) continue;
          const u = step[(axis + 1) % 3], w = step[(axis + 2) % 3];
          const q = [vertexOf[c - u - w], vertexOf[c - w], vertexOf[c], vertexOf[c - u]];
          if (q.some((s) => s < 0)) continue;
          if (inside) index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
      }

  // Each vertex follows the bones of the parts it sits closest to.
  const count = position.length / 3;
  const skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const near = new Map();
    for (const part of parts) {
      const d = distanceTo(part, position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
      const b = part.bone || 0;
      if (!near.has(b) || near.get(b) > d) near.set(b, d);
    }
    const least = Math.min(...near.values());
    const top = [...near].map(([b, d]) => [b, Math.exp(-(d - least) / soft)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0);
    top.forEach(([b, w], s) => { skinIndex[i * 4 + s] = b; skinWeight[i * 4 + s] = w / sum; });
  }

  return {
    position: new Float32Array(position), normal: new Float32Array(normal),
    tint: new Float32Array(tint), index: new Uint32Array(index), skinIndex, skinWeight,
  };
}
