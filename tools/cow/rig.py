"""Makes art/cow.json and art/hide-*.webp: one real cow, given bones, a jaw that opens and six coats.

Source: "Cow Skin" by GSCreations, https://sketchfab.com/3d-models/f79f2bc987f94c9ead02a36844e7c48b
(CC BY 4.0). Changes made here: turned and moved, udder widened, horns, teats and eyes taken off to be
fitted separately, bones added, thinned out, and new coats painted from the photographed one.

  python3 rig.py <cow.glb> <work folder>      then      node thin.mjs <work folder> <meshoptimizer>
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

src, work = sys.argv[1], sys.argv[2]
SHIFT = 0.325                     # where the milker sits, her udder is


def load(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j, B = json.loads(b[20:20 + n]), b[28 + n:]
    kind = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}
    wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}

    def read(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
        t, w = kind[a['componentType']], wide[a['type']]
        o, step, size = v.get('byteOffset', 0) + a.get('byteOffset', 0), v.get('byteStride'), np.dtype(t).itemsize * w
        if step and step != size:
            raw = np.frombuffer(B, np.uint8, step * (a['count'] - 1) + size, o)
            return np.lib.stride_tricks.as_strided(raw, (a['count'], size), (step, 1)).copy().view(t)
        return np.frombuffer(B, t, a['count'] * w, o).reshape(-1, w)

    out = []

    def walk(i, M):
        nd = j['nodes'][i]
        if 'matrix' in nd: M = M @ np.array(nd['matrix']).reshape(4, 4).T
        if 'mesh' in nd:
            for p in j['meshes'][nd['mesh']]['primitives']:
                a = p['attributes']
                P = read(a['POSITION']) @ M[:3, :3].T + M[:3, 3]
                N = read(a['NORMAL']) @ np.linalg.inv(M[:3, :3])
                turn = lambda q: np.stack([q[:, 2], q[:, 1], -q[:, 0]], 1)       # she faces +x
                out.append((turn(P) / 100, turn(N / np.linalg.norm(N, axis=1, keepdims=True)), read(a['TEXCOORD_0']).astype(float), read(p['indices']).reshape(-1, 3).astype(np.int64)))
        for c in nd.get('children', []): walk(c, M)

    for r in j['scenes'][0]['nodes']: walk(r, np.eye(4))
    v = j['bufferViews'][j['images'][0]['bufferView']]
    return out, Image.open(io.BytesIO(B[v.get('byteOffset', 0):][:v['byteLength']])).convert('RGB')


def pieces(n, F):
    p, e = np.arange(n), np.concatenate([F[:, [0, 1]], F[:, [1, 2]]])
    while True:
        m, q = np.minimum(p[e[:, 0]], p[e[:, 1]]), p.copy()
        np.minimum.at(q, e[:, 0], m); np.minimum.at(q, e[:, 1], m)
        q = q[q]
        if (q == p).all(): return p
        p = q


def step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


meshes, photo = load(src)
P, N, U, F = meshes[0]
eyes = [((m[0].min(0) + m[0].max(0)) / 2, (m[0].max(0) - m[0].min(0)).mean() / 2) for m in meshes[1:]]
_, first, weld = np.unique(np.round(P * 1e4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
weld = weld.ravel()
W, WF = P[first], weld[F]                          # welded points and triangles
solid = pieces(len(W), WF)[weld]
chart = pieces(len(P), F)
box = lambda s: (P[s].min(0), P[s].max(0))
names = {}
for c in np.unique(chart[F[:, 0]]):
    s = chart == c; lo, hi = box(s); k = (F[:, 0] == F[:, 0]) & (chart[F[:, 0]] == c)
    if lo[1] > 1.5 and lo[0] > 1.23: names[c] = 'horn'
    elif hi[1] < 0.64 and lo[1] > 0.45: names[c] = 'teat'
    elif lo[1] > 1.0 and hi[1] < 1.15 and lo[0] > 1.5: names[c] = 'mouth'
    elif hi[1] < 0.1: names[c] = 'hoof'
    elif hi[0] < -0.4 and lo[1] > 0.5 and hi[1] < 1.05 and lo[2] < 0 < hi[2]: names[c] = 'udder'
    elif abs(lo[2]) > 0.12 and lo[1] > 1.4 and hi[1] < 1.57 or (lo[2] > 0.12 and lo[1] > 1.4): names[c] = 'ear'
    elif hi[0] < -1.05 and lo[1] > 0.6: names[c] = 'tail'
    else: names[c] = 'hide'
part = np.array([names.get(c, 'hide') for c in chart])
print({k: int((part[F[:, 0]] == k).sum()) for k in set(names.values())})

# --- Udder: a dairy cow's is wider and longer than this one's --------------------------------------
near = step(0.13, 0.0, np.maximum(0, np.maximum(np.abs(W[:, 0] + 0.715) - 0.2, np.abs(W[:, 2]) - 0.14))) * step(0.93, 0.74, W[:, 1])
is_udder = np.zeros(len(W), bool); is_udder[weld[part == 'udder']] = True
grow = np.where(is_udder, step(0.97, 0.76, W[:, 1]), 0.0)
edges = np.unique(np.sort(np.concatenate([WF[:, [0, 1]], WF[:, [1, 2]], WF[:, [2, 0]]]), 1), axis=0)
degree = np.bincount(edges.ravel(), minlength=len(W)).astype(float)


def spread(v, times, hold=None):
    keep = v.copy()
    for _ in range(times):
        s = np.zeros_like(v)
        np.add.at(s, edges[:, 0], v[edges[:, 1]]); np.add.at(s, edges[:, 1], v[edges[:, 0]])
        v = 0.4 * v + 0.6 * s / np.maximum(degree, 1).reshape(-1, *[1] * (v.ndim - 1))
        if hold is not None: v[hold] = keep[hold]
    return v


grow = spread(grow, 10)
# These cows are hornless but one, so the sockets the horns stood in are drawn flat, like a skin over a drum.
root = [np.array([1.283, 1.577, 0.114 * k]) for k in (1, -1)]
sock = np.min([np.linalg.norm(W - r, axis=1) for r in root], 0) < 0.088
sock &= ~np.isin(np.arange(len(W)), weld[np.isin(part, ['horn', 'ear'])])
near = sock.copy(); e = edges[sock[edges].any(1)]; near[e.ravel()] = True
at = np.full(len(W), -1); at[near] = np.arange(near.sum()); le = at[e]; hold = ~sock[near]; q = W[near].copy(); q0 = q.copy(); d = np.maximum(np.bincount(le.ravel(), minlength=len(q)), 1)[:, None]
for _ in range(700):
    t = np.stack([np.bincount(le[:, 0], q[le[:, 1], c], len(q)) + np.bincount(le[:, 1], q[le[:, 0], c], len(q)) for c in range(3)], 1) / d; t[hold] = q0[hold]; q = t
W[near] = q
# Then rounded: a crown, not a drum.
for r in root:
    d = np.linalg.norm((W - [r[0], r[1] - 0.005, r[2]]) * [1, 1, 1], axis=1); up = np.array([0, 0.80, 0.60 * np.sign(r[2])])
    W += up * (0.030 * step(0.095, 0.0, d) * (sock | (~is_udder & (d < 0.095) & ~np.isin(np.arange(len(W)), weld[np.isin(part, ['horn', 'ear'])]))))[:, None]
crown = (W[:, 1] > 1.55) & (W[:, 0] > 1.15) & (W[:, 0] < 1.40) & (np.abs(W[:, 2]) < 0.15) & ~np.isin(np.arange(len(W)), weld[np.isin(part, ['horn', 'ear'])])
W[crown, 1] += 0.018 * np.exp(-(W[crown, 2] / 0.055) ** 2) * step(1.15, 1.25, W[crown, 0]) * step(1.40, 1.30, W[crown, 0])
near = (np.abs(W[:, 2]) < 0.17) & (W[:, 1] > 1.48) & (W[:, 0] > 1.13) & (W[:, 0] < 1.42) & ~np.isin(np.arange(len(W)), weld[np.isin(part, ['horn', 'ear'])])
W = spread(W, 60, ~near)
# The Highland cow keeps hers, longer, and set a little closer in.
for k, r in ((1, root[0]), (-1, root[1])):
    h = np.zeros(len(W), bool); h[weld[(part == 'horn') & (P[:, 2] * k > 0)]] = True
    W[h] = (W[h] - r) * [1.5, 1.45, 1.75] + r + [-0.005, -0.03, -0.045 * k]
rest = W.copy()
W[:, 0] += grow * (W[:, 0] + 0.80) * 0.36
W[:, 2] *= 1 + grow * 0.26

# --- Bones --------------------------------------------------------------------------------------------
BONES = [('body', (0, 1.1, 0), None), ('neck1', (0.80, 1.17, 0), 'body'), ('neck2', (0.96, 1.26, 0), 'neck1'), ('neck3', (1.09, 1.34, 0), 'neck2'),
         ('head', (1.19, 1.42, 0), 'neck3'), ('jaw', (1.34, 1.23, 0), 'head'), ('earNear', (1.22, 1.50, 0.155), 'head'), ('earFar', (1.22, 1.50, -0.155), 'head'),
         ('udder', (-0.69, 0.87, 0), 'body')]
TAIL = [(-1.09, 1.535), (-1.19, 1.42), (-1.235, 1.26), (-1.25, 1.10), (-1.253, 0.94), (-1.25, 0.70)]
for i, (x, y) in enumerate(TAIL[:-1]): BONES.append((f'tail{i}', (x, y, 0), f'tail{i - 1}' if i else 'body'))
for name, s in (('Near', 1), ('Far', -1)):
    BONES += [(f'fore{name}', (0.64, 1.0, 0.2 * s), 'body'), (f'fore{name}Shin', (0.60, 0.46, 0.2 * s), f'fore{name}'), (f'fore{name}Hoof', (0.625, 0.13, 0.2 * s), f'fore{name}Shin'),
              (f'hind{name}', (-0.86, 1.14, 0.22 * s), 'body'), (f'hind{name}Shank', (-0.79, 0.86, 0.23 * s), f'hind{name}'), (f'hind{name}Shin', (-1.065, 0.545, 0.22 * s), f'hind{name}Shank'),
              (f'hind{name}Hoof', (-1.085, 0.14, 0.21 * s), f'hind{name}Shin')]
index = {b[0]: i for i, b in enumerate(BONES)}
rods = [('body', (-0.78, 1.17, 0), (0.55, 1.10, 0), 0.38, 0.42), ('body', (-0.95, 1.38, 0), (-0.6, 1.36, 0), 0.22, 0.25), ('body', (0.6, 0.85, 0), (0.85, 0.95, 0), 0.24, 0.2),
        ('neck1', (0.82, 1.15, 0), (0.95, 1.22, 0), 0.29, 0.27), ('neck2', (0.97, 1.24, 0), (1.07, 1.29, 0), 0.25, 0.23), ('neck3', (1.09, 1.32, 0), (1.16, 1.36, 0), 0.22, 0.2),
        ('head', (1.22, 1.42, 0), (1.42, 1.36, 0), 0.19, 0.16), ('head', (1.42, 1.32, 0), (1.70, 1.14, 0), 0.15, 0.09), ('head', (1.28, 1.14, 0), (1.36, 1.1, 0), 0.13, 0.13)]
for i in range(5): rods.append((f'tail{i}', (*TAIL[i], 0), (*TAIL[i + 1], 0), 0.045 if i == 0 else 0.035, 0.03))
for name, s in (('Near', 1), ('Far', -1)):
    rods += [(f'fore{name}', (0.64, 0.95, 0.24 * s), (0.60, 0.50, 0.2 * s), 0.13, 0.075), (f'fore{name}Shin', (0.60, 0.43, 0.2 * s), (0.62, 0.16, 0.2 * s), 0.055, 0.05), (f'fore{name}Hoof', (0.635, 0.10, 0.2 * s), (0.71, 0.03, 0.2 * s), 0.06, 0.06),
             (f'hind{name}', (-0.88, 1.12, 0.24 * s), (-0.80, 0.92, 0.25 * s), 0.19, 0.15), (f'hind{name}Shank', (-0.82, 0.82, 0.24 * s), (-1.04, 0.58, 0.22 * s), 0.13, 0.07), (f'hind{name}Shin', (-1.07, 0.51, 0.22 * s), (-1.075, 0.17, 0.21 * s), 0.055, 0.05),
             (f'hind{name}Hoof', (-1.075, 0.11, 0.21 * s), (-1.0, 0.03, 0.21 * s), 0.06, 0.06)]
dist = np.full((len(W), len(BONES)), 9.0)
for name, a, b, r0, r1 in rods:
    a, b = np.array(a), np.array(b); d = b - a
    t = np.clip(((rest - a) @ d) / (d @ d), 0, 1)
    e = np.linalg.norm(rest - a - t[:, None] * d, axis=1) - (r0 + (r1 - r0) * t)
    dist[:, index[name]] = np.minimum(dist[:, index[name]], e)
soft = np.where(rest[:, 1] < 0.62, 0.028, 0.05)
weight = np.exp(-(dist - dist.min(1, keepdims=True)) / soft[:, None])
weight /= weight.sum(1, keepdims=True)
only = lambda s, name: (weight.__setitem__((s, slice(None)), 0), weight.__setitem__((s, index[name]), 1))
for name, s in (('earNear', 1), ('earFar', -1)):
    e = np.zeros(len(W), bool); e[weld[part == 'ear']] = True
    only(e & (rest[:, 2] * s > 0.165), name)
tail_only = np.zeros(len(W), bool); tail_only[weld[part == 'tail']] = True
weight[np.ix_(~tail_only & (rest[:, 1] < 1.47), [index[f'tail{i}'] for i in range(5)])] = 0
drop = step(0.98, 0.80, rest[:, 1]) * is_udder
weight = np.where(is_udder[:, None], 0, weight)
weight[is_udder, index['udder']] = drop[is_udder]; weight[is_udder, index['body']] = 1 - drop[is_udder]
weight = spread(weight, 14)

# The jaw. Her mouth is a pocket whose rim is the lips: two arcs that meet at the corners. The lower arc
# and her chin move with the jaw, the upper arc and her muzzle do not, and everything between shares it out.
mouth = np.zeros(len(W), bool); mouth[weld[part == 'mouth']] = True
skin_tri = part[F[:, 0]] != 'mouth'
rim_e = WF[~skin_tri]; rim_e = np.concatenate([rim_e[:, [0, 1]], rim_e[:, [1, 2]], rim_e[:, [2, 0]]])
key = np.minimum(rim_e[:, 0], rim_e[:, 1]) * len(W) + np.maximum(rim_e[:, 0], rim_e[:, 1])
_, back, n = np.unique(key, return_inverse=True, return_counts=True)
after = {int(p): int(q) for p, q in rim_e[n[back.ravel()] == 1]}
ring, k = [], next(iter(after))
while k in after: ring.append(k); k = after.pop(k)
ring = np.array(ring); q = rest[ring]
print('lips', len(ring), 'left over', len(after), q.min(0).round(3), q.max(0).round(3))
c1 = int(np.argmin(np.where(q[:, 2] > 0, q[:, 0], 9))); c2 = int(np.argmin(np.where(q[:, 2] < 0, q[:, 0], 9)))
c1, c2 = min(c1, c2), max(c1, c2)
arcs = [ring[c1 + 1:c2], np.concatenate([ring[c2 + 1:], ring[:c1]])]
face = np.zeros((len(W), 3)); np.add.at(face, weld, N); face /= np.linalg.norm(face, axis=1, keepdims=True) + 1e-9
arcs.sort(key=lambda r: -face[r, 1].mean())                     # the lower lip is the one that faces up; the upper hangs past it
print('lower', rest[arcs[0]].mean(0).round(3), len(arcs[0]), 'upper', rest[arcs[1]].mean(0).round(3), len(arcs[1]))
lower, upper = np.zeros(len(W), bool), np.zeros(len(W), bool); lower[arcs[0]] = True; upper[arcs[1]] = True
chin = ~mouth & (rest[:, 0] > 1.40) & (rest[:, 0] < 1.70) & (rest[:, 1] < 1.07) & (face[:, 1] < -0.45) & (np.abs(rest[:, 2]) < 0.05)
still = (rest[:, 0] < 1.28) | (~mouth & (rest[:, 0] > 1.735)) | (~mouth & (rest[:, 0] > 1.56) & (rest[:, 1] > 1.10)) | (rest[:, 1] > 1.27)
jaw = np.zeros(len(W)); jaw[mouth] = 0.5; jaw[lower | chin] = 1; jaw[upper] = 0
fixed = lower | upper | chin | still
near_mouth = (rest[:, 0] > 1.2) & (rest[:, 1] < 1.32); local = np.full(len(W), -1); local[near_mouth] = np.arange(near_mouth.sum())
le = local[edges]; le = le[(le >= 0).all(1)]; ld = np.maximum(np.bincount(le.ravel(), minlength=near_mouth.sum()), 1); jl, fl = jaw[near_mouth], fixed[near_mouth]; hold = jl[fl]
for _ in range(900):
    t = np.bincount(le[:, 0], jl[le[:, 1]], len(jl)) + np.bincount(le[:, 1], jl[le[:, 0]], len(jl)); jl = t / ld; jl[fl] = hold
jaw[near_mouth] = jl
jaw = np.where(mouth, step(0.2, 0.7, jaw), jaw)
jaw = np.where(lower, 1, np.where(upper, 0, jaw))
print('jaw points', int((jaw > 0.9).sum()))
weight *= (1 - jaw)[:, None]; weight[:, index['jaw']] += jaw

order = np.argsort(-weight, 1)[:, :4]
top = np.take_along_axis(weight, order, 1); top /= top.sum(1, keepdims=True)

# --- Pictures: where on the cow is every dot of the hide? ----------------------------------------------
S = 2048
full = [np.zeros((S, S, 3), np.float32), np.zeros((S, S, 3), np.float32)]
what = np.zeros((S, S), np.uint8)
kinds = ['', 'hide', 'ear', 'tail', 'udder', 'teat', 'hoof', 'mouth', 'horn']
code = np.array([kinds.index(x) for x in part])
uv = U * S
rp = rest[weld]
for t in F:
    a = uv[t]; lo = np.maximum(np.floor(a.min(0) - 1).astype(int), 0); hi = np.minimum(np.ceil(a.max(0) + 1).astype(int), S - 1)
    (x0, y0), (x1, y1), (x2, y2) = a
    det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if abs(det) < 1e-9: continue
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1) + 0.5, np.arange(lo[1], hi[1] + 1) + 0.5)
    b0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / det; b1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / det; b2 = 1 - b0 - b1
    m = (b0 > -0.35) & (b1 > -0.35) & (b2 > -0.35)
    if not m.any(): continue
    yy, xx = (gy[m] - 0.5).astype(int), (gx[m] - 0.5).astype(int)
    solid_ = (b0[m] >= -1e-3) & (b1[m] >= -1e-3) & (b2[m] >= -1e-3)
    ok = solid_ | (what[yy, xx] == 0)
    b = np.stack([b0[m], b1[m], b2[m]], 1)[ok]
    full[0][yy[ok], xx[ok]] = b @ rp[t]; full[1][yy[ok], xx[ok]] = b @ N[t]; what[yy[ok], xx[ok]] = code[t[0]]
np.savez_compressed(f'{work}/map.npz', P=full[0], N=full[1], what=what)
photo.save(f'{work}/photo.png')

# --- Hand over to thin.mjs ------------------------------------------------------------------------------
move = np.array([SHIFT, 0, 0])
smooth_n = np.zeros((len(W), 3)); np.add.at(smooth_n, weld, N)                     # no seam down her back
sn = smooth_n / (np.linalg.norm(smooth_n, axis=1, keepdims=True) + 1e-12)
one_piece = np.einsum('ij,ij->i', sn[weld], N) > 0.5
N = np.where(one_piece[:, None], sn[weld], N)

pixel = np.asarray(photo.resize((512, 512), Image.BOX), float) / 255
shot = pixel[np.clip((U[:, 1] * 512).astype(int), 0, 511), np.clip((U[:, 0] * 512).astype(int), 0, 511)]
red = (shot[:, 0] - shot[:, 2]) / (shot.sum(1) + 1e-6)
nosy = np.zeros(len(W)); np.maximum.at(nosy, weld, np.where((rp[:, 0] > 1.60) & (part == 'hide'), step(0.13, 0.2, red) * step(1.62, 1.70, rp[:, 0] + (rp[:, 1] - 1.12) * 0.3), 0))
nosy = spread(np.maximum(nosy, step(1.725, 1.75, rest[:, 0])), 3)
rim = np.min([np.abs(np.linalg.norm((rest - c), axis=1) - 0) for c, _ in eyes], 0)
bare = np.clip(np.maximum(nosy, step(0.052, 0.043, rim)), 0, 1)
soft_hair = {'hide': 1.0, 'ear': 0.8, 'tail': 1.0, 'udder': 0.0}
fur = np.array([soft_hair.get(x, 0.0) for x in part])
fur_w = np.ones(len(W)); np.minimum.at(fur_w, weld, fur)
near_udder = spread(np.where(is_udder, 0.0, 1.0), 4)
fur = np.where(np.isin(part, ['hoof', 'mouth', 'udder', 'teat', 'horn']), fur, np.minimum(fur, near_udder[weld])) * (1 - bare[weld])

pos, wi, ww = W[weld] + move, order[weld], top[weld]
keep = ~np.isin(part[F[:, 0]], ['horn', 'teat'])
FB = F[keep]


def loops(tri):                                                                    # open edges, joined end to end
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); w = weld[e]
    key = np.minimum(w[:, 0], w[:, 1]) * len(W) + np.maximum(w[:, 0], w[:, 1])
    _, back, n = np.unique(key, return_inverse=True, return_counts=True)
    open_ = e[n[back.ravel()] == 1]
    after = {weld[a]: (a, b) for a, b in open_}
    out = []
    while after:
        k = next(iter(after)); ring = []
        while k in after:
            a, b = after.pop(k); ring.append(a); k = weld[b]
        out.append(ring)
    return out


extra = {k: [] for k in ('pos', 'rest', 'n', 'uv', 'wi', 'ww', 'fur', 'code')}
fill, lashes = [], [None, None]
for ring in loops(FB):
    at = rp[ring].mean(0)
    teat, nose, poll = at[1] < 0.75 and -1.0 < at[0] < -0.4, at[0] > 1.69, at[0] < 1.32 and at[1] > 1.5
    if teat or nose or poll:
        c = len(P) + len(extra['pos'])
        extra['pos'].append(pos[ring].mean(0) + ([0, -0.006, 0] if teat else [-0.012, 0.008, 0] if nose else [0, 0.002, 0])); extra['rest'].append(at); n = N[ring].mean(0); extra['n'].append(n / np.linalg.norm(n))
        extra['uv'].append(U[ring].mean(0)); extra['wi'].append(wi[ring[0]]); extra['ww'].append(ww[ring[0]]); extra['fur'].append(1 if poll else 0); extra['code'].append(kinds.index('hide' if poll else 'mouth' if nose else 'udder'))
        fill += [[ring[(i + 1) % len(ring)], ring[i], c] for i in range(len(ring))]
    elif at[1] > 1.35 and at[0] > 1.35:                                              # the edge of an eyelid
        e = 0 if at[2] > 0 else 1; c = eyes[int(np.argmin([np.linalg.norm(q[0] - at) for q in eyes]))][0]
        up = sorted((q for q in ring if rp[q][1] > at[1] + 0.002), key=lambda q: rp[q][0])
        lashes[e] = [[*map(float, np.round(pos[q], 4))] for q in up[::max(1, len(up) // 14)]]
    print('hole', len(ring), at.round(3))
FB = np.concatenate([FB, np.array(fill, dtype=np.int64)])
add = lambda a, k: np.concatenate([a, np.array(extra[k])]) if extra[k] else a


def band(centre, normal, only, n=72):                                                # a strap that follows her shape
    centre, normal = np.array(centre, float), np.array(normal, float); normal /= np.linalg.norm(normal)
    side = np.array([0, 0, 1.0]); up = np.cross(side, normal)
    h = (pos - centre) @ normal; hits = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        i, j = F[keep][:, a], F[keep][:, b]; m = (h[i] * h[j] < 0) & only(rp[i])
        t = (h[i] / (h[i] - h[j] + 1e-12))[m]; hits.append((pos[i[m]] * (1 - t[:, None]) + pos[j[m]] * t[:, None], i[m]))
    q = np.concatenate([x[0] for x in hits]); who = np.concatenate([x[1] for x in hits])
    ang = np.arctan2((q - centre) @ up, (q - centre) @ side); far = np.linalg.norm(q - centre, axis=1); out = []
    r = np.array([far[np.abs(np.angle(np.exp(1j * (ang - a)))) < 0.09].max() for a in np.arange(n) / n * 2 * np.pi])
    for _ in range(4): r = np.maximum(r, 0.3 * np.roll(r, 1) + 0.4 * r + 0.3 * np.roll(r, -1)) if _ % 2 else 0.25 * np.roll(r, 1) + 0.5 * r + 0.25 * np.roll(r, -1)
    for k, a in enumerate(np.arange(n) / n * 2 * np.pi):
        p = centre + (side * np.cos(a) + up * np.sin(a)) * r[k]; v = who[np.argmin(np.linalg.norm(q - p, axis=1))]
        out.append({'at': [round(float(x), 4) for x in p], 'i': wi[v].tolist(), 'w': [round(float(x), 3) for x in ww[v]]})
    return {'normal': normal.round(4).tolist(), 'ring': out}


teats = []
under = pos[(part == 'udder') & (N[:, 1] < -0.2)]
for x, z in ((-0.455, 0.112), (-0.205, 0.112), (-0.45, -0.105), (-0.235, -0.105)):
    d = np.hypot(under[:, 0] - x, under[:, 2] - z); w = np.exp(-(d / 0.02) ** 2); teats.append([x, round(float((under[:, 1] * w).sum() / w.sum()), 4), z])
print('teats', teats)

put = lambda name, a, t: np.ascontiguousarray(a, t).tofile(f'{work}/{name}.raw')
put('position', add(pos, 'pos'), np.float32); put('rest', add(rp, 'rest'), np.float32); put('normal', add(N, 'n'), np.float32); put('uv', add(U, 'uv'), np.float32)
put('skinIndex', add(wi, 'wi'), np.uint8); put('skinWeight', np.round(add(ww, 'ww') * 255), np.uint8); put('fur', np.round(add(fur, 'fur') * 255), np.uint8); put('kind', add(code, 'code'), np.uint8)
put('index', FB, np.uint32)
one = [c for c, k in names.items() if k == 'teat' and box(chart == c)[0][0] > -0.75 and box(chart == c)[0][2] > 0][0]
put('teat', F[chart[F[:, 0]] == one], np.uint32)
put('horn', F[(part[F[:, 0]] == 'horn')], np.uint32)
json.dump({'count': len(P) + len(extra['pos']), 'eyes': [{'at': [round(float(v), 4) for v in c + move], 'r': round(float(r), 4)} for c, r in eyes], 'lashes': lashes, 'teats': teats,
           'collar': band((1.09 + SHIFT, 1.27, 0), (0.80, 0.60, 0), lambda q: (q[:, 0] > 0.8)), 'sash': band((0.12 + SHIFT, 1.08, 0), (1, 0, 0), lambda q: q[:, 1] > 0.5),
           'bones': [{'name': b, 'at': [round(p[0] + SHIFT, 4), p[1], p[2]], **({'parent': q} if q else {})} for b, p, q in BONES]}, open(f'{work}/info.json', 'w'))
