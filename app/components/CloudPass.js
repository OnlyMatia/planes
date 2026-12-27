import { Pass } from 'postprocessing';
import * as THREE from 'three';
import { CLOUD, cloudDensityGLSL, cloudState, cloudUniforms, glslFloat } from './cloudParams.js';
import { env } from './environment.js';
import { skyGLSL, skyUniforms } from './sky.js';
import { atmosphere, flashes } from './storm.js';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const commonGLSL = `
uniform mat4 projInv;
uniform mat4 camWorld;

vec3 viewPos(vec2 uv, float depth) {
  vec4 p = projInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

vec3 worldDir(vec2 uv) {
  return normalize((camWorld * vec4(normalize(viewPos(uv, 1.0)), 0.0)).xyz);
}

float sceneDistance(sampler2D depthTex, vec2 uv) {
  float d = texture2D(depthTex, uv).r;
  return d >= 0.9999999 ? 1e6 : length(viewPos(uv, d));
}`;

const marchFragment = `
uniform sampler2D depthBuffer;
uniform vec3 camPos;
uniform vec3 cloudLight;
uniform float extinction;
uniform float sunScale;
uniform float ambientScale;
uniform vec4 flashPos[3];
uniform vec3 flashCol[3];
uniform float frame;
uniform vec2 subPixel;
varying vec2 vUv;
layout(location = 0) out highp vec4 outColor;
layout(location = 1) out highp vec4 outInfo;

${skyGLSL}
${commonGLSL}
${cloudDensityGLSL}

const float MAX_DIST = 45000.0;

float marchDensity(vec3 p, float dist) {
  float h = (p.y - CLOUD_BOTTOM) / (CLOUD_TOP - CLOUD_BOTTOM);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = p + vec3(cloudTime * ${glslFloat(CLOUD.windX)}, 0.0, cloudTime * ${glslFloat(CLOUD.windZ)});
  float weather = clamp(cloudRemap(texture(noiseTex, vec3(q.x * WEATHER_SCALE, 0.37, q.z * WEATHER_SCALE)).r, 0.6, 0.78, 0.0, 1.0), 0.0, 1.0);
  float cov = clamp((coverage + (weather - 0.5) * 0.5) * (1.0 - ${glslFloat(CLOUD.topTaper)} * h), 0.0, 0.97);
  float edge = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.35, 1.0, h));
  if (edge <= 1.0 - cov) return 0.0;
  vec4 n = texture(noiseTex, q * BASE_SCALE);
  float wf = n.g * 0.625 + n.b * 0.25 + n.a * 0.125;
  float shape = clamp(cloudRemap(cloudRemap(n.r, wf - 1.0, 1.0, 0.0, 1.0), 0.7, 0.9, 0.0, 1.0), 0.0, 1.0) * edge;
  float d = clamp(cloudRemap(shape, 1.0 - cov, 1.0, 0.0, 1.0), 0.0, 1.0);
  if (d <= 0.12) return 0.0;
  vec4 dn = texture(noiseTex, q * DETAIL_SCALE);
  float df = dn.g * 0.625 + mix(dn.b, 0.5, smoothstep(14000.0, 40000.0, dist)) * 0.25 + mix(dn.a, 0.5, smoothstep(6000.0, 20000.0, dist)) * 0.125;
  d = clamp(cloudRemap(d, (1.0 - df) * 0.45, 1.0, 0.0, 1.0), 0.0, 1.0);
  return smoothstep(0.12, 0.45, d);
}

float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5) * 0.0795775;
}

float phase(float c) {
  return mix(hg(c, 0.65), hg(c, -0.2), 0.35);
}

float sunOpticalDepth(vec3 p) {
  float od = 0.0;
  float stepLen = 32.0;
  vec3 pos = p;
  for (int i = 0; i < 5; i++) {
    pos += scatterSun * stepLen;
    od += cloudDensity(pos, false) * stepLen;
    stepLen *= 2.1;
  }
  return od * extinction;
}

vec3 flashLight(vec3 p) {
  vec3 l = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float dd = length(p - flashPos[i].xyz);
    l += flashCol[i] * flashPos[i].w * exp(-dd / 700.0) * 2.0;
  }
  return l;
}

void main() {
  float depth = texture2D(depthBuffer, vUv).r;
  vec3 rd = worldDir(vUv + subPixel);
  float tMax = min(depth >= 0.9999999 ? 1e6 : length(viewPos(vUv, depth)), MAX_DIST);
  vec3 ro = camPos;

  float t0 = 0.0;
  float t1 = tMax;
  if (abs(rd.y) > 1e-5) {
    float ta = (CLOUD_BOTTOM - ro.y) / rd.y;
    float tb = (CLOUD_TOP - ro.y) / rd.y;
    t0 = max(min(ta, tb), 0.0);
    t1 = min(max(ta, tb), tMax);
  } else if (ro.y < CLOUD_BOTTOM || ro.y > CLOUD_TOP) {
    t1 = -1.0;
  }

  float cosTheta = dot(rd, scatterSun);
  float ph = phase(cosTheta);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + frame * 0.61803399);

  vec3 col = vec3(0.0);
  float T = 1.0;
  float t = t0 + jitter * clamp(t0 * 0.028, 5.0, 520.0) * 1.6;
  float wsum = 0.0;
  float tsum = 0.0;

  for (int i = 0; i < 124; i++) {
    if (t >= t1 || T < 0.01) break;
    float dt = clamp(t * 0.028, 5.0, 520.0);
    vec3 p = ro + rd * t;
    float d = marchDensity(p, t);
    if (d > 0.0) {
      float hN = clamp((p.y - CLOUD_BOTTOM) / (CLOUD_TOP - CLOUD_BOTTOM), 0.0, 1.0);
      float sc = d * extinction;
      float tau = sunOpticalDepth(p);
      float powder = 1.0 - exp(-d * 4.0);
      vec3 sunLight = cloudLight * sunScale * (ph * exp(-tau) + 0.11 * exp(-tau * 0.2) + 0.04 * exp(-tau * 0.06)) * mix(0.55, 1.0, powder);
      vec3 amb = mix(ambGround, ambSky, 0.35 + 0.65 * hN) * ambientScale * mix(1.0, 0.3 + 0.8 * hN, rainAmount) + vec3(0.3, 0.34, 0.48) * skyFlash * (0.35 + 0.65 * hN);
      vec3 S = (sunLight + amb + flashLight(p)) * sc;
      float Tr = exp(-sc * dt);
      float absorbed = T * (1.0 - Tr);
      col += absorbed * S / sc;
      wsum += absorbed;
      tsum += absorbed * t;
      T *= Tr;
    } else {
      dt *= 1.6;
    }
    t += dt;
  }

  if (wsum > 0.0) {
    vec3 airT;
    vec3 airL = aerialPerspective(ro, ro + rd * (tsum / wsum), airT);
    col = col * airT + airL * (1.0 - T);
  }

  outColor = vec4(col, T);
  outInfo = vec4(wsum > 0.0 ? tsum / wsum : 0.0, min(depth >= 0.9999999 ? 1e6 : length(viewPos(vUv, depth)), 60000.0), 0.0, 1.0);
}`;

const resolveFragment = `
uniform sampler2D currentColor;
uniform sampler2D currentInfo;
uniform sampler2D historyColor;
uniform sampler2D historyInfo;
uniform mat4 reprojection;
uniform vec3 windStep;
uniform vec2 lowSize;
uniform float historyValid;
varying vec2 vUv;
layout(location = 0) out highp vec4 outColor;
layout(location = 1) out highp vec4 outInfo;

${commonGLSL}

vec4 sampleHistory(vec2 uv) {
  vec2 texel = 1.0 / lowSize;
  vec2 p = uv * lowSize;
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) * texel;
  vec2 t3 = (c + 2.0) * texel;
  vec2 t12 = (c + w2 / w12) * texel;
  vec4 sum = texture2D(historyColor, vec2(t12.x, t0.y)) * w12.x * w0.y;
  sum += texture2D(historyColor, vec2(t0.x, t12.y)) * w0.x * w12.y;
  sum += texture2D(historyColor, t12) * w12.x * w12.y;
  sum += texture2D(historyColor, vec2(t3.x, t12.y)) * w3.x * w12.y;
  sum += texture2D(historyColor, vec2(t12.x, t3.y)) * w12.x * w3.y;
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return sum / w;
}

vec2 closer(vec2 a, vec2 b, float scene) {
  return abs(log2(scene / max(a.x, 1.0))) < abs(log2(scene / max(b.x, 1.0))) ? a : b;
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 limit = ivec2(lowSize) - 1;
  vec4 current = texelFetch(currentColor, pixel, 0);
  float scene = texelFetch(currentInfo, pixel, 0).g;

  vec4 m1 = vec4(0.0);
  vec4 m2 = vec4(0.0);
  vec4 lo = current;
  vec4 hi = current;
  vec4 smoothSum = vec4(0.0);
  float smoothWeight = 0.0;
  float dSum = 0.0;
  float dWeight = 0.0;
  float taps = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(pixel + ivec2(x, y), ivec2(0), limit);
      vec4 c = texelFetch(currentColor, q, 0);
      vec2 info = texelFetch(currentInfo, q, 0).rg;
      float d = info.r;
      float same = exp(-abs(info.g - scene) / max(min(info.g, scene), 1.0) * 6.0);
      float s = (x == 0 ? 1.0 : 0.6) * (y == 0 ? 1.0 : 0.6) * same;
      smoothSum += c * s;
      smoothWeight += s;
      if (same > 0.02) {
        m1 += c;
        m2 += c * c;
        lo = min(lo, c);
        hi = max(hi, c);
        taps += 1.0;
      }
      float w = d > 0.0 ? 1.001 - c.a : 0.0;
      dSum += d * w;
      dWeight += w;
    }
  }
  float dist = dWeight > 0.0 ? dSum / dWeight : min(scene, 20000.0);

  current = scene > 60.0 ? smoothSum / smoothWeight : current;
  float age = 0.0;
  vec4 result = current;
  if (historyValid > 0.5 && scene > 60.0) {
    vec4 clip = reprojection * vec4(worldDir(vUv) * dist + windStep, 1.0);
    vec2 prevUv = clip.xy / max(clip.w, 1e-4) * 0.5 + 0.5;
    if (clip.w > 0.0 && all(greaterThan(prevUv, vec2(0.0))) && all(lessThan(prevUv, vec2(1.0)))) {
      ivec2 corner = ivec2(floor(prevUv * lowSize - 0.5));
      vec2 infoA = texelFetch(historyInfo, clamp(corner, ivec2(0), limit), 0).gb;
      vec2 infoB = texelFetch(historyInfo, clamp(corner + ivec2(1, 0), ivec2(0), limit), 0).gb;
      vec2 infoC = texelFetch(historyInfo, clamp(corner + ivec2(0, 1), ivec2(0), limit), 0).gb;
      vec2 infoD = texelFetch(historyInfo, clamp(corner + ivec2(1, 1), ivec2(0), limit), 0).gb;
      float nearest = min(min(infoA.x, infoB.x), min(infoC.x, infoD.x));
      vec2 info = closer(closer(infoA, infoB, scene), closer(infoC, infoD, scene), scene);
      bool hidden = nearest < 60.0 || info.x < min(dist, scene) * 0.7;
      if (!hidden) {
        vec4 mean = m1 / taps;
        vec4 sigma = sqrt(max(m2 / taps - mean * mean, 0.0)) * 1.35;
        vec4 history = clamp(sampleHistory(prevUv), max(mean - sigma, lo * 0.9), min(mean + sigma, hi * 1.1));
        float mismatch = abs(log2(scene / max(info.x, 1.0)));
        age = min(info.y, 16.0);
        float alpha = max(1.0 / (age + 1.0), 0.08);
        if (mismatch > 0.6 && min(scene, info.x) < 12000.0) {
          alpha = max(alpha, 0.35);
          age = min(age, 2.0);
        }
        result = mix(history, current, alpha);
      }
    }
  }
  outColor = vec4(max(result.rgb, 0.0), clamp(result.a, 0.0, 1.0));
  outInfo = vec4(dist, scene, age + 1.0, 1.0);
}`;

const compositeFragment = `
uniform sampler2D inputBuffer;
uniform sampler2D cloudBuffer;
uniform sampler2D depthBuffer;
uniform vec2 lowSize;
varying vec2 vUv;

${skyGLSL}
${commonGLSL}

float depthWeight(vec2 uv, float dist) {
  float sd = sceneDistance(depthBuffer, uv);
  return exp(-abs(sd - dist) / max(min(sd, dist), 1.0) * 4.0);
}

void main() {
  float depth = texture2D(depthBuffer, vUv).r;
  bool isSky = depth >= 0.9999999;
  vec3 scene = texture2D(inputBuffer, vUv).rgb;
  if (!(dot(scene, vec3(1.0)) < 60000.0)) scene = vec3(0.0);
  vec3 bg = isSky ? skyColor(worldDir(vUv)) : scene;
  float dist = sceneDistance(depthBuffer, vUv);

  vec2 texel = 1.0 / lowSize;
  vec2 pp = vUv * lowSize - 0.5;
  vec2 f = fract(pp);
  vec2 base = (floor(pp) + 0.5) * texel;
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 uv = base + vec2(float(i), float(j)) * texel;
      float bw = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
      float w = bw * depthWeight(uv, dist);
      acc += texture2D(cloudBuffer, uv) * w;
      wsum += w;
    }
  }
  if (wsum < 0.2) {
    for (int j = -1; j <= 2; j++) {
      for (int i = -1; i <= 2; i++) {
        if ((i == 0 || i == 1) && (j == 0 || j == 1)) continue;
        vec2 o = vec2(float(i), float(j));
        vec2 uv = base + o * texel;
        float w = exp(-dot(o - f, o - f) * 0.9) * depthWeight(uv, dist);
        acc += texture2D(cloudBuffer, uv) * w;
        wsum += w;
      }
    }
  }
  vec4 cl;
  if (wsum > 1e-3) cl = acc / wsum;
  else cl = dist < 300.0 ? vec4(0.0, 0.0, 0.0, 1.0) : texture2D(cloudBuffer, vUv);
  vec3 color = bg * cl.a + cl.rgb;
  float mask = 0.0;
  if (isSky) {
    color += scene * mix(0.35, 1.0, cl.a);
    mask = cl.a * (1.0 - clamp(dot(scene, vec3(0.2126, 0.7152, 0.0722)) * 4.0, 0.0, 1.0));
  }
  gl_FragColor = vec4(color, mask);
}`;

function createCloudTarget() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    count: 2,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.textures[1].minFilter = THREE.NearestFilter;
  target.textures[1].magFilter = THREE.NearestFilter;
  return target;
}

function halton(index, base) {
  let f = 1;
  let r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
}

export class CloudPass extends Pass {
  constructor(camera, noiseTexture, history, resolutionScale = 0.5) {
    super('CloudPass');
    this.needsDepthTexture = true;
    this.viewCamera = camera;
    this.resolutionScale = resolutionScale;
    this.history = history;
    this.frame = 0;
    this.index = 0;
    this.accumulated = false;
    this.fullSize = new THREE.Vector2(1, 1);
    this.marchTarget = createCloudTarget();
    this.historyTargets = [createCloudTarget(), createCloudTarget()];

    this.marchMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader: marchFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...skyUniforms(),
        depthBuffer: { value: null },
        ...cloudUniforms,
        cloudLight: { value: env.cloudLight },
        projInv: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() },
        sunScale: { value: 1 },
        ambientScale: { value: 1.6 },
        extinction: { value: CLOUD.extinction },
        frame: { value: 0 },
        subPixel: { value: new THREE.Vector2() },
        flashPos: { value: flashes.map(() => new THREE.Vector4()) },
        flashCol: { value: flashes.map((f) => f.color.clone()) },
      },
    });

    this.resolveMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader: resolveFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        currentColor: { value: this.marchTarget.textures[0] },
        currentInfo: { value: this.marchTarget.textures[1] },
        historyColor: { value: null },
        historyInfo: { value: null },
        reprojection: { value: new THREE.Matrix4() },
        windStep: { value: new THREE.Vector3() },
        lowSize: { value: new THREE.Vector2(1, 1) },
        historyValid: { value: 0 },
        projInv: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
      },
    });

    this.compositeMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: compositeFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...skyUniforms(),
        inputBuffer: { value: null },
        cloudBuffer: { value: null },
        depthBuffer: { value: null },
        lowSize: { value: new THREE.Vector2(1, 1) },
        projInv: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
      },
    });

    this.fullscreenMaterial = this.marchMaterial;
    cloudUniforms.noiseTex.value = noiseTexture;
    cloudUniforms.cloudTime.value = 0;
  }

  setDepthTexture(depthTexture) {
    this.marchMaterial.uniforms.depthBuffer.value = depthTexture;
    this.compositeMaterial.uniforms.depthBuffer.value = depthTexture;
  }

  get colorTexture() {
    return this.historyTargets[this.index].textures[0];
  }

  get infoTexture() {
    return this.historyTargets[this.index].textures[1];
  }

  setResolutionScale(scale) {
    if (scale === this.resolutionScale) return;
    this.resolutionScale = scale;
    this.setSize(this.fullSize.x, this.fullSize.y);
  }

  setSize(width, height) {
    this.fullSize.set(width, height);
    const w = Math.max(1, Math.round(width * this.resolutionScale));
    const h = Math.max(1, Math.round(height * this.resolutionScale));
    if (w === this.marchTarget.width && h === this.marchTarget.height) return;
    this.marchTarget.setSize(w, h);
    this.historyTargets.forEach((t) => t.setSize(w, h));
    this.resolveMaterial.uniforms.lowSize.value.set(w, h);
    this.compositeMaterial.uniforms.lowSize.value.set(w, h);
    this.accumulated = false;
  }

  draw(renderer, material, target) {
    this.fullscreenMaterial = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  render(renderer, inputBuffer, outputBuffer, deltaTime = 0) {
    const camera = this.viewCamera;
    const mu = this.marchMaterial.uniforms;
    const ru = this.resolveMaterial.uniforms;
    const cu = this.compositeMaterial.uniforms;
    const previous = this.historyTargets[this.index];
    this.index = 1 - this.index;
    const next = this.historyTargets[this.index];

    this.frame = (this.frame + 1) % 1024;
    mu.frame.value = this.frame;
    const k = (this.frame % 16) + 1;
    mu.subPixel.value.set((halton(k, 2) - 0.5) / this.marchTarget.width, (halton(k, 3) - 0.5) / this.marchTarget.height);
    mu.projInv.value.copy(camera.projectionMatrixInverse);
    mu.camWorld.value.copy(camera.matrixWorld);
    mu.camPos.value.setFromMatrixPosition(camera.matrixWorld);
    mu.cloudTime.value += deltaTime;
    mu.coverage.value = env.coverage;
    mu.extinction.value = CLOUD.extinction * (1 + 0.45 * env.rain);
    mu.skyFlash.value = atmosphere.flash;
    cu.skyFlash.value = atmosphere.flash;
    cloudState.time = mu.cloudTime.value;
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i];
      mu.flashPos.value[i].set(f.position.x, f.position.y, f.position.z, f.intensity);
      mu.flashCol.value[i].copy(f.color);
    }
    this.draw(renderer, this.marchMaterial, this.marchTarget);

    ru.projInv.value.copy(camera.projectionMatrixInverse);
    ru.camWorld.value.copy(camera.matrixWorld);
    ru.reprojection.value.copy(this.history.matrix);
    ru.windStep.value.set(CLOUD.windX * deltaTime, 0, CLOUD.windZ * deltaTime);
    ru.historyColor.value = previous.textures[0];
    ru.historyInfo.value = previous.textures[1];
    ru.historyValid.value = this.accumulated && this.history.valid ? 1 : 0;
    this.draw(renderer, this.resolveMaterial, next);
    this.accumulated = true;

    cu.projInv.value.copy(camera.projectionMatrixInverse);
    cu.camWorld.value.copy(camera.matrixWorld);
    cu.inputBuffer.value = inputBuffer.texture;
    cu.cloudBuffer.value = next.textures[0];
    this.draw(renderer, this.compositeMaterial, this.renderToScreen ? null : outputBuffer);
  }

  dispose() {
    this.marchTarget.dispose();
    this.historyTargets.forEach((t) => t.dispose());
    this.marchMaterial.dispose();
    this.resolveMaterial.dispose();
    this.compositeMaterial.dispose();
    super.dispose();
  }
}
