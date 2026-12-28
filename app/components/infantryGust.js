import * as THREE from 'three';
import { field } from './infantry.js';
import { GUSTS, nature } from './infantryNature.js';
import { SITE, toWorld } from './infantrySite.js';

const at = { x: 0, z: 0 };

export const gustUniforms = {
  gustList: { value: Array.from({ length: GUSTS }, () => new THREE.Vector4(0, 0, 0, -100)) },
  gustTime: { value: 0 },
};

export const gustGLSL = `
uniform vec4 gustList[${GUSTS}];
uniform float gustTime;

vec2 gustPush(vec2 spot) {
  vec2 sum = vec2(0.0);
  for (int i = 0; i < ${GUSTS}; i++) {
    vec4 g = gustList[i];
    float age = gustTime - g.w;
    if (g.z <= 0.0 || age < 0.0 || age > 2.6) continue;
    vec2 d = spot - g.xy;
    float l = length(d);
    float late = age - l / 46.0;
    if (late < 0.0) continue;
    float power = g.z * exp(-l / (7.0 + 9.0 * g.z)) * exp(-late * 2.3) * (0.75 + 0.6 * cos(late * 9.0));
    sum += d / max(l, 0.6) * power;
  }
  return sum;
}
`;

export function updateGusts() {
  gustUniforms.gustTime.value = field.time;
  nature.gusts.forEach((g, i) => {
    toWorld(g.u, g.v, at);
    gustUniforms.gustList.value[i].set(at.x - SITE.x, at.z - SITE.z, g.power, g.at);
  });
}
