// Thins the rigged cow and packs her into art/cow.bin: a line of JSON, then the numbers.
//   node thin.mjs <work folder> <folder of the meshoptimizer package> <out file>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [, , work, tool, out] = process.argv;
const { MeshoptSimplifier: M } = await import(pathToFileURL(`${tool}/meshopt_simplifier.js`));
await M.ready;
const raw = (name, Kind) => { const b = readFileSync(`${work}/${name}.raw`); return new Kind(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const info = JSON.parse(readFileSync(`${work}/info.json`)), n = info.count;
const position = raw('position', Float32Array), rest = raw('rest', Float32Array), normal = raw('normal', Float32Array), uv = raw('uv', Float32Array);
const skinIndex = raw('skinIndex', Uint8Array), skinWeight = raw('skinWeight', Uint8Array), fur = raw('fur', Uint8Array), kind = raw('kind', Uint8Array);
const jaw = info.bones.findIndex((b) => b.name === 'jaw');

// What must be kept besides the shape: how light falls on it, where the hair stops, what moves with the jaw.
const care = new Float32Array(n * 5);
for (let i = 0; i < n; i++) {
  care.set(normal.subarray(i * 3, i * 3 + 3), i * 5);
  care[i * 5 + 3] = fur[i] / 255;
  for (let k = 0; k < 4; k++) if (skinIndex[i * 4 + k] === jaw) care[i * 5 + 4] += skinWeight[i * 4 + k] / 255;
}
// Her head is looked at closest, so it counts for more. Hooves and the inside of her mouth, for less.
const near = Float32Array.from(position);
for (let i = 0; i < n; i++) {
  const face = Math.min(1, Math.max(0, (rest[i * 3] - 1.15) / 0.2)), k = kind[i] === 7 ? 0.45 : kind[i] === 6 ? 0.5 : 1 + face * 1.1;
  near[i * 3] *= 1; near[i * 3 + 1] *= 1; near[i * 3 + 2] *= 1;
  for (let j = 0; j < 3; j++) care[i * 5 + j] *= k;
}
const thin = (index, triangles, weight) => {
  const [result, error] = M.simplifyWithAttributes(index, near, 3, care, 5, [weight, weight, weight, weight * 0.8, weight], null, triangles * 3, 1, []);
  console.log(`${index.length / 3} -> ${result.length / 3} triangles, error ${error.toFixed(4)}`);
  return result;
};
const body = raw('index', Uint32Array);
const fine = thin(body, 26000, 0.35), coarse = thin(fine, 8500, 0.3), horn = thin(raw('horn', Uint32Array), 500, 0.3), teat = raw('teat', Uint32Array);

const used = new Map(), order = [];
const pack = (index) => Uint16Array.from(index, (i) => { if (!used.has(i)) { used.set(i, order.length); order.push(i); } return used.get(i); });
const parts = { coarse: pack(coarse), fine: pack(fine), horn: pack(horn), teat: pack(teat) };
if (order.length > 65535) throw new Error('too many points');
const gather = (from, wide, Kind, f = (x) => x) => { const a = new Kind(order.length * wide); order.forEach((i, k) => { for (let j = 0; j < wide; j++) a[k * wide + j] = f(from[i * wide + j], j); }); return a; };
const low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
for (const i of order) for (let j = 0; j < 3; j++) { low[j] = Math.min(low[j], position[i * 3 + j]); high[j] = Math.max(high[j], position[i * 3 + j]); }
const size = Math.max(...high.map((h, j) => h - low[j]));
const arrays = {
  position: gather(position, 3, Uint16Array, (x, j) => Math.round(((x - low[j]) / size) * 65535)),
  normal: gather(normal, 3, Int8Array, (x) => Math.round(x * 127)),
  uv: gather(uv, 2, Uint16Array, (x) => Math.round(Math.min(1, Math.max(0, x)) * 65535)),
  skinIndex: gather(skinIndex, 4, Uint8Array), skinWeight: gather(skinWeight, 4, Uint8Array), fur: gather(fur, 1, Uint8Array), kind: gather(kind, 1, Uint8Array),
  ...parts,
};
const names = { Uint8Array: 'u8', Int8Array: 'i8', Uint16Array: 'u16' };
let at = 0;
const layout = {}, chunks = [];
for (const [name, a] of Object.entries(arrays)) {
  layout[name] = [names[a.constructor.name], at, a.length];
  const padded = Buffer.alloc(Math.ceil(a.byteLength / 4) * 4);
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).copy(padded);
  chunks.push(padded); at += padded.length;
}
const { count, ...rig } = info;
let head = JSON.stringify({ made: 'From "Cow Skin" by GSCreations, sketchfab.com/3d-models/f79f2bc987f94c9ead02a36844e7c48b, CC BY 4.0. Changed: see tools/cow.', points: order.length, low, size, layout, ...rig });
head += ' '.repeat((4 - ((Buffer.byteLength(head) + 1) % 4)) % 4) + '\n';
writeFileSync(out, Buffer.concat([Buffer.from(head), ...chunks]));
console.log(order.length, 'points,', Buffer.byteLength(head) + at, 'bytes');
