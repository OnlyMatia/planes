export const SITE = { x: 0, z: 0, heading: 0, y: 0 };
let cos = 1;
let sin = 0;

export function setSite({ x, z, heading, y = 0 }) {
  SITE.x = x;
  SITE.z = z;
  SITE.heading = heading;
  SITE.y = y;
  cos = Math.cos(heading);
  sin = Math.sin(heading);
}

export function toField(x, z, out) {
  const dx = x - SITE.x;
  const dz = z - SITE.z;
  out.u = dx * cos - dz * sin;
  out.v = dx * sin + dz * cos;
  return out;
}

export function toWorld(u, v, out) {
  out.x = SITE.x + u * cos + v * sin;
  out.z = SITE.z - u * sin + v * cos;
  return out;
}
