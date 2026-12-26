import * as THREE from 'three';

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise(size, cells, rng) {
  const grid = new Float32Array((cells + 1) * (cells + 1)).map(() => rng());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * cells;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    const sy = fy * fy * (3 - 2 * fy);
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const sx = fx * fx * (3 - 2 * fx);
      const i = y0 * (cells + 1) + x0;
      const a = grid[i] + (grid[i + 1] - grid[i]) * sx;
      const b = grid[i + cells + 1] + (grid[i + cells + 2] - grid[i + cells + 1]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

function toTexture(size, fill, colorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  fill(img.data);
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (colorSpace) texture.colorSpace = colorSpace;
  return texture;
}

export function createPanelTextures(seed = 7, size = 512) {
  const rng = mulberry32(seed);
  const height = new Float32Array(size * size).fill(1);
  const albedo = new Float32Array(size * size).fill(0.8);
  const rough = new Float32Array(size * size).fill(0.45);

  const set = (x, y, h, a, r) => {
    const xi = ((x % size) + size) % size;
    const yi = ((y % size) + size) % size;
    const i = yi * size + xi;
    if (h !== null) height[i] = Math.min(height[i], h);
    if (a !== null) albedo[i] *= a;
    if (r !== null) rough[i] = r;
  };

  const panel = (x, y, w, h) => {
    const tone = 0.74 + rng() * 0.2;
    const r = 0.34 + rng() * 0.18;
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) {
        const i = py * size + px;
        albedo[i] = tone;
        rough[i] = r;
      }
    }
    for (let px = x; px < x + w; px++) {
      set(px, y, 0, 0.5, 0.8);
      set(px, y + h - 1, 0.35, 0.75, null);
    }
    for (let py = y; py < y + h; py++) {
      set(x, py, 0, 0.5, 0.8);
      set(x + w - 1, py, 0.35, 0.75, null);
    }
    if (rng() < 0.55) {
      const step = 9 + Math.floor(rng() * 6);
      for (let px = x + 5; px < x + w - 4; px += step) {
        set(px, y + 4, 0.55, 0.8, 0.6);
        set(px, y + h - 5, 0.55, 0.8, 0.6);
      }
    }
  };

  const split = (x, y, w, h, depth) => {
    if (depth >= 5 || (w < 48 && h < 48) || (depth > 1 && rng() < 0.18)) {
      panel(x, y, w, h);
      return;
    }
    if (w >= h) {
      const s = Math.floor(w * (0.3 + rng() * 0.4));
      split(x, y, s, h, depth + 1);
      split(x + s, y, w - s, h, depth + 1);
    } else {
      const s = Math.floor(h * (0.3 + rng() * 0.4));
      split(x, y, w, s, depth + 1);
      split(x, y + s, w, h - s, depth + 1);
    }
  };
  split(0, 0, size, size, 0);

  const grime = valueNoise(size, 8, rng);
  const fine = valueNoise(size, 48, rng);
  for (let i = 0; i < size * size; i++) {
    albedo[i] *= 0.82 + grime[i] * 0.18 + (fine[i] - 0.5) * 0.06;
    rough[i] = Math.min(1, rough[i] + (1 - grime[i]) * 0.12);
  }

  for (let s = 0; s < 220; s++) {
    let x = rng() * size;
    let y = rng() * size;
    const angle = rng() * Math.PI;
    const len = 6 + rng() * 30;
    for (let k = 0; k < len; k++) {
      x += Math.cos(angle);
      y += Math.sin(angle);
      const i = (((Math.floor(y) % size) + size) % size) * size + (((Math.floor(x) % size) + size) % size);
      albedo[i] = Math.min(1, albedo[i] * 1.18);
      rough[i] = Math.max(0.15, rough[i] - 0.15);
    }
  }

  const map = toTexture(
    size,
    (d) => {
      for (let i = 0; i < size * size; i++) {
        const v = Math.round(Math.min(1, albedo[i]) * 255);
        d[i * 4] = v;
        d[i * 4 + 1] = v;
        d[i * 4 + 2] = v;
        d[i * 4 + 3] = 255;
      }
    },
    THREE.SRGBColorSpace,
  );
  const roughnessMap = toTexture(size, (d) => {
    for (let i = 0; i < size * size; i++) {
      const v = Math.round(rough[i] * 255);
      d[i * 4] = v;
      d[i * 4 + 1] = v;
      d[i * 4 + 2] = v;
      d[i * 4 + 3] = 255;
    }
  });
  const normalMap = toTexture(size, (d) => {
    const h = (x, y) => height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (h(x - 1, y) - h(x + 1, y)) * 1.5;
        const ny = (h(x, y + 1) - h(x, y - 1)) * 1.5;
        const len = Math.hypot(nx, ny, 1);
        const i = (y * size + x) * 4;
        d[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
  });
  return { map, roughnessMap, normalMap };
}

export function withRepeat(textures, x, y) {
  const out = {};
  for (const key of Object.keys(textures)) {
    const t = textures[key].clone();
    t.repeat.set(x, y);
    t.needsUpdate = true;
    out[key] = t;
  }
  return out;
}
