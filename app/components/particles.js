import { Pass } from 'postprocessing';
import * as THREE from 'three';
import { env } from './environment.js';
import { skyGLSL, skyUniforms } from './sky.js';
import { SPACE_SUN_COLOR, SPACE_SUN_DIR } from './spaceSky.js';

export const PUFF = 0;
export const SPARK = 1;
export const FLASH = 2;

const STRIDE = 20;
const NOISE_SIZE = 128;

export const particleScene = new THREE.Scene();
particleScene.matrixAutoUpdate = false;

export const particleUniforms = {
  ...skyUniforms(),
  depthTex: { value: null },
  cloudColorTex: { value: null },
  cloudInfoTex: { value: null },
  hasClouds: { value: 0 },
  resolution: { value: new THREE.Vector2(1, 1) },
  clipRange: { value: new THREE.Vector2(1, 1000) },
  noiseMap: { value: null },
  lightDir: { value: new THREE.Vector3(0, 1, 0) },
  lightColor: { value: new THREE.Color(1, 1, 1) },
  ambientUp: { value: new THREE.Color() },
  ambientDown: { value: new THREE.Color() },
  camPos: { value: new THREE.Vector3() },
};

export function setParticleLighting(space) {
  const u = particleUniforms;
  u.lightDir.value.copy(space ? SPACE_SUN_DIR : env.lightDir);
  u.lightColor.value.copy(space ? SPACE_SUN_COLOR : env.lightColor).multiplyScalar(space ? 3 : env.lightIntensity);
  if (space) {
    u.ambientUp.value.setRGB(0.1, 0.11, 0.15);
    u.ambientDown.value.setRGB(0.05, 0.05, 0.07);
  } else {
    u.ambientUp.value.copy(env.ambientSky).multiplyScalar(2.2);
    u.ambientDown.value.copy(env.ambientGround).multiplyScalar(2.2);
  }
}

let noiseTexture = null;

function createNoiseTexture() {
  const n = NOISE_SIZE;
  const field = new Float32Array(n * n);
  let amplitude = 1;
  for (let period = 4; period <= 64; period *= 2) {
    const lattice = new Float32Array(period * period);
    for (let i = 0; i < lattice.length; i++) {
      const s = Math.sin((i + 1) * 12.9898 + period * 78.233) * 43758.5453;
      lattice[i] = s - Math.floor(s);
    }
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * period;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * period;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % period;
        const y1 = (y0 + 1) % period;
        const a = lattice[y0 * period + x0] * (1 - sx) + lattice[y0 * period + x1] * sx;
        const b = lattice[y1 * period + x0] * (1 - sx) + lattice[y1 * period + x1] * sx;
        field[y * n + x] += (1 - Math.abs(2 * (a * (1 - sy) + b * sy) - 1)) * amplitude;
      }
    }
    amplitude *= 0.55;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of field) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (let i = 0; i < field.length; i++) field[i] = (field[i] - lo) / (hi - lo);
  const data = new Uint8Array(n * n * 4);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const h = field[y * n + x];
      const dx = field[y * n + ((x + 1) % n)] - field[y * n + ((x + n - 1) % n)];
      const dy = field[((y + 1) % n) * n + x] - field[((y + n - 1) % n) * n + x];
      const k = (y * n + x) * 4;
      data[k] = byte(h);
      data[k + 1] = byte(0.5 - dx * 2.2);
      data[k + 2] = byte(0.5 - dy * 2.2);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export const motionGLSL = `
vec3 particleTravel(vec3 velocity, float drag, float gravity, float age) {
  float reach = drag > 0.01 ? (1.0 - exp(-drag * age)) / drag : age;
  float fall = drag > 0.01 ? gravity * (age - reach) / drag : 0.5 * gravity * age * age;
  return velocity * reach + vec3(0.0, fall, 0.0);
}`;

export function particleTravel(velocity, drag, gravity, age, out) {
  const reach = drag > 0.01 ? (1 - Math.exp(-drag * age)) / drag : age;
  out.copy(velocity).multiplyScalar(reach);
  out.y += drag > 0.01 ? (gravity * (age - reach)) / drag : 0.5 * gravity * age * age;
  return out;
}

const vertexShader = `
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
attribute vec4 iD;
attribute vec4 iE;
uniform float time;
uniform vec3 camPos;
uniform vec2 resolution;
uniform sampler2D cloudColorTex;
uniform sampler2D cloudInfoTex;
uniform float hasClouds;
varying vec2 vQuad;
varying vec4 vLife;
varying vec4 vLook;
varying vec4 vPlace;
varying vec4 vHaze;

${skyGLSL}
${motionGLSL}

void main() {
  float age = time - iA.w;
  float life = iC.x;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (age < 0.0 || age >= life || life <= 0.0) return;

  float x = age / life;
  float kind = iC.w;
  vec3 world = iA.xyz + particleTravel(iB.xyz, iB.w, iE.y, age);
  vec4 mv = viewMatrix * vec4(world, 1.0);
  float dist = length(mv.xyz);
  float size = mix(iC.y, iC.z, 1.0 - exp(-4.0 * x));
  float fade = 1.0;

  if (kind > 0.5 && kind < 1.5) {
    if (mv.z > -0.5) return;
    vec3 speed = iB.xyz * exp(-iB.w * age) + vec3(0.0, iE.y * age, 0.0);
    vec3 axis = (viewMatrix * vec4(speed, 0.0)).xyz;
    vec2 dir = length(axis.xy) > 1e-3 ? normalize(axis.xy) : vec2(1.0, 0.0);
    float pixel = -mv.z / (projectionMatrix[1][1] * resolution.y * 0.5);
    float width = iC.y * (1.0 - 0.6 * x);
    float drawn = max(width, pixel * 0.7);
    fade = clamp(width / drawn, 0.12, 1.0);
    float len = drawn + min(length(axis.xy) * 0.018, iC.y * 14.0);
    mv.xy += dir * position.x * len + vec2(-dir.y, dir.x) * position.y * drawn;
  } else {
    float clear = size * 1.1 + iE.z;
    fade = kind > 1.5 ? 1.0 : smoothstep(min(size * 0.35 + 1.0, clear * 0.45), clear, dist);
    if (fade <= 0.0) return;
    mv.xy += position.xy * size;
  }

  gl_Position = projectionMatrix * mv;
  vQuad = position.xy;
  vLife = vec4(age, x, kind, iE.x);
  vLook = vec4(iD.xyz, iD.w * fade);
  vPlace = vec4(-mv.z, size, 0.0, 0.0);
  vHaze = vec4(0.0, 0.0, 0.0, 1.0);

  if (hasClouds > 0.5) {
    vec3 airT;
    vHaze.rgb = aerialPerspective(camPos, world, airT);
    vHaze.a = dot(airT, vec3(0.3333));
    vec4 clip = projectionMatrix * viewMatrix * vec4(world, 1.0);
    vec2 uv = clamp(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5, vec2(0.0), vec2(1.0));
    float cloudDist = textureLod(cloudInfoTex, uv, 0.0).r;
    float veil = smoothstep(cloudDist * 0.85, cloudDist * 1.15, dist);
    vLook.w *= mix(1.0, textureLod(cloudColorTex, uv, 0.0).a, veil);
  }
}`;

const fragmentShader = `
uniform sampler2D depthTex;
uniform sampler2D noiseMap;
uniform vec2 resolution;
uniform vec2 clipRange;
uniform vec3 lightDir;
uniform vec3 lightColor;
uniform vec3 ambientUp;
uniform vec3 ambientDown;
varying vec2 vQuad;
varying vec4 vLife;
varying vec4 vLook;
varying vec4 vPlace;
varying vec4 vHaze;

vec3 fireColor(float t) {
  vec3 c = vec3(1.35, 0.23, 0.03) * smoothstep(0.08, 0.35, t);
  c += vec3(4.4, 1.55, 0.2) * smoothstep(0.3, 0.7, t);
  c += vec3(7.0, 6.0, 3.4) * smoothstep(0.65, 1.15, t);
  c += vec3(8.0, 9.0, 9.5) * smoothstep(1.1, 1.8, t);
  return c;
}

void main() {
  float r = length(vQuad);
  if (r >= 1.0 && vLife.z != 1.0) discard;
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  float gap = sceneZ - vPlace.x;
  float age = vLife.x;
  float x = vLife.y;
  float seed = vLife.w;

  if (vLife.z > 0.5) {
    if (gap < 0.0 && vLife.z < 1.5) discard;
    vec3 glow;
    if (vLife.z < 1.5) {
      float body = (1.0 - vQuad.y * vQuad.y) * smoothstep(1.0, 0.2, abs(vQuad.x));
      glow = fireColor(vLook.x * exp(-vLook.y * age)) * body * vLook.w;
    } else {
      float soft = clamp(gap / vPlace.y + 0.6, 0.0, 1.0);
      float core = 1.0 - r;
      glow = vec3(1.0, 0.72, 0.42) * vLook.x * (core * core * core + 0.18 * core) * exp(-vLook.y * age) * (1.0 - x) * soft * vLook.w;
    }
    gl_FragColor = vec4(glow * vHaze.a, 0.0);
    return;
  }

  float soft = clamp(gap / (vPlace.y * 0.5) + 0.35, 0.0, 1.0);
  if (soft <= 0.0) discard;
  float spin = seed * 6.2831853 + age * (fract(seed * 7.3) - 0.5) * 0.7;
  float cs = cos(spin);
  float sn = sin(spin);
  vec2 q = mat2(cs, sn, -sn, cs) * vQuad;
  vec2 shift = vec2(fract(seed * 13.7), fract(seed * 31.1));
  vec3 big = texture2D(noiseMap, q * 0.23 + shift).rgb;
  vec3 fine = texture2D(noiseMap, q * 0.62 + shift.yx + big.rg * 0.12 - vec2(0.0, age * 0.05)).rgb;
  float billow = big.r * 0.62 + fine.r * 0.38;
  float erode = mix(0.02, 0.5, x * x);
  float body = (1.0 - r) * 1.55 + (billow - 0.6) * 1.7 - 0.12;
  float shape = smoothstep(erode, erode + 0.62, body) * smoothstep(1.0, 0.6, r);
  float alpha = shape * vLook.w * soft * smoothstep(0.0, 0.03, x) * (1.0 - smoothstep(0.55, 1.0, x));
  if (alpha < 0.003) discard;

  vec2 bump = (big.gb - 0.5) * 1.1 + (fine.gb - 0.5) * 0.9;
  bump = mat2(cs, -sn, sn, cs) * bump;
  vec3 normal = normalize(vec3(vQuad * 0.6 + bump * 1.25, 1.0 - 0.45 * r));
  vec3 sun = (viewMatrix * vec4(lightDir, 0.0)).xyz;
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  float wrap = clamp(dot(normal, sun) * 0.62 + 0.38, 0.0, 1.0);
  float through = pow(clamp(-sun.z * 0.5 + 0.5, 0.0, 1.0), 6.0) * (1.0 - shape * 0.6) * smoothstep(0.0, 0.5, shape);
  float cavity = mix(0.3, 1.15, smoothstep(0.25, 0.85, billow));
  vec3 light = lightColor * (wrap * wrap * 0.3 + through * 0.16) * cavity + mix(ambientDown, ambientUp, dot(normal, up) * 0.5 + 0.5) * cavity;
  vec3 color = vLook.z * vec3(1.0, 0.97, 0.93) * light;

  float heat = vLook.x * exp(-vLook.y * age);
  float temperature = heat * (0.35 + 1.15 * fine.r) * (1.1 - r * 0.55);
  vec3 fire = fireColor(temperature);
  color = color * (1.0 - smoothstep(0.3, 1.0, temperature) * 0.8) + fire;
  color = color * vHaze.a + vHaze.rgb;
  gl_FragColor = vec4(color * alpha, alpha);
}`;

export class ParticlePool {
  constructor(capacity, renderOrder = 0) {
    if (!noiseTexture) noiseTexture = createNoiseTexture();
    particleUniforms.noiseMap.value = noiseTexture;
    this.capacity = capacity;
    this.cursor = 0;
    this.time = 0;
    this.expires = 0;
    this.warm = 3;
    this.time0 = { value: 0 };
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.geometry.instanceCount = capacity;
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['iA', 'iB', 'iC', 'iD', 'iE'].forEach((name, i) => this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...particleUniforms, time: this.time0 },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  emit(o) {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    const k = i * STRIDE;
    const d = this.data;
    const birth = this.time + (o.delay || 0);
    d[k] = o.position.x;
    d[k + 1] = o.position.y;
    d[k + 2] = o.position.z;
    d[k + 3] = birth;
    d[k + 4] = o.velocity.x;
    d[k + 5] = o.velocity.y;
    d[k + 6] = o.velocity.z;
    d[k + 7] = o.drag;
    d[k + 8] = o.life;
    d[k + 9] = o.size;
    d[k + 10] = o.grow;
    d[k + 11] = o.kind;
    d[k + 12] = o.heat;
    d[k + 13] = o.cool;
    d[k + 14] = o.shade;
    d[k + 15] = o.opacity;
    d[k + 16] = Math.random();
    d[k + 17] = o.gravity;
    d[k + 18] = o.near ?? 6;
    this.expires = Math.max(this.expires, birth + o.life);
    this.buffer.addUpdateRange(k, STRIDE);
    this.buffer.needsUpdate = true;
  }

  update(dt) {
    this.time += dt;
    this.time0.value = this.time;
    if (this.warm > 0) this.warm -= 1;
    this.mesh.visible = this.warm > 0 || this.time < this.expires;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class ParticlePass extends Pass {
  constructor(camera, cloudPass = null) {
    super('ParticlePass', particleScene, camera);
    this.needsSwap = false;
    this.needsDepthTexture = true;
    this.cloudPass = cloudPass;
    setParticleLighting(!cloudPass);
  }

  setDepthTexture(depthTexture) {
    particleUniforms.depthTex.value = depthTexture;
  }

  setSize(width, height) {
    particleUniforms.resolution.value.set(width, height);
  }

  render(renderer, inputBuffer) {
    if (!particleScene.children.some((c) => c.visible)) return;
    const u = particleUniforms;
    const camera = this.camera;
    u.clipRange.value.set(camera.near, camera.far);
    u.camPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.hasClouds.value = this.cloudPass ? 1 : 0;
    if (this.cloudPass) {
      setParticleLighting(false);
      u.cloudColorTex.value = this.cloudPass.colorTexture;
      u.cloudInfoTex.value = this.cloudPass.infoTexture;
    }
    renderer.setRenderTarget(inputBuffer);
    renderer.render(this.scene, camera);
  }

  dispose() {
    particleUniforms.depthTex.value = null;
    particleUniforms.cloudColorTex.value = null;
    particleUniforms.cloudInfoTex.value = null;
  }
}
