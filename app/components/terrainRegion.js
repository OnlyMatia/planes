export const regionGLSL = `
uniform sampler2D regionTex;
uniform sampler2D roadTex;
uniform vec3 villages[16];

vec3 climateAt(vec2 xz) {
  vec3 r = textureLod(regionTex, xz / worldSize, 0.0).rgb;
  float s = (r.r * 1.003937 - 0.5) * 2.0;
  return vec3(clamp(s, 0.0, 1.0), clamp(-s, 0.0, 1.0), r.g);
}

float regionHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float roadDistance(vec2 xz) {
  vec2 r = textureLod(roadTex, xz / worldSize, 0.0).rg;
  float loose = (1.0 - r.g) * 31.875;
  return loose < 17.0 ? abs(r.r * 255.0 - 128.0) * 0.25 : loose;
}

struct Parcel {
  float inside;
  float id;
  float edge;
  vec2 local;
  vec2 snap;
};

Parcel parcelAt(vec2 xz) {
  Parcel p;
  p.inside = 0.0;
  p.id = 0.0;
  p.edge = 100.0;
  p.local = vec2(0.0);
  p.snap = xz;
  float key = texelFetch(regionTex, ivec2(mod(floor(xz / worldSize * 512.0), 512.0)), 0).a * 255.0 + 0.5;
  if (key < 1.0) return p;
  int k = int(key) - 1;
  vec3 v = villages[k];
  vec2 d = xz - v.xy;
  d -= worldSize * floor(d / worldSize + 0.5);
  float c = cos(v.z);
  float s = sin(v.z);
  vec2 q = vec2(d.x * c + d.y * s, -d.x * s + d.y * c);
  float deep = 112.0;
  float row = floor(q.y / deep);
  float wide = 58.0 + 96.0 * regionHash(vec2(row + 41.0, float(k) + 3.0));
  float shift = regionHash(vec2(row + 71.0, float(k) + 9.0)) * wide;
  float col = floor((q.x + shift) / wide);
  vec2 mid = vec2((col + 0.5) * wide - shift, (row + 0.5) * deep);
  vec2 world = v.xy + vec2(mid.x * c - mid.y * s, mid.x * s + mid.y * c);
  if (textureLod(regionTex, world / worldSize, 0.0).b < 0.5) return p;
  vec2 o = q - mid;
  vec2 gap = vec2(wide, deep) * 0.5 - abs(o);
  p.inside = 1.0;
  p.id = regionHash(vec2(col + 17.0 * float(k), row + 5.0));
  p.edge = min(gap.x, gap.y);
  p.local = regionHash(vec2(col, row + 31.0)) > 0.5 ? o : o.yx;
  vec2 e = gap.x < gap.y ? vec2(sign(o.x) * wide * 0.5, o.y) : vec2(o.x, sign(o.y) * deep * 0.5);
  e += mid;
  p.snap = v.xy + vec2(e.x * c - e.y * s, e.x * s + e.y * c);
  p.snap += worldSize * floor((xz - p.snap) / worldSize + 0.5);
  return p;
}`;
