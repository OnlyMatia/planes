#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define N 2048
#define WORLD 40960.0f
#define MAXH 3600.0f
#define CELL (WORLD / N)
#ifndef COARSE_DROPS
#define COARSE_DROPS 0
#endif
#ifndef FINE_PARAMS
#define FINE_PARAMS {1500000, 80, 2, 0.1f, 8.0f, 0.002f, 0.5f, 0.08f, 0.02f, 10.0f}
#endif

static const float SUN[3] = {-0.5f, 0.62f, -0.6f};

static uint32_t rng_state = 0x9E3779B9u;

static inline uint32_t xrand(void) {
  rng_state ^= rng_state << 13;
  rng_state ^= rng_state >> 17;
  rng_state ^= rng_state << 5;
  return rng_state;
}

static inline float frand(void) { return (xrand() & 0xFFFFFF) / 16777216.0f; }

static inline uint32_t hash3(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static float GX[256];
static float GY[256];

static void init_gradients(void) {
  for (int i = 0; i < 256; i++) {
    float a = (i + 0.5f) * (6.2831853f / 256.0f);
    GX[i] = cosf(a);
    GY[i] = sinf(a);
  }
}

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

static float ridged(float u, float v, int base, int oct, int seed) {
  float sum = 0.0f;
  float amp = 1.0f;
  float weight = 1.0f;
  float norm = 0.0f;
  for (int o = 0; o < oct; o++) {
    int f = base << o;
    float n = 1.0f - fabsf(gradn(u * f, v * f, f, seed + o * 17));
    n *= n;
    n *= weight;
    weight = fminf(fmaxf(n * 1.8f, 0.0f), 1.0f);
    sum += n * amp;
    norm += amp;
    amp *= 0.5f;
  }
  return sum / norm;
}

static inline float smoothstepf(float a, float b, float x) {
  float t = fminf(fmaxf((x - a) / (b - a), 0.0f), 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

static inline float smax(float a, float b, float k) {
  float h = fmaxf(k - fabsf(a - b), 0.0f) / k;
  return fmaxf(a, b) + h * h * k * 0.25f;
}

static inline float sample_bilinear(const float *h, int n, float x, float y) {
  int x0 = (int)floorf(x);
  int y0 = (int)floorf(y);
  float tx = x - x0;
  float ty = y - y0;
  int x1 = wrapi(x0 + 1, n);
  int y1 = wrapi(y0 + 1, n);
  x0 = wrapi(x0, n);
  y0 = wrapi(y0, n);
  float a = h[y0 * n + x0] + (h[y0 * n + x1] - h[y0 * n + x0]) * tx;
  float b = h[y1 * n + x0] + (h[y1 * n + x1] - h[y1 * n + x0]) * tx;
  return a + (b - a) * ty;
}

typedef struct {
  float x, y, r, height, sharp;
  int crater;
} Cone;

static void generate_base(float *h) {
  Cone cones[34];
  int count = 34;
  for (int i = 0; i < count; i++) {
    cones[i].x = frand();
    cones[i].y = frand();
    cones[i].r = 0.04f + frand() * 0.06f;
    cones[i].height = 0.5f + frand() * 0.45f;
    cones[i].sharp = 1.05f + frand() * 0.5f;
    cones[i].crater = frand() < 0.22f;
  }
  for (int j = 0; j < N; j++) {
    float v = (j + 0.5f) / N;
    for (int i = 0; i < N; i++) {
      float u = (i + 0.5f) / N;
      float wu = u + 0.06f * fbm(u, v, 2, 4, 101, 0.5f);
      float wv = v + 0.06f * fbm(u + 0.37f, v + 0.11f, 2, 4, 202, 0.5f);
      float low = fbm(wu, wv, 2, 5, 1, 0.5f) * 0.5f + 0.5f;
      float mask = smoothstepf(0.25f, 0.58f, fbm(u, v, 2, 3, 9, 0.5f) * 0.5f + 0.5f + 0.12f * low);
      float rid = ridged(wu, wv, 6, 9, 7);
      float rid2 = ridged(wu * 1.0f + 0.5f, wv, 12, 7, 13);
      float hills = fbm(wu, wv, 8, 6, 55, 0.5f) * 0.5f + 0.5f;
      float uplift = 0.45f + 0.55f * low;
      float hgt = 0.1f * low + 0.06f * hills + mask * uplift * (0.8f * rid + 0.25f * rid2 * rid);
      float jitter = fbm(u, v, 16, 3, 77, 0.55f);
      for (int c = 0; c < count; c++) {
        float dx = u - cones[c].x;
        float dy = v - cones[c].y;
        dx -= roundf(dx);
        dy -= roundf(dy);
        float d = sqrtf(dx * dx + dy * dy);
        if (d > cones[c].r * 1.25f) continue;
        float ang = atan2f(dy, dx);
        float wob = 0.1f * sinf(ang * 2.0f + c) + 0.05f * sinf(ang * 5.0f + c * 2.3f) + 0.3f * jitter;
        float dd = d / cones[c].r * (1.0f + wob);
        float cone = cones[c].height * powf(fmaxf(1.0f - dd, 0.0f), cones[c].sharp);
        if (cones[c].crater) {
          float cr = d / (cones[c].r * 0.16f);
          cone -= cones[c].height * 0.22f * powf(fmaxf(1.0f - cr, 0.0f), 1.4f);
        }
        hgt = smax(hgt, cone + 0.08f * rid, 0.06f);
      }
      h[j * N + i] = hgt;
    }
  }
  float lo = 1e9f;
  float hi = -1e9f;
  for (int k = 0; k < N * N; k++) {
    lo = fminf(lo, h[k]);
    hi = fmaxf(hi, h[k]);
  }
  for (int k = 0; k < N * N; k++) {
    float t = (h[k] - lo) / (hi - lo);
    h[k] = powf(t, 1.1f) * (MAXH * 0.96f) + 60.0f;
  }
}

typedef struct {
  int count;
  int *dx;
  int *dy;
  float *w;
} Brush;

static Brush make_brush(int radius) {
  Brush b;
  int cap = (2 * radius + 1) * (2 * radius + 1);
  b.dx = malloc(sizeof(int) * cap);
  b.dy = malloc(sizeof(int) * cap);
  b.w = malloc(sizeof(float) * cap);
  b.count = 0;
  float sum = 0.0f;
  for (int y = -radius; y <= radius; y++) {
    for (int x = -radius; x <= radius; x++) {
      float d = sqrtf((float)(x * x + y * y));
      if (d > radius) continue;
      float w = 1.0f - d / radius;
      b.dx[b.count] = x;
      b.dy[b.count] = y;
      b.w[b.count] = w;
      sum += w;
      b.count++;
    }
  }
  for (int i = 0; i < b.count; i++) b.w[i] /= sum;
  return b;
}

typedef struct {
  int droplets;
  int lifetime;
  int radius;
  float inertia;
  float capacity;
  float minCapacity;
  float erode;
  float deposit;
  float evaporate;
  float gravity;
} ErosionParams;

static void erode(float *h, int n, float unit, ErosionParams p, float *flow) {
  for (int k = 0; k < n * n; k++) h[k] /= unit;
  Brush brush = make_brush(p.radius);
  for (int d = 0; d < p.droplets; d++) {
    float px = frand() * n;
    float py = frand() * n;
    float dirx = 0.0f;
    float diry = 0.0f;
    float speed = 1.0f;
    float water = 1.0f;
    float sediment = 0.0f;
    for (int life = 0; life < p.lifetime; life++) {
      int nx = (int)floorf(px);
      int ny = (int)floorf(py);
      float ox = px - nx;
      float oy = py - ny;
      int x0 = wrapi(nx, n);
      int y0 = wrapi(ny, n);
      int x1 = wrapi(nx + 1, n);
      int y1 = wrapi(ny + 1, n);
      float hNW = h[y0 * n + x0];
      float hNE = h[y0 * n + x1];
      float hSW = h[y1 * n + x0];
      float hSE = h[y1 * n + x1];
      float gx = (hNE - hNW) * (1 - oy) + (hSE - hSW) * oy;
      float gy = (hSW - hNW) * (1 - ox) + (hSE - hNE) * ox;
      float height = hNW * (1 - ox) * (1 - oy) + hNE * ox * (1 - oy) + hSW * (1 - ox) * oy + hSE * ox * oy;
      dirx = dirx * p.inertia - gx * (1 - p.inertia);
      diry = diry * p.inertia - gy * (1 - p.inertia);
      float len = sqrtf(dirx * dirx + diry * diry);
      if (len < 1e-9f) {
        float a = frand() * 6.2831853f;
        dirx = cosf(a);
        diry = sinf(a);
      } else {
        dirx /= len;
        diry /= len;
      }
      if (flow) flow[y0 * n + x0] += water * fminf(speed, 4.0f);
      px += dirx;
      py += diry;
      if (px < 0) px += n;
      if (py < 0) py += n;
      if (px >= n) px -= n;
      if (py >= n) py -= n;
      float newHeight = sample_bilinear(h, n, px, py);
      float dh = newHeight - height;
      float cap = fmaxf(-dh * speed * water * p.capacity, p.minCapacity);
      if (sediment > cap || dh > 0) {
        float amount = dh > 0 ? fminf(dh, sediment) : (sediment - cap) * p.deposit;
        sediment -= amount;
        h[y0 * n + x0] += amount * (1 - ox) * (1 - oy);
        h[y0 * n + x1] += amount * ox * (1 - oy);
        h[y1 * n + x0] += amount * (1 - ox) * oy;
        h[y1 * n + x1] += amount * ox * oy;
      } else {
        float amount = fminf((cap - sediment) * p.erode, -dh);
        for (int b = 0; b < brush.count; b++) {
          int bi = wrapi(nx + brush.dx[b], n);
          int bj = wrapi(ny + brush.dy[b], n);
          float *cell = &h[bj * n + bi];
          float take = amount * brush.w[b];
          float removed = *cell < take ? *cell : take;
          *cell -= removed;
          sediment += removed;
        }
      }
      speed = sqrtf(fmaxf(speed * speed - dh * p.gravity, 0.0f));
      water *= 1.0f - p.evaporate;
    }
  }
  for (int k = 0; k < n * n; k++) h[k] *= unit;
  free(brush.dx);
  free(brush.dy);
  free(brush.w);
}

static void thermal(float *h, int n, float talus, int iterations, float rate) {
  float *delta = calloc(n * n, sizeof(float));
  static const int ox[8] = {1, -1, 0, 0, 1, 1, -1, -1};
  static const int oy[8] = {0, 0, 1, -1, 1, -1, 1, -1};
  static const float dist[8] = {1, 1, 1, 1, 1.41421f, 1.41421f, 1.41421f, 1.41421f};
  for (int it = 0; it < iterations; it++) {
    memset(delta, 0, sizeof(float) * n * n);
    for (int j = 0; j < n; j++) {
      for (int i = 0; i < n; i++) {
        float c = h[j * n + i];
        float best = 0.0f;
        int bk = -1;
        for (int k = 0; k < 8; k++) {
          float d = (c - h[wrapi(j + oy[k], n) * n + wrapi(i + ox[k], n)]) / dist[k];
          if (d > best) {
            best = d;
            bk = k;
          }
        }
        if (bk >= 0 && best > talus) {
          float move = (best - talus) * rate * dist[bk];
          delta[j * n + i] -= move;
          delta[wrapi(j + oy[bk], n) * n + wrapi(i + ox[bk], n)] += move;
        }
      }
    }
    for (int k = 0; k < n * n; k++) h[k] += delta[k];
  }
  free(delta);
}

static inline float cubic(float a, float b, float c, float d, float t) {
  return b + 0.5f * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

static float sample_cubic(const float *h, int n, float x, float y) {
  int xi = (int)floorf(x);
  int yi = (int)floorf(y);
  float tx = x - xi;
  float ty = y - yi;
  float col[4];
  for (int m = -1; m <= 2; m++) {
    int row = wrapi(yi + m, n) * n;
    col[m + 1] = cubic(h[row + wrapi(xi - 1, n)], h[row + wrapi(xi, n)], h[row + wrapi(xi + 1, n)], h[row + wrapi(xi + 2, n)], tx);
  }
  return cubic(col[0], col[1], col[2], col[3], ty);
}

static void downsample(const float *src, int n, float *dst, int m) {
  int f = n / m;
  for (int j = 0; j < m; j++) {
    for (int i = 0; i < m; i++) {
      float s = 0.0f;
      for (int y = 0; y < f; y++)
        for (int x = 0; x < f; x++) s += src[(j * f + y) * n + i * f + x];
      dst[j * m + i] = s / (f * f);
    }
  }
}

static void upsample_add(const float *src, int m, float *dst, int n, float scale) {
  float f = (float)m / n;
  for (int j = 0; j < n; j++) {
    for (int i = 0; i < n; i++) {
      dst[j * n + i] += scale * sample_cubic(src, m, (i + 0.5f) * f - 0.5f, (j + 0.5f) * f - 0.5f);
    }
  }
}

static void bake_shadow(const float *h, unsigned char *out) {
  float horiz = sqrtf(SUN[0] * SUN[0] + SUN[2] * SUN[2]);
  float sx = SUN[0] / horiz;
  float sz = SUN[2] / horiz;
  float tanE = SUN[1] / horiz;
  for (int j = 0; j < N; j++) {
    for (int i = 0; i < N; i++) {
      float h0 = h[j * N + i] + 2.0f;
      float minClear = 1.0f;
      float x = i;
      float y = j;
      for (int t = 1; t < 900; t++) {
        float step = t < 64 ? 1.0f : 2.0f;
        x += sx * step;
        y += sz * step;
        float dist = (t < 64 ? t : 64 + (t - 64) * 2) * CELL;
        float ray = h0 + dist * tanE;
        if (ray > MAXH + 40.0f) break;
        float th = sample_bilinear(h, N, x, y);
        float clear = (ray - th) / dist;
        if (clear < minClear) minClear = clear;
        if (minClear < -0.05f) break;
      }
      float s = fminf(fmaxf(0.5f + minClear / 0.06f, 0.0f), 1.0f);
      out[(j * N + i) * 4 + 0] = (unsigned char)(s * 255.0f + 0.5f);
    }
  }
}

static void bake_ao(const float *h, unsigned char *out) {
  const int dirs = 12;
  for (int j = 0; j < N; j++) {
    for (int i = 0; i < N; i++) {
      float h0 = h[j * N + i];
      float occ = 0.0f;
      for (int d = 0; d < dirs; d++) {
        float a = d * 6.2831853f / dirs + 0.3f;
        float dx = cosf(a);
        float dy = sinf(a);
        float best = 0.0f;
        float r = 1.0f;
        while (r < 90.0f) {
          float th = sample_bilinear(h, N, i + dx * r, j + dy * r);
          float tn = (th - h0) / (r * CELL);
          if (tn > best) best = tn;
          r *= 1.25f;
        }
        occ += best / sqrtf(1.0f + best * best);
      }
      float ao = 1.0f - occ / dirs;
      out[(j * N + i) * 4 + 1] = (unsigned char)(fminf(fmaxf(ao, 0.0f), 1.0f) * 255.0f + 0.5f);
    }
  }
}

static int cmpf(const void *a, const void *b) {
  float x = *(const float *)a;
  float y = *(const float *)b;
  return x < y ? -1 : x > y;
}

int main(int argc, char **argv) {
  const char *outDir = argc > 1 ? argv[1] : ".";
  init_gradients();
  float *h = malloc(sizeof(float) * N * N);
  float *before = malloc(sizeof(float) * N * N);
  float *flow = calloc(N * N, sizeof(float));
  fprintf(stderr, "base\n");
  generate_base(h);
  memcpy(before, h, sizeof(float) * N * N);
  int skipErosion = argc > 2 && argv[2][0] == 'b';

  const int M = 512;
  if (!skipErosion) {
  float *low = malloc(sizeof(float) * M * M);
  float *lowBefore = malloc(sizeof(float) * M * M);
  float *lowFlow = calloc(M * M, sizeof(float));
  downsample(h, N, low, M);
  memcpy(lowBefore, low, sizeof(float) * M * M);
  fprintf(stderr, "erosion 512\n");
  ErosionParams coarse = {COARSE_DROPS, 90, 2, 0.05f, 4.0f, 0.01f, 0.3f, 0.3f, 0.012f, 4.0f};
  if (coarse.droplets > 0) {
    erode(low, M, (WORLD / M) * 40.0f, coarse, lowFlow);
    for (int k = 0; k < M * M; k++) low[k] -= lowBefore[k];
    upsample_add(low, M, h, N, 1.0f);
    for (int j = 0; j < N; j++)
      for (int i = 0; i < N; i++) flow[j * N + i] += 0.25f * sample_cubic(lowFlow, M, (i + 0.5f) * M / N - 0.5f, (j + 0.5f) * M / N - 0.5f);
  }

  fprintf(stderr, "thermal\n");
  thermal(h, N, tanf(42.0f * 3.14159f / 180.0f) * CELL, 6, 0.25f);
  fprintf(stderr, "erosion 2048\n");
  ErosionParams fine = FINE_PARAMS;
  erode(h, N, CELL * 40.0f, fine, flow);
  thermal(h, N, tanf(48.0f * 3.14159f / 180.0f) * CELL, 3, 0.2f);
  }

  float lo = 1e9f;
  float hi = -1e9f;
  for (int k = 0; k < N * N; k++) {
    lo = fminf(lo, h[k]);
    hi = fmaxf(hi, h[k]);
  }
  fprintf(stderr, "height range %.1f %.1f\n", lo, hi);
  for (int k = 0; k < N * N; k++) h[k] = fminf(fmaxf(h[k], 0.0f), MAXH);

  unsigned char *maps = calloc(N * N * 4, 1);
  fprintf(stderr, "shadow\n");
  bake_shadow(h, maps);
  fprintf(stderr, "ao\n");
  bake_ao(h, maps);

  float *sorted = malloc(sizeof(float) * N * N);
  memcpy(sorted, flow, sizeof(float) * N * N);
  qsort(sorted, N * N, sizeof(float), cmpf);
  float p999 = sorted[(int)(N * N * 0.999)];
  float p50 = sorted[(int)(N * N * 0.8)];
  fprintf(stderr, "flow p50 %.2f p999 %.2f\n", p50, p999);
  for (int k = 0; k < N * N; k++) {
    float f = logf(1.0f + fmaxf(flow[k] - p50, 0.0f)) / logf(1.0f + p999 - p50);
    maps[k * 4 + 2] = (unsigned char)(fminf(fmaxf(f, 0.0f), 1.0f) * 255.0f + 0.5f);
    float delta = h[k] - before[k];
    float dv = 0.5f + delta / 120.0f;
    maps[k * 4 + 3] = (unsigned char)(fminf(fmaxf(dv, 0.0f), 1.0f) * 255.0f + 0.5f);
  }

  char path[1024];
  snprintf(path, sizeof path, "%s/height_u16.raw", outDir);
  FILE *fp = fopen(path, "wb");
  uint16_t *u = malloc(sizeof(uint16_t) * N * N);
  for (int k = 0; k < N * N; k++) u[k] = (uint16_t)(h[k] / MAXH * 65535.0f + 0.5f);
  fwrite(u, sizeof(uint16_t), N * N, fp);
  fclose(fp);
  snprintf(path, sizeof path, "%s/maps_rgba.raw", outDir);
  fp = fopen(path, "wb");
  fwrite(maps, 1, N * N * 4, fp);
  fclose(fp);
  fprintf(stderr, "done\n");
  return 0;
}
