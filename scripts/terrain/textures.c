#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define S 1024

static float GX[256];
static float GY[256];

static inline uint32_t hash3(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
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

static void worley(float u, float v, int cells, int seed, float *f1, float *f2, uint32_t *id) {
  float x = u * cells;
  float y = v * cells;
  int xi = (int)floorf(x);
  int yi = (int)floorf(y);
  float d1 = 1e9f;
  float d2 = 1e9f;
  uint32_t best = 0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      int cx = xi + i;
      int cy = yi + j;
      uint32_t h = hash3(wrapi(cx, cells), wrapi(cy, cells), seed);
      float px = cx + (h & 1023) / 1023.0f;
      float py = cy + ((h >> 10) & 1023) / 1023.0f;
      float d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        best = h;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  *f1 = sqrtf(d1);
  *f2 = sqrtf(d2);
  *id = best;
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

static Px grass(float u, float v) {
  float patches = fbm(u, v, 3, 5, 11, 0.55f) * 0.5f + 0.5f;
  float dry = smooth(0.45f, 0.75f, patches + 0.15f * fbm(u, v, 16, 3, 12, 0.5f));
  float clump = fbm(u, v, 32, 3, 13, 0.55f) * 0.5f + 0.5f;
  float tone = fbm(u, v, 16, 2, 17, 0.5f) * 0.5f + 0.5f;
  float fine = fbm(u, v, 64, 3, 14, 0.6f);
  float blades = fbm(u * 1.0f, v * 1.0f, 128, 2, 15, 0.5f);
  float lr = mixf(0.055f, 0.15f, dry);
  float lg = mixf(0.12f, 0.15f, dry);
  float lb = mixf(0.035f, 0.06f, dry);
  float k = 0.75f + 0.35f * clump + 0.25f * (tone - 0.5f) + 0.25f * fine + 0.15f * blades;
  float h = clamp01(0.45f + 0.35f * clump + 0.15f * blades + 0.1f * fine);
  float soil = smooth(0.62f, 0.85f, fbm(u, v, 12, 4, 16, 0.5f) * 0.5f + 0.5f) * 0.6f;
  Px p = {mixf(lr * k, 0.11f, soil), mixf(lg * k, 0.085f, soil), mixf(lb * k, 0.055f, soil), mixf(h, 0.2f, soil)};
  return p;
}

static Px rock(float u, float v) {
  float warp = fbm(u, v, 4, 4, 21, 0.5f);
  float warp2 = fbm(u + 0.3f, v, 4, 4, 28, 0.5f);
  float strata = sinf((v + 0.08f * warp) * 6.2831853f * 7.0f + 4.0f * fbm(u, v, 2, 3, 22, 0.5f));
  float big = ridgedn(u + 0.15f * warp, v + 0.15f * warp2, 4, 7, 23);
  float f1, f2;
  uint32_t id;
  worley(u + 0.08f * warp, v + 0.08f * warp2, 10, 24, &f1, &f2, &id);
  float crack = 0.55f + 0.45f * smooth(0.0f, 0.12f, f2 - f1);
  float face = (id & 255) / 255.0f * 0.6f + 0.2f * (fbm(u, v, 8, 3, 29, 0.5f) + 1.0f);
  float fine = fbm(u, v, 64, 4, 25, 0.55f);
  float h = clamp01(0.25f + 0.45f * big + 0.1f * strata * 0.5f + 0.15f * fine + 0.12f * face) * (0.35f + 0.65f * crack);
  float tint = fbm(u, v, 6, 4, 26, 0.5f) * 0.5f + 0.5f;
  float base = 0.17f + 0.12f * big + 0.05f * fine + 0.05f * (face - 0.5f) + 0.025f * strata;
  base *= 0.75f + 0.25f * crack;
  float lichen = smooth(0.62f, 0.8f, fbm(u, v, 24, 3, 27, 0.5f) * 0.5f + 0.5f) * smooth(0.4f, 0.7f, h);
  float r = base * mixf(1.0f, 1.18f, tint);
  float g = base * mixf(1.0f, 1.05f, tint);
  float b = base * mixf(1.02f, 0.88f, tint);
  r = mixf(r, 0.2f, lichen * 0.5f);
  g = mixf(g, 0.21f, lichen * 0.5f);
  b = mixf(b, 0.12f, lichen * 0.5f);
  Px p = {r, g, b, h};
  return p;
}

static Px snow(float u, float v) {
  float ripple = sinf((u + 0.35f * v + 0.05f * fbm(u, v, 4, 3, 31, 0.5f)) * 6.2831853f * 22.0f) * 0.5f + 0.5f;
  float drift = fbm(u, v, 4, 5, 32, 0.55f) * 0.5f + 0.5f;
  float fine = fbm(u, v, 64, 3, 33, 0.5f);
  float h = clamp01(0.4f + 0.35f * drift + 0.12f * ripple * drift + 0.08f * fine);
  float k = 0.86f + 0.06f * drift + 0.03f * fine;
  float rockShow = smooth(0.78f, 0.92f, fbm(u, v, 8, 4, 34, 0.5f) * 0.5f + 0.5f) * 0.0f;
  Px p = {k * 0.95f - rockShow, k * 0.97f - rockShow, k - rockShow, h};
  return p;
}

static Px dirt(float u, float v) {
  float f1, f2;
  uint32_t id;
  worley(u, v, 72, 41, &f1, &f2, &id);
  float pebble = smooth(0.55f, 0.15f, f1);
  float tone = (id & 255) / 255.0f;
  float big = fbm(u, v, 4, 5, 42, 0.5f) * 0.5f + 0.5f;
  float fine = fbm(u, v, 96, 3, 43, 0.55f);
  float base = 0.14f + 0.06f * big + 0.03f * fine;
  float pr = mixf(base * 1.15f, 0.12f + 0.16f * tone, pebble * 0.7f);
  float pg = mixf(base * 0.98f, 0.11f + 0.15f * tone, pebble * 0.7f);
  float pb = mixf(base * 0.78f, 0.1f + 0.14f * tone, pebble * 0.7f);
  float h = clamp01(0.25f + 0.55f * pebble * (0.6f + 0.4f * tone) + 0.15f * big + 0.05f * fine);
  Px p = {pr, pg, pb, h};
  return p;
}

static inline unsigned char srgb8(float x) {
  x = clamp01(x);
  float s = x <= 0.0031308f ? x * 12.92f : 1.055f * powf(x, 1.0f / 2.4f) - 0.055f;
  return (unsigned char)(s * 255.0f + 0.5f);
}

static void write_material(const char *dir, const char *name, Px (*fn)(float, float), float strength) {
  Px *img = malloc(sizeof(Px) * S * S);
  for (int j = 0; j < S; j++)
    for (int i = 0; i < S; i++) img[j * S + i] = fn((i + 0.5f) / S, (j + 0.5f) / S);
  unsigned char *albedo = malloc(S * S * 4);
  unsigned char *normal = malloc(S * S * 4);
  for (int j = 0; j < S; j++) {
    for (int i = 0; i < S; i++) {
      Px p = img[j * S + i];
      float hl = img[j * S + wrapi(i - 1, S)].h;
      float hr = img[j * S + wrapi(i + 1, S)].h;
      float hd = img[wrapi(j - 1, S) * S + i].h;
      float hu = img[wrapi(j + 1, S) * S + i].h;
      float nx = (hl - hr) * strength;
      float ny = (hd - hu) * strength;
      float nz = 1.0f;
      float len = sqrtf(nx * nx + ny * ny + nz * nz);
      unsigned char *a = &albedo[(j * S + i) * 4];
      a[0] = srgb8(p.r);
      a[1] = srgb8(p.g);
      a[2] = srgb8(p.b);
      a[3] = (unsigned char)(clamp01(p.h) * 255.0f + 0.5f);
      unsigned char *n = &normal[(j * S + i) * 4];
      n[0] = (unsigned char)((nx / len * 0.5f + 0.5f) * 255.0f + 0.5f);
      n[1] = (unsigned char)((ny / len * 0.5f + 0.5f) * 255.0f + 0.5f);
      n[2] = (unsigned char)((nz / len * 0.5f + 0.5f) * 255.0f + 0.5f);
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
  write_material(dir, "grass", grass, 6.0f);
  write_material(dir, "rock", rock, 10.0f);
  write_material(dir, "snow", snow, 3.0f);
  write_material(dir, "dirt", dirt, 7.0f);
  return 0;
}
