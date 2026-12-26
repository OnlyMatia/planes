import gzip
import sys

import numpy as np
from PIL import Image

N = 2048
S = 1024
src = sys.argv[1]
tex = sys.argv[2]
out = sys.argv[3]

height = np.fromfile(f'{src}/height_u16.raw', dtype='<u2').reshape(N, N).astype(np.int64) // 2
left = np.zeros_like(height)
up = np.zeros_like(height)
diag = np.zeros_like(height)
left[:, 1:] = height[:, :-1]
up[1:, :] = height[:-1, :]
diag[1:, 1:] = height[:-1, :-1]
pred = left + up - diag
pred[0, 1:] = height[0, :-1]
pred[1:, 0] = height[:-1, 0]
pred[0, 0] = 0
resid = height - pred
zig = ((resid << 1) ^ (resid >> 63)).astype(np.uint32)
assert zig.max() < 65536
planes = (zig & 255).astype(np.uint8).tobytes() + ((zig >> 8) & 255).astype(np.uint8).tobytes()
with open(f'{out}/height.bin', 'wb') as f:
    f.write(gzip.compress(planes, 9, mtime=0))

maps = np.fromfile(f'{src}/maps_rgba.raw', dtype=np.uint8).reshape(N, N, 4).astype(np.float32)
small = maps.reshape(N // 2, 2, N // 2, 2, 4).mean(axis=(1, 3))
Image.fromarray(np.round(small).astype(np.uint8), 'RGBA').save(f'{out}/maps.webp', lossless=True, method=6)

for name in ['grass', 'rock', 'snow', 'dirt']:
    albedo = np.fromfile(f'{tex}/{name}_albedo.raw', dtype=np.uint8).reshape(S, S, 4)
    normal = np.fromfile(f'{tex}/{name}_normal.raw', dtype=np.uint8).reshape(S, S, 4)
    Image.fromarray(albedo, 'RGBA').save(f'{out}/{name}_albedo.webp', quality=88, alpha_quality=90, method=6)
    Image.fromarray(normal[..., :3], 'RGB').save(f'{out}/{name}_normal.webp', quality=90, method=6)
