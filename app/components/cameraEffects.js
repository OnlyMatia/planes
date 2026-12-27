import { Effect, Pass } from 'postprocessing';
import * as THREE from 'three';
import { env } from './environment.js';

const NEAR_LIMIT = 40;

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const blurFragment = `
uniform sampler2D inputBuffer;
uniform sampler2D depthBuffer;
uniform mat4 projInv;
uniform mat4 camWorld;
uniform mat4 reprojection;
uniform vec2 resolution;
uniform float strength;
uniform float rush;
uniform float nearDepth;
uniform float frame;
varying vec2 vUv;

const int SAMPLES = 9;

void main() {
  vec4 base = texture2D(inputBuffer, vUv);
  float depth = texture2D(depthBuffer, vUv).r;
  gl_FragColor = base;
  if (depth < nearDepth) return;

  vec4 p = projInv * vec4(vUv * 2.0 - 1.0, min(depth, 0.99999994) * 2.0 - 1.0, 1.0);
  vec3 view = p.xyz / p.w;
  vec3 rel = (camWorld * vec4(view, 0.0)).xyz;
  vec4 clip = depth >= 0.9999999 ? reprojection * vec4(normalize(rel) * 1e6, 1.0) : reprojection * vec4(rel, 1.0);
  if (clip.w <= 0.0) return;
  vec2 velocity = (vUv - (clip.xy / clip.w * 0.5 + 0.5)) * strength;
  vec2 arm = vUv - 0.5;
  velocity += arm * rush * smoothstep(0.1, 0.55, length(arm));
  float len = length(velocity);
  if (len * resolution.y < 0.75) return;
  velocity *= min(1.0, (0.03 + 0.06 * rush) / len);

  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + frame * 0.61803399);
  vec4 sum = base;
  float weight = 1.0;
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) + jitter) / float(SAMPLES) - 0.5;
    vec2 uv = vUv + velocity * t;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
    float w = step(nearDepth, texture2D(depthBuffer, uv).r);
    sum += texture2D(inputBuffer, uv) * w;
    weight += w;
  }
  gl_FragColor = sum / weight;
}`;

export class MotionBlurPass extends Pass {
  constructor(camera, history) {
    super('MotionBlurPass');
    this.needsDepthTexture = true;
    this.viewCamera = camera;
    this.history = history;
    this.frame = 0;
    this.fullscreenMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: blurFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        inputBuffer: { value: null },
        depthBuffer: { value: null },
        projInv: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        reprojection: { value: new THREE.Matrix4() },
        resolution: { value: new THREE.Vector2(1, 1) },
        strength: { value: 0 },
        rush: { value: 0 },
        nearDepth: { value: 0 },
        frame: { value: 0 },
      },
    });
  }

  update({ allowed, delta, boost, rush = 0 }) {
    const h = this.history;
    const calm = (1 - THREE.MathUtils.smoothstep(h.moved, 90, 170)) * (1 - THREE.MathUtils.smoothstep(h.turned, 0.3, 0.6));
    const moving = h.moved > 1e-3 || h.turned > 1e-4;
    this.enabled = allowed && h.valid && calm > 0 && moving && delta > 0;
    this.fullscreenMaterial.uniforms.strength.value = calm * Math.min(1, 1 / 60 / THREE.MathUtils.clamp(delta, 1e-3, 0.1)) * (0.35 + 0.3 * boost + 0.45 * rush);
    this.fullscreenMaterial.uniforms.rush.value = rush * rush * 0.036;
  }

  setDepthTexture(depthTexture) {
    this.fullscreenMaterial.uniforms.depthBuffer.value = depthTexture;
  }

  setSize(width, height) {
    this.fullscreenMaterial.uniforms.resolution.value.set(width, height);
  }

  render(renderer, inputBuffer, outputBuffer) {
    const camera = this.viewCamera;
    const u = this.fullscreenMaterial.uniforms;
    this.frame = (this.frame + 1) % 64;
    u.frame.value = this.frame;
    u.inputBuffer.value = inputBuffer.texture;
    u.projInv.value.copy(camera.projectionMatrixInverse);
    u.camWorld.value.copy(camera.matrixWorld);
    u.reprojection.value.copy(this.history.matrix);
    u.nearDepth.value = (camera.far / (camera.far - camera.near)) * (1 - camera.near / NEAR_LIMIT);
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);
  }
}

const meterFragment = `
uniform sampler2D inputBuffer;
uniform sampler2D previous;
uniform float base;
uniform vec3 sunUv;
uniform float blend;
uniform float reset;
varying vec2 vUv;

void main() {
  float sum = 0.0;
  float weight = 0.0;
  for (int y = 0; y < 8; y++) {
    for (int x = 0; x < 10; x++) {
      vec2 uv = (vec2(float(x), float(y)) + 0.5) / vec2(10.0, 8.0);
      vec3 c = min(texture2D(inputBuffer, uv).rgb, vec3(8.0));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec2 d = uv - 0.5;
      float w = exp(-dot(d, d) * 5.0);
      sum += log(max(l, 1e-4)) * w;
      weight += w;
    }
  }
  float average = exp(sum / weight);
  float sun = 0.0;
  if (sunUv.z > 0.0) {
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982;
      vec2 uv = sunUv.xy + vec2(cos(a), sin(a)) * 0.006;
      vec2 edge = step(vec2(0.0), uv) * step(uv, vec2(1.0));
      sun += texture2D(inputBuffer, uv).a * edge.x * edge.y * 0.125;
    }
  }
  float target = clamp(pow(METER_KEY / max(average * base, 1e-3), 0.25), 0.82, 1.2);
  vec4 old = texture2D(previous, vec2(0.5));
  if (!(old.r > 0.1 && old.r < 10.0 && old.g >= 0.0)) old = vec4(1.0, 0.0, 0.0, 1.0);
  if (!(target > 0.1)) target = 1.0;
  gl_FragColor = vec4(mix(old.r, target, max(blend, reset)), mix(old.g, sun, max(clamp(blend * 5.0, 0.0, 1.0), reset)), average, 1.0);
}`;

export class MeterPass extends Pass {
  constructor(effect) {
    super('MeterPass');
    this.needsSwap = false;
    this.effect = effect;
    this.fresh = true;
    this.index = 0;
    this.targets = [0, 1].map(
      () =>
        new THREE.WebGLRenderTarget(1, 1, {
          type: THREE.HalfFloatType,
          depthBuffer: false,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
        }),
    );
    this.sunUv = new THREE.Vector3();
    this.fullscreenMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: meterFragment,
      depthTest: false,
      depthWrite: false,
      defines: { METER_KEY: '0.17' },
      uniforms: {
        inputBuffer: { value: null },
        previous: { value: null },
        base: { value: 1 },
        sunUv: { value: this.sunUv },
        blend: { value: 0 },
        reset: { value: 1 },
      },
    });
  }

  render(renderer, inputBuffer, outputBuffer, deltaTime = 0) {
    const u = this.fullscreenMaterial.uniforms;
    const previous = this.targets[this.index];
    this.index = 1 - this.index;
    const next = this.targets[this.index];
    u.inputBuffer.value = inputBuffer.texture;
    u.previous.value = previous.texture;
    u.blend.value = 1 - Math.exp(-deltaTime * 1.4);
    u.base.value = env.exposure;
    this.effect.uniforms.get('base').value = env.exposure;
    u.reset.value = this.fresh ? 1 : 0;
    this.fresh = false;
    renderer.setRenderTarget(next);
    renderer.render(this.scene, this.camera);
    this.effect.uniforms.get('meter').value = next.texture;
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
    super.dispose();
  }
}

const exposureFragment = `
uniform sampler2D meter;
uniform float base;
uniform vec3 sunUv;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform mat4 projInv;
uniform mat4 camWorld;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec4 m = texture2D(meter, vec2(0.5));
  vec3 color = inputColor.rgb;
  if (sunUv.z > 0.0 && m.g > 0.001) {
    vec4 p = projInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec3 dir = normalize((camWorld * vec4(p.xyz / p.w, 0.0)).xyz);
    float mu = max(dot(dir, sunDir), 0.0);
    vec2 d = (uv - sunUv.xy) * vec2(aspect, 1.0);
    float angle = atan(d.y, d.x);
    float streak = pow(abs(cos(angle * 3.0 + 0.35)), 48.0) * exp(-length(d) * 16.0);
    float veil = pow(mu, 700.0) * 0.12 + pow(mu, 40.0) * 0.006;
    color += sunColor * m.g * (veil + streak * 0.05);
  }
  outputColor = vec4(color * m.r * base, inputColor.a);
}`;

export class ExposureEffect extends Effect {
  constructor() {
    super('ExposureEffect', exposureFragment, {
      uniforms: new Map([
        ['meter', new THREE.Uniform(null)],
        ['base', new THREE.Uniform(1)],
        ['sunUv', new THREE.Uniform(new THREE.Vector3())],
        ['sunDir', new THREE.Uniform(env.lightDir)],
        ['sunColor', new THREE.Uniform(env.cloudLight)],
        ['projInv', new THREE.Uniform(new THREE.Matrix4())],
        ['camWorld', new THREE.Uniform(new THREE.Matrix4())],
      ]),
    });
  }
}
