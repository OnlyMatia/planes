import json
import math
import sys

import numpy as np
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

N = 2048
M = 1024
Q = 512
WORLD = 40960.0
src = sys.argv[1]
rng = np.random.default_rng(20481)

h = np.fromfile(f'{src}/height_u16.raw', dtype='<u2').reshape(N, N).astype(np.float64) / 65535 * 3600
depth = (np.fromfile(f'{src}/depth_u8.raw', dtype=np.uint8).reshape(N, N).astype(np.float64) - 128) / 4
forest = np.fromfile(f'{src}/forest_u8.raw', dtype=np.uint8).reshape(M, M).astype(np.float64)
zone = np.fromfile(f'{src}/zone_u8.raw', dtype=np.uint8).reshape(2, Q, Q)
desert = np.clip((zone[0] / 254.0 - 0.5) * 2, 0, 1)
cold = np.clip((0.5 - zone[0] / 254.0) * 2, 0, 1)

BASE = (9200.0, -5200.0)
DAM = dict(zip(('x', 'z', 'dx', 'dz', 'crest', 'foot'), (float(v) for v in sys.argv[2].split(','))))


def wrap(v):
    return (np.asarray(v) + WORLD / 2) % WORLD - WORLD / 2


def sample(field, x, z):
    n = field.shape[0]
    c = WORLD / n
    fx = np.asarray(x, dtype=np.float64) / c - 0.5
    fz = np.asarray(z, dtype=np.float64) / c - 0.5
    x0 = np.floor(fx).astype(int)
    z0 = np.floor(fz).astype(int)
    tx = fx - x0
    tz = fz - z0
    a = field[z0 % n, x0 % n] * (1 - tx) + field[z0 % n, (x0 + 1) % n] * tx
    b = field[(z0 + 1) % n, x0 % n] * (1 - tx) + field[(z0 + 1) % n, (x0 + 1) % n] * tx
    return a * (1 - tz) + b * tz


def apart(ax, az, bx, bz):
    return np.hypot(wrap(np.asarray(ax) - bx), wrap(np.asarray(az) - bz))


def grid(n):
    c = WORLD / n
    v = wrap((np.arange(n) + 0.5) * c)
    return np.meshgrid(v, v)


gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 40
gz = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 40
slope = np.hypot(gx, gz)


def shrink(a, n):
    f = a.shape[0] // n
    return a.reshape(n, f, n, f).mean(axis=(1, 3))


X4, Z4 = grid(Q)
slope4 = shrink(slope, Q)
h4 = shrink(h, Q)
wet = depth > 0
wet4 = shrink(wet.astype(float), Q)
near_water = nd.distance_transform_edt(np.pad(wet4 < 0.2, 64, mode='wrap'))[64:-64, 64:-64] * 80
mean_slope = nd.uniform_filter(slope4, 7, mode='wrap')
top_slope = nd.maximum_filter(slope4, 5, mode='wrap')
rough = np.sqrt(np.maximum(nd.uniform_filter(h4 ** 2, 5, mode='wrap') - nd.uniform_filter(h4, 5, mode='wrap') ** 2, 0))
any_wet = nd.maximum_filter(wet4, 3, mode='wrap')
base_far = apart(X4, Z4, *BASE)

score = -mean_slope * 9 - top_slope * 3 - rough * 0.03
score -= np.clip(near_water - 500, 0, None) * 0.0012
score -= np.clip(180 - near_water, 0, None) * 0.02
score -= np.clip(h4 - 1300, 0, None) * 0.004
score[(any_wet > 0.05) | (base_far < 3200) | (top_slope > 0.42)] = -1e9
score[apart(X4, Z4, DAM['x'], DAM['z']) < 1200] = -1e9
villages = []


def settle(mask, kind, size, spacing=3900):
    s = np.where(mask, score, -1e9)
    for v in villages:
        s = np.where(apart(X4, Z4, v['x'], v['z']) < spacing, -1e9, s)
    k = np.unravel_index(np.argmax(s), s.shape)
    if s[k] < -1e8:
        return None
    v = {'x': float(X4[k]), 'z': float(Z4[k]), 'kind': kind, 'size': size, 'score': float(s[k])}
    villages.append(v)
    return v


lake = (-12000.0, 16200.0)
settle((apart(X4, Z4, -300, 1500) < 2300), 'town', 40, 0)
settle((apart(X4, Z4, *lake) < 3300) & (near_water < 520), 'harbour', 34)
settle(desert > 0.8, 'desert', 22)
settle((apart(X4, Z4, 15600, 2600) < 3200), 'village', 26)
settle((apart(X4, Z4, -14000, -9000) < 3200), 'village', 22)
settle((apart(X4, Z4, -8000, 6000) < 4200), 'village', 24)
for _ in range(5):
    settle(desert < 0.2, 'village', int(rng.integers(18, 30)), 5200)

G = M
hg = shrink(h, G)
wg = shrink(wet.astype(float), G)
Xg, Zg = grid(G)
ids = np.arange(G * G).reshape(G, G)
rows, cols, vals = [], [], []
blocked = apart(Xg, Zg, *BASE) < 1500
for dx, dz in [(1, 0), (0, 1), (1, 1), (1, -1), (2, 1), (1, 2), (2, -1), (1, -2)]:
    d = math.hypot(dx, dz) * 40
    to = np.roll(np.roll(ids, -dz, 0), -dx, 1)
    hb = np.roll(np.roll(hg, -dz, 0), -dx, 1)
    wb = np.roll(np.roll(wg, -dz, 0), -dx, 1)
    grade = np.abs(hb - hg) / d
    cost = d * (1 + (grade / 0.075) ** 2 + np.where(grade > 0.3, 60, 0)) + (wg + wb) * d * 7
    cost = np.where(blocked, 1e7, cost)
    rows += [ids.ravel(), to.ravel()]
    cols += [to.ravel(), ids.ravel()]
    vals += [cost.ravel(), cost.ravel()]
graph = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(G * G, G * G)).tocsr()


def node(x, z):
    return int(z % WORLD // 40) * G + int(x % WORLD // 40)


perp = (-DAM['dz'], DAM['dx'])
targets = [node(v['x'], v['z']) for v in villages]
dist, pred = dijkstra(graph, indices=targets, return_predecessors=True)
count = len(villages)
links = []
joined = {0}
while len(joined) < count:
    best = min(((dist[a][targets[b]], a, b) for a in joined for b in range(count) if b not in joined))
    links.append(best)
    joined.add(best[2])
extra = sorted((dist[a][targets[b]], a, b) for a in range(count) for b in range(a + 1, count) if not any({a, b} == {q[1], q[2]} for q in links))
links += extra[:3]


def path(a, end):
    out = []
    k = end
    while k >= 0 and k != targets[a]:
        out.append(k)
        k = pred[a][k]
    out.append(targets[a])
    x = (np.array(out) % G + 0.5) * 40
    z = (np.array(out) // G + 0.5) * 40
    x = x[0] + np.concatenate([[0], np.cumsum(wrap(np.diff(x)))])
    z = z[0] + np.concatenate([[0], np.cumsum(wrap(np.diff(z)))])
    return x, z


def smooth(x, z, step=10.0, sigma=5):
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))])
    n = max(int(s[-1] / step), 2)
    t = np.linspace(0, s[-1], n)
    fx = np.interp(t, s, x)
    fz = np.interp(t, s, z)
    return nd.gaussian_filter1d(fx, sigma, mode='nearest'), nd.gaussian_filter1d(fz, sigma, mode='nearest')


roads = []
kept = []
for c, a, b in links:
    if c > 90000:
        continue
    roads.append(smooth(*path(a, targets[b])))
    kept.append((round(c), a, b))
print('villages', [(v['kind'], round(v['x']), round(v['z']), round(v['score'], 2)) for v in villages])
print('links', kept)

houses = []
obstacles = []


def ground(x, z):
    return float(sample(h, x, z))


def footprint(x, z, r):
    xs = np.array([x, x + r, x - r, x, x])
    zs = np.array([z, z, z, z + r, z - r])
    y = sample(h, xs, zs)
    return float(y.min()), float(y.max()), float(sample(depth, xs, zs).max())


def road_clear(x, z, limit):
    for rx, rz in roads:
        if apart(rx, rz, x, z).min() < limit:
            return False
    return True


def put(x, z, yaw, kind, w, d, tall, gap=5.0):
    low, high, water = footprint(x, z, max(w, d) * 0.6)
    if water > -0.6 or high - low > 4.5:
        return False
    if math.hypot(wrap(x - BASE[0]), wrap(z - BASE[1])) < 1300:
        return False
    r = math.hypot(w, d) * 0.5
    for o in houses:
        if apart(o[0], o[2], x, z) < r + math.hypot(o[5], o[6]) * 0.5 + gap:
            return False
    houses.append([float(wrap(x)), low, float(wrap(z)), yaw, kind, w, d, tall, int(rng.integers(0, 255))])
    return True


HOUSE, BARN, TOWER, ADOBE, SHED, SILO = range(6)
for v in villages:
    x0, z0 = v['x'], v['z']
    angle = rng.uniform(0, math.pi)
    for rx, rz in roads:
        d = apart(rx, rz, x0, z0)
        k = int(np.argmin(d))
        if d[k] < 60 and 3 < k < len(rx) - 4:
            angle = math.atan2(rz[k + 3] - rz[k - 3], rx[k + 3] - rx[k - 3])
            break
    v['angle'] = angle
    span = 90 + v['size'] * 4.2
    lanes = []
    for off, turn, reach in [(0, 0, 1.0), (0, math.pi / 2, 0.8), (span * 0.55, math.pi / 2 + 0.1, 0.55), (-span * 0.5, math.pi / 2 - 0.12, 0.6)]:
        cx = x0 + math.cos(angle) * off
        cz = z0 + math.sin(angle) * off
        a = angle + turn
        t = np.linspace(-span * reach, span * reach, 28)
        bend = np.sin(t / span * 2.2 + off) * 9
        lx = cx + np.cos(a) * t - np.sin(a) * bend
        lz = cz + np.sin(a) * t + np.cos(a) * bend
        if sample(depth, lx, lz).max() > -0.4:
            keep = sample(depth, lx, lz) < -0.4
            run = nd.label(keep)[0]
            mid = run[14]
            if mid == 0:
                continue
            lx, lz = lx[run == mid], lz[run == mid]
        if len(lx) < 6:
            continue
        lx, lz = smooth(lx, lz, 10.0, 1)
        roads.append((lx, lz))
        lanes.append((lx, lz))
    tower = False
    placed = 0
    for attempt in range(60):
        a = rng.uniform(0, 6.28)
        d = rng.uniform(14, 60)
        if not tower and road_clear(x0 + math.cos(a) * d, z0 + math.sin(a) * d, 10):
            tower = put(x0 + math.cos(a) * d, z0 + math.sin(a) * d, angle, TOWER, 6.4 if v['kind'] != 'desert' else 5.4, 6.4 if v['kind'] != 'desert' else 5.4, 27.0 if v['kind'] != 'desert' else 13.0)
    for attempt in range(v['size'] * 60):
        if placed >= v['size'] or not lanes:
            break
        lx, lz = lanes[int(rng.integers(0, len(lanes)))]
        k = int(rng.integers(1, len(lx) - 1))
        a = math.atan2(lz[k + 1] - lz[k - 1], lx[k + 1] - lx[k - 1])
        side = 1 if rng.random() < 0.5 else -1
        off = rng.uniform(12.5, 19) + (0 if rng.random() < 0.7 else rng.uniform(16, 34))
        x = lx[k] - math.sin(a) * off * side
        z = lz[k] + math.cos(a) * off * side
        if not road_clear(x, z, 9.5):
            continue
        roll = rng.random()
        yaw = a + rng.normal(0, 0.05) + (math.pi / 2 if rng.random() < 0.3 else 0)
        if v['kind'] == 'desert':
            ok = put(x, z, yaw, ADOBE, rng.uniform(7, 13), rng.uniform(7, 10), rng.choice([3.4, 3.8, 6.6]), 2.5)
        elif roll < 0.8:
            ok = put(x, z, yaw, HOUSE, rng.uniform(9.5, 14), rng.uniform(7.5, 9.5), rng.uniform(3.4, 6.4))
        else:
            ok = put(x, z, yaw, BARN, rng.uniform(15, 23), rng.uniform(10, 13), rng.uniform(4.2, 5.6))
        placed += bool(ok)
    v['placed'] = placed

for k in range(len(kept)):
    rx, rz = roads[k]
    s = rng.uniform(60, 130)
    while s < len(rx) - 40:
        i = int(s)
        a = math.atan2(rz[i + 1] - rz[i - 1], rx[i + 1] - rx[i - 1])
        side = 1 if rng.random() < 0.5 else -1
        off = rng.uniform(26, 60)
        x = rx[i] - math.sin(a) * off * side
        z = rz[i] + math.cos(a) * off * side
        dry = float(sample(desert, x, z)) > 0.5
        if min(apart(v['x'], v['z'], x, z) for v in villages) > 700 and road_clear(x, z, 16):
            if put(x, z, a, ADOBE if dry else HOUSE, 11, 8.5, 3.8 if dry else 4.6):
                put(x - math.sin(a) * 24 * side, z + math.cos(a) * 24 * side, a, ADOBE if dry else BARN, 18, 11, 4.0)
                if not dry and rng.random() < 0.6:
                    put(x - math.sin(a) * 26 * side + math.cos(a) * 18, z + math.cos(a) * 26 * side + math.sin(a) * 18, a, SILO, 5, 5, 11.0, 0.5)
        s += rng.uniform(70, 150)

bridges = []
for k in range(len(kept)):
    rx, rz = roads[k]
    over = sample(depth, rx, rz) > -0.25
    lab, n = nd.label(over)
    for q in range(1, n + 1):
        idx = np.nonzero(lab == q)[0]
        a = max(idx[0] - 2, 0)
        b = min(idx[-1] + 2, len(rx) - 1)
        length = math.hypot(rx[b] - rx[a], rz[b] - rz[a])
        if length < 25 or length > 330 or a == 0 or b == len(rx) - 1:
            continue
        ya, yb = ground(rx[a], rz[a]), ground(rx[b], rz[b])
        if abs(ya - yb) > 9:
            continue
        x, z = (rx[a] + rx[b]) / 2, (rz[a] + rz[b]) / 2
        if any(apart(o[0], o[2], x, z) < 60 for o in bridges):
            continue
        surface = float(sample(h, rx[idx], rz[idx]).max())
        bridges.append([float(wrap(x)), max(ya, yb, surface + 3.2) + 0.5, float(wrap(z)), math.atan2(rz[b] - rz[a], rx[b] - rx[a]), length + 14, 7.0, surface])

fall = wet & (slope > 1.05)
lab, n = nd.label(nd.binary_dilation(fall, np.ones((3, 3)), 2))
falls = []
for q in range(1, n + 1):
    zz, xx = np.nonzero((lab == q) & wet)
    if len(zz) < 3:
        continue
    y = h[zz, xx]
    drop = float(y.max() - y.min())
    if drop < 45:
        continue
    k = int(np.argmin(y))
    t = int(np.argmax(y))
    fx, fz = (xx[k] + 0.5) * 20, (zz[k] + 0.5) * 20
    tx, tz = (xx[t] + 0.5) * 20, (zz[t] + 0.5) * 20
    falls.append([float(wrap(fx)), float(y.min()), float(wrap(fz)), drop, float(wrap(tx - fx)), float(wrap(tz - fz))])
falls.sort(key=lambda f: -f[3])
falls = falls[:28]

spires = []
sx, sz = X4.ravel(), Z4.ravel()
rock_ok = (desert > 0.55) & (top_slope < 0.75) & (near_water > 170)
pool = np.nonzero(rock_ok.ravel())[0]
rng.shuffle(pool)
for k in pool[:58]:
    for _ in range(int(rng.integers(2, 7))):
        a, d = rng.uniform(0, 6.28), abs(rng.normal(0, 75))
        x, z = sx[k] + math.cos(a) * d, sz[k] + math.sin(a) * d
        low, high, water = footprint(x, z, 9)
        if water > -1 or high - low > 14 or not road_clear(x, z, 34):
            continue
        if any(apart(o[0], o[2], x, z) < 26 for o in houses) or any(apart(o[0], o[2], x, z) < 20 for o in spires):
            continue
        tall = 16 + 62 * rng.random() ** 1.8
        spires.append([float(wrap(x)), low, float(wrap(z)), 3.4 + tall * rng.uniform(0.09, 0.15), tall, int(rng.integers(0, 255)), 1])
rim_ok = ((desert < 0.1) & (cold < 0.6) & (h4 > 700) & (h4 < 2100) & (top_slope > 0.55) & (mean_slope < 0.85) & (near_water > 150) & (base_far > 2600)).ravel()
pool = np.nonzero(rim_ok)[0]
rng.shuffle(pool)
for k in pool[:70]:
    for _ in range(int(rng.integers(1, 4))):
        a, d = rng.uniform(0, 6.28), abs(rng.normal(0, 45))
        x, z = sx[k] + math.cos(a) * d, sz[k] + math.sin(a) * d
        low, high, water = footprint(x, z, 8)
        if water > -1 or high - low > 22 or not road_clear(x, z, 30) or any(apart(o[0], o[2], x, z) < 18 for o in spires):
            continue
        tall = 14 + 34 * rng.random() ** 1.5
        spires.append([float(wrap(x)), low, float(wrap(z)), 4 + tall * rng.uniform(0.12, 0.2), tall, int(rng.integers(0, 255)), 0])

arches = []
pool = np.nonzero(((desert > 0.8) & (top_slope < 0.3) & (near_water > 260)).ravel())[0]
rng.shuffle(pool)
for k in pool:
    x, z = float(sx[k]), float(sz[k])
    if len(arches) >= 7:
        break
    if any(apart(o[0], o[2], x, z) < 1500 for o in arches) or any(apart(o[0], o[2], x, z) < 90 for o in spires + houses) or not road_clear(x, z, 110):
        continue
    yaw = rng.uniform(0, 3.14)
    half = rng.uniform(34, 52)
    ends = [ground(x + math.cos(yaw) * half * s, z + math.sin(yaw) * half * s) for s in (-1, 1)]
    if abs(ends[0] - ends[1]) > 12:
        continue
    arches.append([x, min(ends), z, yaw, half, half * rng.uniform(0.95, 1.25), int(rng.integers(0, 255))])

town = villages[0]
line = []
ax, az = DAM['x'] + perp[0] * 210, DAM['z'] + perp[1] * 210
bx, bz = town['x'] + 150, town['z'] - 190
total = math.hypot(bx - ax, bz - az)
stops = list(np.linspace(0, 1, int(total / 270) + 1))
for _ in range(120):
    changed = False
    pts = [(ax + (bx - ax) * t, az + (bz - az) * t) for t in stops]
    tops = [ground(*p) + 31 for p in pts]
    for i in range(len(pts) - 1):
        f = np.linspace(0, 1, 30)[1:-1]
        gy = sample(h, pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f)
        wire = tops[i] + (tops[i + 1] - tops[i]) * f - 4 * 9 * f * (1 - f)
        over = gy + 7 - wire
        if over.max() > 0 and (stops[i + 1] - stops[i]) * total > 70:
            stops.insert(i + 1, stops[i] + (stops[i + 1] - stops[i]) * float(f[np.argmax(over)]))
            changed = True
            break
    if not changed:
        break
pylons = []
for t in stops:
    x, z = ax + (bx - ax) * t, az + (bz - az) * t
    pylons.append([float(wrap(x)), ground(x, z), float(wrap(z)), math.atan2(bz - az, bx - ax)])

port = next(v for v in villages if v['kind'] == 'harbour')
shore = (depth > -0.6) & (depth < 0.6) & (np.abs(h - 180) < 2)
zz, xx = np.nonzero(shore)
wx, wz = wrap((xx + 0.5) * 20), wrap((zz + 0.5) * 20)
d = apart(wx, wz, port['x'], port['z'])
best = None
for k in np.argsort(d)[:900]:
    for a in np.linspace(0, 6.28, 25):
        dx, dz = math.cos(a), math.sin(a)
        along = np.array([20, 60, 95, 95, 95, -21, -21, -21])
        off = np.array([0, 0, 0, 40, -40, 0, 46, -46])
        py = sample(h, wx[k] + dx * along - dz * off, wz[k] + dz * along + dx * off)
        pd = sample(depth, wx[k] + dx * along - dz * off, wz[k] + dz * along + dx * off)
        if np.abs(py[:5] - 180).max() > 0.12 or pd[1:5].min() < 1.5 or py[5:].max() > 182.5 or pd[5:].max() > 0.6:
            continue
        deep = float(sample(depth, wx[k] + dx * 95, wz[k] + dz * 95))
        side = min(float(sample(depth, wx[k] + dx * 70 + s * dz * 45, wz[k] + dz * 70 - s * dx * 45)) for s in (-1, 1))
        value = min(deep, 9) + min(side, 6) - d[k] * 0.006
        if best is None or value > best[0]:
            best = (value, float(wx[k]), float(wz[k]), float(a))
_, px, pz, pa = best
harbour = {'x': px, 'z': pz, 'yaw': pa, 'level': 180.0}
far = [(float(sample(depth, x, z)), x, z) for x, z in zip(wx, wz) if 500 < apart(x, z, px, pz) < 2200]
light = None
for k in np.nonzero((d > 400) & (d < 2600))[0]:
    x, z = float(wx[k]), float(wz[k])
    ring = [float(sample(depth, x + math.cos(a) * 130, z + math.sin(a) * 130)) for a in np.linspace(0, 6.28, 17)[:-1]]
    open_water = sum(r > 1 for r in ring)
    back = [i for i in range(16) if ring[i] < -0.5]
    if not back or open_water < 7:
        continue
    a = back[len(back) // 2] / 16 * 6.28
    lx, lz = x + math.cos(a) * 24, z + math.sin(a) * 24
    low, high, water = footprint(lx, lz, 9)
    if water > -0.4 or high - low > 5:
        continue
    value = open_water - abs(apart(x, z, px, pz) - 900) * 0.002
    if light is None or value > light[0]:
        light = (value, lx, lz, low)
if light:
    lighthouse = {'x': float(wrap(light[1])), 'y': light[3], 'z': float(wrap(light[2]))}
else:
    lighthouse = {'x': px, 'y': 181.0, 'z': pz}

via = None
for x0, z0, dx, dz in [(-4400.0, 8500.0, -0.55, 0.83), (-15800.0, 8600.0, 0.15, 0.99), (-13550.0, -1800.0, 0.05, 1.0)]:
    for a in np.linspace(0, 3.14, 24, endpoint=False):
        for shift in range(-400, 401, 80):
            cx, cz = x0 + dx * shift, z0 + dz * shift
            t = np.arange(-400, 401, 10.0)
            y = sample(h, cx + math.cos(a) * t, cz + math.sin(a) * t)
            mid = int(np.argmin(np.where(np.abs(t) < 200, y, 1e9)))
            deck = y[mid] + 78
            l = mid
            while l > 0 and y[l] < deck:
                l -= 1
            r = mid
            while r < len(t) - 1 and y[r] < deck:
                r += 1
            if y[l] < deck or y[r] < deck:
                continue
            length = t[r] - t[l]
            steep = min(y[max(l - 4, 0)] - deck, y[min(r + 4, len(t) - 1)] - deck)
            value = length * 1.0 - min(steep, 60) * 1.5
            if 260 < length < 560 and steep > 25 and (via is None or value < via[0]):
                m = (t[l] + t[r]) / 2
                via = (value, [float(wrap(cx + math.cos(a) * m)), float(deck), float(wrap(cz + math.sin(a) * m)), float(a), float(length + 24), float(y[mid])])

signed = np.full((N, N), 31.75)
plain = np.full((N, N), 32.0)
for rx, rz in roads:
    tx, tz = np.gradient(rx), np.gradient(rz)
    ln = np.hypot(tx, tz) + 1e-9
    tx, tz = tx / ln, tz / ln
    for k in range(len(rx)):
        ci, cj = int(math.floor(rx[k] / 20)), int(math.floor(rz[k] / 20))
        for j in range(cj - 2, cj + 3):
            for i in range(ci - 2, ci + 3):
                dx, dz = (i + 0.5) * 20 - rx[k], (j + 0.5) * 20 - rz[k]
                along = max(abs(dx * tx[k] + dz * tz[k]) - 5.5, 0)
                across = dz * tx[k] - dx * tz[k]
                d = math.hypot(along, across)
                if d < plain[j % N, i % N]:
                    plain[j % N, i % N] = d
                    signed[j % N, i % N] = across if along < 1 else math.copysign(max(d, 0.1), across)
np.stack([(np.clip(signed, -31.75, 31.75) * 4 + 128).round().clip(1, 255).astype(np.uint8), (255 - np.clip(plain, 0, 31.75) * 8).round().clip(0, 255).astype(np.uint8)]).tofile(f'{src}/road_u8.raw')

farm = np.zeros((Q, Q))
owner = np.zeros((Q, Q), dtype=np.uint8)
closest = np.full((Q, Q), 1e9)
wave = nd.gaussian_filter(rng.normal(size=(Q, Q)), 4, mode='wrap')
wave /= wave.std()
for k, v in enumerate(villages):
    d = apart(X4, Z4, v['x'], v['z'])
    reach = (620 + v['size'] * 17) * (0.55 if v['kind'] == 'desert' else 1)
    mask = 1 / (1 + np.exp((d + wave * 150 - reach) / 45))
    mask *= d > 90 + v['size'] * 4.2 + 25
    near = d < closest
    closest = np.where(near, d, closest)
    owner = np.where(near & (d < 2400), k + 1, owner).astype(np.uint8)
    farm = np.maximum(farm, mask)
farm *= (mean_slope < 0.2) & (top_slope < 0.3) & (any_wet < 0.02) & (base_far > 1700)
farm = nd.gaussian_filter(farm, 0.6, mode='wrap')
np.stack([zone[0], zone[1], (farm.clip(0, 1) * 255).astype(np.uint8), owner]).tofile(f'{src}/region_u8.raw')

Xm, Zm = grid(M)
clear = np.ones((M, M))
for v in villages:
    clear *= 1 / (1 + np.exp(-(apart(Xm, Zm, v['x'], v['z']) - (150 + v['size'] * 4.4)) / 22))
for o in houses:
    clear *= np.where(apart(Xm, Zm, o[0], o[2]) < 48, 0, 1)
for o in spires:
    clear *= np.where(apart(Xm, Zm, o[0], o[2]) < o[3] + 24, 0.2, 1)
for o in arches:
    clear *= np.where(apart(Xm, Zm, o[0], o[2]) < o[4] + 30, 0, 1)
clear *= np.where(apart(Xm, Zm, DAM['x'], DAM['z']) < 230, 0, 1)
clear *= np.where(apart(Xm, Zm, lighthouse['x'], lighthouse['z']) < 70, 0, 1)
clear *= np.where(apart(Xm, Zm, px, pz) < 120, 0, 1)
for o in pylons:
    clear *= np.where(apart(Xm, Zm, o[0], o[2]) < 30, 0, 1)
fm = nd.zoom(np.pad(farm, 2, mode='wrap'), 2, order=1)[4:-4, 4:-4]
clear *= 1 - np.clip(fm * 2.2, 0, 1)
(forest * clear).clip(0, 252).round().astype(np.uint8).tofile(f'{src}/woods_u8.raw')


def tidy(rows, digits=1):
    return [[round(float(v), 3 if i == 3 else digits) if not isinstance(v, int) else v for i, v in enumerate(r)] for r in rows]


out = {
    'villages': [[round(v['x']), round(v['z']), round(v['angle'], 3), v['kind']] for v in villages],
    'houses': tidy(houses),
    'bridges': tidy(bridges),
    'falls': tidy(falls),
    'spires': [[round(v, 1) if not isinstance(v, int) else v for v in s] for s in spires],
    'arches': tidy(arches),
    'pylons': tidy(pylons),
    'dam': DAM,
    'harbour': harbour,
    'lighthouse': lighthouse,
    'viaduct': tidy([via[1]])[0] if via else None,
}
with open(f'{src}/places.json', 'w') as f:
    json.dump(out, f, separators=(',', ':'))
km = sum(np.hypot(np.diff(a), np.diff(b)).sum() for a, b in roads) / 1000
print({k: len(v) for k, v in out.items() if isinstance(v, list)}, 'road km', round(km, 1), 'farm share', round(float((farm > 0.5).mean()), 4), 'woods', round(float((forest * clear / 252 > 0.42).mean()), 3))
print('placed', [v.get('placed') for v in villages], 'harbour', harbour, 'light', lighthouse, 'viaduct', out['viaduct'])
print('falls', [(round(f[0]), round(f[2]), round(f[3])) for f in falls[:6]])
