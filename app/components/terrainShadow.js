import * as THREE from 'three';
import { env } from './environment.js';
import { TERRAIN, terrainHeight, terrainState } from './terrain.js';
import { fullscreenTriangle } from './terrainTextures.js';

const LIT = new THREE.DataTexture(new Float32Array([-1000, 1, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
LIT.needsUpdate = true;

const MIN_ELEVATION = 0.018;
const STEPS = 60;

export const terrainShadowUniforms = {
  sunShadowA: { value: LIT },
  sunShadowB: { value: LIT },
  sunShadowMix: { value: 1 },
};

export const terrainShadowGLSL = `
uniform sampler2D sunShadowA;
uniform sampler2D sunShadowB;
uniform float sunShadowMix;

vec2 terrainShadowHeight(vec2 xz) {
  vec2 uv = xz / ${TERRAIN.world.toFixed(1)};
  return mix(textureLod(sunShadowA, uv, 0.0).rg, textureLod(sunShadowB, uv, 0.0).rg, sunShadowMix);
}

float terrainShadow(vec3 p) {
  vec2 s = terrainShadowHeight(p.xz);
  return smoothstep(-s.g, s.g, p.y - s.r);
}`;

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = `
uniform sampler2D heightTex;
uniform vec3 lightDir;
uniform float worldSize;
varying vec2 vUv;

float surface(vec2 uv, float lod) {
  vec2 s = textureLod(heightTex, uv, lod).rg;
  return max(s.x, s.y);
}

void main() {
  vec2 dir = lightDir.xz / max(length(lightDir.xz), 1e-4);
  float rise = lightDir.y / max(length(lightDir.xz), 1e-4);
  float h0 = surface(vUv, 1.0);
  float reach = clamp((${TERRAIN.maxHeight.toFixed(1)} - h0) / rise, 300.0, 24000.0);
  float best = -1e4;
  float width = 3.0;
  float previous = 26.0;
  for (int i = 1; i <= ${STEPS}; i++) {
    float f = float(i) / ${STEPS.toFixed(1)};
    float t = 26.0 + 22.0 * float(i) + reach * f * f * f;
    float gap = t - previous;
    previous = t;
    float lod = clamp(log2(gap / 40.0), 0.0, 4.0);
    float h = surface(vUv + dir * t / worldSize, lod) - t * rise;
    if (h > best) {
      best = h;
      width = 2.5 + t * 0.011;
    }
  }
  gl_FragColor = vec4(best, clamp(width, 3.0, 70.0), 0.0, 1.0);
}`;

export class TerrainShadowPass {
  constructor(heightTex, size = 1024, strips = 48) {
    this.size = size;
    this.strips = strips;
    this.row = 0;
    this.warm = false;
    this.fade = 1;
    this.direction = new THREE.Vector3(0, 1, 0);
    this.goal = new THREE.Vector3(0, 1, 0);
    this.targets = [0, 1, 2].map(
      () =>
        new THREE.WebGLRenderTarget(size, size, {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          depthBuffer: false,
          wrapS: THREE.RepeatWrapping,
          wrapT: THREE.RepeatWrapping,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          generateMipmaps: false,
        }),
    );
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: { heightTex: { value: heightTex }, lightDir: { value: this.direction }, worldSize: { value: TERRAIN.world } },
    });
    this.geometry = fullscreenTriangle();
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(mesh);
    this.camera = new THREE.Camera();
  }

  aim(out) {
    out.copy(env.lightDir);
    const flat = Math.hypot(out.x, out.z) || 1e-4;
    out.y = Math.max(out.y, MIN_ELEVATION * flat);
    return out.normalize();
  }

  draw(gl, target, y, rows) {
    const previous = gl.getRenderTarget();
    const auto = gl.autoClear;
    gl.autoClear = false;
    target.viewport.set(0, 0, this.size, this.size);
    target.scissor.set(0, y, this.size, rows);
    target.scissorTest = true;
    gl.setRenderTarget(target);
    gl.render(this.scene, this.camera);
    gl.setRenderTarget(previous);
    gl.autoClear = auto;
  }

  rebuild(gl) {
    this.aim(this.direction);
    this.goal.copy(this.direction);
    this.draw(gl, this.targets[0], 0, this.size);
    terrainShadowUniforms.sunShadowA.value = this.targets[0].texture;
    terrainShadowUniforms.sunShadowB.value = this.targets[0].texture;
    terrainShadowUniforms.sunShadowMix.value = 1;
    this.front = 0;
    this.back = 0;
    this.next = 1;
    this.row = 0;
    this.idle = true;
    this.warm = true;
  }

  update(gl) {
    if (!this.warm) return this.rebuild(gl);
    const u = terrainShadowUniforms;
    if (this.row === 0) {
      this.aim(this.goal);
      const turn = this.goal.angleTo(this.direction);
      if (turn > 0.12) return this.rebuild(gl);
      if (turn < 0.0004) {
        if (!this.idle) {
          u.sunShadowMix.value = Math.min(1, u.sunShadowMix.value + 1 / this.strips);
          if (u.sunShadowMix.value >= 1) this.idle = true;
        }
        return;
      }
      this.direction.copy(this.goal);
    }
    const rows = Math.ceil(this.size / this.strips);
    this.draw(gl, this.targets[this.next], this.row, Math.min(rows, this.size - this.row));
    this.row += rows;
    if (this.row >= this.size) {
      this.back = this.front;
      this.front = this.next;
      this.next = 3 - this.back - this.front;
      if (this.next === this.front || this.next === this.back || this.next > 2) this.next = [0, 1, 2].find((k) => k !== this.front && k !== this.back);
      u.sunShadowA.value = this.targets[this.back].texture;
      u.sunShadowB.value = this.targets[this.front].texture;
      this.row = 0;
      this.idle = false;
      u.sunShadowMix.value = 0;
      return;
    }
    u.sunShadowMix.value = this.idle ? 1 : Math.min(1, this.row / this.size);
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
    this.material.dispose();
    this.geometry.dispose();
    terrainShadowUniforms.sunShadowA.value = LIT;
    terrainShadowUniforms.sunShadowB.value = LIT;
    terrainShadowUniforms.sunShadowMix.value = 1;
  }
}

export function terrainLightAt(p, dir = env.lightDir) {
  if (!terrainState.active || !terrainState.heights) return 1;
  const flat = Math.hypot(dir.x, dir.z) || 1e-4;
  const rise = Math.max(dir.y / flat, MIN_ELEVATION);
  const dx = dir.x / flat;
  const dz = dir.z / flat;
  let clear = 1;
  let t = 30;
  for (let i = 0; i < 26; i++) {
    const y = p.y + t * rise;
    if (y > TERRAIN.maxHeight) break;
    const margin = (y - terrainHeight(p.x + dx * t, p.z + dz * t)) / (4 + t * 0.012);
    if (margin < clear) clear = margin;
    if (clear < -1) return 0;
    t += 30 + t * 0.22;
  }
  return Math.min(1, Math.max(0, clear * 0.5 + 0.5));
}
