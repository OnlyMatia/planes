#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define N 2048
#define WORLD 40960.0f
#define MAXH 3600.0f
#define CELL (WORLD / N)
#define KM 1000.0f
#define BASE_X 9200.0f
#define BASE_Z -5200.0f
#define BASE_LEVEL 470.0f
#define DAM_COURSE 9
#define DAM_X 1250.0f
#define DAM_Z -8900.0f
#define DAM_CREST 968.0f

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

static inline float hash1(int x, int y, int s) { return (hash3(x, y, s) & 0xFFFFFF) / 16777216.0f; }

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

static inline float wrapd(float d) { return d - WORLD * roundf(d / WORLD); }

static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }

static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }

static inline float smoothstepf(float a, float b, float x) {
  float t = clampf((x - a) / (b - a), 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

static inline float smin(float a, float b, float k) {
  float h = fmaxf(k - fabsf(a - b), 0.0f) / k;
  return fminf(a, b) - h * h * k * 0.25f;
}

static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }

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
    weight = clampf(n * 1.8f, 0.0f, 1.0f);
    sum += n * amp;
    norm += amp;
    amp *= 0.5f;
  }
  return sum / norm;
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

static void resample(const float *src, int m, float *dst, int n) {
  if (m > n) {
    int f = m / n;
    for (int j = 0; j < n; j++)
      for (int i = 0; i < n; i++) {
        float s = 0.0f;
        for (int y = 0; y < f; y++)
          for (int x = 0; x < f; x++) s += src[(j * f + y) * m + i * f + x];
        dst[j * n + i] = s / (f * f);
      }
    return;
  }
  float f = (float)m / n;
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++) dst[j * n + i] = sample_cubic(src, m, (i + 0.5f) * f - 0.5f, (j + 0.5f) * f - 0.5f);
}

typedef struct {
  float x, z, h, s;
} Anchor;

static const Anchor ANCHORS[] = {
  {0.0f, 0.6f, 390, 2.5f}, {-4.6f, 3.6f, 330, 2.3f}, {3.6f, 2.0f, 520, 2.2f}, {-2.0f, -2.6f, 560, 1.8f},
  {4.4f, -3.0f, 1180, 1.7f}, {3.6f, -7.0f, 1300, 2.0f}, {7.0f, -2.4f, 1260, 2.0f}, {9.6f, -2.2f, 1330, 1.8f},
  {6.6f, -9.2f, 1420, 2.2f}, {13.2f, -6.6f, 1450, 2.0f}, {12.6f, 0.2f, 1300, 1.9f}, {9.6f, 2.6f, 1150, 2.2f},
  {15.6f, 2.6f, 700, 1.7f}, {18.6f, 0.5f, 1350, 2.0f}, {2.0f, -12.5f, 1500, 2.8f}, {10.0f, -14.5f, 1550, 2.8f},
  {-8.6f, -2.0f, 1300, 2.3f}, {-14.0f, -9.0f, 1250, 2.2f}, {-17.0f, 3.0f, 1400, 2.8f}, {-18.0f, 9.0f, 1250, 2.8f},
  {-12.4f, -0.5f, 1500, 2.4f}, {-12.0f, 16.0f, 270, 2.7f}, {-8.0f, 15.6f, 420, 2.2f}, {-15.8f, 17.6f, 520, 2.2f},
  {-3.2f, 9.6f, 1200, 2.3f}, {-0.6f, 13.6f, 1150, 2.4f}, {2.6f, 7.2f, 1050, 2.4f}, {8.0f, 8.0f, 1350, 2.6f},
  {14.0f, 9.0f, 1420, 2.6f}, {17.4f, 14.0f, 1480, 2.8f}, {9.0f, 15.0f, 1320, 2.6f}, {3.0f, 17.6f, 1100, 2.4f},
  {-3.0f, 18.6f, 900, 2.4f}, {-7.0f, -18.0f, 1400, 2.8f}, {17.5f, -9.0f, 1600, 2.8f}, {4.0f, -17.0f, 1650, 2.8f},
};

typedef struct {
  float x, z, peak, width;
} Spine;

typedef struct {
  const Spine *p;
  int n;
} Range;

static const Spine RANGE_A[] = {{-21.5f, -16.5f, 2700, 4.0f}, {-17.5f, -14.6f, 3300, 4.4f}, {-13.0f, -13.6f, 3000, 4.0f}, {-9.0f, -11.4f, 3700, 4.4f}, {-5.6f, -9.2f, 3350, 3.9f}, {-2.8f, -7.4f, 2300, 3.0f}};
static const Spine RANGE_B[] = {{2.4f, -19.6f, 2300, 3.4f}, {7.0f, -18.6f, 3150, 4.0f}, {12.0f, -18.4f, 3500, 4.2f}, {16.4f, -15.0f, 3300, 4.0f}, {18.6f, -10.6f, 2900, 3.6f}, {18.6f, -6.4f, 2250, 3.0f}};
static const Spine RANGE_C[] = {{-13.0f, 5.4f, 2300, 3.0f}, {-10.6f, 7.4f, 3150, 3.5f}, {-8.8f, 10.2f, 2850, 3.2f}, {-7.6f, 12.2f, 1900, 2.4f}};
static const Spine RANGE_D[] = {{3.4f, 11.2f, 1900, 2.2f}, {4.6f, 13.0f, 2500, 2.7f}, {5.4f, 15.2f, 2000, 2.3f}};
static const Spine RANGE_E[] = {{19.6f, 5.0f, 2000, 2.6f}, {21.0f, 7.4f, 2750, 3.3f}, {21.2f, 10.8f, 2500, 3.0f}, {21.6f, 13.6f, 1900, 2.4f}};
static const Range RANGES[] = {{RANGE_A, 6}, {RANGE_B, 6}, {RANGE_C, 4}, {RANGE_D, 3}, {RANGE_E, 4}};

typedef struct {
  float x, z, rx, rz, angle, level, depth;
} Lake;

static const Lake LAKES[] = {
  {-4.7f, 3.7f, 2.05f, 1.0f, -0.42f, 300, 62},
  {15.6f, 2.6f, 1.5f, 0.85f, 0.5f, 560, 55},
  {-14.0f, -9.0f, 1.15f, 0.55f, 0.7f, 1010, 48},
  {-12.0f, 16.2f, 2.3f, 1.25f, 0.12f, 180, 70},
  {5.6f, -14.6f, 0.8f, 0.42f, -0.3f, 1180, 30},
};
#define LAKE_COUNT 5

typedef struct {
  float x, z, level, floor, canyon, river;
} Node;

typedef struct {
  const Node *p;
  int n;
  int intoLake;
  int fromLake;
  int join;
  int seed;
} Course;

static const Node GORGE[] = {
  {15.5f, 2.5f, 560, 240, 0.3f, 34}, {16.7f, 0.2f, 552, 170, 1.0f, 30}, {15.6f, -2.2f, 536, 165, 1.0f, 30}, {13.4f, -2.7f, 520, 170, 1.0f, 30},
  {12.3f, -4.6f, 498, 200, 1.0f, 32}, {10.9f, -6.3f, 458, 420, 1.0f, 36}, {9.3f, -6.95f, 452, 460, 1.0f, 38}, {7.7f, -6.3f, 446, 260, 1.0f, 36},
  {6.0f, -5.0f, 424, 165, 1.0f, 32}, {4.5f, -5.4f, 404, 160, 1.0f, 32}, {3.0f, -4.2f, 384, 170, 1.0f, 32}, {2.1f, -2.3f, 362, 210, 1.0f, 34},
  {0.7f, -0.9f, 344, 480, 0.35f, 40}, {-0.9f, 0.7f, 325, 700, 0.0f, 46}, {-4.3f, 3.4f, 300, 700, 0.0f, 52}};
static const Node NORTH[] = {
  {5.6f, -14.6f, 1180, 160, 0.6f, 20}, {7.6f, -13.2f, 1010, 150, 1.0f, 22}, {9.8f, -13.4f, 850, 150, 1.0f, 24}, {11.4f, -11.8f, 720, 155, 1.0f, 26},
  {10.2f, -9.9f, 590, 165, 1.0f, 28}, {10.4f, -8.2f, 490, 220, 1.0f, 30}, {9.5f, -6.95f, 453, 420, 1.0f, 32}};
static const Node WEST[] = {
  {-13.9f, -8.9f, 1010, 220, 0.4f, 26}, {-11.7f, -6.9f, 950, 150, 1.0f, 26}, {-11.6f, -4.7f, 850, 150, 1.0f, 28}, {-13.6f, -3.0f, 745, 155, 1.0f, 28},
  {-13.4f, -0.7f, 640, 160, 1.0f, 30}, {-11.3f, 0.5f, 540, 165, 1.0f, 30}, {-10.2f, 2.4f, 440, 180, 1.0f, 32}, {-8.2f, 3.1f, 345, 330, 0.7f, 36}, {-5.2f, 3.9f, 300, 560, 0.1f, 42}};
static const Node SOUTH[] = {
  {-4.6f, 3.8f, 300, 420, 0.2f, 40}, {-1.8f, 5.4f, 294, 220, 0.9f, 36}, {-1.9f, 7.6f, 282, 170, 1.0f, 34}, {-4.4f, 8.5f, 268, 170, 1.0f, 34},
  {-5.3f, 10.6f, 254, 175, 1.0f, 34}, {-3.4f, 12.2f, 240, 180, 1.0f, 36}, {-3.6f, 14.3f, 222, 220, 1.0f, 38}, {-6.0f, 15.6f, 200, 420, 0.5f, 44}, {-11.6f, 16.2f, 180, 760, 0.0f, 54}};
static const Node MESA[] = {
  {18.6f, 7.0f, 1010, 140, 0.9f, 20}, {16.6f, 8.3f, 900, 150, 1.0f, 22}, {14.4f, 7.2f, 815, 155, 1.0f, 24}, {12.3f, 8.0f, 740, 165, 1.0f, 26},
  {11.4f, 10.2f, 670, 175, 1.0f, 28}, {12.6f, 12.2f, 610, 180, 1.0f, 28}, {11.2f, 14.1f, 555, 190, 1.0f, 30}, {8.7f, 13.9f, 500, 175, 1.0f, 30},
  {7.4f, 16.0f, 440, 170, 1.0f, 30}, {8.0f, 18.2f, 390, 170, 1.0f, 30}, {5.7f, 19.6f, 345, 175, 1.0f, 30}, {3.4f, 18.4f, 306, 180, 1.0f, 32},
  {1.2f, 16.6f, 275, 180, 1.0f, 32}, {-1.4f, 17.0f, 246, 200, 1.0f, 34}, {-3.4f, 17.3f, 222, 230, 0.95f, 36}, {-5.2f, 16.6f, 208, 380, 0.7f, 38}, {-6.0f, 15.65f, 200, 420, 0.5f, 40}};
static const Node MESA_EAST[] = {
  {20.6f, 15.6f, 1050, 140, 0.9f, 18}, {18.6f, 14.6f, 930, 150, 1.0f, 20}, {17.0f, 12.4f, 820, 155, 1.0f, 22}, {14.9f, 11.6f, 715, 165, 1.0f, 24}, {12.7f, 12.1f, 612, 180, 1.0f, 26}};
static const Node MESA_SOUTH[] = {
  {17.6f, 18.4f, 960, 145, 0.9f, 18}, {15.4f, 17.2f, 840, 150, 1.0f, 20}, {13.6f, 18.2f, 720, 155, 1.0f, 22}, {11.9f, 16.6f, 625, 160, 1.0f, 24}, {11.1f, 14.2f, 556, 185, 1.0f, 26}};
static const Node MESA_NORTH[] = {
  {8.2f, 4.6f, 900, 160, 0.8f, 18}, {8.8f, 6.8f, 830, 150, 1.0f, 20}, {10.6f, 7.0f, 780, 155, 1.0f, 22}, {12.2f, 8.1f, 741, 170, 1.0f, 24}};
static const Node LEFT[] = {
  {-20.0f, -9.0f, 1290, 150, 0.8f, 20}, {-18.4f, -6.8f, 1140, 150, 1.0f, 22}, {-19.6f, -4.6f, 1000, 155, 1.0f, 24}, {-18.2f, -2.2f, 880, 155, 1.0f, 26},
  {-16.2f, -0.4f, 770, 160, 1.0f, 26}, {-17.4f, 1.9f, 670, 165, 1.0f, 28}, {-19.4f, 3.6f, 590, 165, 1.0f, 28}, {-18.4f, 6.0f, 510, 165, 1.0f, 30},
  {-16.0f, 7.4f, 435, 165, 1.0f, 30}, {-15.6f, 9.8f, 365, 170, 1.0f, 32}, {-17.2f, 11.8f, 300, 180, 1.0f, 32}, {-16.0f, 13.8f, 235, 260, 0.9f, 36}, {-12.6f, 16.1f, 180, 620, 0.1f, 44}};
static const Node UPPER[] = {
  {-4.2f, -15.8f, 1330, 140, 0.8f, 18}, {-2.0f, -14.2f, 1230, 150, 1.0f, 20}, {-0.8f, -12.0f, 1110, 150, 1.0f, 22}, {1.2f, -10.6f, 985, 150, 1.0f, 24},
  {1.4f, -8.4f, 850, 150, 1.0f, 24}, {-0.2f, -6.6f, 700, 160, 1.0f, 26}, {0.6f, -4.6f, 540, 170, 1.0f, 28}, {1.0f, -2.6f, 415, 230, 0.9f, 30}, {0.6f, -0.9f, 344, 430, 0.3f, 34}};

static const Course COURSES[] = {
  {GORGE, 15, 0, 1, -1, 11}, {NORTH, 7, -1, 4, 0, 23}, {WEST, 9, 0, 2, -1, 37}, {SOUTH, 9, 3, 0, -1, 41},
  {MESA, 17, -1, -1, 3, 53}, {MESA_EAST, 5, -1, -1, 4, 67}, {MESA_SOUTH, 5, -1, -1, 4, 71}, {MESA_NORTH, 4, -1, -1, 4, 83},
  {LEFT, 13, 3, -1, -1, 97}, {UPPER, 9, -1, -1, 0, 103}};
#define COURSE_COUNT 10

typedef struct {
  float x, z, level, floor, canyon, river, dirx, dirz, cx, cz, speed;
} Pt;

typedef struct {
  Pt *p;
  int n;
} Line;

static Line canyonLines[COURSE_COUNT];
static Line riverLines[4096];
static int riverCount = 0;

static float cr(float a, float b, float c, float d, float t) { return cubic(a, b, c, d, t); }

static float noise1(float x, int seed) { return gradn(x, 0.37f, 4096, seed); }

static void smooth_line(Pt *p, int n, int passes) {
  for (int k = 0; k < passes; k++) {
    float px = p[0].x;
    float pz = p[0].z;
    for (int i = 1; i < n - 1; i++) {
      float x = p[i].x;
      float z = p[i].z;
      p[i].x = 0.25f * px + 0.5f * x + 0.25f * p[i + 1].x;
      p[i].z = 0.25f * pz + 0.5f * z + 0.25f * p[i + 1].z;
      px = x;
      pz = z;
    }
  }
}

static void tangents(Pt *p, int n) {
  for (int i = 0; i < n; i++) {
    int a = i > 0 ? i - 1 : 0;
    int b = i < n - 1 ? i + 1 : n - 1;
    float dx = p[b].x - p[a].x;
    float dz = p[b].z - p[a].z;
    float l = sqrtf(dx * dx + dz * dz) + 1e-6f;
    p[i].dirx = dx / l;
    p[i].dirz = dz / l;
  }
}

static Line respace(const Pt *src, int n, float step) {
  float total = 0.0f;
  for (int i = 1; i < n; i++) total += hypotf(src[i].x - src[i - 1].x, src[i].z - src[i - 1].z);
  int m = (int)(total / step) + 2;
  Line out = {malloc(sizeof(Pt) * m), m};
  int k = 1;
  float acc = 0.0f;
  float seg = hypotf(src[1].x - src[0].x, src[1].z - src[0].z);
  for (int i = 0; i < m; i++) {
    float want = total * i / (m - 1);
    while (acc + seg < want && k < n - 1) {
      acc += seg;
      k++;
      seg = hypotf(src[k].x - src[k - 1].x, src[k].z - src[k - 1].z);
    }
    float t = seg > 0 ? clampf((want - acc) / seg, 0, 1) : 0;
    const float *a = (const float *)&src[k - 1];
    const float *b = (const float *)&src[k];
    float *o = (float *)&out.p[i];
    for (int q = 0; q < (int)(sizeof(Pt) / sizeof(float)); q++) o[q] = a[q] + (b[q] - a[q]) * t;
  }
  tangents(out.p, m);
  return out;
}

static void build_courses(void) {
  for (int c = 0; c < COURSE_COUNT; c++) {
    const Course *co = &COURSES[c];
    int per = 80;
    int cap = (co->n - 1) * per + 1;
    Pt *raw = calloc(cap, sizeof(Pt));
    for (int i = 0; i < cap; i++) {
      int k = i / per;
      if (k > co->n - 2) k = co->n - 2;
      float t = (float)(i - k * per) / per;
      const Node *q1 = &co->p[k];
      const Node *q2 = &co->p[k + 1];
      const Node *q0 = &co->p[k > 0 ? k - 1 : 0];
      const Node *q3 = &co->p[k + 2 < co->n ? k + 2 : co->n - 1];
      raw[i].x = cr(q0->x, q1->x, q2->x, q3->x, t) * KM;
      raw[i].z = cr(q0->z, q1->z, q2->z, q3->z, t) * KM;
      raw[i].level = mixf(q1->level, q2->level, t);
      float s = t * t * (3 - 2 * t);
      raw[i].floor = mixf(q1->floor, q2->floor, s);
      raw[i].canyon = mixf(q1->canyon, q2->canyon, s);
      raw[i].river = mixf(q1->river, q2->river, s);
    }
    Line line = respace(raw, cap, 20.0f);
    free(raw);
    Pt *p = line.p;
    float *ox = malloc(sizeof(float) * line.n);
    float *oz = malloc(sizeof(float) * line.n);
    for (int i = 0; i < line.n; i++) {
      float s = i * 20.0f;
      float fade = smoothstepf(0, 1200, s) * smoothstepf(0, 1200, (line.n - 1 - i) * 20.0f);
      float o = (260.0f * noise1(s / 1900.0f, co->seed) + 90.0f * noise1(s / 800.0f, co->seed + 5)) * fade;
      ox[i] = p[i].x - p[i].dirz * o;
      oz[i] = p[i].z + p[i].dirx * o;
    }
    for (int i = 0; i < line.n; i++) {
      p[i].x = ox[i];
      p[i].z = oz[i];
    }
    free(ox);
    free(oz);
    smooth_line(p, line.n, 220);
    canyonLines[c] = respace(p, line.n, 20.0f);
    free(p);
    p = canyonLines[c].p;
    int n = canyonLines[c].n;
    float minR = 1e9f;
    for (int i = 8; i < n - 8; i++) {
      float cross = p[i - 8].dirx * p[i + 8].dirz - p[i - 8].dirz * p[i + 8].dirx;
      float r = 320.0f / (fabsf(cross) + 1e-6f);
      if (r < minR) minR = r;
    }
    fprintf(stderr, "course %d length %.1f km, min radius %.0f m\n", c, n * 0.02f, minR);
    Pt *r = malloc(sizeof(Pt) * n);
    memcpy(r, p, sizeof(Pt) * n);
    for (int i = 0; i < n; i++) {
      float s = i * 20.0f;
      float fade = smoothstepf(0, 500, s) * smoothstepf(0, 500, (n - 1 - i) * 20.0f);
      float room = fmaxf(p[i].floor - p[i].river - 45.0f, 0.0f);
      room = fminf(room, 60.0f + room * 0.42f);
      float o = clampf(2.1f * noise1(s / 620.0f + 7.7f, co->seed + 9), -1, 1) * room * fade;
      r[i].x = p[i].x - p[i].dirz * o;
      r[i].z = p[i].z + p[i].dirx * o;
      r[i].river = p[i].river * (1.0f + 0.32f * noise1(s / 260.0f, co->seed + 13));
      r[i].cx = p[i].x;
      r[i].cz = p[i].z;
    }
    smooth_line(r, n, 20);
    riverLines[riverCount] = respace(r, n, 10.0f);
    free(r);
    riverCount++;
  }
}

static float lake_field(int k, float x, float z) {
  const Lake *l = &LAKES[k];
  float dx = wrapd(x - l->x * KM);
  float dz = wrapd(z - l->z * KM);
  float c = cosf(l->angle);
  float s = sinf(l->angle);
  float px = (dx * c + dz * s) / (l->rx * KM);
  float pz = (-dx * s + dz * c) / (l->rz * KM);
  float r = sqrtf(px * px + pz * pz);
  if (r > 2.6f) return -5000.0f;
  float u = x / WORLD;
  float v = z / WORLD;
  float w = 0.95f * fbm(u, v, 13, 5, 301 + k, 0.56f) + 0.16f * fbm(u, v, 70, 3, 311 + k, 0.5f);
  return (1.0f - r + w) * l->rz * KM;
}

static float base_dist(float x, float z) { return hypotf(wrapd(x - BASE_X), wrapd(z - BASE_Z)); }

static float blob(float x, float z, float cx, float cz, float s) {
  float dx = wrapd(x - cx);
  float dz = wrapd(z - cz);
  return expf(-(dx * dx + dz * dz) / (2.0f * s * s));
}

static float desert_at(float x, float z) {
  float u = x / WORLD;
  float v = z / WORLD;
  float g = blob(x, z, 13200.0f, 11200.0f, 5200.0f) + 0.62f * blob(x, z, 8600.0f, 17000.0f, 3000.0f);
  return smoothstepf(0.36f, 0.62f, g + 0.24f * fbm(u, v, 9, 4, 741, 0.55f));
}

static float cold_at(float x, float z) {
  float u = x / WORLD;
  float v = z / WORLD;
  float g = blob(x, z, 5600.0f, -17200.0f, 4300.0f) + 0.7f * blob(x, z, -14500.0f, -13800.0f, 3800.0f);
  return smoothstepf(0.34f, 0.66f, g + 0.22f * fbm(u, v, 11, 4, 751, 0.55f));
}

static float autumn_at(float x, float z) {
  float u = x / WORLD;
  float v = z / WORLD;
  float g = 0.42f + 1.25f * fbm(u, v, 6, 4, 761, 0.5f) + 0.5f * blob(x, z, -9000.0f, 7000.0f, 4200.0f) + 0.35f * blob(x, z, 4000.0f, 4500.0f, 3200.0f);
  return smoothstepf(0.35f, 0.8f, g) * (1.0f - desert_at(x, z)) * (1.0f - cold_at(x, z));
}

static float mesa_at(float x, float z, float desert) {
  float u = x / WORLD;
  float v = z / WORLD;
  float n = fbm(u, v, 15, 4, 771, 0.45f) + 0.05f * fbm(u, v, 90, 3, 772, 0.5f);
  float top = 175.0f * smoothstepf(0.07f, 0.115f, n) + 130.0f * smoothstepf(0.24f, 0.28f, n);
  float cellSize = WORLD / 46.0f;
  int ci = (int)floorf(x / cellSize);
  int cj = (int)floorf(z / cellSize);
  float butte = 0.0f;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      int a = wrapi(ci + i, 46);
      int b = wrapi(cj + j, 46);
      if (hash1(a, b, 773) > 0.6f) continue;
      float cx = (ci + i + 0.2f + 0.6f * hash1(a, b, 774)) * cellSize;
      float cz = (cj + j + 0.2f + 0.6f * hash1(a, b, 775)) * cellSize;
      float rad = 60.0f + 110.0f * hash1(a, b, 776);
      float d = hypotf(x - cx, z - cz) + 34.0f * fbm(u, v, 170, 3, 778, 0.5f);
      float tall = 110.0f + 150.0f * hash1(a, b, 777);
      butte = fmaxf(butte, tall * (0.86f * smoothstepf(rad + 34.0f, rad, d) + 0.14f * smoothstepf(rad + 170.0f, rad, d)));
    }
  }
  return desert * smax(top, butte, 30.0f);
}

static void macro_height(float *out, float *mount, int n) {
  float cell = WORLD / n;
  int ac = sizeof(ANCHORS) / sizeof(ANCHORS[0]);
  for (int j = 0; j < n; j++) {
    for (int i = 0; i < n; i++) {
      float x = (i + 0.5f) * cell;
      float z = (j + 0.5f) * cell;
      float u = x / WORLD;
      float v = z / WORLD;
      float wx = x + 1500.0f * fbm(u, v, 5, 4, 101, 0.5f);
      float wz = z + 1500.0f * fbm(u, v, 5, 4, 202, 0.5f);
      float sum = 1000.0f * 0.004f;
      float w = 0.004f;
      for (int a = 0; a < ac; a++) {
        float dx = wrapd(wx - ANCHORS[a].x * KM);
        float dz = wrapd(wz - ANCHORS[a].z * KM);
        float s = ANCHORS[a].s * KM * 0.82f;
        float q = expf(-(dx * dx + dz * dz) / (2 * s * s));
        sum += q * ANCHORS[a].h;
        w += q;
      }
      float base = sum / w;
      float hills = fbm(u + 0.02f * fbm(u, v, 9, 3, 5, 0.5f), v, 11, 6, 55, 0.5f);
      float up = smoothstepf(300, 1300, base);
      float knob = ridged(u + 0.01f * fbm(u, v, 16, 3, 58, 0.5f), v + 0.01f * fbm(u, v, 16, 3, 59, 0.5f), 13, 6, 57);
      float broken = smoothstepf(-0.25f, 0.35f, fbm(u, v, 4, 3, 60, 0.5f));
      base += hills * mixf(110.0f, 330.0f, up) + up * broken * 620.0f * (knob - 0.42f);
      float best = 0.0f;
      float m = 0.0f;
      for (int r = 0; r < 5; r++) {
        for (int k = 0; k + 1 < RANGES[r].n; k++) {
          const Spine *a = &RANGES[r].p[k];
          const Spine *b = &RANGES[r].p[k + 1];
          float ax = wrapd(wx - a->x * KM);
          float az = wrapd(wz - a->z * KM);
          float bx = (b->x - a->x) * KM;
          float bz = (b->z - a->z) * KM;
          float t = clampf((ax * bx + az * bz) / (bx * bx + bz * bz), 0, 1);
          float d = hypotf(ax - bx * t, az - bz * t);
          float width = mixf(a->width, b->width, t) * KM;
          float peak = mixf(a->peak, b->peak, t);
          float f = fmaxf(1.0f - d / width, 0.0f);
          float g = f * f * (3 - 2 * f) * 0.45f + f * 0.55f;
          float hgt = peak * g;
          if (hgt > best) best = hgt;
          if (g > m) m = g;
        }
      }
      float rid = ridged(u + 0.012f * fbm(u, v, 12, 3, 8, 0.5f), v + 0.012f * fbm(u, v, 12, 3, 9, 0.5f), 9, 7, 7);
      float crest = best * (0.62f + 0.55f * rid) + m * 260.0f * hills;
      float h = smax(base * (1.0f - 0.25f * m), crest, 420.0f);
      out[j * n + i] = clampf(h, 150.0f, 3560.0f);
      mount[j * n + i] = m;
    }
  }
}

typedef struct {
  float key;
  int id;
} HeapItem;

static HeapItem *heap = NULL;
static int heapSize = 0;

static inline void heap_push(float key, int id) {
  int i = heapSize++;
  while (i > 0) {
    int p = (i - 1) >> 1;
    if (heap[p].key <= key) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i].key = key;
  heap[i].id = id;
}

static inline HeapItem heap_pop(void) {
  HeapItem top = heap[0];
  HeapItem last = heap[--heapSize];
  int i = 0;
  for (;;) {
    int c = i * 2 + 1;
    if (c >= heapSize) break;
    if (c + 1 < heapSize && heap[c + 1].key < heap[c].key) c++;
    if (heap[c].key >= last.key) break;
    heap[i] = heap[c];
    i = c;
  }
  heap[i] = last;
  return top;
}

static const int OX[8] = {1, -1, 0, 0, 1, 1, -1, -1};
static const int OY[8] = {0, 0, 1, -1, 1, -1, 1, -1};
static const float DIST[8] = {1, 1, 1, 1, 1.41421f, 1.41421f, 1.41421f, 1.41421f};

typedef struct {
  int *order;
  int *rec;
  float *filled;
  float *area;
  unsigned char *seen;
} Flow;

static Flow make_flow(int n) {
  Flow f;
  f.order = malloc(sizeof(int) * n * n);
  f.rec = malloc(sizeof(int) * n * n);
  f.filled = malloc(sizeof(float) * n * n);
  f.area = malloc(sizeof(float) * n * n);
  f.seen = malloc(n * n);
  return f;
}

static void free_flow(Flow f) {
  free(f.order);
  free(f.rec);
  free(f.filled);
  free(f.area);
  free(f.seen);
}

static void route(const float *h, const unsigned char *pinned, int n, Flow *f, int salt, float jitter) {
  int total = n * n;
  memset(f->seen, 0, total);
  heapSize = 0;
  for (int k = 0; k < total; k++) {
    if (!pinned[k]) continue;
    f->seen[k] = 1;
    f->filled[k] = h[k];
    f->rec[k] = k;
    heap_push(h[k], k);
  }
  int count = 0;
  while (heapSize > 0) {
    HeapItem it = heap_pop();
    int c = it.id;
    f->order[count++] = c;
    int ci = c % n;
    int cj = c / n;
    for (int q = 0; q < 8; q++) {
      int k = wrapi(cj + OY[q], n) * n + wrapi(ci + OX[q], n);
      if (f->seen[k]) continue;
      f->seen[k] = 1;
      f->filled[k] = h[k] > f->filled[c] ? h[k] : f->filled[c] + 2e-3f * (0.1f + hash1(k, 5, salt));
      f->rec[k] = c;
      heap_push(f->filled[k], k);
    }
  }
  for (int k = 0; k < total; k++) {
    if (pinned[k]) continue;
    int ci = k % n;
    int cj = k / n;
    float best = 0.0f;
    int bk = -1;
    for (int q = 0; q < 8; q++) {
      int m = wrapi(cj + OY[q], n) * n + wrapi(ci + OX[q], n);
      if (f->filled[m] >= f->filled[k]) continue;
      float s = (f->filled[k] - f->filled[m]) / DIST[q];
      if (jitter > 0) s *= 1.0f + jitter * (hash1(k, q, salt) - 0.5f);
      if (s > best) {
        best = s;
        bk = m;
      }
    }
    if (bk >= 0) f->rec[k] = bk;
  }
  for (int k = 0; k < total; k++) f->area[k] = 1.0f;
  for (int o = total - 1; o >= 0; o--) {
    int c = f->order[o];
    if (f->rec[c] != c) f->area[f->rec[c]] += f->area[c];
  }
}

static float damX, damZ, damDirX, damDirZ;

static void raise_reservoir(void) {
  float px = DAM_X;
  float pz = DAM_Z;
  for (int pass = 0; pass < 2; pass++) {
    Line *l = pass ? &riverLines[DAM_COURSE] : &canyonLines[DAM_COURSE];
    int at = 0;
    float best = 1e9f;
    for (int i = 0; i < l->n; i++) {
      float d = pass ? hypotf(l->p[i].cx - px, l->p[i].cz - pz) : hypotf(l->p[i].x - px, l->p[i].z - pz);
      if (d < best) {
        best = d;
        at = i;
      }
    }
    float back = 0.0f;
    float foot = l->p[at + 1].level;
    for (int i = at; i >= 0 && l->p[i].level < DAM_CREST; i--) {
      float fill = smoothstepf(0.0f, 45.0f, DAM_CREST - l->p[i].level);
      l->p[i].level = DAM_CREST;
      l->p[i].river = mixf(l->p[i].river, l->p[i].floor - 8.0f, fill);
      if (i > 0) back += hypotf(l->p[i].x - l->p[i - 1].x, l->p[i].z - l->p[i - 1].z);
    }
    if (!pass) {
      px = l->p[at].x;
      pz = l->p[at].z;
      damX = px;
      damZ = pz;
      damDirX = l->p[at].dirx;
      damDirZ = l->p[at].dirz;
      fprintf(stderr, "dam %.0f %.0f %.4f %.4f %.1f %.1f\n", px, pz, l->p[at].dirx, l->p[at].dirz, DAM_CREST, foot);
    } else fprintf(stderr, "reservoir %.0f m\n", back);
  }
}

static void evolve(float *h, const float *target, const float *mount, const float *gorge, const unsigned char *pinned, int n, int iterations, float strength, int seed) {
  Flow f = make_flow(n);
  float cell = WORLD / n;
  float cellKm2 = cell * cell * 1e-6f;
  for (int it = 0; it < iterations; it++) {
    route(h, pinned, n, &f, seed + it, 0.5f);
    for (int o = 0; o < n * n; o++) {
      int c = f.order[o];
      if (pinned[c]) continue;
      int r = f.rec[c];
      float dist = (r % n != c % n && r / n != c / n) ? 1.41421f : 1.0f;
      float a = f.area[c] * cellKm2;
      float m = mount[c];
      float g = gorge[c];
      float cap = mixf(smoothstepf(0.015f, 0.25f, a), 1.0f, smoothstepf(0.0f, 0.35f, m) * (1.0f - g));
      cap = mixf(cap, smoothstepf(0.12f, 0.8f, a), g);
      float k = strength * mixf(2.6f, 1.15f, m) * powf(a, 0.46f) / (cell * dist) * mixf(0.12f, 1.0f, cap);
      float want = (target[c] + k * h[r]) / (1.0f + k);
      float slope = mixf(mixf(1.35f, 1.12f, m), 4.5f, g);
      want = fminf(want, h[r] + slope * cell * dist);
      h[c] = mixf(h[c], want, 0.6f);
    }
  }
  free_flow(f);
}

typedef struct {
  float *dist;
  float *level;
  float *floor;
  float *canyon;
  float *across;
} Field;

static Field make_field(int n) {
  Field f;
  f.dist = malloc(sizeof(float) * n * n);
  f.level = calloc(n * n, sizeof(float));
  f.floor = calloc(n * n, sizeof(float));
  f.canyon = calloc(n * n, sizeof(float));
  f.across = calloc(n * n, sizeof(float));
  for (int k = 0; k < n * n; k++) f.dist[k] = 1e9f;
  return f;
}

static void splat_line(Field *f, int n, const Line *line, float radius, int stride) {
  float cell = WORLD / n;
  int r = (int)(radius / cell) + 1;
  for (int q = 0; q < line->n; q += stride) {
    const Pt *p = &line->p[q];
    float fx = p->x / cell - 0.5f;
    float fz = p->z / cell - 0.5f;
    int ci = (int)roundf(fx);
    int cj = (int)roundf(fz);
    for (int y = -r; y <= r; y++) {
      for (int x = -r; x <= r; x++) {
        float dx = (ci + x - fx) * cell;
        float dz = (cj + y - fz) * cell;
        float d2 = dx * dx + dz * dz;
        if (d2 > radius * radius) continue;
        int k = wrapi(cj + y, n) * n + wrapi(ci + x, n);
        float d = sqrtf(d2);
        float adj = d - p->floor;
        if (adj >= f->dist[k]) continue;
        f->dist[k] = adj;
        f->level[k] = p->level;
        f->floor[k] = p->floor;
        f->canyon[k] = p->canyon;
        f->across[k] = d;
      }
    }
  }
}

static float LAYERS[64];
static int layerCount = 0;

static void build_layers(void) {
  float y = -200.0f;
  int k = 0;
  while (y < 4200.0f && k < 63) {
    LAYERS[k++] = y;
    y += 55.0f + 95.0f * hash1(k, 3, 777);
  }
  LAYERS[k] = y;
  layerCount = k;
}

static float terrace(float y, float sharp) {
  for (int k = 0; k < layerCount; k++) {
    if (y >= LAYERS[k] && y < LAYERS[k + 1]) {
      float t = (y - LAYERS[k]) / (LAYERS[k + 1] - LAYERS[k]);
      float cliff = 0.42f + 0.3f * hash1(k, 9, 778);
      float s = t < cliff ? t / cliff * 0.16f : 0.16f + (t - cliff) / (1.0f - cliff) * 0.84f;
      return LAYERS[k] + mixf(t, s, sharp) * (LAYERS[k + 1] - LAYERS[k]);
    }
  }
  return y;
}

static void gorge_mask(float *out, int n) {
  Field f = make_field(n);
  for (int c = 0; c < COURSE_COUNT; c++) splat_line(&f, n, &canyonLines[c], 1300.0f, 1);
  for (int k = 0; k < n * n; k++) out[k] = f.dist[k] < 1e8f ? smoothstepf(0.5f, 1.0f, f.canyon[k]) * smoothstepf(900.0f, 420.0f, f.dist[k]) : 0.0f;
  free(f.dist);
  free(f.level);
  free(f.floor);
  free(f.canyon);
  free(f.across);
}

static void carve(float *h, const Field *f, int n) {
  float cell = WORLD / n;
  for (int j = 0; j < n; j++) {
    for (int i = 0; i < n; i++) {
      int k = j * n + i;
      if (f->dist[k] > 1e8f) continue;
      float u = (i + 0.5f) / n;
      float v = (j + 0.5f) / n;
      float wob = 130.0f * fbm(u, v, 56, 4, 401, 0.55f) + 60.0f * ridged(u, v, 90, 3, 411) - 30.0f;
      float can = f->canyon[k];
      float alcove = 330.0f * fbm(u, v, 34, 4, 441, 0.5f) + 150.0f * (ridged(u, v, 62, 4, 451) - 0.55f);
      alcove += (95.0f * (ridged(u, v, 118, 3, 461) - 0.5f) + 60.0f * fbm(u, v, 210, 2, 471, 0.5f)) * smoothstepf(-20.0f, 60.0f, f->dist[k]);
      alcove = alcove > 0.0f ? 85.0f * tanhf(alcove / 85.0f) : 260.0f * tanhf(alcove / 260.0f);
      float d = f->dist[k] + mixf(wob * 1.6f, alcove * smoothstepf(-60.0f, 60.0f, f->dist[k]), can);
      float across = f->across[k];
      float floorRise = 3.0f + 14.0f * smoothstepf(0.35f, 1.0f, across / fmaxf(f->floor[k], 1.0f));
      float over = fmaxf(d, 0.0f);
      float steep = mixf(0.16f, 3.1f, can * can);
      float foot = mixf(0.12f, 0.55f, can);
      float footWidth = mixf(500.0f, 44.0f + 70.0f * fbm(u, v, 40, 2, 421, 0.5f), can);
      float rise = over < footWidth ? over * foot : footWidth * foot + (over - footWidth) * steep;
      float wall = f->level[k] + floorRise + rise;
      h[k] = smin(h[k], wall, mixf(60.0f, 26.0f, can));
      if (h[k] < f->level[k] + floorRise) h[k] = mixf(h[k], f->level[k] + floorRise, smoothstepf(30.0f, -60.0f, d));
    }
  }
}

static void flatten_base(float *h, int n) {
  float cell = WORLD / n;
  for (int j = 0; j < n; j++) {
    for (int i = 0; i < n; i++) {
      float x = (i + 0.5f) * cell;
      float z = (j + 0.5f) * cell;
      float d = base_dist(x, z);
      if (d > 3400.0f) continue;
      float u = x / WORLD;
      float v = z / WORLD;
      float lobe = d - 1230.0f;
      lobe = smin(lobe, hypotf(wrapd(x - 7950.0f), wrapd(z + 5900.0f)) - 1050.0f, 500.0f);
      lobe = smin(lobe, hypotf(wrapd(x - 10350.0f), wrapd(z + 6350.0f)) - 1000.0f, 500.0f);
      lobe = smin(lobe, hypotf(wrapd(x - 10050.0f), wrapd(z + 3950.0f)) - 620.0f, 450.0f);
      lobe += 520.0f * fbm(u, v, 21, 4, 611, 0.5f) + 90.0f * fbm(u, v, 90, 2, 612, 0.5f);
      float dw = 1230.0f + lobe;
      float plain = BASE_LEVEL + 1.6f * fbm(u, v, 60, 3, 601, 0.5f) + 6.0f * smoothstepf(820, 1250, d);
      float roof = plain + fmaxf(dw - 1230.0f, 0.0f) * 0.42f + fmaxf(dw - 1390.0f + 120.0f * fbm(u, v, 36, 2, 613, 0.5f), 0.0f) * 1.9f;
      int k = j * n + i;
      float low = fminf(h[k], roof);
      float t = 1.0f - smoothstepf(840, 1160, d);
      h[k] = mixf(low, plain, t);
    }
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

static void erode(float *h, int n, float unit, ErosionParams p, const float *hard, float *flow) {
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
        float amount = fminf((cap - sediment) * p.erode * (1.0f - 0.86f * hard[y0 * n + x0]), -dh);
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

static void thermal(float *h, int n, const float *talus, int iterations, float rate) {
  float *delta = calloc(n * n, sizeof(float));
  for (int it = 0; it < iterations; it++) {
    memset(delta, 0, sizeof(float) * n * n);
    for (int j = 0; j < n; j++) {
      for (int i = 0; i < n; i++) {
        float c = h[j * n + i];
        float best = 0.0f;
        int bk = -1;
        for (int k = 0; k < 8; k++) {
          float d = (c - h[wrapi(j + OY[k], n) * n + wrapi(i + OX[k], n)]) / DIST[k];
          if (d > best) {
            best = d;
            bk = k;
          }
        }
        float limit = talus[j * n + i];
        if (bk >= 0 && best > limit) {
          float move = (best - limit) * rate * DIST[bk];
          delta[j * n + i] -= move;
          delta[wrapi(j + OY[bk], n) * n + wrapi(i + OX[bk], n)] += move;
        }
      }
    }
    for (int k = 0; k < n * n; k++) h[k] += delta[k];
  }
  free(delta);
}

static void pin_water(float *h, unsigned char *pinned, int n) {
  float cell = WORLD / n;
  memset(pinned, 0, n * n);
  for (int c = 0; c < COURSE_COUNT; c++) {
    const Line *l = &riverLines[c];
    for (int i = 0; i < l->n; i++) {
      int x = wrapi((int)floorf(l->p[i].x / cell), n);
      int z = wrapi((int)floorf(l->p[i].z / cell), n);
      pinned[z * n + x] = 1;
      h[z * n + x] = l->p[i].level;
    }
  }
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++)
      for (int k = 0; k < LAKE_COUNT; k++)
        if (lake_field(k, (i + 0.5f) * cell, (j + 0.5f) * cell) > 0) {
          pinned[j * n + i] = 1;
          h[j * n + i] = LAKES[k].level;
        }
}

static void lake_shores(float *h, int n) {
  float cell = WORLD / n;
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++) {
      float x = (i + 0.5f) * cell;
      float z = (j + 0.5f) * cell;
      for (int k = 0; k < LAKE_COUNT; k++) {
        float f = lake_field(k, x, z);
        if (f < -1500.0f) continue;
        float *c = &h[j * n + i];
        float level = LAKES[k].level;
        if (f >= 0.0f) {
          *c = level;
          continue;
        }
        float u = x / WORLD;
        float v = z / WORLD;
        float soft = 0.05f + 0.42f * smoothstepf(-0.15f, 0.4f, fbm(u, v, 22, 3, 331, 0.5f));
        float roof = level + 1.0f + -f * soft + f * f * 0.0012f;
        *c = smin(*c, roof, 20.0f);
        if (*c < level + 1.0f) *c = level + 1.0f;
      }
    }
}

static void add_path(const int *cells, int n, const float *h, const float *area, float endLevel) {
  if (n < 55) return;
  float cellKm2 = CELL * CELL * 1e-6f;
  Pt *raw = calloc(n, sizeof(Pt));
  float px = (cells[0] % N + 0.5f) * CELL;
  float pz = (cells[0] / N + 0.5f) * CELL;
  float level = endLevel;
  for (int i = 0; i < n; i++) {
    float x = (cells[i] % N + 0.5f) * CELL;
    float z = (cells[i] / N + 0.5f) * CELL;
    px += wrapd(x - px);
    pz += wrapd(z - pz);
    float ground = h[cells[i]] - 1.2f;
    if (i > 0) level = fmaxf(level + 0.03f, ground);
    raw[i].x = px;
    raw[i].z = pz;
    raw[i].level = level;
    float a = area[cells[i]] * cellKm2;
    float taper = smoothstepf(0, 26, n - i);
    raw[i].river = clampf(11.0f + 2.7f * sqrtf(a), 15.5f, 27.0f) * mixf(0.75f, 1.0f, taper);
  }
  smooth_line(raw, n, 5);
  tangents(raw, n);
  for (int i = 0; i < n; i++) {
    float o = 34.0f * noise1(i * 0.11f + cells[0] % 977, 881) * smoothstepf(0, 12, i);
    raw[i].cx = -raw[i].dirz * o;
    raw[i].cz = raw[i].dirx * o;
  }
  for (int i = 0; i < n; i++) {
    raw[i].x += raw[i].cx;
    raw[i].z += raw[i].cz;
  }
  smooth_line(raw, n, 2);
  Pt *rev = malloc(sizeof(Pt) * n);
  for (int i = 0; i < n; i++) rev[i] = raw[n - 1 - i];
  free(raw);
  if (riverCount < 4096) riverLines[riverCount++] = respace(rev, n, 10.0f);
  free(rev);
}

typedef struct {
  int cell;
  float level;
} Seed;

static void trace_streams(const float *h, float minKm2) {
  unsigned char *pinned = malloc(N * N);
  float *work = malloc(sizeof(float) * N * N);
  memcpy(work, h, sizeof(float) * N * N);
  pin_water(work, pinned, N);
  for (int j = 0; j < N; j++)
    for (int i = 0; i < N; i++) {
      float d = base_dist((i + 0.5f) * CELL, (j + 0.5f) * CELL);
      if (d < 1300.0f && !pinned[j * N + i]) work[j * N + i] += 200.0f;
    }
  Flow f = make_flow(N);
  route(work, pinned, N, &f, 1, 0.0f);
  float minCells = minKm2 / (CELL * CELL * 1e-6f);
  int *cells = malloc(sizeof(int) * N * 8);
  Seed *stack = malloc(sizeof(Seed) * N * N / 16);
  int top = 0;
  for (int k = 0; k < N * N; k++) {
    if (!pinned[k]) continue;
    int ci = k % N;
    int cj = k / N;
    for (int q = 0; q < 8; q++) {
      int m = wrapi(cj + OY[q], N) * N + wrapi(ci + OX[q], N);
      if (pinned[m] || f.rec[m] != k || f.area[m] < minCells) continue;
      stack[top].cell = m;
      stack[top++].level = work[k];
    }
  }
  int made = 0;
  while (top > 0) {
    Seed s = stack[--top];
    int c = s.cell;
    int len = 0;
    float level = s.level;
    cells[len++] = f.rec[c];
    while (c >= 0 && len < N * 8 && base_dist((c % N + 0.5f) * CELL, (c / N + 0.5f) * CELL) > 1900.0f) {
      cells[len++] = c;
      level = fmaxf(level + 0.03f, h[c] - 1.2f);
      int ci = c % N;
      int cj = c / N;
      int next = -1;
      float best = minCells;
      for (int q = 0; q < 8; q++) {
        int m = wrapi(cj + OY[q], N) * N + wrapi(ci + OX[q], N);
        if (pinned[m] || f.rec[m] != c) continue;
        if (f.area[m] > best) {
          best = f.area[m];
          next = m;
        }
      }
      for (int q = 0; q < 8; q++) {
        int m = wrapi(cj + OY[q], N) * N + wrapi(ci + OX[q], N);
        if (m == next || pinned[m] || f.rec[m] != c || f.area[m] < minCells) continue;
        stack[top].cell = m;
        stack[top++].level = level;
      }
      c = next;
    }
    add_path(cells, len, h, f.area, s.level);
    made++;
  }
  fprintf(stderr, "streams %d, lines %d\n", made, riverCount);
  free(cells);
  free(stack);
  free(work);
  free(pinned);
  free_flow(f);
}

static void lay_water(float *h, float *water, float *fx, float *fz) {
  float *near = malloc(sizeof(float) * N * N);
  float *half = calloc(N * N, sizeof(float));
  unsigned char *trunk = calloc(N * N, 1);
  for (int k = 0; k < N * N; k++) {
    near[k] = 1e9f;
    water[k] = -1e9f;
    fx[k] = 0.0f;
    fz[k] = 0.0f;
  }
  for (int l = 0; l < riverCount; l++) {
    Line *line = &riverLines[l];
    for (int i = 0; i < line->n; i++) {
      int a = i > 12 ? i - 12 : 0;
      int b = i < line->n - 13 ? i + 12 : line->n - 1;
      float run = hypotf(line->p[b].x - line->p[a].x, line->p[b].z - line->p[a].z) + 1.0f;
      line->p[i].speed = fmaxf(line->p[a].level - line->p[b].level, 0.0f) / run;
    }
    int main = l < COURSE_COUNT;
    float radius = main ? 270.0f : 150.0f;
    int r = (int)(radius / CELL) + 1;
    for (int q = 0; q < line->n; q++) {
      const Pt *p = &line->p[q];
      float gx = p->x / CELL - 0.5f;
      float gz = p->z / CELL - 0.5f;
      int ci = (int)roundf(gx);
      int cj = (int)roundf(gz);
      for (int y = -r; y <= r; y++)
        for (int x = -r; x <= r; x++) {
          float dx = (ci + x - gx) * CELL;
          float dz = (cj + y - gz) * CELL;
          float d = sqrtf(dx * dx + dz * dz);
          if (d > radius) continue;
          int k = wrapi(cj + y, N) * N + wrapi(ci + x, N);
          if (l == DAM_COURSE && d < 280.0f) {
            float past = wrapd((ci + x + 0.5f) * CELL - damX) * damDirX + wrapd((cj + y + 0.5f) * CELL - damZ) * damDirZ;
            float reach = hypotf(wrapd(p->x - damX), wrapd(p->z - damZ));
            if (reach < 700.0f && (past > 0.0f) == (p->level >= DAM_CREST)) continue;
          }
          float adj = d - p->river;
          if (adj >= near[k]) continue;
          near[k] = adj;
          water[k] = p->level;
          half[k] = p->river;
          trunk[k] = main;
          float s = clampf(0.16f + 1.55f * sqrtf(p->speed), 0.0f, 1.0f);
          fx[k] = p->dirx * s;
          fz[k] = p->dirz * s;
        }
    }
  }
  for (int j = 0; j < N; j++) {
    for (int i = 0; i < N; i++) {
      int k = j * N + i;
      float x = (i + 0.5f) * CELL;
      float z = (j + 0.5f) * CELL;
      float u = x / WORLD;
      float v = z / WORLD;
      if (near[k] < 1e8f) {
        float edge = near[k] + 9.0f * fbm(u, v, 256, 2, 501, 0.5f) * smoothstepf(14, 30, half[k]);
        float bed = edge < 0 ? clampf(0.7f - edge * 0.16f, 0.0f, 1.6f + half[k] * 0.09f) : 0.0f;
        float bank = edge > 0 ? 0.35f + edge * 0.06f : 0.0f;
        float cut = water[k] - bed + bank;
        float wide = 58.0f + 150.0f * smoothstepf(-0.25f, 0.45f, fbm(u, v, 72, 3, 511, 0.5f));
        float t = smoothstepf(6.0f, trunk[k] ? wide : 50.0f, edge);
        float g = edge <= 0 ? water[k] - bed : mixf(cut, h[k], t);
        if (edge > 0) g = fmaxf(g, water[k] + 0.25f + edge * 0.03f);
        h[k] = g;
      }
      for (int l = 0; l < LAKE_COUNT; l++) {
        float f = lake_field(l, x, z);
        if (f < -420.0f) continue;
        float level = LAKES[l].level;
        float fade = smoothstepf(-40.0f, 160.0f, f);
        if (f > 0.0f) {
          float steep = 0.05f + 0.16f * smoothstepf(-0.2f, 0.4f, fbm(u, v, 30, 3, 341, 0.5f));
          float deep = clampf(f * steep, 0.0f, LAKES[l].depth * (0.75f + 0.25f * fbm(u, v, 40, 3, 351, 0.5f)));
          float g = level - fmaxf(deep, 0.15f);
          h[k] = near[k] < 0 ? fminf(h[k], g) : g;
          water[k] = level;
          fx[k] *= 1.0f - fade;
          fz[k] *= 1.0f - fade;
        } else {
          if (near[k] < 0 && water[k] >= level) continue;
          if (near[k] < 1e8f && water[k] > level + 3.0f) continue;
          water[k] = fmaxf(water[k], level);
          h[k] = fmaxf(h[k], water[k] + 0.2f - f * 0.012f);
        }
      }
    }
  }
  free(near);
  free(half);
  free(trunk);
}

static void bake_ao(const float *h, unsigned char *out, int stride) {
  const int dirs = 14;
  int m = N / stride;
  for (int j = 0; j < m; j++) {
    for (int i = 0; i < m; i++) {
      float cx = i * stride + (stride - 1) * 0.5f;
      float cy = j * stride + (stride - 1) * 0.5f;
      float h0 = sample_bilinear(h, N, cx, cy);
      float occ = 0.0f;
      for (int d = 0; d < dirs; d++) {
        float a = d * 6.2831853f / dirs + 0.3f;
        float dx = cosf(a);
        float dy = sinf(a);
        float best = 0.0f;
        float r = 1.0f;
        while (r < 130.0f) {
          float th = sample_bilinear(h, N, cx + dx * r, cy + dy * r);
          float tn = (th - h0) / (r * CELL);
          if (tn > best) best = tn;
          r *= 1.22f;
        }
        occ += best * best / (1.0f + best * best);
      }
      out[j * m + i] = (unsigned char)(clampf(1.0f - occ / dirs, 0, 1) * 255.0f + 0.5f);
    }
  }
}

static int cmpf(const void *a, const void *b) {
  float x = *(const float *)a;
  float y = *(const float *)b;
  return x < y ? -1 : x > y;
}

static void dump(const char *dir, const char *name, const void *data, size_t bytes) {
  char path[1024];
  snprintf(path, sizeof path, "%s/%s", dir, name);
  FILE *fp = fopen(path, "wb");
  fwrite(data, 1, bytes, fp);
  fclose(fp);
}

static void vegetation(const float *h, const float *water, const float *flow, unsigned char *out, unsigned char *geo, const float *canyon) {
  int m = N / 2;
  for (int j = 0; j < m; j++) {
    for (int i = 0; i < m; i++) {
      float cx = i * 2 + 0.5f;
      float cy = j * 2 + 0.5f;
      float x = (cx + 0.5f) * CELL;
      float z = (cy + 0.5f) * CELL;
      float u = x / WORLD;
      float v = z / WORLD;
      float h0 = sample_bilinear(h, N, cx, cy);
      float gx = (sample_bilinear(h, N, cx + 1, cy) - sample_bilinear(h, N, cx - 1, cy)) / (2 * CELL);
      float gy = (sample_bilinear(h, N, cx, cy + 1) - sample_bilinear(h, N, cx, cy - 1)) / (2 * CELL);
      float slope = sqrtf(gx * gx + gy * gy);
      float big = fbm(u, v, 18, 4, 701, 0.55f);
      float mid = fbm(u, v, 80, 3, 711, 0.55f);
      float fine = fbm(u, v, 300, 2, 721, 0.5f);
      float lap = 0.0f;
      for (int q = 0; q < 8; q++) lap += sample_bilinear(h, N, cx + OX[q] * 4, cy + OY[q] * 4);
      float hollow = clampf((lap / 8 - h0) / 22.0f, -1, 1);
      float north = -gy / (slope + 0.2f);
      float line = 1880.0f + 260.0f * big + 140.0f * mid + 90.0f * north;
      float low = smoothstepf(200.0f, 480.0f, h0);
      float desert = desert_at(x, z);
      float want = 0.36f + 1.2f * big + 0.3f * mid + 0.36f * hollow + 0.22f * north * smoothstepf(0.1f, 0.5f, slope);
      want += 0.3f * smoothstepf(0.16f, 0.45f, slope) - 0.13f * (1.0f - low);
      want += 0.16f * smoothstepf(900, 1500, h0);
      want = mixf(want, want * 0.35f - 0.42f, desert);
      float d = smoothstepf(0.16f, 0.46f, want + 0.12f * fine);
      float bank = -1e9f;
      for (int q = 0; q < 4; q++) bank = fmaxf(bank, water[(j * 2 + (q >> 1)) * N + i * 2 + (q & 1)] - h[(j * 2 + (q >> 1)) * N + i * 2 + (q & 1)]);
      float gallery = smoothstepf(-7.5f, -4.0f, bank) * smoothstepf(-0.7f, -1.7f, bank);
      gallery *= smoothstepf(-0.12f, 0.14f, fbm(u, v, 130, 3, 781, 0.5f) + 0.05f);
      d = fmaxf(d, gallery * mixf(0.85f, 0.6f, desert));
      d *= 1.0f - smoothstepf(0.72f, 1.05f, slope + 0.12f * mid);
      d *= 1.0f - smoothstepf(line - 260.0f, line, h0);
      float wx = 0.0f;
      for (int q = 0; q < 4; q++) {
        int k = (j * 2 + (q >> 1)) * N + i * 2 + (q & 1);
        float dep = water[k] - h[k];
        if (dep > wx) wx = dep;
        if (dep > -1.4f) wx = fmaxf(wx, 0.01f);
      }
      if (wx > 0.0f) d = 0.0f;
      float bd = base_dist(x, z);
      d *= smoothstepf(1050, 1300, bd + 160.0f * mid);
      out[j * m + i] = (unsigned char)(clampf(d, 0, 1) * 255.0f + 0.5f);
      float warm = 0.5f + 0.9f * fbm(u, v, 5, 3, 731, 0.5f);
      float ex = wrapd(x - 13000.0f);
      float ez = wrapd(z - 11500.0f);
      warm += 0.5f * desert + 0.4f * expf(-(ex * ex + ez * ez) / (2 * 6200.0f * 6200.0f)) - 0.35f * smoothstepf(1500, 2300, h0);
      geo[j * m + i] = (unsigned char)(clampf(warm, 0, 1) * 255.0f + 0.5f);
      (void)flow;
      (void)canyon;
    }
  }
}

int main(int argc, char **argv) {
  const char *outDir = argc > 1 ? argv[1] : ".";
  float dropScale = argc > 2 ? atof(argv[2]) : 1.0f;
  init_gradients();
  build_layers();
  build_courses();
  raise_reservoir();
  heap = malloc(sizeof(HeapItem) * (N * N + 16));
  float *h = NULL;
  float *mount = NULL;
  int prev = 0;
  int sizes[3] = {512, 1024, 2048};
  int steps[3] = {70, 26, 8};
  float *target = NULL;
  for (int s = 0; s < 3; s++) {
    int n = sizes[s];
    fprintf(stderr, "evolve %d\n", n);
    free(target);
    target = malloc(sizeof(float) * n * n);
    float *mt = malloc(sizeof(float) * n * n);
    macro_height(target, mt, n);
    float *next = malloc(sizeof(float) * n * n);
    if (h) resample(h, prev, next, n);
    else memcpy(next, target, sizeof(float) * n * n);
    free(h);
    free(mount);
    h = next;
    mount = mt;
    unsigned char *pinned = malloc(n * n);
    pin_water(h, pinned, n);
    float *gorge = malloc(sizeof(float) * n * n);
    gorge_mask(gorge, n);
    evolve(h, target, mount, gorge, pinned, n, steps[s], 520.0f, s * 1000);
    free(gorge);
    free(pinned);
    prev = n;
  }
  dump(outDir, "stage_evolved.raw", h, sizeof(float) * N * N);

  fprintf(stderr, "canyons\n");
  Field field = make_field(N);
  for (int c = 0; c < COURSE_COUNT; c++) splat_line(&field, N, &canyonLines[c], 1500.0f, 1);
  for (int j = 0; j < N; j++)
    for (int i = 0; i < N; i++) {
      float x = (i + 0.5f) * CELL;
      float z = (j + 0.5f) * CELL;
      float desert = desert_at(x, z);
      if (desert > 0.0f) h[j * N + i] += mesa_at(x, z, desert) * (1.0f - 0.8f * mount[j * N + i]);
    }
  carve(h, &field, N);
  flatten_base(h, N);
  lake_shores(h, N);
  float *talus = malloc(sizeof(float) * N * N);
  float *hard = malloc(sizeof(float) * N * N);
  for (int j = 0; j < N; j++) {
    for (int i = 0; i < N; i++) {
      int k = j * N + i;
      float u = (i + 0.5f) / N;
      float v = (j + 0.5f) / N;
      float near = field.dist[k] < 1e8f ? field.canyon[k] * smoothstepf(1100.0f, 500.0f, field.dist[k]) : 0.0f;
      float gx = (h[j * N + wrapi(i + 1, N)] - h[j * N + wrapi(i - 1, N)]) / (2 * CELL);
      float gy = (h[wrapi(j + 1, N) * N + i] - h[wrapi(j - 1, N) * N + i]) / (2 * CELL);
      float slope = sqrtf(gx * gx + gy * gy);
      float desert = desert_at((i + 0.5f) * CELL, (j + 0.5f) * CELL) * (1.0f - mount[k]);
      near = fmaxf(near, desert * 0.92f);
      float rocky = smoothstepf(0.5f, 1.0f, slope) * mixf(0.35f, 1.0f, near);
      float shift = 70.0f * fbm(u, v, 10, 3, 801, 0.5f) + 26.0f * fbm(u, v, 60, 2, 811, 0.5f);
      target[k] = mixf(h[k], terrace(h[k] + shift, 0.9f) - shift, rocky * 0.85f);
      talus[k] = mixf(mixf(1.0f, 1.25f, mount[k]), 3.6f, near) * CELL;
      hard[k] = clampf(near * (0.85f + 0.5f * fbm(u, v, 44, 3, 821, 0.5f)), 0.0f, 1.0f);
    }
  }
  memcpy(h, target, sizeof(float) * N * N);
  float *before = malloc(sizeof(float) * N * N);
  float *flow = calloc(N * N, sizeof(float));
  thermal(h, N, talus, 5, 0.25f);
  memcpy(before, h, sizeof(float) * N * N);
  fprintf(stderr, "erosion\n");
  ErosionParams fine = {(int)(2200000 * dropScale), 80, 2, 0.1f, 7.0f, 0.002f, 0.42f, 0.09f, 0.02f, 9.0f};
  erode(h, N, CELL * 40.0f, fine, hard, flow);
  for (int k = 0; k < N * N; k++) {
    float d = h[k] - before[k];
    float up = mixf(70.0f, 15.0f, hard[k]);
    float down = mixf(110.0f, 42.0f, hard[k]);
    h[k] = before[k] + (d > 0 ? up * tanhf(d / up) : down * tanhf(d / down));
  }
  for (int k = 0; k < N * N; k++) talus[k] *= 1.12f;
  thermal(h, N, talus, 3, 0.2f);
  for (int k = 0; k < N * N; k++) {
    if (field.dist[k] > 0.0f) continue;
    float ku = (k % N + 0.5f) / N;
    float kv = (k / N + 0.5f) / N;
    float keep = smoothstepf(10.0f, -120.0f, field.dist[k] + 110.0f * fbm(ku, kv, 70, 3, 431, 0.5f));
    if (keep <= 0) continue;
    float rise = field.level[k] + 3.0f + 14.0f * smoothstepf(0.35f, 1.0f, field.across[k] / fmaxf(field.floor[k], 1.0f));
    float extra = h[k] - rise;
    float soft = extra > 6.0f ? 6.0f + (extra - 6.0f) * 0.12f : fmaxf(extra, -2.0f);
    h[k] = mixf(h[k], rise + soft, keep);
  }
  flatten_base(h, N);
  lake_shores(h, N);
  fprintf(stderr, "water\n");
  trace_streams(h, 1.9f);
  float *water = malloc(sizeof(float) * N * N);
  float *fx = malloc(sizeof(float) * N * N);
  float *fz = malloc(sizeof(float) * N * N);
  lay_water(h, water, fx, fz);

  float lo = 1e9f;
  float hi = -1e9f;
  for (int k = 0; k < N * N; k++) {
    h[k] = clampf(h[k], 0.0f, MAXH);
    lo = fminf(lo, h[k]);
    hi = fmaxf(hi, h[k]);
  }
  fprintf(stderr, "height range %.1f %.1f\n", lo, hi);

  uint16_t *u16 = malloc(sizeof(uint16_t) * N * N);
  unsigned char *depth = malloc(N * N);
  for (int k = 0; k < N * N; k++) {
    float d = clampf(water[k] - h[k], -31.75f, 31.75f);
    float deep = water[k] - h[k];
    int code = (int)roundf(d * 4.0f) + 128;
    if (deep > 0 && code <= 128) code = 129;
    depth[k] = (unsigned char)(code < 1 ? 1 : code > 255 ? 255 : code);
    float surface = depth[k] > 128 ? water[k] : h[k];
    u16[k] = (uint16_t)(surface / MAXH * 65535.0f + 0.5f);
  }
  dump(outDir, "height_u16.raw", u16, sizeof(uint16_t) * N * N);
  dump(outDir, "depth_u8.raw", depth, N * N);
  if (argc > 3) return 0;

  int m = N / 2;
  unsigned char *plane = malloc(m * m);
  fprintf(stderr, "ao\n");
  bake_ao(h, plane, 2);
  dump(outDir, "ao_u8.raw", plane, m * m);

  float *sorted = malloc(sizeof(float) * N * N);
  memcpy(sorted, flow, sizeof(float) * N * N);
  qsort(sorted, N * N, sizeof(float), cmpf);
  float p999 = sorted[(int)(N * N * 0.999)];
  float p80 = sorted[(int)(N * N * 0.8)];
  float *small = malloc(sizeof(float) * m * m);
  resample(flow, N, small, m);
  for (int k = 0; k < m * m; k++) {
    float f = logf(1.0f + fmaxf(small[k] - p80, 0.0f)) / logf(1.0f + p999 - p80);
    plane[k] = (unsigned char)(clampf(f, 0, 1) * 255.0f + 0.5f);
  }
  dump(outDir, "flow_u8.raw", plane, m * m);
  for (int k = 0; k < N * N; k++) before[k] = h[k] - before[k];
  resample(before, N, small, m);
  for (int k = 0; k < m * m; k++) plane[k] = (unsigned char)(clampf(0.5f + small[k] / 100.0f, 0, 1) * 255.0f + 0.5f);
  dump(outDir, "delta_u8.raw", plane, m * m);
  unsigned char *geo = malloc(m * m);
  vegetation(h, water, flow, plane, geo, field.canyon);
  dump(outDir, "forest_u8.raw", plane, m * m);
  dump(outDir, "geo_u8.raw", geo, m * m);
  int q = 512;
  unsigned char *zone = malloc(q * q * 2);
  for (int j = 0; j < q; j++)
    for (int i = 0; i < q; i++) {
      float x = (i + 0.5f) * WORLD / q;
      float z = (j + 0.5f) * WORLD / q;
      zone[j * q + i] = (unsigned char)(clampf(0.5f + 0.5f * desert_at(x, z) - 0.5f * cold_at(x, z), 0, 1) * 254.0f + 0.5f);
      zone[q * q + j * q + i] = (unsigned char)(clampf(autumn_at(x, z), 0, 1) * 255.0f + 0.5f);
    }
  dump(outDir, "zone_u8.raw", zone, q * q * 2);
  float *sx = malloc(sizeof(float) * m * m);
  float *sz = malloc(sizeof(float) * m * m);
  resample(fx, N, sx, m);
  resample(fz, N, sz, m);
  unsigned char *dir = malloc(m * m * 2);
  for (int k = 0; k < m * m; k++) {
    dir[k] = (unsigned char)(clampf(sx[k] * 0.5f + 0.5f, 0, 1) * 254.0f + 0.5f);
    dir[m * m + k] = (unsigned char)(clampf(sz[k] * 0.5f + 0.5f, 0, 1) * 254.0f + 0.5f);
  }
  dump(outDir, "stream_u8.raw", dir, m * m * 2);
  fprintf(stderr, "done\n");
  return 0;
}
