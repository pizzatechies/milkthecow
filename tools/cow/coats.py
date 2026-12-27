"""Paints the coats: art/hide-<name>.webp for each cow and art/hide-lie.webp, the way the hair lies.

  python3 coats.py <work folder made by rig.py> <out folder> lie          first
  python3 coats.py <work folder> <out folder> daisy,doris,...                then these, in any order, side by side
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

work, out = sys.argv[1], sys.argv[2]
m = np.load(f'{work}/map.npz')
P, N, what = m['P'].astype(np.float32), m['N'].astype(np.float32), m['what']
S = P.shape[0]
N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9
HIDE, EAR, TAIL, UDDER, TEAT, HOOF, MOUTH, HORN = range(1, 9)
have = what > 0
photo = np.asarray(Image.open(f'{work}/photo.png').resize((S, S), Image.LANCZOS), np.float32) / 255
x, y, z = P[..., 0], P[..., 1], P[..., 2]
az = np.abs(z)


def step(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def noise(p, seed):                                          # smooth noise in space
    p = p + seed * 17.13
    i = np.floor(p).astype(np.int64); f = (p - i).astype(np.float32); f = f * f * (3 - 2 * f)
    def h(a, b, c):
        n = (a * 374761393 + b * 668265263 + c * 2147483647 + 1274126177) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffff).astype(np.float32) / 65535
    r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                k = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                r = r + k * h(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c)
    return r


def blur(a, r, mask=None):
    w = np.ones(a.shape[:2], np.float32) if mask is None else mask.astype(np.float32)
    def one(q):
        c = np.cumsum(np.pad(q, ((r + 1, r), (0, 0)), mode='edge'), 0); q = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
        c = np.cumsum(np.pad(q, ((0, 0), (r + 1, r)), mode='edge'), 1); return (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    def two(q): return one(one(q.astype(np.float64)))
    d = two(w) + 1e-6
    return (two(a * w) / d if a.ndim == 2 else np.stack([two(a[..., k] * w) / d for k in range(3)], 2)).astype(np.float32)


# --- The photograph, taken apart: which hair is dark, and the light and shade in each ---------------------
light = photo.mean(2)
hairy = np.isin(what, (HIDE, EAR, TAIL))
dark = step(0.44, 0.33, blur(light, 3, have)) * hairy
detail = np.ones((S, S), np.float32)
for k in (dark > 0.5, (dark <= 0.5) & hairy):
    q = light / (blur(light, 60, k) + 1e-3); detail[k] = q[k]
trust = step(0.55, 0.95, np.abs(blur(dark, 9, hairy) * 2 - 1))                         # not along the photograph's own patches
detail = 1 + np.clip((detail - 1) * 0.8, -0.45, 0.5) * trust
stain = blur(np.clip((photo[..., 0] - photo[..., 2]) * 2.2, 0, 1) * (1 - dark) * hairy, 26, hairy)        # where white hair has yellowed

if sys.argv[3] == 'lie':
    # --- Hair: noise smeared along the way it lies --------------------------------------------------------------
    lie = np.zeros_like(P); lie[...] = (-1, -0.45, 0)
    leg = step(0.78, 0.60, y) * (what != TAIL); lie = lie * (1 - leg[..., None]) + np.array([-0.15, -1, 0], np.float32) * leg[..., None]
    face = step(1.18, 1.32, x)
    crown = np.stack([-(x - 1.40), -(y - 1.52) * 0.0 + 0.25 * np.ones_like(x) * np.sign(x - 1.40), 0.35 * np.sign(z)], 2) / 0.4     # a whorl between the eyes
    lie = lie * (1 - face[..., None]) + np.where((x > 1.40)[..., None], np.array([-0.86, 0.5, 0], np.float32) + np.sign(z)[..., None] * np.array([0, 0, 0.35], np.float32), np.array([-0.6, 0.5, 0], np.float32)) * face[..., None]
    neckd = step(1.18, 0.9, x) * step(0.45, 0.8, x); lie[..., 1] -= neckd * 0.6
    lie[what == TAIL] = (0, -1, 0)
    wander = np.stack([noise(P * 7, 1), noise(P * 7, 2), noise(P * 7, 3)], 2) - 0.5
    lie = lie + wander * 0.7
    lie -= (lie * N).sum(2, keepdims=True) * N
    lie /= np.linalg.norm(lie, axis=2, keepdims=True) + 1e-6
    du = np.zeros_like(P); dv = np.zeros_like(P)
    du[:, 1:-1] = (P[:, 2:] - P[:, :-2]) / 2; dv[1:-1] = (P[2:] - P[:-2]) / 2
    same = np.zeros((S, S), bool); same[1:-1, 1:-1] = (what[1:-1, 2:] == what[1:-1, :-2]) & (what[2:, 1:-1] == what[:-2, 1:-1]) & have[1:-1, 1:-1]
    same &= (np.linalg.norm(du, axis=2) < 0.02) & (np.linalg.norm(dv, axis=2) < 0.02)
    E_, F_, G_ = (du * du).sum(2), (du * dv).sum(2), (dv * dv).sum(2)
    a, b = (lie * du).sum(2), (lie * dv).sum(2)
    det = E_ * G_ - F_ * F_ + 1e-14
    fu, fv = (a * G_ - b * F_) / det, (b * E_ - a * F_) / det
    l = np.sqrt(fu * fu + fv * fv) + 1e-9
    fu, fv = np.where(same, fu / l, 1).astype(np.float32), np.where(same, fv / l, 0).astype(np.float32)
    r = np.random.default_rng(5)
    grit = r.random((S, S)).astype(np.float32)
    gy, gx = np.mgrid[0:S, 0:S].astype(np.float32)


    def comb(src, steps):
        total, n = np.zeros((S, S), np.float32), 0
        for way in (1, -1):
            px, py = gx.copy(), gy.copy()
            for k in range(steps):
                ix, iy = np.clip(px, 0, S - 1).astype(np.int32), np.clip(py, 0, S - 1).astype(np.int32)
                w = 1 - k / steps; total += src[iy, ix] * w; n += w
                px += fu[iy, ix] * way; py += fv[iy, ix] * way
        return total / n


    strand = comb(grit, 9); strand = (strand - strand.mean()) / strand.std()
    clump = comb(blur(grit, 2), 26); clump = (clump - blur(clump, 24)); clump /= clump.std()
    hair = np.clip(strand * 0.6 + clump * 0.55, -2.6, 2.6)

    # --- Shade in the folds: how much of the sky can each spot see? -------------------------------------------------
    q = 4; ps, ns, hs = P[::q, ::q], N[::q, ::q], have[::q, ::q]
    pts = ps[hs]; nn = ns[hs]; seen = np.zeros(len(pts), np.float32); tot = np.zeros(len(pts), np.float32)
    R = 420
    dense = P[1::2, 1::2][have[1::2, 1::2]]
    for k in range(56):
        h = 1 - (k + 0.5) / 56 * 1.35; t = k * 2.399963; c = np.sqrt(max(0, 1 - h * h)); d = np.array([np.cos(t) * c, h, np.sin(t) * c], np.float32)
        u = np.cross(d, [0.3, 0.1, 1.0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        def flat(p): return np.clip((p @ u + 2.2) / 4.4 * R * 2, 0, 2 * R - 1).astype(int), np.clip((p @ v + 2.2) / 4.4 * R * 2, 0, 2 * R - 1).astype(int), p @ d
        X, Y, Z = flat(dense); depth = np.full((R * 2, R * 2), -9., np.float32); np.maximum.at(depth, (Y, X), Z)
        X, Y, Z = flat(pts + nn * 0.012); w = np.maximum(0, nn @ d) * (1.0 if h > 0 else 0.45)
        seen += w * (depth[Y, X] < Z + 0.012); tot += w
    ao = np.ones(hs.shape, np.float32); ao[hs] = seen / (tot + 1e-3)
    ao = np.where(hs, blur(ao, 2, hs), 1)
    ao = np.asarray(Image.fromarray(ao).resize((S, S), Image.BICUBIC))
    ao = np.clip(ao, 0, 1)

    # --- The way the hair lies, as a normal map ----------------------------------------------------------------------
    height = hair * np.where(hairy, 1.0, 0.0) + (1 - hairy) * (light - blur(light, 5, have)) * 22
    relief = (light - blur(light, 9, have)) * 14 * hairy * trust                  # creases and veins in the photograph
    bump = blur(height, 1) * 0.55 + height * 0.45 + relief
    nx = np.zeros_like(bump); ny = np.zeros_like(bump)
    nx[:, 1:-1] = bump[:, :-2] - bump[:, 2:]; ny[1:-1] = bump[2:] - bump[:-2]
    k = 0.20; l = np.sqrt((nx * k) ** 2 + (ny * k) ** 2 + 1)
    normals = np.stack([nx * k / l, ny * k / l, 1 / l], 2) * 0.5 + 0.5
    normals[~have] = (0.5, 0.5, 1)
    Image.fromarray((normals * 255 + 0.5).astype(np.uint8)).save(f'{out}/hide-lie.webp', quality=88, method=6)
    np.savez(f'{work}/hair.npz', hair=hair, ao=ao)
    sys.exit()

ready = np.load(f'{work}/hair.npz')
hair, ao = ready['hair'], ready['ao']

# --- Coats ----------------------------------------------------------------------------------------------------------
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
one = lambda c: np.broadcast_to(np.asarray(c, np.float32), (S, S, 3))
mix = lambda a, b, t: a + (b - a) * t[..., None]
ragged = hair * 0.010                                                    # one colour's hairs lie over the other's
warp = np.stack([noise(P * 3.1, 11), noise(P * 3.1, 12), noise(P * 3.1, 13)], 2) - 0.5
fine = noise(P * 21, 14) - 0.5
pink = step(1.60, 1.70, x) * step(0.12, 0.2, blur((photo[..., 0] - photo[..., 2]) / (photo.sum(2) + 1e-3), 6, have)) * (what == HIDE)
pad = np.maximum(pink, step(1.728, 1.75, x) * (what == HIDE))            # the wet part of her nose
socket = np.min([np.linalg.norm(P - np.array([1.427, 1.4245, 0.121 * s], np.float32), axis=2) for s in (1, -1)], 0)
lids = step(0.060, 0.047, socket) * (what == HIDE)
hollow = np.min([np.linalg.norm((P - np.array([1.722, 1.149, 0.053 * s], np.float32)) * [0.8, 1.15, 1], axis=2) for s in (1, -1)], 0)
nostril = step(0.021, 0.009, hollow)
muzzle = step(1.55, 1.68, x + (1.12 - y) * 0.15) * (what == HIDE)
shin = step(0.62, 0.42, y) * hairy * (what != TAIL)


def patches(seed, scale, cover):
    p = P + warp * 0.36
    n = noise(p * scale, seed) * 0.7 + noise(p * scale * 2.3, seed + 5) * 0.24 + noise(p * scale * 5, seed + 9) * 0.06
    return n - (1 - cover)


leg_by_leg = np.where(x > 0, np.where(z > 0, 0.02, -0.13), np.where(z > 0, -0.07, 0.10)) * step(0.95, 0.7, y)        # no two socks alike


def edge(v, soft=0.012): return step(-soft, soft, v + ragged)


def paint(name, white, black, mark, nose, spots=0.0, bare=None, inside='#a87268', hoof='#3c3431', lid=None, dirt=1.0, yellow=0.6, face_pink=None):
    w, b = one(rgb(white)), one(rgb(black))
    coat = mix(w, b, mark)
    shine = np.where(mark > 0.5, 0.17, 0.075)
    coat = coat * (1 + shine * hair)[..., None] * (1 + (detail - 1) * np.where(mark > 0.5, 0.9, 0.55))[..., None]
    coat = mix(coat, coat * one((0.97, 0.83, 0.60)), stain * (1 - mark) * yellow)
    c = coat
    ear_in = (what == EAR) * step(0.2, -0.4, N[..., 0] * -1 + 0.15) * step(0.045, 0.075, az - 0.12) * step(0.385, 0.33, az)
    c = mix(c, one(rgb(inside)) * (0.86 + 0.1 * hair)[..., None], np.clip(ear_in, 0, 1) * 0.72)
    if face_pink: c = mix(c, c * one(face_pink), muzzle * (1 - mark))
    c = mix(c, one(rgb(lid or '#2a2222')) * (0.95 + 0.05 * hair)[..., None], lids * 0.92)
    n = one(rgb(nose)) * np.clip(0.55 + light / 1.15, 0.6, 1.25)[..., None]
    if spots: n = mix(n, one((0.17, 0.115, 0.11)), step(1 - spots, 1 - spots + 0.22, noise(P * 34, 31) * 0.5 + noise(P * 90, 32) * 0.32 + noise(P * 210, 33) * 0.18) * 0.75)
    c = mix(c, n, pad)
    c = mix(c, one((0.045, 0.026, 0.026)), nostril)
    # Udder and teats keep the photograph, veins and all.
    soft = np.where(what == TEAT, 0.5, 0.30); u = mix(np.clip(photo * 1.12, 0, 1), one((0.82, 0.60, 0.54)) * (0.55 + 0.75 * light)[..., None], soft) * one(bare or (1, 1, 1)); u = u * (1.06 - 0.10 * noise(P * 40, 21))[..., None]
    c = np.where(np.isin(what, (UDDER, TEAT))[..., None], u, c)
    rings = 0.82 + 0.20 * noise(np.stack([x * 3, y * 130, z * 3], 2), 41) + 0.12 * noise(P * 45, 42)
    c = np.where((what == HOOF)[..., None], one(rgb(hoof)) * rings[..., None], c)
    c = np.where((what == MOUTH)[..., None], one((0.36, 0.13, 0.13)) * (0.8 + 0.4 * noise(P * 60, 51))[..., None], c)
    horn = one((0.70, 0.60, 0.42)) * (0.75 + 0.5 * light)[..., None]
    c = np.where((what == HORN)[..., None], horn, c)
    # A farm cow is never spotless.
    mud = np.clip(step(0.55, 0.12, y) * step(0.35, 0.75, noise(P * 13, 61)) * 0.75 + step(0.62, 0.8, noise(P * 4.3, 62)) * step(1.15, 0.7, y) * 0.30 + step(0.5, 0.75, noise(P * 7, 63)) * step(-0.75, -1.05, x) * step(1.35, 0.9, y) * 0.4, 0, 1) * hairy * dirt
    c = mix(c, c * 0.35 + one((0.23, 0.165, 0.11)) * 0.65, mud * 0.62)
    c = c * mix(one((0.40, 0.33, 0.31)), one((1, 1, 1)), step(0.05, 0.85, ao))
    c = np.clip(c, 0, 1)
    # Carry the colour out past the edge of each piece, so that no seam shows.
    known = have.copy()
    for r_ in (2, 4, 8, 16):
        f = blur(c, r_, known); near = blur(known.astype(np.float32), r_) > 0.002
        c = np.where((~known & near)[..., None], f, c); known |= near
    c[~known] = c[have].mean(0)
    Image.fromarray((c * 255 + 0.5).astype(np.uint8)).save(f'{out}/hide-{name}.webp', quality=86, method=6)


which = sys.argv[3].split(',')
blaze = step(0.075, 0.045, az + fine * 0.05 - step(1.45, 1.7, x) * 0.03) * step(1.24, 1.30, x) * step(0.75, 1.0, N[..., 1] + N[..., 0] + 0.35)
tailtip = (what == TAIL) * step(1.02, 0.86, y)
if 'daisy' in which:                                                     # Holstein
    v = patches(4, 1.75, 0.54) + step(0.98, 1.22, x) * 0.5 - step(0.70, 0.50, y + leg_by_leg + fine * 0.06) * 0.7 - step(0.86, 0.66, y) * step(0.5, 0.2, np.abs(x)) * 0.35
    mark = edge(v, 0.014) * (1 - np.clip(blaze, 0, 1)) * (1 - step(1.55, 1.62, x + fine * 0.08)) * (1 - tailtip)
    paint('daisy', '#ece6da', '#1f1c1d', mark, '#b38d84', spots=0.46, lid='#1d191a', yellow=0.55)
if 'buttercup' in which:                                                 # Jersey: fawn, dark points, a pale ring round a black nose
    ring = step(1.52, 1.60, x + fine * 0.05) * (what == HIDE)
    shade = np.clip(step(1.12, 0.35, y) * 0.55 + step(1.02, 1.30, x) * 0.45 + step(-0.95, -1.15, x) * 0.35 + (noise(P * 2.2, 71) - 0.5) * 0.35 + (what == TAIL) * 0.5, 0, 1) * (1 - ring)
    pale = np.clip(ring + step(0.075, 0.055, socket) * 0.6 + step(0.9, 0.62, y) * step(0.24, 0.1, az) * 0.55 * (x < 1.0), 0, 1)
    base = np.clip(shade, 0, 1)
    paint('buttercup', '#c08e5c', '#4a2e1d', base, '#2b2424', bare=(1.0, 0.90, 0.82), lid='#221a18', yellow=0.0, inside='#c69a78', face_pink=(1.32, 1.36, 1.42))
if 'pepper' in which:                                                    # Belted Galloway
    belt = step(-0.40, -0.385, x + fine * 0.10 + (noise(P * 3, 81) - 0.5) * 0.12 + ragged) * step(0.36, 0.345, x + fine * 0.10 + (noise(P * 3, 82) - 0.5) * 0.12 + ragged)
    paint('pepper', '#e9e2d4', '#1d1a1a', 1 - belt, '#2c2525', lid='#171415', yellow=0.5, inside='#5a4742', bare=(0.96, 0.88, 0.86))
if 'doris' in which:                                                     # Ayrshire: ragged red on white
    v = patches(22, 2.3, 0.47) + step(1.02, 1.25, x) * 0.12 - step(0.62, 0.45, y - leg_by_leg + fine * 0.06) * 0.6 + (noise(P * 9, 91) - 0.5) * 0.10
    mark = edge(v, 0.016) * (1 - np.clip(blaze, 0, 1) * 0.95) * (1 - step(1.58, 1.64, x + fine * 0.08)) * (1 - tailtip)
    paint('doris', '#eee7da', '#74321c', mark, '#a98579', spots=0.42, lid='#5a3428', yellow=0.6)
if 'morag' in which:                                                     # Highland
    v = np.clip((noise(P * np.array([5, 2, 5], np.float32), 95) - 0.35) * 1.1 + step(1.0, 0.3, y) * 0.3, 0, 1)
    paint('morag', '#b06a34', '#6d3a18', v, '#94695c', lid='#4a2a1a', yellow=0.0, inside='#b98a64', bare=(1.0, 0.9, 0.85))
if 'duchess' in which:                                                   # British White: white, with black nose, ears and eyes
    speck = step(0.80, 0.83, noise(P * 15, 97)) * step(0.62, 0.3, y)
    points = np.clip((what == EAR) * 1.0 + step(1.655, 1.675, x + fine * 0.05) + step(0.066, 0.053, socket + fine * 0.02) + speck, 0, 1)
    paint('duchess', '#f3eee4', '#211e20', points, '#262122', lid='#171415', yellow=0.22, dirt=0.35, inside='#6b5550')
print('painted', which)
