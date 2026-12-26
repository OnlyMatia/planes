import * as THREE from 'three';
import { env, MOON_E, SUN_E } from './environment.js';
import { atmosphereUniforms, scatterGLSL, skyLutTarget } from './scatter.js';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const fragmentShader = `
${scatterGLSL}
uniform vec3 trueSun;
uniform vec3 trueMoon;
uniform float sunPower;
uniform vec3 moonPower;
uniform float altitude;
uniform float cloudBase;
varying vec2 vUv;

const float RG = 6360000.0;
const float RT = 6420000.0;
const vec3 MULTI = vec3(0.25, 0.32, 0.45);
const vec3 GROUND = vec3(0.075, 0.09, 0.06);

vec2 opticalDepth(vec3 p, vec3 s) {
  float b = dot(p, s);
  float r2 = dot(p, p);
  float dg = b * b - (r2 - RG * RG);
  if (b < 0.0 && dg > 0.0) return vec2(1e7);
  float len = -b + sqrt(max(b * b - (r2 - RT * RT), 0.0));
  vec2 od = vec2(0.0);
  float previous = 0.0;
  for (int i = 0; i < 7; i++) {
    float f = (float(i) + 0.5) / 7.0;
    float next = (float(i) + 1.0) / 7.0;
    next *= next;
    vec3 q = p + s * len * f * f;
    float h = max(length(q) - RG, 0.0);
    od += vec2(exp(-h / H_R), exp(-h / H_M)) * (next - previous);
    previous = next;
  }
  return od * len;
}

vec3 upward(vec3 d) {
  vec3 o = vec3(0.0, RG + altitude, 0.0);
  float b = o.y * d.y;
  float end = -b + sqrt(b * b - (o.y * o.y - RT * RT));
  float muS = dot(d, trueSun);
  float muM = dot(d, trueMoon);
  vec2 phaseS = vec2(rayleighPhase(muS), miePhase(muS));
  vec2 phaseM = vec2(rayleighPhase(muM), miePhase(muM));
  float ms = clamp((asin(trueSun.y) + 0.2) / 0.45, 0.0, 1.0);
  ms *= ms;
  float mm = clamp((asin(trueMoon.y) + 0.2) / 0.45, 0.0, 1.0);
  mm *= mm;
  vec3 multi = MULTI * (sunPower / ${SUN_E.toFixed(1)} * ms + moonPower / ${SUN_E.toFixed(1)} * mm);
  vec2 od = vec2(0.0);
  vec3 acc = vec3(0.0);
  float previous = 0.0;
  for (int i = 0; i < 26; i++) {
    float f = (float(i) + 0.5) / 26.0;
    float next = (float(i) + 1.0) / 26.0;
    next *= next;
    float ds = (next - previous) * end;
    previous = next;
    vec3 q = o + d * end * f * f;
    float h = max(length(q) - RG, 0.0);
    float dR = exp(-h / H_R);
    float dM = exp(-h / H_M);
    od += vec2(dR, dM) * ds * 0.5;
    vec3 view = exp(-(BETA_R * od.x + BETA_M * MIE_EXT * od.y));
    vec2 s = opticalDepth(q, trueSun);
    acc += view * exp(-(BETA_R * s.x + BETA_M * MIE_EXT * s.y)) * (BETA_R * dR * phaseS.x + BETA_M * dM * phaseS.y) * ds * sunPower;
    if (moonPower.b > 0.0) {
      vec2 m = opticalDepth(q, trueMoon);
      acc += view * exp(-(BETA_R * m.x + BETA_M * MIE_EXT * m.y)) * (BETA_R * dR * phaseM.x + BETA_M * dM * phaseM.y) * ds * moonPower;
    }
    acc += view * (BETA_R * dR + BETA_M * dM) * multi * ds;
    od += vec2(dR, dM) * ds * 0.5;
  }
  acc += vec3(0.0011, 0.0016, 0.0029) * nightAmount;
  float extra = max(haze - 1.0, 0.0);
  if (extra > 0.0) {
    float reach = min(max(cloudBase - altitude, 200.0) / max(d.y, 0.012), 60000.0);
    float top = altitude + d.y * reach;
    float thick = BETA_M * extra * MIE_EXT * densityOD(altitude, top, reach, H_M);
    float keep = exp(-thick);
    vec3 glow = scatterE * lightExtinction(altitude) * miePhase(dot(d, scatterSun)) * 0.9;
    acc = mix(airAmbient + glow, acc, keep);
  }
  return acc;
}

vec3 downward(vec3 d) {
  float drop = max(altitude - 900.0, 150.0);
  float reach = min(drop / max(-d.y, 0.001), 60000.0);
  vec3 cam = vec3(0.0, altitude, 0.0);
  vec3 p = vec3(0.0, max(altitude - drop, 0.0), 0.0) + vec3(d.x, 0.0, d.z) * reach;
  vec3 keep;
  vec3 air = aerialPerspective(cam, p, keep);
  vec3 light = lightIrradiance(900.0) * max(scatterSun.y, 0.0) * 0.85 + ambSky * 1.7;
  return air + GROUND * light / 3.14159265 * keep;
}

void main() {
  float phi = (vUv.x - 0.5) * 6.2831853;
  float s = (vUv.y - 0.5) * 2.0;
  float e = sign(s) * s * s * 1.5707963;
  vec3 d = vec3(cos(phi) * cos(e), sin(e), sin(phi) * cos(e));
  vec3 color = d.y < -0.002 ? downward(d) : upward(normalize(vec3(d.x, max(d.y, 0.0005), d.z)));
  gl_FragColor = vec4(min(color, vec3(200.0)), 1.0);
}`;

const scene = new THREE.Scene();
const camera = new THREE.Camera();
let material = null;
let last = { sun: -2, haze: -1, altitude: -1e9, rain: -1, at: -1 };

function setup() {
  const { skyLut, ...inputs } = atmosphereUniforms;
  material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      ...inputs,
      skyLut: { value: null },
      trueSun: { value: env.sunDir },
      trueMoon: { value: env.moonDir },
      sunPower: { value: SUN_E },
      moonPower: { value: new THREE.Vector3() },
      altitude: { value: 2200 },
      cloudBase: { value: 2600 },
    },
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
}

export function resetSkyLut() {
  last = { sun: -2, haze: -1, altitude: -1e9, rain: -1, at: -1 };
}

export function renderSkyLut(gl, altitude, now) {
  const height = THREE.MathUtils.clamp(altitude, 300, 9000);
  const changed =
    Math.abs(env.sunHeight - last.sun) > 0.04 ||
    Math.abs(env.haze - last.haze) > 0.02 * env.haze ||
    Math.abs(height - last.altitude) > 60 ||
    Math.abs(env.rain - last.rain) > 0.01;
  if (!changed || (now - last.at < 0.08 && last.at >= 0 && now >= last.at)) return false;
  if (!material) setup();
  last.sun = env.sunHeight;
  last.haze = env.haze;
  last.altitude = height;
  last.rain = env.rain;
  last.at = now;
  const u = material.uniforms;
  u.altitude.value = height;
  u.sunPower.value = SUN_E;
  const moon = env.night > 0.02 && env.moonDir.y > -0.2 ? MOON_E : 0;
  u.moonPower.value.set(moon * 0.62, moon * 0.78, moon);
  const target = gl.getRenderTarget();
  const auto = gl.autoClear;
  gl.autoClear = false;
  gl.setRenderTarget(skyLutTarget);
  gl.render(scene, camera);
  gl.setRenderTarget(target);
  gl.autoClear = auto;
  return true;
}
