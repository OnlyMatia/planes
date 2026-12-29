import { cloudDensityGLSL } from './cloudParams.js';
import { skyGLSL } from './sky.js';
import { FOREST } from './terrain.js';
import { battleClearGLSL } from './battleClear.js';
import { fieldShadowGLSL } from './fieldShadow.js';
import { digGLSL } from './infantryDig.js';
import { terrainShadowGLSL } from './terrainShadow.js';
import { craterGLSL, craterShadeGLSL } from './terrainCraters.js';
import { regionGLSL } from './terrainRegion.js';
import { STRATA_SPAN } from './terrainTextures.js';

export const cloudShadowGLSL = `
${cloudDensityGLSL}
uniform float cloudShadowAmount;

float cloudShadow(vec3 p) {
  if (cloudShadowAmount <= 0.0) return 1.0;
  float od = 0.0;
  for (int i = 0; i < 3; i++) {
    float y = mix(CLOUD_BOTTOM + 250.0, CLOUD_TOP - 900.0, (float(i) + 0.5) / 3.0);
    vec3 q = p + scatterSun * ((y - p.y) / max(scatterSun.y, 0.16));
    od += cloudDensity(q, false);
  }
  return mix(1.0, exp(-od * 1.7), cloudShadowAmount * 0.85);
}`;

export function terrainVertex(grid) {
  return `
precision highp sampler2DArray;
uniform sampler2D heightTex;
uniform sampler2DArray matA;
uniform float cell;
uniform vec2 center;
uniform vec3 camPos;
uniform float worldSize;
uniform float texelSize;
varying vec3 vWorld;
varying vec3 vRender;
varying vec3 vAirT;
varying vec3 vAirL;
varying float vCloud;
varying vec2 vPlan;

${skyGLSL}
${cloudShadowGLSL}

${craterGLSL}
${battleClearGLSL}
${digGLSL}

vec2 groundWater(vec2 p, float lod) {
  return textureLod(heightTex, p / worldSize, lod).rg;
}

vec2 groundFine(vec2 p) {
  vec2 size = vec2(textureSize(heightTex, 0));
  vec2 q = p / texelSize - 0.5;
  vec2 i = floor(q);
  vec2 f = q - i;
  ivec2 a = ivec2(mod(i, size));
  ivec2 b = ivec2(mod(i + 1.0, size));
  vec2 low = mix(texelFetch(heightTex, a, 0).rg, texelFetch(heightTex, ivec2(b.x, a.y), 0).rg, f.x);
  vec2 high = mix(texelFetch(heightTex, ivec2(a.x, b.y), 0).rg, texelFetch(heightTex, b, 0).rg, f.x);
  return mix(low, high, f.y);
}

void main() {
  vec2 grid = vec2(position.x, -position.y);
  vec2 w = center + grid * cell;
  vec2 rel = abs(w - camPos.xz) / (${(grid / 2).toFixed(1)} * cell);
  float m = clamp((max(rel.x, rel.y) - 0.72) / 0.18, 0.0, 1.0);
  vec2 odd = mod(grid, 2.0);
  w -= odd * cell * m;
  float lod = max(log2(cell / texelSize) + m, 0.0);
  vPlan = w;
  vec2 gw = cell < 4.0 ? groundFine(w) : groundWater(w, lod);
  if (digOn > 0.5 && cell < 45.0) gw.x += digRead(w, max(log2(cell / 0.5) + m, 0.0)).x;
  if (dentCount > 0.5 && cell < 90.0) gw.x += dentHeight(w, cell);
  vec3 world = vec3(w.x, max(gw.x, gw.y), w.y);
  #ifdef CRAGS
  float reach = 1.0 - smoothstep(650.0, 1050.0, max(abs(w.x - camPos.x), abs(w.y - camPos.z)));
  if (reach > 0.0 && cell < 30.0) {
    float e = texelSize;
    vec3 n = normalize(vec3(groundWater(w - vec2(e, 0.0), 0.0).x - groundWater(w + vec2(e, 0.0), 0.0).x, 2.0 * e, groundWater(w - vec2(0.0, e), 0.0).x - groundWater(w + vec2(0.0, e), 0.0).x));
    float steep = smoothstep(0.55, 1.3, length(n.xz) / n.y) * reach * step(gw.y, gw.x - 2.0);
    if (steep > 0.0) {
      vec2 a = abs(n.xz);
      float k = a.x / (a.x + a.y + 1e-4);
      k = smoothstep(0.35, 0.65, k);
      vec4 tall = vec4(1.0, 0.42, 1.0, 0.42);
      float rx = textureLod(matA, vec3(world.zy * tall.xy / 262.0, 2.0), 4.5).a * 0.78 + textureLod(matA, vec3(world.zy / 131.0, 2.0), 5.0).a * 0.22;
      float rz = textureLod(matA, vec3(world.xy * tall.zw / 262.0, 2.0), 4.5).a * 0.78 + textureLod(matA, vec3(world.xy / 131.0, 2.0), 5.0).a * 0.22;
      float bulge = mix(rz, rx, k) - 0.5;
      world += vec3(n.x, n.y * 0.2, n.z) * bulge * 26.0 * steep;
    }
  }
  #endif
  vec2 off = w - camPos.xz;
  vec3 render = world;
  render.y -= dot(off, off) / 12720000.0;
  vWorld = world;
  vRender = render;
  vCloud = cloudShadow(world);
  vAirL = aerialPerspective(camPos, render, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(render, 1.0);
}`;
}

const waterGLSL = `
float rippleHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 rainRings(vec2 p) {
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 0.9 : 1.55) + float(k) * 17.3;
    vec2 c = floor(q);
    float r = rippleHash(c + float(k) * 7.0);
    float age = fract(envTime * (0.85 + 0.5 * r) + r * 11.0);
    float cycle = floor(envTime * (0.85 + 0.5 * r) + r * 11.0);
    vec2 o = q - c - 0.5 - (vec2(rippleHash(c + cycle * 1.7), rippleHash(c - cycle * 2.3)) - 0.5) * 0.5;
    float d = length(o);
    float x = (d - age * 0.42) * 34.0;
    sum += o / max(d, 1e-3) * sin(x) * exp(-x * x * 0.12) * (1.0 - age);
  }
  return sum;
}

vec2 waveSlope(vec2 p, float tile, vec2 dx, vec2 dy) {
  vec3 n = textureGrad(matN, vec3(p / tile, 6.0), dx / tile, dy / tile).xyz * 2.0 - 1.0;
  return n.xy;
}

vec3 landColor(vec3 p, vec2 gw) {
  float forest = textureLod(forestTex, p.xz / worldSize, 2.0).r;
  float light = textureLod(mapsTex, p.xz / worldSize, 2.0).r;
  float gx = textureLod(heightTex, (p.xz + vec2(60.0, 0.0)) / worldSize, 1.5).r - textureLod(heightTex, (p.xz - vec2(60.0, 0.0)) / worldSize, 1.5).r;
  float gz = textureLod(heightTex, (p.xz + vec2(0.0, 60.0)) / worldSize, 1.5).r - textureLod(heightTex, (p.xz - vec2(0.0, 60.0)) / worldSize, 1.5).r;
  vec3 n = normalize(vec3(-gx, 120.0, -gz));
  vec3 tone = mix(vec3(0.075, 0.085, 0.045), vec3(0.17, 0.155, 0.13), smoothstep(0.86, 0.68, n.y));
  tone = mix(tone, vec3(0.03, 0.045, 0.02), forest);
  tone = mix(tone, vec3(0.7, 0.73, 0.78), smoothstep(2200.0, 2500.0, gw.x) * smoothstep(0.55, 0.75, n.y));
  float lit = terrainShadow(vec3(p.x, gw.x + 4.0, p.z)) * vCloud * max(dot(n, scatterSun), 0.0);
  return tone * (lightIrradiance(gw.x) * 0.3183 * lit + mix(ambGround, ambSky, n.y * 0.5 + 0.5) * 2.5 * (0.4 + 0.6 * light));
}

vec3 skyAt(vec3 d) {
  return textureLod(skyLut, skyLutUv(d), 0.0).rgb;
}

vec3 mirror(vec3 p, vec3 r, float ao) {
  vec3 sky = skyAt(r) + vec3(0.5, 0.55, 0.7) * envFlash * 0.4;
  #if REFLECT_STEPS > 0
  float t = 24.0;
  float grow = REFLECT_STEPS > 9 ? 1.62 : 2.1;
  float hit = 0.0;
  vec3 at = p;
  vec2 atGround = vec2(0.0);
  for (int i = 0; i < REFLECT_STEPS; i++) {
    vec3 q = p + r * t;
    if (q.y > ${(3600).toFixed(1)}) break;
    vec2 gw = textureLod(heightTex, q.xz / worldSize, clamp(log2(t / 260.0), 0.0, 4.0)).rg;
    float over = max(gw.x, gw.y) - q.y;
    if (over > 0.0) {
      hit = clamp(over / (t * 0.05 + 3.0), 0.0, 1.0);
      at = q;
      atGround = gw;
      if (hit > 0.6) {
        hit = 1.0;
        break;
      }
    }
    t *= grow;
  }
  if (hit <= 0.0) return sky;
  vec3 keep;
  vec3 air = aerialPerspective(p, at, keep);
  return mix(sky, landColor(at, atGround) * keep + air, hit);
  #else
  float open = smoothstep(0.0, 0.05 + (1.0 - ao) * 1.3, r.y);
  vec3 shade = mix(vec3(0.09, 0.09, 0.06), vec3(0.03, 0.045, 0.02), 0.5) * (ambSky * 2.5 + lightIrradiance(p.y) * 0.06);
  return mix(shade, sky, open);
  #endif
}

vec4 shadeWater(float depth, vec2 stream, float fall, vec3 V, float dist, float shadow, float ao, float footprint, vec2 dx, vec2 dy, out vec3 body) {
  vec2 xz = vWorld.xz;
  float speed = length(stream);
  vec2 dir = speed > 0.02 ? stream / speed : vec2(0.8, 0.6);
  float river = smoothstep(0.08, 0.24, speed);
  float t = envTime;
  float storm = rainAmount;
  float gust = 0.62 + 0.38 * textureGrad(matA, vec3(xz / 1450.0 + t * 0.0016, 6.0), dx / 1450.0, dy / 1450.0).g + storm * 0.7;
  float open = smoothstep(0.1, 3.5, depth);

  vec2 slope = vec2(0.0);
  slope += waveSlope(xz + vec2(3.1, 1.7) * t, 118.0, dx, dy) * 0.26 * open;
  slope += waveSlope(turnA(xz) + vec2(-2.3, 1.4) * t, 47.0, dx, dy).yx * 0.55;
  vec2 lakeFine = waveSlope(turnB(xz) + vec2(1.3, 1.1) * t, 15.0, dx, dy);
  slope += lakeFine * 0.55 * (1.0 - river);
  slope *= mix(0.62, 0.35, river) * gust;
  float foam = 0.0;
  float churn = 0.0;
  if (river > 0.0) {
    float phase = t * 0.31;
    float a = fract(phase);
    float b = fract(phase + 0.5);
    float w = abs(a * 2.0 - 1.0);
    vec2 along = dir * (1.6 + speed * 11.0) / 0.31;
    vec2 pa = xz - along * (a - 0.5);
    vec2 pb = xz - along * (b - 0.5) + 7.7;
    vec2 s = mix(waveSlope(pa, 23.0, dx, dy), waveSlope(pb, 23.0, dx, dy), w);
    s += mix(waveSlope(turnB(pa), 8.6, dx, dy), waveSlope(turnB(pb), 8.6, dx, dy), w) * 0.7;
    slope += s * (0.45 + 1.5 * speed) * river;
    vec3 fa = textureGrad(matA, vec3(pa / 33.0, 6.0), dx / 33.0, dy / 33.0).rgb;
    vec3 fb = textureGrad(matA, vec3(pb / 33.0, 6.0), dx / 33.0, dy / 33.0).rgb;
    vec3 f = mix(fa, fb, w);
    churn = f.g;
    float rapid = smoothstep(0.62, 1.3, speed + fall * 0.5 + (f.g - 0.5) * 0.7);
    foam = smoothstep(0.62 - rapid * 0.62, 1.05 - rapid * 0.55, f.r * 0.7 + f.b * 0.25 + f.g * 0.2) * smoothstep(0.02, 0.35, rapid);
    vec2 sheet = vec2((xz.x + xz.y) / 26.0, (vWorld.y + t * 24.0) / 190.0);
    float veil = sqrt(textureLod(matA, vec3(sheet, 6.0), max(log2(footprint * 20.0), 0.0)).g);
    foam = max(foam, smoothstep(0.28, 0.85, fall) * (0.35 + 0.65 * smoothstep(0.38, 0.95, veil * 0.85 + f.r * 0.45)));
  }
  float lap = 0.14 + 0.1 * sin(t * 0.9 + xz.x * 0.11 + xz.y * 0.07);
  vec2 lace = textureGrad(matA, vec3(xz / 19.0, 6.0), dx / 19.0, dy / 19.0).rb;
  foam = max(foam, smoothstep(lap + 0.2, lap, depth) * smoothstep(0.5, 0.95, lace.x + 0.25 * lace.y + 0.25 * gust - 0.2) * 0.42);
  float nearRain = storm > 0.01 ? storm * (1.0 - smoothstep(60.0, 220.0, dist)) : 0.0;
  if (nearRain > 0.0) slope += rainRings(xz) * 0.5 * nearRain;

  float calm = 1.0 / (1.0 + footprint * 0.35);
  float variance = 0.0011 + (0.0045 * gust + 0.012 * speed * river + 0.01 * storm) * (1.0 - calm * 0.75);
  vec3 n = normalize(vec3(slope.x * 0.34, 1.0, slope.y * 0.34));
  float nv = max(dot(n, V), 0.015);
  float sigma = sqrt(variance);
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  vec3 r = reflect(-V, n);
  r.y = abs(r.y) + 0.006;
  r = normalize(r);
  vec3 reflected = mirror(vWorld, r, ao);

  vec3 irr = lightIrradiance(vWorld.y);
  float up = max(scatterSun.y, 0.0);
  vec3 sunOn = irr * up * shadow;
  vec3 soft = ambSky * 2.5 * (0.45 + 0.55 * ao);
  float refracted = sqrt(1.0 - (1.0 - nv * nv) / 1.77);
  vec3 absorb = mix(vec3(0.42, 0.075, 0.082), vec3(0.5, 0.13, 0.17), clamp(storm + river * 0.35, 0.0, 1.0));
  float path = depth * (1.0 / max(refracted, 0.35) + 1.25 / max(up, 0.45));
  vec3 T = exp(-absorb * path);
  vec2 bedAt = xz - V.xz / max(V.y, 0.3) * min(depth, 4.0) * 0.4 + slope * min(depth, 2.0) * 0.6;
  vec4 bed = textureGrad(matA, vec3(bedAt / 27.0, 4.0), dx / 27.0, dy / 27.0);
  vec3 ground = bed.rgb * mix(vec3(0.42, 0.4, 0.31), vec3(0.24, 0.28, 0.2), smoothstep(0.2, 2.4, depth));
  vec3 glow = mix(vec3(0.0125, 0.036, 0.03), vec3(0.004, 0.017, 0.024), smoothstep(1.5, 20.0, depth));
  glow = mix(glow, vec3(0.034, 0.05, 0.043), clamp(storm * 0.5 + river * speed * 0.35, 0.0, 1.0));
  vec3 lit = sunOn * 0.3183 + soft;
  body = ground * lit * T + glow * lit * (1.0 - T);
  vec3 color = mix(body, reflected, F);

  vec3 H = normalize(V + scatterSun);
  vec2 hs = vec2(H.x, H.z) / max(H.y, 0.05) - n.xz / n.y;
  float d = exp(-dot(hs, hs) / (2.0 * variance)) / (6.2832 * variance * H.y * H.y * H.y * H.y);
  float fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  color += irr * shadow * min(fh * d / (4.0 * max(nv, 0.12)), 26.0) * smoothstep(0.0, 0.03, scatterSun.y);

  vec3 white = vec3(0.5, 0.54, 0.56) * (irr * max(dot(n, scatterSun), 0.12) * shadow * 0.3183 + soft);
  foam = clamp(foam, 0.0, 1.0);
  color = mix(color, white, foam * 0.92);
  return vec4(color, foam);
}`;

export const terrainFragment = `
precision highp sampler2DArray;
uniform sampler2D heightTex;
uniform sampler2D mapsTex;
uniform sampler2D landTex;
uniform sampler2D forestTex;
uniform sampler2D strataTex;
uniform sampler2DArray matA;
uniform sampler2DArray matN;
uniform vec3 camPos;
uniform float worldSize;
uniform float texelSize;
uniform vec2 innerCenter;
uniform float innerHalf;
uniform float treeFar;
varying vec3 vWorld;
varying vec3 vRender;
varying vec3 vAirT;
varying vec3 vAirL;
varying float vCloud;
varying vec2 vPlan;
uniform float pixelAngle;

${skyGLSL}
${terrainShadowGLSL}
${fieldShadowGLSL}
${regionGLSL}
${craterGLSL}
${craterShadeGLSL}
${battleClearGLSL}
${digGLSL}

vec2 turnA(vec2 p) {
  return vec2(p.x * 0.7986 - p.y * 0.6018, p.x * 0.6018 + p.y * 0.7986);
}

vec2 turnB(vec2 p) {
  return vec2(p.x * 0.3420 - p.y * 0.9397, p.x * 0.9397 + p.y * 0.3420);
}

${waterGLSL}

struct Ground {
  vec4 a;
  vec3 n;
};

void octave(float layer, vec2 p, vec2 dx, vec2 dy, float tile, float k, float spin, out vec4 a, out vec3 n) {
  float t = tile * exp2(2.0 * k);
  float ang = k * spin;
  float c = cos(ang);
  float s = sin(ang);
  mat2 m = mat2(c, -s, s, c);
  vec2 uv = m * p / t + k * vec2(0.37, 0.61);
  vec2 gx = m * dx / t;
  vec2 gy = m * dy / t;
  a = textureGrad(matA, vec3(uv, layer), gx, gy);
  vec3 q = textureGrad(matN, vec3(uv, layer), gx, gy).xyz;
  vec2 xy = q.xy * 2.0 - 1.0;
  n = vec3(c * xy.x + s * xy.y, -s * xy.x + c * xy.y, q.z);
}

Ground material(float layer, vec2 p, vec2 dx, vec2 dy, float tile, float fp, float spin, float keep) {
  float L = max(log2(fp * 1024.0 / tile) * 0.5 - 0.6, 0.0);
  float k = min(floor(L), 5.0);
  float f = smoothstep(0.3, 0.9, L - k);
  Ground g;
  keep = max(keep, 0.2);
  vec4 mean = textureLod(matA, vec3(0.5, 0.5, layer), 10.0);
  octave(layer, p, dx, dy, tile, k, spin, g.a, g.n);
  #ifdef BLEND_OCTAVES
  if (f > 0.02) {
    vec4 a2;
    vec3 n2;
    octave(layer, p, dx, dy, tile, k + 1.0, spin, a2, n2);
    float u = sqrt(1.0 - f);
    float v = sqrt(f);
    g.a = mean + (g.a - mean) * u * mix(keep, 1.0, step(k, 0.5)) + (a2 - mean) * v * keep;
    g.n = vec3(g.n.xy * u + n2.xy * v, mix(g.n.z, n2.z, f));
  } else {
    g.a = mean + (g.a - mean) * mix(keep, 1.0, step(k, 0.5));
  }
  g.a = max(g.a, vec4(0.0));
  #endif
  return g;
}

vec2 smoothGroundWater(vec2 xz) {
  vec2 size = vec2(worldSize / texelSize);
  vec2 p = xz / texelSize - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 a = (i + w1 / g0 - 0.5) / size;
  vec2 b = (i + w3 / g1 + 1.5) / size;
  return (textureLod(heightTex, vec2(a.x, a.y), 0.0).rg * g0.x + textureLod(heightTex, vec2(b.x, a.y), 0.0).rg * g1.x) * g0.y
    + (textureLod(heightTex, vec2(a.x, b.y), 0.0).rg * g0.x + textureLod(heightTex, vec2(b.x, b.y), 0.0).rg * g1.x) * g1.y;
}

void main() {
  if (innerHalf > 0.0) {
    vec2 dd = abs(vPlan - innerCenter);
    if (max(dd.x, dd.y) < innerHalf) discard;
  }
  vec2 xz = vWorld.xz;
  vec2 uv = xz / worldSize;
  vec3 dPx = dFdx(vWorld);
  vec3 dPy = dFdy(vWorld);
  vec2 dx = dPx.xz;
  vec2 dy = dPy.xz;
  vec3 toCam = camPos - vRender;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float footprint = max(min(max(length(dPx), length(dPy)), dist * pixelAngle * 24.0), 1e-3);

  float nl = max(log2(footprint / texelSize), 0.0);
  float e = texelSize * exp2(nl);
  vec2 sL = textureLod(heightTex, (xz - vec2(e, 0.0)) / worldSize, nl).rg;
  vec2 sR = textureLod(heightTex, (xz + vec2(e, 0.0)) / worldSize, nl).rg;
  vec2 sD = textureLod(heightTex, (xz - vec2(0.0, e)) / worldSize, nl).rg;
  vec2 sU = textureLod(heightTex, (xz + vec2(0.0, e)) / worldSize, nl).rg;
  vec3 N = normalize(vec3(sL.x - sR.x, 2.0 * e, sD.x - sU.x));
  float tan1 = length(N.xz) / N.y;
  float slab = abs(dPx.y) + abs(dPy.y) + 0.001;
  float graze = max(dot(N, V), 0.0);
  float fine = max(dist * pixelAngle / sqrt(max(graze, 0.1)), 1e-3);
  float crisp = mix(0.4, 1.0, smoothstep(0.03, 0.34, graze));

  vec3 maps = texture(mapsTex, uv).rgb;
  vec3 land = texture(landTex, uv).rgb;
  float forest = texture(forestTex, uv).r * ${(255 / 252).toFixed(6)};
  float ao = maps.r;
  float flow = maps.g;
  float delta = (maps.b - 0.502) * 100.0;
  float geo = land.r;

  vec2 gw = textureLod(heightTex, uv, max(log2(footprint / texelSize) - 0.5, 0.0)).rg;
  float depth = gw.y - gw.x;
  if (footprint < 14.0 && abs(depth) < 14.0) {
    vec2 g2 = smoothGroundWater(xz);
    depth = mix(g2.y - g2.x, depth, smoothstep(7.0, 14.0, footprint));
  }

  float macro = sqrt(texture(matA, vec3(xz / 2310.0, 6.0)).g) - 0.14;
  float macro2 = sqrt(texture(matA, vec3(turnA(xz) / 5270.0, 6.0)).g) - 0.14;
  float macro3 = sqrt(texture(matA, vec3(turnB(xz) / 610.0, 6.0)).g) - 0.14;
  float wander = (macro - 0.35) * 1.4 + (macro3 - 0.35) * 0.9;

  Dent dent;
  dent.shade = 0.0;
  bool hurt = false;
  if (dentCount > 0.5) {
    float rough = texture(matA, vec3(xz / 17.0, 6.0)).g * 0.6 + texture(matA, vec3(turnA(xz) / 5.3, 6.0)).b * 0.4;
    dent = dentShading(xz, max(footprint, 0.2), rough);
    hurt = dent.soil + dent.dust + dent.scorch + dent.glow + abs(dent.height) > 0.001;
    depth -= dent.height;
  }
  vec2 dug = vec2(0.0);
  float pitShade = 1.0;
  float pitOpen = 1.0;
  float paved = 0.0;
  float muddy = 0.0;
  vec2 fieldAt = vec2(0.0);
  if (digOn > 0.5) {
    float digLod = max(log2(footprint / 0.5), 0.0);
    dug = digRead(xz, digLod);
    float g = max(0.3, footprint);
    vec2 sx1 = digRead(xz + vec2(g, 0.0), digLod);
    vec2 sx0 = digRead(xz - vec2(g, 0.0), digLod);
    vec2 sz1 = digRead(xz + vec2(0.0, g), digLod);
    vec2 sz0 = digRead(xz - vec2(0.0, g), digLod);
    vec2 cut = vec2(sx1.x - sx0.x, sz1.x - sz0.x) / (2.0 * g);
    N = normalize(vec3(N.x / N.y - cut.x, 1.0, N.z / N.y - cut.y));
    paved = clamp(-dug.y, 0.0, 1.0);
    muddy = clamp(dug.y, 0.0, 1.0);
    fieldAt = digPlace(xz);
    if (footprint < 1.6 && (muddy > 0.05 || dot(cut, cut) > 0.01)) {
      vec2 aim = scatterSun.xz / max(length(scatterSun.xz), 1e-3);
      float rise = max(scatterSun.y, 0.03) / max(length(scatterSun.xz), 1e-3);
      float over = -1.0;
      for (int i = 1; i <= 6; i++) {
        float t = float(i) * 0.42;
        over = max(over, digRead(xz + aim * t, digLod).x - dug.x - t * rise);
      }
      pitShade = 1.0 - smoothstep(-0.02, 0.12, over);
      float around = max(max(digRead(xz + vec2(1.1, 0.3), 1.0).x, digRead(xz - vec2(1.1, 0.3), 1.0).x), max(digRead(xz + vec2(0.3, 1.1), 1.0).x, digRead(xz - vec2(0.3, 1.1), 1.0).x));
      pitOpen = 1.0 - 0.62 * smoothstep(0.1, 1.3, around - dug.x);
    }
    if (max(abs(fieldAt.x) - 178.0, abs(fieldAt.y) - 338.0) < 0.0) tan1 = min(tan1, 0.5);
  }
  float shadow = terrainShadow(vWorld + vec3(0.0, 0.5, 0.0) - vec3(0.0, (hurt ? min(dent.height, 0.0) : 0.0) + min(dug.x, 0.0), 0.0)) * vCloud * fieldShadow(vWorld, vec3(0.0, 1.0, 0.0)) * pitShade;
  vec3 irr = lightIrradiance(vWorld.y);
  float feather = clamp(fwidth(depth), 0.02, 0.7);
  float wetEdge = smoothstep(-feather, feather, depth);

  vec3 color = vec3(0.0);
  if (wetEdge < 1.0) {
    float bankH = -depth;
    bool nearWater = depth > -24.0;
    vec3 climate = climateAt(xz);
    float arid = smoothstep(0.2, 0.75, climate.x + (macro3 - 0.36) * 0.7) * smoothstep(1.2, 5.5 + wander * 5.0, bankH);
    float alpine = smoothstep(1750.0, 2300.0, vWorld.y + wander * 260.0);
    float rockW = smoothstep(0.72, 1.12, tan1 + wander * 0.22 + clamp(-delta, 0.0, 30.0) * 0.006);
    rockW = max(rockW, alpine * smoothstep(0.38, 0.72, tan1 + wander * 0.2));
    float screeW = smoothstep(0.34, 0.6, tan1 + wander * 0.12) * smoothstep(3.0, 14.0, delta) + alpine * 0.75 * smoothstep(0.12, 0.4, tan1 + wander * 0.3);
    screeW += smoothstep(0.55, 0.85, tan1) * 0.35;
    screeW = clamp(screeW + smoothstep(0.62, 0.9, flow) * smoothstep(0.12, 0.3, tan1) * 0.6, 0.0, 1.0) * (1.0 - rockW);
    float road = footprint < 40.0 ? roadDistance(xz) : 32.0;
    float roadHalf = 3.1 + (macro3 - 0.36) * 1.6;
    float roadSoft = max(footprint * 0.7, 0.7);
    float roadW = (1.0 - smoothstep(roadHalf - roadSoft, roadHalf + roadSoft, road)) * min(1.0, roadHalf * 1.7 / footprint) * (1.0 - smoothstep(0.9, 1.3, tan1));
    float gravelW = !nearWater ? 0.0 : (1.0 - smoothstep(0.35, 1.9 + wander * 2.4, bankH)) * (1.0 - smoothstep(0.35, 0.7, tan1));
    gravelW = max(clamp(gravelW, 0.0, 1.0), arid * 0.94);
    gravelW = gravelW * (1.0 - rockW) * (1.0 - screeW * 0.6);
    gravelW = max(gravelW, roadW);
    rockW *= 1.0 - roadW;
    screeW *= 1.0 - roadW;
    float facing = dot(normalize(N.xz + 1e-4), vec2(0.35, 0.94));
    float snowLine = 2260.0 + (macro2 - 0.35) * 620.0 + wander * 150.0 + facing * 170.0 - climate.y * 1130.0;
    float snowW = smoothstep(snowLine - 130.0, snowLine + 190.0, vWorld.y) * (1.0 - smoothstep(0.85, 1.55, tan1 - (vWorld.y - snowLine) * 0.0005 + (macro3 - 0.35) * 0.8)) * (1.0 - 0.75 * roadW);
    float field = 0.0;
    Parcel parcel;
    parcel.edge = 0.0;
    if (footprint < 60.0 && tan1 < 0.5) {
      parcel = parcelAt(xz);
      field = parcel.inside * smoothstep(0.8 - footprint, 2.4 + footprint, parcel.edge) * (1.0 - roadW);
    }
    float floorW = smoothstep(${(FOREST.start).toFixed(3)}, ${(FOREST.line).toFixed(3)}, forest) * (1.0 - rockW) * (1.0 - gravelW) * (1.0 - screeW * 0.5);
    float open = 1.0 - snowW;
    float wRock = rockW * open;
    float wScree = screeW * open;
    float wGravel = gravelW * open;
    float wForest = floorW * open;
    float wGrass = max(open - wRock - wScree - wGravel - wForest, 0.0);
    float wSnow = snowW;

    vec3 P = vWorld;
    #if RELIEF_STEPS > 0
    float relief = (1.0 - smoothstep(RELIEF_RANGE * 0.55, RELIEF_RANGE, dist));
    if (relief > 0.0 && fieldShadowOn < 0.5) {
      float amount = (wRock * 3.1 + wScree * 1.5 + wGravel * 0.35 + wGrass * 0.55 + wForest * 0.8) * relief;
      vec3 an = abs(N);
      bool flat1 = tan1 < 1.0;
      bool sideX = an.x > an.z;
      float layer = wRock > 0.45 ? 2.0 : wScree > 0.4 ? 3.0 : wGravel > 0.45 ? 4.0 : wForest > 0.45 ? 1.0 : 0.0;
      float tile = layer == 2.0 ? 64.0 : layer == 3.0 ? 33.0 : layer == 4.0 ? 27.0 : layer == 1.0 ? 39.0 : 36.0;
      bool wall = layer == 2.0 && !flat1;
      float lod = max(log2(fine * 1024.0 / tile), 0.0);
      float nv = max(dot(V, N), 0.22);
      vec3 stride = -V * (amount / nv) / float(RELIEF_STEPS);
      float ray = 1.0;
      float before = 1.0;
      float level = 1.0;
      for (int i = 0; i < RELIEF_STEPS; i++) {
        vec2 q = wall ? (sideX ? P.zy : P.xy) : P.xz;
        level = textureLod(matA, vec3(q / tile, layer), lod).a;
        if (level >= ray) break;
        before = ray - level;
        ray -= 1.0 / float(RELIEF_STEPS);
        P += stride;
      }
      float after = max(level - ray, 0.0);
      P -= stride * (after / max(after + before, 1e-3));
    }
    #endif

    vec4 ga = vec4(0.08, 0.1, 0.04, 0.4);
    vec3 albedo = vec3(0.0);
    vec3 bump = vec3(0.0);
    float cavity = 0.0;
    float total = 0.0;
    float gloss = 0.0;

    if (wGrass > 0.01) {
      Ground g = material(0.0, P.xz, dx, dy, 36.0, fine, 0.9, 0.62 * crisp);
      g.a.rgb = mix(vec3(dot(g.a.rgb, vec3(0.3, 0.6, 0.1))), g.a.rgb, 0.78);
      float w = wGrass * (0.35 + g.a.a);
      float lush = smoothstep(0.25, 0.75, flow * 0.7 + (1.0 - smoothstep(4.0, 26.0, bankH)) * 0.6 + (macro - 0.3) * 0.7);
      vec3 tone = mix(vec3(0.7, 0.79, 0.58), vec3(0.47, 0.7, 0.5), lush);
      tone = mix(tone, vec3(1.06, 0.88, 0.7), smoothstep(1250.0, 1950.0, vWorld.y) * 0.75);
      tone *= 0.78 + 0.62 * macro3;
      tone = mix(tone, tone * vec3(1.22, 0.96, 0.8), smoothstep(0.36, 0.6, macro2) * 0.8);
      albedo += g.a.rgb * tone * w;
      bump += vec3(g.n.x, 0.0, g.n.y) * 0.8 * w;
      float bloom = smoothstep(0.56, 0.68, texture(matA, vec3(turnA(xz) / 870.0, 6.0)).b + (macro - 0.36) * 0.5) * (1.0 - smoothstep(0.25, 0.5, tan1)) * (1.0 - climate.x) * (1.0 - climate.y);
      float parched = smoothstep(0.54, 0.72, texture(matA, vec3(turnB(xz) / 1610.0, 6.0)).b + climate.x * 0.6 + (macro2 - 0.36) * 0.4);
      vec3 meadow = g.a.rgb * tone;
      meadow = mix(meadow, vec3(dot(meadow, vec3(0.5, 0.5, 0.2))) * vec3(1.5, 1.08, 0.48), parched * 0.75 * (1.0 - lush * 0.6));
      if (bloom > 0.0) {
        float kind = texture(matA, vec3(xz / 1290.0 + 0.31, 6.0)).b;
        vec3 petal = kind < 0.46 ? vec3(0.62, 0.42, 0.05) : kind < 0.52 ? vec3(0.62, 0.6, 0.52) : kind < 0.57 ? vec3(0.34, 0.17, 0.46) : vec3(0.56, 0.1, 0.06);
        float dots = texture(matA, vec3(turnB(xz) / 11.3, 4.0)).a;
        float far = smoothstep(0.12, 0.7, footprint);
        bloom *= mix(1.0, smoothstep(0.03, 0.14, footprint) * 0.6, step(0.5, fieldShadowOn));
        meadow = mix(meadow, petal, bloom * mix(smoothstep(0.62, 0.78, dots) * 0.7, 0.07, far));
      }
      float marsh = nearWater ? (1.0 - smoothstep(0.9, 3.2 + wander * 2.0, bankH)) * (1.0 - smoothstep(0.05, 0.16, tan1)) * smoothstep(0.24, 0.5, macro + 0.12) : 0.0;
      meadow = mix(meadow, g.a.rgb * vec3(0.62, 0.6, 0.38), marsh * 0.8);
      if (field > 0.0) {
        float id = parcel.id;
        float rows = parcel.local.x;
        float gapRow = id < 0.3 ? 1.5 : id < 0.55 ? 2.6 : id < 0.78 ? 1.9 : 5.5;
        float wave = 0.5 + 0.5 * sin(rows * 6.2832 / gapRow);
        float seen = 1.0 - smoothstep(gapRow * 0.18, gapRow * 0.5, footprint);
        wave = mix(0.5, wave, seen);
        float tram = 1.0 - smoothstep(0.35, 0.8 + footprint, abs(mod(rows, 19.0) - 9.5));
        float grit = g.a.a;
        vec3 crop = id < 0.24 ? mix(vec3(0.075, 0.05, 0.032), vec3(0.15, 0.105, 0.07), wave) : id < 0.44 ? mix(vec3(0.3, 0.215, 0.08), vec3(0.4, 0.3, 0.12), wave) : id < 0.64 ? mix(vec3(0.045, 0.045, 0.022), vec3(0.05, 0.105, 0.022), wave) : id < 0.8 ? mix(vec3(0.075, 0.115, 0.03), vec3(0.11, 0.15, 0.045), wave) : mix(vec3(0.17, 0.155, 0.055), vec3(0.055, 0.09, 0.024), smoothstep(0.35, 0.75, wave));
        crop *= (0.72 + 0.6 * grit) * (0.86 + 0.3 * macro3 + 0.16 * fract(id * 17.0));
        crop = mix(crop, crop * vec3(0.72, 0.66, 0.6), tram * (1.0 - smoothstep(1.0, 3.0, footprint)) * 0.7);
        meadow = mix(meadow, crop, field);
        bump += vec3(cos(rows * 6.2832 / gapRow) * 0.25 * seen, 0.0, 0.0) * field * w;
      }
      if (parcel.inside > 0.0 && field < 1.0) meadow *= mix(0.62, 1.0, field);
      albedo += (meadow - g.a.rgb * tone) * w;
      cavity += g.n.z * w;
      gloss += (0.25 + 0.4 * marsh) * w;
      total += w;
    }
    if (wForest > 0.01) {
      Ground g = material(1.0, P.xz, dx, dy, 39.0, fine, 1.3, 0.7 * crisp);
      float w = wForest * (0.35 + g.a.a);
      albedo += g.a.rgb * (0.75 + 0.5 * macro3) * w;
      bump += vec3(g.n.x, 0.0, g.n.y) * 0.9 * w;
      cavity += g.n.z * w;
      gloss += 0.2 * w;
      total += w;
    }
    if (wGravel > 0.01) {
      Ground g = material(4.0, P.xz, dx, dy, 27.0, fine, 0.7, 0.5 * crisp);
      float w = wGravel * (0.35 + g.a.a);
      vec3 pebble = mix(vec3(0.5, 0.49, 0.44), vec3(0.6, 0.49, 0.36), geo);
      vec3 sand = mix(vec3(0.72, 0.4, 0.215), vec3(0.86, 0.55, 0.32), smoothstep(0.25, 0.5, macro3)) * mix(0.8, 1.12, macro);
      pebble = mix(pebble, sand, arid);
      if (roadW > 0.0) {
        float track = smoothstep(0.55, 0.15, abs(road - 1.25)) * (1.0 - smoothstep(0.6, 2.0, footprint));
        float strip = (1.0 - smoothstep(0.25, 0.75, road)) * (1.0 - smoothstep(0.5, 1.5, footprint)) * (1.0 - arid);
        vec3 dirt = mix(vec3(0.66, 0.55, 0.41), vec3(0.8, 0.5, 0.3), arid) * (0.84 + 0.26 * track);
        dirt = mix(dirt, vec3(0.26, 0.33, 0.13), strip * 0.6);
        pebble = mix(pebble, dirt, roadW);
      }
      albedo += g.a.rgb * pebble * w;
      bump += vec3(g.n.x, 0.0, g.n.y) * 0.9 * w;
      cavity += g.n.z * w;
      gloss += 0.6 * w;
      total += w;
    }
    vec3 stoneTint = mix(vec3(0.56, 0.555, 0.53), vec3(0.8, 0.57, 0.385), smoothstep(0.35, 0.95, geo));
    stoneTint = mix(stoneTint, mix(vec3(0.98, 0.5, 0.265), vec3(0.8, 0.34, 0.17), smoothstep(0.25, 0.5, macro2)), climate.x * 0.92);
    stoneTint = mix(stoneTint, vec3(0.42, 0.42, 0.435), smoothstep(1700.0, 2500.0, vWorld.y) * 0.75);
    if (wScree > 0.01) {
      Ground g = material(3.0, P.xz, dx, dy, 33.0, fine, 1.1, 0.75 * crisp);
      float w = wScree * (0.35 + g.a.a);
      albedo += g.a.rgb * stoneTint * (0.82 + 0.4 * macro3) * w;
      bump += vec3(g.n.x, 0.0, g.n.y) * w;
      cavity += g.n.z * w;
      gloss += 0.45 * w;
      total += w;
    }
    float ledge = 0.0;
    if (wRock > 0.01) {
      vec3 b = pow(abs(N), vec3(5.0));
      b.y *= 0.6;
      b /= b.x + b.y + b.z;
      vec4 ra = vec4(0.0);
      vec3 rn = vec3(0.0);
      float rc = 0.0;
      if (b.x > 0.08) {
        Ground g = material(2.0, P.zy, dPx.zy, dPy.zy, 64.0, fine, 0.0, 1.15);
        ra += g.a * b.x;
        rn += vec3(0.0, g.n.y, g.n.x) * b.x;
        rc += g.n.z * b.x;
      }
      if (b.z > 0.08) {
        Ground g = material(2.0, P.xy, dPx.xy, dPy.xy, 64.0, fine, 0.0, 1.15);
        ra += g.a * b.z;
        rn += vec3(g.n.x, g.n.y, 0.0) * b.z;
        rc += g.n.z * b.z;
      }
      if (b.y > 0.08) {
        Ground g = material(2.0, P.xz, dx, dy, 64.0, fine, 1.7, 1.1);
        ra += g.a * b.y;
        rn += vec3(g.n.x, 0.0, g.n.y) * b.y;
        rc += g.n.z * b.y;
      }
      float norm = 1.0 / max(ra.a > 0.0 ? (b.x > 0.08 ? b.x : 0.0) + (b.y > 0.08 ? b.y : 0.0) + (b.z > 0.08 ? b.z : 0.0) : 1.0, 0.2);
      ra *= norm;
      rn *= norm;
      rc *= norm;
      float fold = textureLod(matA, vec3(turnA(P.xz) / 5270.0, 3.0), 6.0).a * 130.0 + textureLod(matA, vec3(turnB(P.xz) / 1310.0, 1.0), 6.0).a * 46.0;
      float bed = P.y + fold + (P.x * 0.018 - P.z * 0.011);
      float sl = max(log2(slab * ${(1024 / STRATA_SPAN).toFixed(5)}), 0.0);
      float v = bed / ${STRATA_SPAN.toFixed(1)};
      float stepY = max(3.2, slab * 1.2) / ${STRATA_SPAN.toFixed(1)};
      vec4 band = textureLod(strataTex, vec2(v, 0.5), sl);
      float above = textureLod(strataTex, vec2(v + stepY, 0.5), sl).a;
      float higher = textureLod(strataTex, vec2(v + stepY * 3.0, 0.5), sl).a;
      float cliff = smoothstep(0.85, 1.7, tan1);
      ledge = clamp((above - band.a) * 1.5 + (higher - band.a) * 1.1, 0.0, 1.0) * cliff;
      vec3 tone = stoneTint * mix(vec3(1.0), band.rgb * 2.0, 0.35 + 0.55 * cliff);
      float veg = (1.0 - cliff) * smoothstep(0.35, 0.7, macro3 + (1.0 - ra.a) * 0.35) * (1.0 - alpine) * (1.0 - climate.x * 0.9);
      vec3 rock = ra.rgb * tone * (0.84 + 0.36 * macro3);
      float drip = smoothstep(0.5, 0.82, sqrt(textureLod(matA, vec3(vec2(P.x + P.z, P.y * 0.14) / 230.0, 6.0), max(log2(footprint * 4.5), 0.0)).g)) * cliff;
      rock *= 1.0 - 0.34 * drip;
      rock = mix(rock, vec3(0.07, 0.082, 0.035), veg * 0.65);
      float w = wRock * (0.45 + ra.a) * 1.15;
      albedo += rock * w;
      bump += (rn * 1.05 - vec3(0.0, 1.0, 0.0) * (above - band.a) * 0.9 * cliff) * w;
      cavity += rc * (1.0 - 0.62 * ledge) * w;
      gloss += 0.5 * w;
      total += w;
    }
    if (wSnow > 0.01) {
      Ground g = material(5.0, P.xz, dx, dy, 58.0, fine, 0.4, 1.0);
      float w = wSnow * (0.5 + g.a.a) * 1.3;
      albedo += mix(g.a.rgb, vec3(0.86, 0.89, 0.93), 0.4) * 0.93 * w;
      bump += vec3(g.n.x, 0.0, g.n.y) * 0.45 * w;
      cavity += w;
      gloss += 0.3 * w;
      total += w;
    }
    total = max(total, 1e-4);
    albedo /= total;
    bump /= total;
    cavity /= total;
    gloss /= total;

    float over = smoothstep(${(FOREST.start).toFixed(3)}, ${(FOREST.full).toFixed(3)}, forest) * (1.0 - climate.x);
    float beyond = smoothstep(treeFar * 0.62, treeFar * 0.96, dist);
    float canopy = 0.0;
    float edgeShade = 0.0;
    float shadeFar = smoothstep(treeFar * 0.15, treeFar * 0.26, dist);
    if (shadeFar > 0.0) {
      vec2 toSun = scatterSun.xz / max(length(scatterSun.xz), 1e-3) * min(15.0 * length(scatterSun.xz) / max(scatterSun.y, 0.05), 130.0);
      float a1 = textureLod(forestTex, (xz + toSun * 0.4) / worldSize, 0.0).r;
      float a2 = textureLod(forestTex, (xz + toSun * 0.85) / worldSize, 0.0).r;
      float cover = smoothstep(${(FOREST.start).toFixed(3)}, ${(FOREST.full).toFixed(3)}, max(a1, a2)) * (1.0 - climate.x);
      edgeShade = max(cover - over * mix(0.35, 1.0, beyond), 0.0) * shadeFar;
    }
    if (over * beyond > 0.0) {
      Ground g = material(7.0, xz, dx, dy, 242.0, fine, 0.8, 0.95);
      canopy = smoothstep(0.32, 0.6, over + (g.a.a - 0.35) * 0.5) * beyond;
      vec3 leaf = mix(vec3(0.062, 0.08, 0.026), vec3(0.036, 0.054, 0.024), smoothstep(0.3, 0.7, g.a.b)) * (0.8 + 0.55 * macro3);
      float blurred = smoothstep(1.2, 5.0, fine);
      float turned = smoothstep(mix(0.0, -0.55, blurred), mix(0.1, 0.75, blurred), climate.z * 0.92 - g.a.g) * (1.0 - 0.75 * smoothstep(0.3, 0.7, g.a.b));
      vec3 fall = g.a.g < 0.3 ? vec3(0.13, 0.092, 0.027) : g.a.g < 0.62 ? vec3(0.12, 0.062, 0.021) : vec3(0.092, 0.04, 0.018);
      fall = mix(fall, vec3(0.1, 0.064, 0.022), blurred);
      leaf = mix(leaf, fall, turned * 0.85);
      leaf = mix(leaf, vec3(0.24, 0.265, 0.3), max(climate.y * smoothstep(1000.0, 1250.0, vWorld.y), smoothstep(1750.0, 2050.0, vWorld.y) * 0.6) * smoothstep(0.35, 0.7, g.a.a) * 0.7);
      leaf *= 0.22 + 1.5 * g.a.r;
      albedo = mix(albedo, leaf, canopy);
      bump = mix(bump, vec3(g.n.x, 0.0, g.n.y) * 1.9, canopy);
      cavity = mix(cavity, g.n.z * (0.3 + 0.7 * smoothstep(0.0, 0.5, g.a.a)), canopy);
      gloss = mix(gloss, 0.1, canopy);
    }

    if (muddy > 0.02) {
      Ground earth = material(3.0, xz, dx, dy, 13.0, fine, 0.7, 0.9);
      Ground clod = material(4.0, xz + 7.3, dx, dy, 7.0, fine, 1.1, 0.8);
      float mask = smoothstep(0.28, 0.62, muddy + (earth.a.a - 0.4) * 0.5);
      vec3 mud = mix(vec3(0.105, 0.074, 0.048), vec3(0.17, 0.124, 0.08), clod.a.a) * (0.5 + 1.25 * earth.a.a);
      mud *= mix(1.0, 0.72, smoothstep(0.2, 1.1, -dug.x));
      albedo = mix(albedo, mud, mask);
      bump = mix(bump, vec3(earth.n.x, 0.0, earth.n.y) * 1.1 + vec3(clod.n.x, 0.0, clod.n.y) * 0.5, mask);
      cavity = mix(cavity, earth.n.z, mask);
      gloss = mix(gloss, 0.35, mask);
    }
    if (paved > 0.02) {
      Ground dirt = material(4.0, xz, dx, dy, 11.0, fine, 0.9, 0.7);
      vec2 q = fieldAt / vec2(0.21, 0.13);
      q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 id = floor(q);
      vec2 cellAt = abs(fract(q) - 0.5);
      float detail = 1.0 - smoothstep(0.012, 0.05, fine);
      float joint = smoothstep(0.36, 0.48, max(cellAt.x, cellAt.y * 0.94));
      float tone = regionHash(id);
      float mask = smoothstep(0.3, 0.6, paved + (dirt.a.a - 0.4) * 0.55);
      vec3 stones = mix(vec3(0.125, 0.122, 0.118), vec3(0.2, 0.19, 0.175), mix(0.5, tone, detail)) * (0.7 + 0.7 * dirt.a.a);
      stones = mix(stones, vec3(0.06, 0.05, 0.036), joint * detail * 0.85);
      stones = mix(stones, dirt.a.rgb * vec3(0.4, 0.34, 0.26), smoothstep(0.42, 0.62, macro3 + dirt.a.a * 0.3 - 0.06) * 0.6);
      albedo = mix(albedo, stones, mask);
      vec2 round1 = (fract(q) - 0.5) * joint * detail;
      bump = mix(bump, vec3(dirt.n.x, 0.0, dirt.n.y) * 0.4 + vec3(round1.x, 0.0, round1.y) * 1.3, mask);
      cavity = mix(cavity, 1.0 - joint * detail * 0.5, mask);
      gloss = mix(gloss, 0.6, mask);
      if (digLook > 0.5) {
        vec3 floorTone = stones;
        vec3 floorBump = vec3(dirt.n.x, 0.0, dirt.n.y) * 0.4;
        float shine = 0.4;
        if (digLook < 1.5) {
          Ground snow = material(5.0, xz, dx, dy, 9.0, fine, 0.8, 0.9);
          float worn = smoothstep(0.42, 0.7, macro3 + (dirt.a.a - 0.5) * 0.5);
          floorTone = mix(vec3(0.43, 0.47, 0.53) * (0.74 + 0.46 * snow.a.a), vec3(0.25, 0.275, 0.31) * (0.6 + 0.7 * dirt.a.a), worn * 0.7);
          floorBump = vec3(snow.n.x, 0.0, snow.n.y) * 1.3;
          shine = 0.3;
        } else if (digLook < 2.5) {
          Ground dust = material(3.0, xz, dx, dy, 12.0, fine, 0.8, 0.9);
          floorTone = mix(vec3(0.19, 0.082, 0.045), vec3(0.3, 0.145, 0.08), dust.a.a) * (0.62 + 0.8 * dirt.a.a);
          floorTone = mix(floorTone, vec3(0.14, 0.07, 0.045), smoothstep(0.5, 0.75, macro3) * 0.5);
          floorBump = vec3(dust.n.x, 0.0, dust.n.y) * 1.1;
          shine = 0.2;
        } else {
          vec2 size = digLook < 3.5 ? vec2(4.5) : vec2(0.9, 0.45);
          vec2 g = fieldAt / size;
          if (digLook > 3.5) g.x += 0.5 * mod(floor(g.y), 2.0);
          vec2 edge = (0.5 - abs(fract(g) - 0.5)) * size;
          float seam = 1.0 - smoothstep(0.012, 0.03 + fine, min(edge.x, edge.y));
          float each1 = regionHash(floor(g) + 3.0);
          vec3 base1 = digLook < 3.5 ? vec3(0.185, 0.19, 0.19) : mix(vec3(0.16, 0.12, 0.1), vec3(0.2, 0.17, 0.145), each1);
          floorTone = base1 * (0.86 + 0.22 * each1) * (0.72 + 0.52 * dirt.a.a);
          floorTone = mix(floorTone, vec3(0.07, 0.068, 0.062), smoothstep(0.52, 0.8, macro3 + dirt.a.a * 0.2) * 0.55);
          floorTone = mix(floorTone, vec3(0.05), seam * 0.7);
          floorBump = vec3(dirt.n.x, 0.0, dirt.n.y) * 0.22;
          shine = digLook < 3.5 ? 0.55 : 0.6;
        }
        albedo = mix(albedo, floorTone, mask);
        bump = mix(bump, floorBump, mask);
        cavity = mix(cavity, 1.0, mask);
        gloss = mix(gloss, shine, mask);
      }
    }
    cavity *= pitOpen;

    vec3 ember = vec3(0.0);
    if (hurt) {
      Ground broken = material(3.0, xz, dx, dy, 19.0, fine, 0.7, 0.8);
      float stony = clamp(wRock + wScree, 0.0, 1.0);
      vec3 soil = mix(vec3(0.072, 0.05, 0.034), vec3(0.2, 0.095, 0.05), arid);
      soil = mix(soil, vec3(0.42, 0.405, 0.375) * mix(vec3(1.0), stoneTint * 1.5, 0.6), stony);
      vec3 spread = mix(soil, mix(vec3(0.2, 0.145, 0.095), vec3(0.36, 0.17, 0.09), arid), 1.0 - stony) * (0.5 + 1.3 * broken.a.a);
      soil *= 0.4 + 1.7 * broken.a.a;
      soil = mix(soil, spread, smoothstep(0.35, 0.0, dent.pit) * 0.7);
      float bare = clamp(dent.soil, 0.0, 1.0);
      float dust = clamp(dent.dust * (wSnow > 0.4 ? 0.95 : 0.85) * (1.0 - canopy * 0.6), 0.0, 1.0);
      albedo = mix(albedo, spread, dust * (0.5 + 0.5 * smoothstep(0.2, 0.5, broken.a.a)));
      albedo = mix(albedo, soil, bare);
      bump = mix(bump, vec3(broken.n.x, 0.0, broken.n.y) * 1.25, max(bare, dust * 0.4));
      cavity = mix(cavity, broken.n.z, max(bare, dust * 0.4)) * (1.0 - 0.42 * dent.pit * dent.pit);
      float black = clamp(dent.scorch, 0.0, 1.0);
      albedo = mix(albedo, vec3(0.012, 0.011, 0.0105) * (0.6 + broken.a.a), black * 0.9);
      gloss = mix(gloss, 0.12, max(bare, black));
      wSnow *= 1.0 - max(max(bare, black), dust * 0.7);
      canopy *= 1.0 - max(bare, black);
      N = normalize(vec3(N.x / N.y - dent.slope.x, 1.0, N.z / N.y - dent.slope.y));
      if (dent.glow > 0.004) {
        float vein = 1.0 - broken.a.a;
        float beat = 0.8 + 0.2 * sin(envTime * 5.0 + xz.x * 1.7 + xz.y * 2.3);
        float hot = dent.glow * smoothstep(0.52, 0.98, vein + dent.glow * 0.3 - 0.06);
        ember = mix(vec3(1.0, 0.09, 0.012), vec3(1.0, 0.42, 0.09), clamp(hot * 1.3 - 0.25, 0.0, 1.0)) * hot * hot * 4.2 * beat;
      }
    }

    float bank = smoothstep(-1.3, -0.05, depth) * step(-20.0, depth);
    float snowKeep = 1.0 - wSnow;
    float wet = clamp(max(wetness, bank), 0.0, 1.0) * snowKeep;
    float puddle = smoothstep(0.52, 0.86, wetness * (0.55 + 0.6 * flow + (0.36 - macro3) * 0.9)) * (1.0 - smoothstep(0.05, 0.2, tan1)) * snowKeep * (1.0 - canopy);
    albedo *= mix(1.0, mix(0.72, 0.5, gloss), wet);
    vec3 Nd = normalize(N + bump * (1.0 - puddle * 0.9));

    float occ = ao * mix(1.0, cavity, 0.85);
    float ndl = dot(Nd, scatterSun);
    float micro = clamp(ndl + cavity * 1.6 - 0.75, 0.0, 1.0);
    float lit = max(ndl, 0.0) * mix(1.0, micro, 0.7) * shadow * (1.0 - 0.75 * ledge * clamp(scatterSun.y * 1.6, 0.0, 1.0)) * (1.0 - 0.82 * edgeShade) * (1.0 - 0.93 * dent.shade);
    float dusty = smoothstep(-0.02, 0.06, dot(N, scatterSun));
    vec3 direct = irr * lit * mix(1.0, dusty, 0.8);
    vec3 ambient = mix(ambGround, ambSky, Nd.y * 0.5 + 0.5) * (0.34 + 0.66 * occ);
    vec3 bounce = irr * max(scatterSun.y, 0.0) * (1.0 - ao) * (1.0 - 0.6 * shadow) * 0.075 * mix(vec3(1.0, 0.92, 0.8), vec3(1.0, 0.8, 0.6), geo) * vCloud;
    vec3 flash = envFlash * vec3(0.6, 0.65, 0.8) * 1.6 * (0.4 + 0.6 * max(Nd.y, 0.0));
    color = albedo * (direct / 3.14159265 + ambient * 2.5 + bounce + flash) + ember;

    vec3 H = normalize(V + scatterSun);
    float nh = max(dot(Nd, H), 0.0);
    float sparkle = pow(nh, 70.0) * wSnow * 0.22;
    float shine = pow(nh, 28.0) * gloss * 0.05 * (1.0 - wSnow) + pow(nh, 60.0) * wet * (0.2 + gloss) * 0.2 * (1.0 - 0.75 * rainAmount);
    color += irr * lit * (sparkle + shine);
    if (wet > 0.01) {
      vec3 r = reflect(-V, mix(Nd, normalize(N + bump * 0.15), 0.5));
      r.y = abs(r.y);
      float f = pow(1.0 - max(dot(Nd, V), 0.0), 5.0);
      r = normalize(r);
      float seen = smoothstep(0.0, 0.08 + (1.0 - ao) * 1.5, r.y) * ao;
      vec3 sky = mix(albedo * ambient * 1.5, skyAt(r), seen);
      color = mix(color, sky, clamp((0.02 + 0.3 * f) * wet * (0.2 + 0.5 * gloss) * (1.0 - canopy * 0.7) * (1.0 - 0.7 * rockW), 0.0, 1.0));
      color = mix(color, sky, puddle * (0.04 + 0.55 * f));
    }
  }
  if (wetEdge > 0.0) {
    vec3 body;
    float fall = length(vec2(sL.y - sR.y, sD.y - sU.y)) / (2.0 * e);
    vec2 stream = land.gb * 2.0 - 1.0;
    stream *= step(0.012, dot(stream, stream));
    vec4 water = shadeWater(max(depth, 0.0), stream, fall, V, dist, shadow, ao, footprint, dx, dy, body);
    color = mix(color, water.rgb, wetEdge);
  }

  color = color * vAirT + vAirL;
  float far = smoothstep(125000.0, 160000.0, length(vRender.xz - camPos.xz));
  if (far > 0.0) color = mix(color, skyAt(normalize(vRender - camPos)), far);
  gl_FragColor = vec4(color, 1.0);
}`;
