import * as THREE from 'three';
import { QUALITY } from './settings.js';
import { skyGLSL } from './sky.js';
import { BASE_SITE, terrainState } from './terrain.js';
import { commonVertex } from './terrainForest.js';
import { terrainShadowGLSL } from './terrainShadow.js';

const ROCK_SPACING = 20;
const PLANT_SPACING = 5;
const COVER = 0.82;
const SHIFT = 0.45;

const clearGLSL = `
bool nearBase(vec2 xz) {
  if (inBattle(xz)) return true;
  vec2 d = xz - vec2(${BASE_SITE.x.toFixed(1)}, ${BASE_SITE.z.toFixed(1)});
  d -= worldSize * floor(d / worldSize + 0.5);
  return length(d) < ${(BASE_SITE.radius + 160).toFixed(1)};
}

vec2 climbAt(vec2 xz) {
  float e = texelSize * 0.5;
  return vec2(surfaceAt(xz + vec2(e, 0.0), 0.0) - surfaceAt(xz - vec2(e, 0.0), 0.0), surfaceAt(xz + vec2(0.0, e), 0.0) - surfaceAt(xz - vec2(0.0, e), 0.0)) / texelSize;
}`;

const rockVertex = `
uniform sampler2D mapsTex;
uniform sampler2D landTex;
out vec3 vBody;
out vec3 vWorld;
out vec3 vAirT;
out vec3 vAirL;
flat out vec3 vIrr;
flat out vec4 vTone;
${commonVertex}
${clearGLSL}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 cell = cellAt(${ROCK_SPACING.toFixed(1)});
  vec4 r = cellRandom(cell, ${ROCK_SPACING.toFixed(1)}, 51u);
  vec2 xz = (cell + 0.5 + (r.xy - 0.5) * 0.92) * ${ROCK_SPACING.toFixed(1)};
  vec2 gw = textureLod(heightTex, xz / worldSize, 0.0).rg;
  float bank = gw.x - gw.y;
  if (bank < -1.1) return;
  vec3 maps = textureLod(mapsTex, xz / worldSize, 0.0).rgb;
  vec3 climate = climateAt(xz);
  vec2 climb = climbAt(xz);
  float steep = length(climb);
  float delta = (maps.b - 0.502) * 100.0;
  float foot = smoothstep(0.72, 0.45, maps.r) * smoothstep(0.1, 0.3, steep) * (1.0 - smoothstep(0.95, 1.3, steep));
  float chance = 0.022 + foot * 0.62 + 0.24 * climate.x + 0.3 * smoothstep(3.0, 12.0, delta) * smoothstep(0.2, 0.4, steep) + 0.22 * smoothstep(1700.0, 2200.0, gw.x) + 0.2 * smoothstep(2.0, 0.2, bank);
  if (r.z > chance || steep > 1.35 || nearBase(xz)) return;
  if (roadDistance(xz) < 8.0 || parcelAt(xz).inside > 0.0) return;
  if (dentCount > 0.5 && dentNear(xz).x < 1.25) return;
  vec4 q = cellRandom(cell, ${ROCK_SPACING.toFixed(1)}, 63u);
  float size = (0.7 + 3.4 * pow(q.x, 4.0)) * (1.0 + 1.5 * foot + 0.5 * climate.x);
  vec3 base = vec3(xz.x, max(gw.x, gw.y - 0.4), xz.y);
  float dist = distance(base, camPos);
  size *= 1.0 - smoothstep(ranges.x * 0.62, ranges.x * 0.97, dist + (1.0 - smoothstep(1.0, 5.0, size)) * ranges.x * 0.3);
  if (size < 0.15) return;
  vec3 p = position;
  float a = sin(dot(p, vec3(2.3, 1.7, 3.1)) + q.y * 40.0);
  float b = sin(dot(p, vec3(-3.7, 2.9, 1.3)) + q.z * 40.0);
  p *= 0.86 + 0.2 * a + 0.16 * b;
  p *= vec3(1.0 + 0.55 * q.w, 0.72 + 0.4 * r.w, 1.0);
  float turn = q.y * 6.2832;
  p.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xz;
  vBody = p * size + q.xyz * 40.0;
  vec3 world = lowered(base + p * size + vec3(0.0, size * 0.22, 0.0));
  vWorld = world;
  float geo = textureLod(landTex, xz / worldSize, 0.0).r;
  vec3 tone = mix(vec3(0.62, 0.615, 0.59), vec3(0.86, 0.63, 0.43), smoothstep(0.35, 0.95, geo));
  tone = mix(tone, vec3(1.0, 0.52, 0.28), climate.x * 0.9);
  vTone = vec4(tone * (0.8 + 0.4 * r.w), frostAt(climate, gw.x));
  vIrr = lightIrradiance(base.y) * terrainShadow(base + vec3(0.0, size, 0.0)) * cloudShadow(base);
  vAirL = aerialPerspective(camPos, world, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const rockFragment = `
precision highp sampler2DArray;
in vec3 vBody;
in vec3 vWorld;
in vec3 vAirT;
in vec3 vAirL;
flat in vec3 vIrr;
flat in vec4 vTone;
uniform vec3 camPos;
uniform sampler2DArray matA;
uniform sampler2DArray matN;
out highp vec4 outColor;
${skyGLSL}
void main() {
  vec3 V = normalize(camPos - vWorld);
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, V) < 0.0) n = -n;
  vec3 a = abs(n);
  bool top = a.y > a.x && a.y > a.z;
  vec2 side = top ? vBody.xz : a.x > a.z ? vBody.zy : vBody.xy;
  vec4 t = texture(matA, vec3(side / 13.0, 2.0));
  vec3 b = texture(matN, vec3(side / 13.0, 2.0)).xyz;
  vec2 bend = b.xy * 2.0 - 1.0;
  n = normalize(n + (top ? vec3(bend.x, 0.0, bend.y) : a.x > a.z ? vec3(0.0, bend.y, bend.x) : vec3(bend.x, bend.y, 0.0)) * 0.7);
  vec3 albedo = t.rgb * vTone.rgb;
  float moss = smoothstep(0.55, 0.9, n.y) * smoothstep(1.1, 0.6, vTone.r / max(vTone.b, 0.01) - 0.4) * 0.5;
  albedo = mix(albedo, vec3(0.055, 0.07, 0.03), moss);
  albedo = mix(albedo, vec3(0.74, 0.78, 0.84), vTone.a * smoothstep(0.3, 0.7, n.y));
  albedo *= 1.0 - 0.38 * wetness;
  float ao = (0.45 + 0.55 * smoothstep(-0.6, 0.6, n.y)) * mix(1.0, b.z, 0.8);
  float nl = max(dot(n, scatterSun), 0.0);
  vec3 color = albedo * (vIrr * nl * 0.3183 + mix(ambGround, ambSky, n.y * 0.5 + 0.5) * 2.5 * ao + envFlash * vec3(0.6, 0.65, 0.8) * 1.4 * ao);
  color += vIrr * nl * pow(max(dot(n, normalize(V + scatterSun)), 0.0), 40.0) * (0.02 + 0.12 * wetness);
  outColor = vec4(color * vAirT + vAirL, 1.0);
}`;

const plantVertex = `
out vec2 vCard;
out vec3 vAirT;
out vec3 vAirL;
flat out vec3 vIrr;
flat out vec4 vTone;
flat out vec3 vBloom;
flat out vec2 vKind;
${commonVertex}
${clearGLSL}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 cell = cellAt(${PLANT_SPACING.toFixed(1)});
  vec4 r = cellRandom(cell, ${PLANT_SPACING.toFixed(1)}, 71u);
  vec2 xz = (cell + r.xy) * ${PLANT_SPACING.toFixed(1)};
  vec2 gw = textureLod(heightTex, xz / worldSize, 0.0).rg;
  float bank = gw.x - gw.y;
  if (bank < -0.75 || gw.x > 1950.0) return;
  float dist = distance(vec3(xz.x, gw.x, xz.y), camPos);
  float grow = 1.0 - smoothstep(ranges.x * (0.55 + 0.25 * r.w), ranges.x * (0.72 + 0.25 * r.w), dist);
  if (grow <= 0.02) return;
  vec3 climate = climateAt(xz);
  if (climate.y > 0.6) return;
  if (dentCount > 0.5 && dentNear(xz).x < 1.5) return;
  float steep = length(climbAt(xz));
  if (steep > 0.75 || nearBase(xz) || roadDistance(xz) < 5.0) return;
  float wood = forestAt(xz, 0.0);
  vec4 q = cellRandom(cell, ${PLANT_SPACING.toFixed(1)}, 83u);
  float marsh = smoothstep(1.7, 0.7, bank) * (1.0 - smoothstep(0.05, 0.16, steep));
  float kind;
  float size;
  vec3 tone;
  vec3 bloom = vec3(0.0);
  if (marsh > 0.3) {
    if (r.z > marsh * 0.85) return;
    kind = 0.0;
    size = mix(1.5, 3.1, q.x);
    tone = mix(vec3(0.09, 0.115, 0.035), vec3(0.21, 0.165, 0.075), q.y);
    bloom = vec3(0.1, 0.055, 0.025);
  } else if (climate.x > 0.45) {
    if (r.z > 0.34) return;
    kind = 1.0;
    size = mix(0.6, 1.7, q.x * q.x);
    tone = mix(vec3(0.085, 0.095, 0.055), vec3(0.17, 0.135, 0.07), q.y);
  } else {
    if (wood > 0.36 || r.z > 0.66 || parcelAt(xz).inside > 0.0) return;
    kind = 2.0;
    size = mix(0.45, 1.05, q.x);
    tone = mix(vec3(0.075, 0.105, 0.026), vec3(0.19, 0.165, 0.06), q.y * q.y);
    float patchy = regionHash(floor(xz / 46.0) + 3.0);
    if (patchy > 0.45 && q.z > 0.3) {
      float hueAt = regionHash(floor(xz / 46.0) + 17.0);
      bloom = hueAt < 0.3 ? vec3(0.7, 0.5, 0.05) : hueAt < 0.55 ? vec3(0.66, 0.64, 0.56) : hueAt < 0.78 ? vec3(0.4, 0.2, 0.55) : vec3(0.62, 0.1, 0.05);
    }
  }
  size *= grow;
  vec3 base = vec3(xz.x, max(gw.x, gw.y - 0.5) - 0.08, xz.y);
  vec3 dir = normalize(camPos - base);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), vec3(dir.x, 0.0, dir.z) + vec3(1e-4, 0.0, 0.0)));
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(dir, right), 0.55 * clamp(dir.y, 0.0, 1.0)));
  float wide = kind < 0.5 ? 0.85 : kind < 1.5 ? 0.9 : 1.15;
  vec2 corner = position.xy;
  float sway = sin(envTime * 1.9 + xz.x * 0.21 + r.x * 6.0) + 0.5 * sin(envTime * 4.1 + r.y * 6.0);
  vec3 world = base + right * corner.x * size * wide + up * (corner.y * 0.5 + 0.5) * size;
  world.xz += vec2(0.8, 0.6) * (corner.y * 0.5 + 0.5) * size * 0.05 * (0.5 + 1.2 * rainAmount) * (sway + 0.6);
  world = lowered(world);
  vCard = vec2(corner.x * 0.5 + 0.5, corner.y * 0.5 + 0.5);
  vKind = vec2(kind, r.w);
  vTone = vec4(tone, dist);
  vBloom = bloom;
  vIrr = lightIrradiance(base.y) * terrainShadow(base + vec3(0.0, 1.0, 0.0)) * cloudShadow(base);
  vAirL = aerialPerspective(camPos, world, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const plantFragment = `
in vec2 vCard;
in vec3 vAirT;
in vec3 vAirL;
flat in vec3 vIrr;
flat in vec4 vTone;
flat in vec3 vBloom;
flat in vec2 vKind;
out highp vec4 outColor;
${skyGLSL}
float pick(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float y = vCard.y;
  float px = fwidth(vCard.x);
  vec3 color = vTone.rgb;
  float light = 0.35 + 0.65 * y;
  if (vKind.x > 0.5 && vKind.x < 1.5) {
    vec2 o = (vCard - vec2(0.5, 0.36)) * vec2(2.0, 1.6);
    float n = pick(floor(vCard * 13.0) + floor(vKind.y * 90.0));
    if (length(o) + n * 0.42 > 1.0) discard;
    color *= 0.6 + 0.8 * n;
  } else {
    float count = vKind.x < 0.5 ? 11.0 : 13.0;
    float hit = 0.0;
    float tip = 0.0;
    for (int k = 0; k < 2; k++) {
      float x = vCard.x + (vCard.x - 0.5) * -y * (k == 0 ? 0.55 : 0.2) + float(k) * 0.041;
      float id = floor(x * count);
      float h = 0.42 + 0.58 * pick(vec2(id + float(k) * 31.0, floor(vKind.y * 97.0)));
      float bend = (pick(vec2(id, 7.0 + float(k))) - 0.5) * 0.7 * y;
      float d = abs(fract(x * count) - 0.5 - bend);
      float w = (1.0 - y / h) * 0.34 + px * count * 0.35;
      if (y < h && d < w) {
        hit = 1.0;
        tip = max(tip, y / h);
      }
      if (dot(vBloom, vec3(1.0)) > 0.0 && abs(y - h * 0.92) < 0.085 && d < 0.44) {
        hit = 1.0;
        tip = 2.0;
      }
    }
    if (hit < 0.5) discard;
    if (tip > 1.5) color = vBloom * 0.55;
  }
  vec3 lit = vIrr * 0.3183 * (0.35 + 0.65 * max(scatterSun.y, 0.0)) * light + mix(ambGround, ambSky, 0.7) * 2.5 * light;
  color = color * (1.0 - 0.25 * wetness) * (lit + envFlash * vec3(0.6, 0.65, 0.8));
  outColor = vec4(color * vAirT + vAirL, 1.0);
}`;

const sprayVertex = `
in vec4 source;
in vec4 path;
out vec2 vCard;
out vec3 vAirT;
out vec3 vAirL;
flat out vec4 vLit;
flat out float vTurn;
uniform vec3 camPos;
uniform float worldSize;
${skyGLSL}
${terrainShadowGLSL}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 d = source.xz - camPos.xz;
  d -= worldSize * floor(d / worldSize + 0.5);
  vec3 foot = vec3(camPos.x + d.x, source.y, camPos.z + d.y);
  float dist = distance(foot, camPos);
  if (dist > 7000.0) return;
  float drop = source.w;
  float a = fract(path.z * 7.31);
  float b = fract(path.z * 13.77);
  float phase = fract(envTime * (0.1 + 0.05 * a) + b);
  vec2 away = -normalize(path.xy + vec2(1e-3, 0.0));
  vec3 p = foot;
  float size;
  float alpha;
  if (path.w > 0.5) {
    p.xz += away * mix(2.0, 14.0 + drop * 0.12, phase) + (vec2(a, b) - 0.5) * (12.0 + drop * 0.08);
    p.y += 1.0 + phase * (7.0 + drop * 0.13);
    size = mix(5.0, 15.0 + drop * 0.07, phase);
    alpha = 0.34 * sin(3.1416 * phase);
  } else {
    float f = fract(phase + envTime * 0.12);
    p.xz += path.xy * (1.0 - f) + away * 5.0 * f;
    p.y += drop * (1.0 - f) * (1.0 - 0.12 * f);
    size = mix(5.0, 13.0, f);
    alpha = 0.2 * sin(3.1416 * f);
  }
  vec3 dir = normalize(camPos - p);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), dir));
  vec3 up = cross(dir, right);
  vec3 world = p + (right * position.x + up * position.y) * size;
  vec2 o = world.xz - camPos.xz;
  world.y -= dot(o, o) / 12720000.0;
  vCard = position.xy;
  vTurn = a * 6.28;
  vec3 irr = lightIrradiance(p.y) * terrainShadow(p + vec3(0.0, 6.0, 0.0));
  float through = 0.55 + 1.1 * pow(max(dot(-dir, scatterSun), 0.0), 6.0);
  vLit = vec4(irr * 0.3183 * through + ambSky * 2.3 + envFlash * vec3(0.5, 0.55, 0.7), alpha * smoothstep(12.0, 60.0, dist) * (1.0 - smoothstep(5200.0, 7000.0, dist)));
  vAirL = aerialPerspective(camPos, world, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const sprayFragment = `
precision highp sampler2DArray;
in vec2 vCard;
in vec3 vAirT;
in vec3 vAirL;
flat in vec4 vLit;
flat in float vTurn;
uniform sampler2DArray matA;
out highp vec4 outColor;
${skyGLSL}
void main() {
  float d = length(vCard);
  if (d > 1.0) discard;
  float c = cos(vTurn);
  float s = sin(vTurn);
  vec2 q = vec2(vCard.x * c - vCard.y * s, vCard.x * s + vCard.y * c);
  float n = texture(matA, vec3(q * 0.16 + vTurn, 6.0)).g;
  float a = vLit.a * (1.0 - d * d) * smoothstep(0.16, 0.6, n + 0.35 * (1.0 - d));
  outColor = vec4(vLit.rgb * 0.82 * vAirT + vAirL, a);
}`;

function boulder() {
  const v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const faces = [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]];
  const mids = new Map();
  const mid = (a, b) => {
    const key = a < b ? a * 100 + b : b * 100 + a;
    if (!mids.has(key)) {
      const p = v[a].map((x, i) => x + v[b][i]);
      const l = Math.hypot(...p);
      mids.set(key, v.push(p.map((x) => x / l)) - 1);
    }
    return mids.get(key);
  };
  const index = [];
  for (const [a, b, c] of faces) {
    const x = mid(a, b);
    const y = mid(b, c);
    const z = mid(c, a);
    index.push(a, x, z, x, b, y, z, y, c, x, y, z);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(v.flat()), 3));
  g.setIndex(index);
  return g;
}

function card() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function sprayGeometry(puffs) {
  const { falls, dam } = terrainState.places;
  const list = falls.map(([x, y, z, drop, tx, tz]) => [x, y, z, drop, tx, tz]);
  for (const s of [-30, 30]) list.push([dam.x + dam.dx * 78 - dam.dz * s, dam.foot, dam.z + dam.dz * 78 + dam.dx * s, 60, -dam.dx * 26, -dam.dz * 26]);
  const source = [];
  const path = [];
  list.forEach(([x, y, z, drop, tx, tz], i) => {
    for (let k = 0; k < puffs; k++) {
      source.push(x, y, z, drop);
      path.push(tx, tz, (i * puffs + k) * 0.6180339 + 0.13, k % 3 === 2 ? 0 : 1);
    }
  });
  const g = card();
  g.setAttribute('source', new THREE.InstancedBufferAttribute(Float32Array.from(source), 4));
  g.setAttribute('path', new THREE.InstancedBufferAttribute(Float32Array.from(path), 4));
  g.instanceCount = list.length * puffs;
  return g;
}

const forward = new THREE.Vector3();

export class Scatter {
  constructor(shared, level) {
    const amount = (QUALITY[level] || QUALITY.high).trees ?? 1;
    this.group = new THREE.Group();
    this.layers = [];
    this.meshes = [];
    if (amount > 0.5) {
      this.grid(boulder(), rockVertex, rockFragment, shared, 560 * Math.pow(amount, 0.8), ROCK_SPACING);
      this.grid(card(), plantVertex, plantFragment, shared, 230 * Math.pow(amount, 0.8), PLANT_SPACING);
    }
    this.mesh(
      sprayGeometry(amount > 0.5 ? 18 : 8),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: sprayVertex,
        fragmentShader: sprayFragment,
        uniforms: shared,
        transparent: true,
        depthWrite: false,
      }),
      3,
    );
  }

  mesh(geometry, material, order) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    this.group.add(mesh);
    this.meshes.push(mesh);
    return mesh;
  }

  grid(geometry, vertexShader, fragmentShader, shared, radius, spacing) {
    const size = Math.ceil((radius * COVER * 2) / spacing);
    geometry.instanceCount = size * size;
    const uniforms = {
      ...shared,
      ranges: { value: new THREE.Vector4(radius, 0, 0, 0) },
      gridOrigin: { value: new THREE.Vector2() },
      gridSize: { value: size },
      gap: { value: spacing },
      swell: { value: 1 },
      band: { value: new THREE.Vector4() },
    };
    const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide });
    this.layers.push({ mesh: this.mesh(geometry, material, -1), material, radius, spacing, size });
  }

  update(camera) {
    camera.getWorldDirection(forward);
    for (const { mesh, material, radius, spacing, size } of this.layers) {
      mesh.visible = camera.position.y < 3600 + radius;
      const x = camera.position.x + forward.x * radius * SHIFT;
      const z = camera.position.z + forward.z * radius * SHIFT;
      material.uniforms.gridOrigin.value.set(Math.floor(x / spacing - size / 2), Math.floor(z / spacing - size / 2));
    }
  }

  dispose() {
    this.meshes.forEach((m) => {
      m.geometry.dispose();
      m.material.dispose();
    });
  }
}
