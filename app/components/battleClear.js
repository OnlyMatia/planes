import * as THREE from 'three';
import { SITE } from './infantrySite.js';

export const battleClearUniforms = {
  battleAt: { value: new THREE.Vector4(SITE.x, SITE.z, Math.cos(SITE.heading), Math.sin(SITE.heading)) },
  battleHalf: { value: new THREE.Vector2(0, 0) },
};

export const battleClearGLSL = `
uniform vec4 battleAt;
uniform vec2 battleHalf;

bool inBattle(vec2 xz) {
  if (battleHalf.x <= 0.0) return false;
  vec2 d = xz - battleAt.xy;
  d -= worldSize * floor(d / worldSize + 0.5);
  vec2 q = abs(vec2(d.x * battleAt.z - d.y * battleAt.w, d.x * battleAt.w + d.y * battleAt.z));
  return q.x < battleHalf.x && q.y < battleHalf.y;
}
`;

export function clearBattle(u, v) {
  battleClearUniforms.battleAt.value.set(SITE.x, SITE.z, Math.cos(SITE.heading), Math.sin(SITE.heading));
  battleClearUniforms.battleHalf.value.set(u, v);
}
