import * as THREE from 'three';

export const fieldShadowUniforms = {
  fieldShadowMap: { value: null },
  fieldShadowMatrix: { value: new THREE.Matrix4() },
  fieldShadowOn: { value: 0 },
  fieldWoods: { value: 1 },
  fieldNight: { value: 0 },
};

export const fieldShadowGLSL = `
uniform highp sampler2DShadow fieldShadowMap;
uniform mat4 fieldShadowMatrix;
uniform float fieldShadowOn;
uniform float fieldWoods;
uniform float fieldNight;

float dappleHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float dapple(vec2 xz) {
  vec2 p = mod(xz, 4096.0) * 0.38;
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = mix(mix(dappleHash(i), dappleHash(i + vec2(1.0, 0.0)), f.x), mix(dappleHash(i + vec2(0.0, 1.0)), dappleHash(i + vec2(1.0, 1.0)), f.x), f.y);
  return mix(1.0, mix(0.3, 0.46, fieldNight) + 0.74 * smoothstep(0.5, 0.78, n) * (1.0 - 0.4 * fieldNight), fieldWoods);
}

float fieldShadow(vec3 world, vec3 up) {
  if (fieldShadowOn < 0.5) return 1.0;
  vec3 p = (fieldShadowMatrix * vec4(world + up * 0.06, 1.0)).xyz;
  vec2 e = abs(p.xy * 2.0 - 1.0);
  float edge = smoothstep(1.0, 0.86, max(e.x, e.y));
  float rest = mix(dapple(world.xz), 1.0, smoothstep(6.0, 9.5, max(e.x, e.y)));
  if (edge <= 0.0 || p.z >= 1.0) return rest;
  vec2 texel = 1.0 / vec2(textureSize(fieldShadowMap, 0));
  p.z -= 0.0006;
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -0.75 : 0.75, i % 2 == 0 ? -0.75 : 0.75);
    sum += texture(fieldShadowMap, vec3(p.xy + o * texel, p.z));
  }
  return mix(rest, sum * 0.25, edge);
}
`;

export function shareFieldShadow(light) {
  const map = light?.shadow?.map;
  const u = fieldShadowUniforms;
  u.fieldShadowMap.value = map?.depthTexture || null;
  u.fieldShadowOn.value = u.fieldShadowMap.value ? 1 : 0;
  if (light) u.fieldShadowMatrix.value.copy(light.shadow.matrix);
}

export function dropFieldShadow() {
  fieldShadowUniforms.fieldShadowMap.value = null;
  fieldShadowUniforms.fieldShadowOn.value = 0;
}
