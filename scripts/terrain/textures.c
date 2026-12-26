#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define S 1024

static float GX[256];
static float GY[256];
static uint32_t rng = 0x1234567u;

static inline float frand(void) {
  rng ^= rng << 13;
  rng ^= rng >> 17;
  rng ^= rng << 5;
  return (rng & 0xFFFFFF) / 16777216.0f;
}

static inline float range(float a, float b) { return a + (b - a) * frand(); }

static inline uint32_t hash3(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static inline float hash1(int x, int y, int s) { return (hash3(x, y, s) & 0xFFFFFF) / 16777216.0f; }

static inline int wrapi(int i, int n) {
  i %= n;
  return i < 0 ? i + n : i;
}

static inline float gradn(float x, float y, int period, int seed) {
  int xi = (int)floorf(x);
  int yi = (int)floorf(y);
  float fx = x - xi;
  float fy = y - yi;
  float ux = fx * fx * fx * (fx * (fx * 6.0f - 15.0f) + 10.0f);
  float uy = fy * fy * fy * (fy * (fy * 6.0f - 15.0f) + 10.0f);
  float v[4];
  for (int k = 0; k < 4; k++) {
    int dx = k & 1;
    int dy = k >> 1;
    uint32_t h = hash3(wrapi(xi + dx, period), wrapi(yi + dy, period), seed) & 255u;
    v[k] = GX[h] * (fx - dx) + GY[h] * (fy - dy);
  }
  float a = v[0] + (v[1] - v[0]) * ux;
  float b = v[2] + (v[3] - v[2]) * ux;
  return (a + (b - a) * uy) * 1.41f;
}

static float fbm(float u, float v, int base, int oct, int seed, float gain) {
  float sum = 0.0f;
  float amp = 1.0f;
  float norm = 0.0f;
  for (int o = 0; o < oct; o++) {
    int f = base << o;
    sum += amp * gradn(u * f, v * f, f, seed + o * 31);
    norm += amp;
    amp *= gain;
  }
  return sum / norm;
}

static float ridgedn(float u, float v, int base, int oct, int seed) {
  float sum = 0.0f;
  float amp = 1.0f;
  float norm = 0.0f;
  for (int o = 0; o < oct; o++) {
    int f = base << o;
    float n = 1.0f - fabsf(gradn(u * f, v * f, f, seed + o * 17));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5f;
  }
  return sum / norm;
}

static void worley(float u, float v, int cells, int seed, float *f1, float *f2, uint32_t *id, float *ox, float *oy) {
  float x = u * cells;
  float y = v * cells;
  int xi = (int)floorf(x);
  int yi = (int)floorf(y);
  float d1 = 1e9f;
  float d2 = 1e9f;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      int cx = xi + i;
      int cy = yi + j;
      uint32_t h = hash3(wrapi(cx, cells), wrapi(cy, cells), seed);
      float px = cx + (h & 1023) / 1023.0f - x;
      float py = cy + ((h >> 10) & 1023) / 1023.0f - y;
      float d = px * px + py * py;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        *id = h;
        *ox = px;
        *oy = py;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  *f1 = sqrtf(d1);
  *f2 = sqrtf(d2);
}

static inline float clamp01(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

static inline float smooth(float a, float b, float x) {
  float t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }

typedef struct {
  float r, g, b, h;
} Px;

static inline Px tint(Px a, float r, float g, float b, float t) {
  a.r = mixf(a.r, r, t);
  a.g = mixf(a.g, g, t);
  a.b = mixf(a.b, b, t);
  return a;
}

static void blur(const float *src, float *dst, int radius) {
  float *tmp = malloc(sizeof(float) * S * S);
  float w = 1.0f / (2 * radius + 1);
  for (int j = 0; j < S; j++) {
    float sum = 0.0f;
    for (int i = -radius; i <= radius; i++) sum += src[j * S + wrapi(i, S)];
    for (int i = 0; i < S; i++) {
      tmp[j * S + i] = sum * w;
      sum += src[j * S + wrapi(i + radius + 1, S)] - src[j * S + wrapi(i - radius, S)];
    }
  }
  for (int i = 0; i < S; i++) {
    float sum = 0.0f;
    for (int j = -radius; j <= radius; j++) sum += tmp[wrapi(j, S) * S + i];
    for (int j = 0; j < S; j++) {
      dst[j * S + i] = sum * w;
      sum += tmp[wrapi(j + radius + 1, S) * S + i] - tmp[wrapi(j - radius, S) * S + i];
    }
  }
  free(tmp);
}

typedef struct {
  float r, g, b;
} Rgb;

static void stone(Px *img, float cx, float cy, float radius, float lift, int facets, float round, Rgb c, float squash) {
  float nx[12];
  float ny[12];
  float nc[12];
  float turn = frand() * 6.2831853f;
  for (int k = 0; k < facets; k++) {
    float a = turn + (k + range(-0.3f, 0.3f)) * 6.2831853f / facets;
    nx[k] = cosf(a);
    ny[k] = sinf(a);
    nc[k] = range(0.72f, 1.0f);
  }
  float tx = range(-0.35f, 0.35f);
  float ty = range(-0.35f, 0.35f);
  float ca = cosf(turn * 1.7f);
  float sa = sinf(turn * 1.7f);
  int r = (int)(radius * 1.15f) + 1;
  int ix = (int)floorf(cx);
  int iy = (int)floorf(cy);
  float base = img[wrapi(iy, S) * S + wrapi(ix, S)].h;
  for (int y = -r; y <= r; y++) {
    for (int x = -r; x <= r; x++) {
      float px = (ix + x + 0.5f - cx) / radius;
      float py = (iy + y + 0.5f - cy) / radius;
      float qx = px * ca + py * sa;
      float qy = (-px * sa + py * ca) * squash;
      float edge = 1e9f;
      for (int k = 0; k < facets; k++) {
        float d = nc[k] - (qx * nx[k] + qy * ny[k]);
        if (d < edge) edge = d;
      }
      float dome = 1.0f - (qx * qx + qy * qy);
      edge = mixf(edge * 1.6f, dome, round);
      if (edge <= 0.0f) continue;
      float top = fminf(edge * 1.7f, 0.72f + 0.28f * edge) + (tx * qx + ty * qy) * (1.0f - round);
      Px *p = &img[wrapi(iy + y, S) * S + wrapi(ix + x, S)];
      float h = base * 0.55f + lift * fmaxf(top, 0.02f);
      if (h <= p->h) continue;
      float n = 0.88f + 0.24f * hash1(ix + x, iy + y, 5) * 0.6f + 0.1f * top;
      p->h = h;
      p->r = c.r * n;
      p->g = c.g * n;
      p->b = c.b * n;
    }
  }
}

static void tuft(Px *img, float cx, float cy, float radius, float lift, int blades, Rgb a, Rgb b) {
  float turn = frand() * 6.28f;
  int r = (int)(radius * 1.2f) + 1;
  int ix = (int)floorf(cx);
  int iy = (int)floorf(cy);
  int salt = (int)(frand() * 1e6f);
  for (int y = -r; y <= r; y++) {
    for (int x = -r; x <= r; x++) {
      float px = (ix + x + 0.5f - cx) / radius;
      float py = (iy + y + 0.5f - cy) / radius;
      float d = sqrtf(px * px + py * py);
      if (d > 1.15f) continue;
      float ang = (atan2f(py, px) + turn) / 6.2831853f * blades;
      int id = (int)floorf(ang);
      float reach = 0.62f + 0.5f * hash1(id, salt, 3);
      if (d > reach) continue;
      float across = fabsf(ang - id - 0.5f) * 2.0f;
      if (across > 1.05f - d * 0.55f) continue;
      float t = d / reach;
      float top = (1.0f - t * t) * (0.8f + 0.2f * hash1(id, salt, 4));
      Px *p = &img[wrapi(iy + y, S) * S + wrapi(ix + x, S)];
      float h = 0.12f + lift * top;
      if (h <= p->h) continue;
      float k = hash1(id, salt, 6);
      float shade = 0.62f + 0.5f * t + 0.18f * k;
      p->h = h;
      p->r = mixf(a.r, b.r, k) * shade;
      p->g = mixf(a.g, b.g, k) * shade;
      p->b = mixf(a.b, b.b, k) * shade;
    }
  }
}

static void bush(Px *img, float cx, float cy, float radius, float lift, Rgb c) {
  int r = (int)(radius * 1.3f) + 1;
  int ix = (int)floorf(cx);
  int iy = (int)floorf(cy);
  int salt = (int)(frand() * 1e6f);
  for (int y = -r; y <= r; y++) {
    for (int x = -r; x <= r; x++) {
      float px = (ix + x + 0.5f - cx) / radius;
      float py = (iy + y + 0.5f - cy) / radius;
      float u = wrapi(ix + x, S) / (float)S;
      float v = wrapi(iy + y, S) / (float)S;
      float leaf = fbm(u, v, 128, 2, 900 + (salt & 7), 0.6f);
      float lump = fbm(u, v, 48, 2, 910, 0.5f);
      float d = sqrtf(px * px + py * py) * (1.0f + 0.4f * lump + 0.3f * leaf);
      if (d > 1.0f) continue;
      Px *p = &img[wrapi(iy + y, S) * S + wrapi(ix + x, S)];
      float top = sqrtf(1.0f - d * d);
      float h = 0.15f + lift * top * (0.82f + 0.3f * leaf);
      if (h <= p->h) continue;
      float shade = 0.55f + 0.55f * top + 0.5f * leaf;
      p->h = h;
      p->r = c.r * shade;
      p->g = c.g * shade;
      p->b = c.b * shade;
    }
  }
}

static void make_grass(Px *img) {
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      float damp = fbm(u, v, 3, 5, 11, 0.55f);
      float fine = fbm(u, v, 128, 2, 14, 0.6f);
      float soil = smooth(0.18f, 0.5f, fbm(u, v, 7, 5, 16, 0.55f));
      Px p = {0.062f, 0.078f, 0.026f, 0.1f};
      p = tint(p, 0.115f, 0.108f, 0.046f, smooth(-0.1f, 0.4f, -damp));
      p = tint(p, 0.115f, 0.088f, 0.058f, soil * 0.8f);
      float k = 0.8f + 0.5f * fine;
      p.r *= k;
      p.g *= k;
      p.b *= k;
      p.h = 0.07f + 0.05f * fine + 0.04f * damp;
      img[j * S + i] = p;
    }
  }
  for (int k = 0; k < 34000; k++) {
    float x = frand() * S;
    float y = frand() * S;
    float u = x / S;
    float v = y / S;
    float damp = fbm(u, v, 3, 5, 11, 0.55f);
    float soil = smooth(0.18f, 0.5f, fbm(u, v, 7, 5, 16, 0.55f));
    if (frand() < soil * 0.85f) continue;
    float dry = clamp01(0.42f - 1.1f * damp + range(-0.3f, 0.3f));
    Rgb a = {mixf(0.05f, 0.145f, dry), mixf(0.088f, 0.132f, dry), mixf(0.022f, 0.05f, dry)};
    Rgb b = {mixf(0.085f, 0.21f, dry), mixf(0.135f, 0.185f, dry), mixf(0.034f, 0.082f, dry)};
    float r = range(4.0f, 9.5f) * (frand() < 0.08f ? 1.7f : 1.0f);
    tuft(img, x, y, r, range(0.16f, 0.42f) * (r / 8.0f), 7 + (int)(frand() * 8), a, b);
  }
  for (int k = 0; k < 90; k++) {
    float x = frand() * S;
    float y = frand() * S;
    if (fbm(x / S, y / S, 5, 3, 19, 0.5f) < 0.06f) continue;
    Rgb c = {range(0.035f, 0.07f), range(0.065f, 0.1f), range(0.02f, 0.035f)};
    bush(img, x, y, range(8, 20), range(0.35f, 0.65f), c);
  }
  for (int k = 0; k < 60; k++) {
    float g = range(0.1f, 0.15f);
    Rgb c = {g, g * 0.97f, g * 0.8f};
    stone(img, frand() * S, frand() * S, range(2.5f, 7), range(0.2f, 0.4f), 6, 0.35f, c, range(1, 1.5f));
  }
}

static void make_forest(Px *img) {
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      float big = fbm(u, v, 4, 5, 61, 0.55f);
      float fine = fbm(u, v, 128, 2, 62, 0.6f);
      float needles = fbm(u * 1.0f, v, 64, 3, 63, 0.65f);
      float moss = smooth(0.0f, 0.32f, fbm(u, v, 9, 4, 64, 0.55f));
      Px p = {0.062f, 0.046f, 0.03f, 0.2f};
      p = tint(p, 0.038f, 0.056f, 0.02f, moss * 0.85f);
      float k = 0.8f + 0.5f * fine + 0.35f * needles + 0.2f * big;
      p.r *= k;
      p.g *= k;
      p.b *= k;
      p.h = clamp01(0.2f + 0.14f * big + 0.05f * fine + 0.08f * moss);
      img[j * S + i] = p;
    }
  }
  for (int k = 0; k < 9000; k++) {
    float x = frand() * S;
    float y = frand() * S;
    if (fbm(x / S, y / S, 8, 3, 65, 0.5f) < -0.02f) continue;
    Rgb a = {0.028f, 0.05f, 0.016f};
    Rgb b = {0.055f, 0.092f, 0.028f};
    tuft(img, x, y, range(4, 11), range(0.2f, 0.42f), 6 + (int)(frand() * 6), a, b);
  }
  for (int k = 0; k < 420; k++) {
    Rgb c = {range(0.028f, 0.05f), range(0.05f, 0.08f), range(0.015f, 0.026f)};
    bush(img, frand() * S, frand() * S, range(8, 26), range(0.4f, 0.8f), c);
  }
  for (int k = 0; k < 46; k++) {
    float x = frand() * S;
    float y = frand() * S;
    float a = frand() * 6.28f;
    float len = range(50, 150);
    float w = range(2.4f, 4.6f);
    for (int q = 0; q < (int)len; q++) {
      Rgb c = {0.105f, 0.082f, 0.06f};
      stone(img, x + cosf(a) * q, y + sinf(a) * q, w * (1.0f - 0.4f * q / len), 0.5f, 5, 0.95f, c, 1);
    }
  }
  for (int k = 0; k < 240; k++) {
    float g = range(0.07f, 0.12f);
    Rgb c = {g, g * 0.99f, g * 0.82f};
    stone(img, frand() * S, frand() * S, range(4, 16), range(0.3f, 0.6f), 6, 0.3f, c, range(1, 1.4f));
  }
}

static void slab(Px *img, float cx, float cy, float w, float hh, float level, float slope, float bevel) {
  float turn = range(-0.16f, 0.16f);
  float ca = cosf(turn);
  float sa = sinf(turn);
  float skewL = range(-0.45f, 0.45f);
  float skewR = range(-0.45f, 0.45f);
  float cut[4];
  for (int k = 0; k < 4; k++) cut[k] = range(0.0f, 0.75f);
  float tx = range(-1, 1) * slope;
  float ty = range(-0.35f, 1) * slope;
  float fold = range(-0.6f, 0.6f);
  float bend = range(-1, 1) * slope * 1.4f;
  float tone = range(-0.05f, 0.05f);
  float warm = range(0, 1);
  int rx = (int)(w * 1.5f + hh * 0.6f) + 2;
  int ry = (int)(hh * 1.3f + w * 0.2f) + 2;
  int ix = (int)floorf(cx);
  int iy = (int)floorf(cy);
  for (int y = -ry; y <= ry; y++) {
    for (int x = -rx; x <= rx; x++) {
      float px = ix + x + 0.5f - cx;
      float py = iy + y + 0.5f - cy;
      int gx = wrapi(ix + x, S);
      int gy = wrapi(iy + y, S);
      float u = gx / (float)S;
      float v = gy / (float)S;
      float n1 = gradn(u * 40, v * 40, 40, 201);
      float n2 = gradn(u * 110, v * 110, 110, 202);
      px += 3.2f * n1 + 1.6f * n2;
      py += 2.6f * n1 - 1.6f * n2;
      float qx = px * ca + py * sa;
      float qy = -px * sa + py * ca;
      float ny = qy / hh;
      float left = w * (1.0f + skewL * ny) + qx;
      float right = w * (1.0f + skewR * ny) - qx;
      float e = fminf(fminf(left, right), hh - fabsf(qy));
      float ax = fminf(left, right);
      float ay = hh - fabsf(qy);
      int corner = (qx > 0) + 2 * (qy > 0);
      e = fminf(e, (ax + ay - cut[corner] * hh) * 0.7071f);
      if (e <= 0.0f) continue;
      Px *p = &img[gy * S + gx];
      float nx = qx / w;
      float t = nx * tx + ny * ty + (nx > fold ? (nx - fold) * bend : 0.0f);
      float h = level + t + 0.022f * n2 - 0.16f * (1.0f - fminf(e / bevel, 1.0f)) * (1.0f - fminf(e / bevel, 1.0f));
      if (h <= p->h) continue;
      p->h = h;
      p->r = tone;
      p->g = warm;
      p->b = 0.0f;
    }
  }
}

static void make_rock(Px *img) {
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      Px p = {-0.05f, 0.5f, 0.0f, 0.12f + 0.12f * fbm(u, v, 6, 5, 203, 0.6f)};
      img[j * S + i] = p;
    }
  }
  float beds[24];
  float at = 0.0f;
  int count = 0;
  while (count < 23 && at < 0.985f) {
    beds[count++] = at;
    at += range(0.035f, 0.1f);
  }
  beds[count] = 1.0f;
  for (int k = 0; k < count; k++) {
    float mid = (beds[k] + beds[k + 1]) * 0.5f * S;
    float half = (beds[k + 1] - beds[k]) * 0.5f * S;
    float jut = range(0.08f, 0.82f);
    float x = range(0, 200);
    float end = x + S;
    while (x < end) {
      float w = half * range(0.9f, 2.6f);
      float dy = 26.0f * fbm(wrapi((int)(x + w), S) / (float)S, 0.3f, 3, 3, 205, 0.5f);
      slab(img, x + w, mid + dy, w * 1.06f, half * 1.1f, jut + range(-0.11f, 0.11f), 0.1f, range(3, 8));
      x += w * 2;
    }
  }
  static const int counts[3] = {620, 3400, 9000};
  static const float wide[3] = {34, 15, 6.5f};
  static const float lift[3] = {0.17f, 0.09f, 0.045f};
  for (int pass = 0; pass < 3; pass++) {
    for (int k = 0; k < counts[pass]; k++) {
      float x = frand() * S;
      float y = frand() * S;
      if (fbm(x / S, y / S, 5, 4, 206 + pass, 0.55f) < range(-0.3f, 0.2f)) continue;
      float base = img[(int)y % S * S + (int)x % S].h;
      float w = wide[pass] * range(0.5f, 1.8f);
      slab(img, x, y, w, w * range(0.35f, 0.95f), base + lift[pass] * range(0.1f, 1.0f), lift[pass] * 1.1f, 1.0f + w * 0.08f);
    }
  }
  float lo = 1e9f;
  float hi = -1e9f;
  for (int k = 0; k < S * S; k++) {
    lo = fminf(lo, img[k].h);
    hi = fmaxf(hi, img[k].h);
  }
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      Px *q = &img[j * S + i];
      float fine = fbm(u, v, 128, 3, 26, 0.6f);
      float mid = fbm(u, v, 24, 4, 34, 0.55f);
      float streak = fbm(u, v * 0.125f + 0.004f * mid, 48, 3, 27, 0.55f);
      float h = clamp01((q->h - lo) / (hi - lo) + 0.02f * fine);
      float base = 0.3f + q->r * 1.1f + 0.05f * fine + 0.045f * mid;
      Px p = {base * mixf(1.0f, 1.1f, q->g), base, base * mixf(0.98f, 0.86f, q->g), h};
      float rust = smooth(0.08f, 0.5f, fbm(u, v, 5, 4, 31, 0.55f) + 0.4f * streak);
      p = tint(p, base * 1.26f, base * 0.97f, base * 0.68f, rust * 0.6f);
      float dark = smooth(0.1f, 0.46f, streak + 0.35f * fbm(u, v, 6, 3, 32, 0.5f));
      p = tint(p, base * 0.52f, base * 0.51f, base * 0.5f, dark * 0.6f);
      float lichen = smooth(0.16f, 0.4f, fbm(u, v, 26, 4, 33, 0.6f)) * smooth(0.4f, 0.65f, h);
      p = tint(p, 0.22f, 0.225f, 0.15f, lichen * 0.3f);
      *q = p;
    }
  }
}

static void make_scree(Px *img) {
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      float big = fbm(u, v, 4, 5, 71, 0.55f);
      float fine = fbm(u, v, 160, 2, 72, 0.6f);
      float k = 0.17f + 0.04f * big + 0.05f * fine;
      Px p = {k * 1.06f, k, k * 0.88f, clamp01(0.1f + 0.06f * big + 0.03f * fine)};
      img[j * S + i] = p;
    }
  }
  for (int pass = 0; pass < 4; pass++) {
    static const int counts[4] = {52000, 9000, 1100, 90};
    static const float lo[4] = {1.6f, 4.0f, 10.0f, 26.0f};
    static const float hi[4] = {4.2f, 9.5f, 24.0f, 58.0f};
    static const float lift[4] = {0.13f, 0.24f, 0.42f, 0.78f};
    for (int k = 0; k < counts[pass]; k++) {
      float x = frand() * S;
      float y = frand() * S;
      float patch = fbm(x / S, y / S, 4, 4, 73 + pass, 0.5f);
      if (pass > 0 && patch < range(-0.4f, 0.25f)) continue;
      float g = range(0.17f, 0.33f);
      float warm = range(0, 1);
      Rgb c = {g * mixf(1.0f, 1.12f, warm), g * mixf(0.99f, 1.0f, warm), g * mixf(0.94f, 0.82f, warm)};
      float r = lo[pass] + (hi[pass] - lo[pass]) * powf(frand(), 2.2f);
      stone(img, x, y, r, lift[pass] * (0.6f + 0.4f * r / hi[pass]), 5 + (int)(frand() * 4), range(0.0f, 0.25f), c, range(1.0f, 1.7f));
    }
  }
}

static void make_gravel(Px *img) {
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      float big = fbm(u, v, 3, 5, 81, 0.55f);
      float fine = fbm(u, v, 200, 2, 82, 0.6f);
      float rip = sinf((u * 3.0f + v * 26.0f + 1.1f * fbm(u, v, 4, 3, 83, 0.5f)) * 6.2831853f);
      float k = 0.3f + 0.05f * big + 0.03f * fine;
      Px p = {k * 1.08f, k * 0.98f, k * 0.8f, clamp01(0.3f + 0.12f * big + 0.03f * rip + 0.02f * fine)};
      img[j * S + i] = p;
    }
  }
  for (int pass = 0; pass < 3; pass++) {
    static const int counts[3] = {90000, 12000, 420};
    static const float lo[3] = {1.4f, 3.4f, 9.0f};
    static const float hi[3] = {3.4f, 8.0f, 24.0f};
    static const float lift[3] = {0.2f, 0.32f, 0.55f};
    for (int k = 0; k < counts[pass]; k++) {
      float x = frand() * S;
      float y = frand() * S;
      float patch = fbm(x / S, y / S, 3, 5, 84, 0.55f);
      if (patch < range(-0.28f, 0.12f)) continue;
      float g = range(0.2f, 0.42f);
      float warm = range(0, 1);
      Rgb c = {g * mixf(0.98f, 1.1f, warm), g, g * mixf(1.0f, 0.82f, warm)};
      float r = lo[pass] + (hi[pass] - lo[pass]) * powf(frand(), 1.8f);
      stone(img, x, y, r, lift[pass] * (0.6f + 0.4f * r / hi[pass]), 7, range(0.6f, 1.0f), c, range(1.0f, 1.6f));
    }
  }
}

static void make_snow(Px *img) {
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      float warp = fbm(u, v, 4, 4, 91, 0.5f);
      float sast = ridgedn(u * 1.0f + 0.04f * warp, v + 0.12f * warp, 6, 5, 92);
      float dune = fbm(u, v, 3, 5, 93, 0.5f);
      float lines = fbm(u + 0.02f * warp, v * 1.0f, 8, 2, 94, 0.5f);
      float rip = sinf((u * 34.0f + v * 11.0f + 2.2f * warp + 1.2f * lines) * 6.2831853f) * 0.5f + 0.5f;
      float fine = fbm(u, v, 128, 3, 95, 0.6f);
      float h = clamp01(0.32f + 0.3f * dune + 0.3f * sast * sast + 0.05f * rip * smooth(-0.1f, 0.3f, dune) + 0.03f * fine);
      float k = 0.84f + 0.05f * h + 0.02f * fine;
      Px p = {k * 0.965f, k * 0.985f, k, h};
      img[j * S + i] = p;
    }
  }
}

static void make_water(Px *img) {
  typedef struct {
    int kx, ky;
    float amp, ph;
  } Wave;
  Wave waves[150];
  int count = 0;
  while (count < 150) {
    float k = expf(range(logf(2.2f), logf(74.0f)));
    float a = range(-1.0f, 1.0f);
    float ang = a * fabsf(a) * 1.9f;
    int kx = (int)roundf(cosf(ang) * k);
    int ky = (int)roundf(sinf(ang) * k);
    if (kx == 0 && ky == 0) continue;
    float m = sqrtf((float)(kx * kx + ky * ky));
    waves[count].kx = kx;
    waves[count].ky = ky;
    waves[count].amp = powf(m, -1.28f) * range(0.5f, 1.2f);
    waves[count].ph = frand() * 6.2831853f;
    count++;
  }
  float lo = 1e9f;
  float hi = -1e9f;
  float *f = malloc(sizeof(float) * S * S);
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S * 6.2831853f;
      float v = (j + 0.5f) / S * 6.2831853f;
      float h = 0.0f;
      for (int w = 0; w < count; w++) {
        float s = sinf(waves[w].kx * u + waves[w].ky * v + waves[w].ph);
        h += waves[w].amp * (s + 0.22f * (1.0f - 2.0f * s * s) * -1.0f);
      }
      f[j * S + i] = h;
      lo = fminf(lo, h);
      hi = fmaxf(hi, h);
    }
  }
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      float u = (i + 0.5f) / S;
      float v = (j + 0.5f) / S;
      float warp = fbm(u, v, 6, 4, 96, 0.55f);
      float warp2 = fbm(u + 0.4f, v, 6, 4, 97, 0.55f);
      float f1, f2, ox, oy;
      uint32_t id;
      worley(u + 0.06f * warp, v + 0.06f * warp2, 12, 98, &f1, &f2, &id, &ox, &oy);
      float web = smooth(0.22f, 0.0f, f2 - f1);
      worley(u + 0.04f * warp2, v + 0.04f * warp, 36, 99, &f1, &f2, &id, &ox, &oy);
      float lace = smooth(0.3f, 0.0f, f2 - f1);
      float bubbles = fbm(u, v, 96, 3, 100, 0.65f) * 0.5f + 0.5f;
      float foam = clamp01(web * 0.62f + lace * 0.5f + 0.5f * (bubbles - 0.45f) + 0.25f * warp);
      float churn = clamp01(fbm(u, v, 10, 6, 105, 0.62f) * 0.9f + 0.5f);
      Px p = {foam, churn, bubbles, (f[j * S + i] - lo) / (hi - lo)};
      img[j * S + i] = p;
    }
  }
  free(f);
}

static void make_canopy(Px *img) {
  for (int k = 0; k < S * S; k++) {
    Px p = {0.03f, 0.5f, 0.5f, 0.02f};
    img[k] = p;
  }
  for (int n = 0; n < 2600; n++) {
    float cx = frand() * S;
    float cy = frand() * S;
    float u = cx / S;
    float v = cy / S;
    float grove = fbm(u, v, 3, 4, 301, 0.55f);
    if (fbm(u, v, 9, 3, 303, 0.5f) > 0.34f) continue;
    int needle = frand() < 0.55f + 1.3f * grove;
    float rad = needle ? range(9.0f, 17.0f) : range(14.0f, 27.0f);
    float tall = needle ? range(0.6f, 1.0f) : range(0.5f, 0.86f);
    float tone = range(0.42f, 0.95f);
    float pick = frand();
    float turn = frand() * 6.28f;
    int salt = (int)(frand() * 1e6f);
    int arms = 7 + (int)(frand() * 4);
    int r = (int)(rad * 1.3f) + 1;
    int ix = (int)floorf(cx);
    int iy = (int)floorf(cy);
    for (int y = -r; y <= r; y++) {
      for (int x = -r; x <= r; x++) {
        int gx = wrapi(ix + x, S);
        int gy = wrapi(iy + y, S);
        float px = (ix + x + 0.5f - cx) / rad;
        float py = (iy + y + 0.5f - cy) / rad;
        float d = sqrtf(px * px + py * py);
        float leaf = gradn(gx / (float)S * 150.0f, gy / (float)S * 150.0f, 150, 305 + (salt & 3));
        float lump = gradn(gx / (float)S * 62.0f, gy / (float)S * 62.0f, 62, 309);
        float h;
        if (needle) {
          float a = atan2f(py, px) + turn;
          float star = 0.78f + 0.22f * cosf(a * arms);
          float e = d / star;
          if (e > 1.0f) continue;
          h = tall * (1.0f - 0.86f * powf(e, 0.85f)) + 0.05f * leaf;
        } else {
          float e = d * (1.0f + 0.22f * lump + 0.1f * leaf);
          if (e > 1.0f) continue;
          h = tall * (0.4f + 0.6f * sqrtf(1.0f - e * e)) + 0.09f * lump + 0.06f * leaf;
        }
        Px *p = &img[gy * S + gx];
        if (h <= p->h) continue;
        p->h = clamp01(h);
        p->r = clamp01(tone * (0.5f + 0.6f * h / tall) * (0.92f + 0.35f * leaf));
        p->g = pick;
        p->b = needle ? 1.0f : 0.0f;
      }
    }
  }
}

static inline unsigned char srgb8(float x) {
  x = clamp01(x);
  float s = x <= 0.0031308f ? x * 12.92f : 1.055f * powf(x, 1.0f / 2.4f) - 0.055f;
  return (unsigned char)(s * 255.0f + 0.5f);
}

static void write_material(const char *dir, const char *name, void (*fn)(Px *), float strength, float cavity) {
  rng = 0x1234567u;
  Px *img = malloc(sizeof(Px) * S * S);
  fn(img);
  float *h = malloc(sizeof(float) * S * S);
  float *b1 = malloc(sizeof(float) * S * S);
  float *b2 = malloc(sizeof(float) * S * S);
  float *b3 = malloc(sizeof(float) * S * S);
  for (int k = 0; k < S * S; k++) h[k] = clamp01(img[k].h);
  blur(h, b1, 3);
  blur(h, b2, 9);
  blur(h, b3, 28);
  unsigned char *albedo = malloc(S * S * 4);
  unsigned char *normal = malloc(S * S * 4);
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      int k = j * S + i;
      Px p = img[k];
      float hl = h[j * S + wrapi(i - 1, S)];
      float hr = h[j * S + wrapi(i + 1, S)];
      float hd = h[wrapi(j - 1, S) * S + i];
      float hu = h[wrapi(j + 1, S) * S + i];
      float nx = (hl - hr) * strength;
      float ny = (hd - hu) * strength;
      float len = sqrtf(nx * nx + ny * ny + 1.0f);
      float occ = fmaxf(b1[k] - h[k], 0) * 1.6f + fmaxf(b2[k] - h[k], 0) * 1.5f + fmaxf(b3[k] - h[k], 0) * 1.1f;
      float ao = 1.0f - clamp01(occ * cavity) * 0.85f;
      float c = cavity > 0 && fn != make_canopy ? mixf(1.0f, ao, 0.55f) : 1.0f;
      unsigned char *a = &albedo[k * 4];
      a[0] = srgb8(p.r * c);
      a[1] = srgb8(p.g * c);
      a[2] = srgb8(p.b * c);
      a[3] = (unsigned char)(h[k] * 255.0f + 0.5f);
      unsigned char *n = &normal[k * 4];
      n[0] = (unsigned char)((nx / len * 0.5f + 0.5f) * 255.0f + 0.5f);
      n[1] = (unsigned char)((ny / len * 0.5f + 0.5f) * 255.0f + 0.5f);
      n[2] = (unsigned char)(ao * 255.0f + 0.5f);
      n[3] = 255;
    }
  }
  char path[1024];
  snprintf(path, sizeof path, "%s/%s_albedo.raw", dir, name);
  FILE *fp = fopen(path, "wb");
  fwrite(albedo, 1, S * S * 4, fp);
  fclose(fp);
  snprintf(path, sizeof path, "%s/%s_normal.raw", dir, name);
  fp = fopen(path, "wb");
  fwrite(normal, 1, S * S * 4, fp);
  fclose(fp);
  free(img);
  free(h);
  free(b1);
  free(b2);
  free(b3);
  free(albedo);
  free(normal);
}

int main(int argc, char **argv) {
  const char *dir = argc > 1 ? argv[1] : ".";
  for (int i = 0; i < 256; i++) {
    float a = (i + 0.5f) * (6.2831853f / 256.0f);
    GX[i] = cosf(a);
    GY[i] = sinf(a);
  }
  write_material(dir, "grass", make_grass, 5.0f, 2.2f);
  write_material(dir, "forest", make_forest, 6.0f, 2.2f);
  write_material(dir, "rock", make_rock, 17.0f, 4.2f);
  write_material(dir, "scree", make_scree, 7.0f, 2.4f);
  write_material(dir, "gravel", make_gravel, 5.0f, 2.0f);
  write_material(dir, "snow", make_snow, 7.0f, 0.4f);
  write_material(dir, "water", make_water, 46.0f, 0.0f);
  write_material(dir, "canopy", make_canopy, 13.0f, 1.6f);
  return 0;
}
