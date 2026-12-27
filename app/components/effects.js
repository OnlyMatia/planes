import { Effect, EffectAttribute } from 'postprocessing';
import * as THREE from 'three';

const shaftsFragment = `
uniform vec2 sunUv;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float strength;
uniform float density;
uniform float decay;
uniform float weight;
uniform float glow;
uniform mat4 projInv;
uniform mat4 camWorld;

vec3 shaftViewDir(vec2 uv) {
  vec4 p = projInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return normalize((camWorld * vec4(normalize(p.xyz / p.w), 0.0)).xyz);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (strength <= 0.0) {
    outputColor = inputColor;
    return;
  }
  vec2 sun = clamp(sunUv, vec2(-0.6), vec2(1.6));
  vec2 delta = (uv - sun) * density / 64.0;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 p = uv - delta * j;
  float illum = 1.0;
  float sum = 0.0;
  float norm = 0.0;
  for (int i = 0; i < 64; i++) {
    vec2 sp = clamp(p, vec2(0.001), vec2(0.999));
    float m = texture2D(inputBuffer, sp).a;
    sum += m * illum;
    norm += illum;
    illum *= decay;
    p -= delta;
  }
  float shaft = smoothstep(0.04, 0.9, sum / norm);
  float mu = max(dot(shaftViewDir(uv), sunDir), 0.0);
  float radial = pow(mu, 12.0) * 0.5 + pow(mu, 60.0) * glow;
  outputColor = vec4(inputColor.rgb + sunColor * shaft * radial * weight * strength, inputColor.a);
}`;

export class LightShaftsEffect extends Effect {
  constructor() {
    super('LightShaftsEffect', shaftsFragment, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([
        ['sunUv', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['sunDir', new THREE.Uniform(new THREE.Vector3(0, 1, 0))],
        ['sunColor', new THREE.Uniform(new THREE.Color(1, 1, 1))],
        ['strength', new THREE.Uniform(1)],
        ['density', new THREE.Uniform(0.92)],
        ['decay', new THREE.Uniform(0.955)],
        ['weight', new THREE.Uniform(0.08)],
        ['glow', new THREE.Uniform(0.35)],
        ['projInv', new THREE.Uniform(new THREE.Matrix4())],
        ['camWorld', new THREE.Uniform(new THREE.Matrix4())],
      ]),
    });
  }
}

const gradeFragment = `
uniform float amount;
uniform float contrast;
uniform vec3 tint;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, l * tint, amount);
  c = 0.18 * pow(max(c, vec3(0.0)) / 0.18, vec3(contrast));
  outputColor = vec4(c, inputColor.a);
}`;

export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', gradeFragment, {
      uniforms: new Map([
        ['amount', new THREE.Uniform(0.22)],
        ['tint', new THREE.Uniform(new THREE.Vector3(0.78, 0.9, 1.18))],
        ['contrast', new THREE.Uniform(1.12)],
      ]),
    });
  }
}

const sharpenFragment = `
uniform float amount;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  vec3 n = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
  vec3 s = texture2D(inputBuffer, uv - vec2(0.0, texelSize.y)).rgb;
  vec3 e = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
  vec3 w = texture2D(inputBuffer, uv - vec2(texelSize.x, 0.0)).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  vec3 sharp = c + (4.0 * c - n - s - e - w) * amount;
  outputColor = vec4(clamp(sharp, mn * 0.92, mx * 1.08), inputColor.a);
}`;

export class SharpenEffect extends Effect {
  constructor(amount = 0.45) {
    super('SharpenEffect', sharpenFragment, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['amount', new THREE.Uniform(amount)]]),
    });
  }
}

const encodeFragment = `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(sqrt(clamp(inputColor.rgb, 0.0, 1.0)), inputColor.a);
}`;

export class EncodeEffect extends Effect {
  constructor() {
    super('EncodeEffect', encodeFragment);
  }
}

const decodeFragment = `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb * inputColor.rgb, inputColor.a);
}`;

export class DecodeEffect extends Effect {
  constructor() {
    super('DecodeEffect', decodeFragment);
  }
}
