const SELF = 41;
const HERD = 42;
const HEAD = 6;
const SIZE = 32;
const QUAT = 32767;
const SPEED = 16;
export const ALIVE = 1;
export const ROLLING = 2;

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const buffer = new ArrayBuffer(HEAD + SIZE * 48);
const view = new DataView(buffer);

function put(at, id, flags, position, quaternion, velocity, health, boost) {
  view.setUint8(at, id);
  view.setUint8(at + 1, flags);
  view.setUint8(at + 2, Math.round(clamp(health, 0, 1) * 255));
  view.setUint8(at + 3, Math.round(clamp(boost, 0, 1) * 255));
  view.setFloat32(at + 4, position.x);
  view.setFloat32(at + 8, position.y);
  view.setFloat32(at + 12, position.z);
  view.setInt16(at + 16, quaternion.x * QUAT);
  view.setInt16(at + 18, quaternion.y * QUAT);
  view.setInt16(at + 20, quaternion.z * QUAT);
  view.setInt16(at + 22, quaternion.w * QUAT);
  view.setInt16(at + 24, clamp(velocity.x * SPEED, -QUAT, QUAT));
  view.setInt16(at + 26, clamp(velocity.y * SPEED, -QUAT, QUAT));
  view.setInt16(at + 28, clamp(velocity.z * SPEED, -QUAT, QUAT));
}

export function packSelf(now, id, p) {
  view.setUint8(0, SELF);
  view.setUint8(1, 1);
  view.setFloat32(2, now);
  put(HEAD, id, p.dead ? 0 : ALIVE, p.position, p.hitQuat, p.velocity, p.shield, p.boost);
  return buffer.slice(0, HEAD + SIZE);
}

export function packHerd(now, list, count) {
  view.setUint8(0, HERD);
  view.setUint8(1, count);
  view.setFloat32(2, now);
  for (let i = 0; i < count; i++) {
    const e = list[i];
    put(HEAD + i * SIZE, i, (e.alive ? ALIVE : 0) | (e.takeoff ? ROLLING : 0), e.position, e.hitQuat, e.velocity, e.health, e.boost);
  }
  return buffer.slice(0, HEAD + SIZE * count);
}

export function readFrame(data) {
  const v = new DataView(data);
  if (v.byteLength < HEAD + SIZE) return null;
  const kind = v.getUint8(0);
  const count = v.getUint8(1);
  if ((kind !== SELF && kind !== HERD) || v.byteLength < HEAD + SIZE * count) return null;
  const list = [];
  for (let i = 0; i < count; i++) {
    const at = HEAD + i * SIZE;
    list.push({
      id: v.getUint8(at),
      flags: v.getUint8(at + 1),
      health: v.getUint8(at + 2) / 255,
      boost: v.getUint8(at + 3) / 255,
      p: [v.getFloat32(at + 4), v.getFloat32(at + 8), v.getFloat32(at + 12)],
      q: [v.getInt16(at + 16) / QUAT, v.getInt16(at + 18) / QUAT, v.getInt16(at + 20) / QUAT, v.getInt16(at + 22) / QUAT],
      v: [v.getInt16(at + 24) / SPEED, v.getInt16(at + 26) / SPEED, v.getInt16(at + 28) / SPEED],
    });
  }
  return { herd: kind === HERD, t: v.getFloat32(2), list };
}
