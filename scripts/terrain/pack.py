import gzip
import os
import shutil
import sys

import numpy as np
from PIL import Image

N = 2048
M = 1024
S = 1024
src = sys.argv[1]
tex = sys.argv[2]
out = sys.argv[3]
what = sys.argv[4] if len(sys.argv) > 4 else 'all'


def plane(name, size):
    return np.fromfile(f'{src}/{name}.raw', dtype=np.uint8).reshape(size, size)


def residual(field, bits):
    field = field.astype(np.int64)
    left = np.zeros_like(field)
    up = np.zeros_like(field)
    diag = np.zeros_like(field)
    left[:, 1:] = field[:, :-1]
    up[1:, :] = field[:-1, :]
    diag[1:, 1:] = field[:-1, :-1]
    pred = left + up - diag
    pred[0, 1:] = field[0, :-1]
    pred[1:, 0] = field[:-1, 0]
    pred[0, 0] = 0
    if bits == 8:
        pred = left.copy()
        pred[1:, 0] = field[:-1, 0]
        return ((field - pred) & 255).astype(np.uint8)
    resid = field - pred
    zig = ((resid << 1) ^ (resid >> 63)).astype(np.uint32)
    assert zig.max() < 65536
    return zig


if what in ('all', 'terrain'):
    height = np.fromfile(f'{src}/height_u16.raw', dtype='<u2').reshape(N, N).astype(np.int64) // 2
    zig = residual(height, 16)
    planes = (zig & 255).astype(np.uint8).tobytes() + ((zig >> 8) & 255).astype(np.uint8).tobytes()
    with open(f'{out}/height.bin', 'wb') as f:
        f.write(gzip.compress(planes, 9, mtime=0))

    forest = np.round(plane('woods_u8', M) / 4.0).clip(0, 63).astype(np.uint8) * 4
    cover = residual(plane('depth_u8', N), 8).tobytes() + residual(forest, 8).tobytes()
    with open(f'{out}/cover.bin', 'wb') as f:
        f.write(gzip.compress(cover, 9, mtime=0))

    road = np.fromfile(f'{src}/road_u8.raw', dtype=np.uint8).reshape(2, N, N)
    region = np.fromfile(f'{src}/region_u8.raw', dtype=np.uint8).reshape(4, 512, 512)
    scene = b''.join(residual(p, 8).tobytes() for p in [*road, *region])
    with open(f'{out}/scene.bin', 'wb') as f:
        f.write(gzip.compress(scene, 9, mtime=0))
    shutil.copyfile(f'{src}/places.json', f'{out}/places.json')

    ao = np.round(plane('ao_u8', M) / 4.0).clip(0, 63).astype(np.uint8) * 4
    flow = np.round(plane('flow_u8', M) / 8.0).clip(0, 31).astype(np.uint8) * 8
    delta = np.round((plane('delta_u8', M).astype(np.float32) - 128) / 4.0).clip(-32, 31) * 4 + 128
    Image.fromarray(np.stack([ao, flow, delta.astype(np.uint8)], -1), 'RGB').save(f'{out}/maps.webp', lossless=True, method=6)
    stream = np.fromfile(f'{src}/stream_u8.raw', dtype=np.uint8).reshape(2, M, M)
    stream = np.where(np.abs(stream.astype(np.int32) - 127) < 3, 127, stream).astype(np.uint8)
    stream = (stream // 2 * 2 + 1).astype(np.uint8)
    geo = np.round(plane('geo_u8', M) / 4.0).clip(0, 63).astype(np.uint8) * 4
    Image.fromarray(np.stack([geo, stream[0], stream[1]], -1), 'RGB').save(f'{out}/land.webp', lossless=True, method=6)

if what in ('all', 'textures'):
    quality = {'grass': (84, 88), 'forest': (84, 88), 'rock': (86, 91), 'scree': (82, 88), 'gravel': (80, 86), 'snow': (70, 86), 'water': (84, 92), 'canopy': (80, 86)}
    for name, (qa, qn) in quality.items():
        albedo = np.fromfile(f'{tex}/{name}_albedo.raw', dtype=np.uint8).reshape(S, S, 4)
        normal = np.fromfile(f'{tex}/{name}_normal.raw', dtype=np.uint8).reshape(S, S, 4)
        Image.fromarray(albedo, 'RGBA').save(f'{out}/{name}_albedo.webp', quality=qa, alpha_quality=82, method=6, use_sharp_yuv=True)
        Image.fromarray(normal[..., :3], 'RGB').save(f'{out}/{name}_normal.webp', quality=qn, method=6, use_sharp_yuv=True)

total = 0
for f in sorted(os.listdir(out)):
    size = os.path.getsize(f'{out}/{f}')
    total += size
    print(f'{f:24s} {size / 1e6:.2f} MB')
print(f'total {total / 1e6:.2f} MB')
