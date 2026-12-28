import { GUN_IDS } from './infantryGuns.js';

export const VERSION = 3;
export const SEND_GAP = 0.05;
const HEAD = 12;
const EACH = 24;
const TANK_FLOATS = 15;
const TANK = TANK_FLOATS * 4 + 8;

export const ALIVE = 1;
export const INSIDE = 2;
export const RELOAD = 4;
export const THROW = 8;
export const SPRINT = 16;
export const LMG = 32;
export const DOWN = 64;
export const HOT = 128;
export const FALL = 1;
export const HANG = 2;

const clip = (x, a, b) => (x < a ? a : x > b ? b : x);
const TAU = Math.PI * 2;

export function packSnapshot(time, soldiers, tank, ground) {
  const buffer = new ArrayBuffer(HEAD + soldiers.length * EACH + (tank ? TANK : 0));
  const d = new DataView(buffer);
  d.setFloat64(0, time, true);
  d.setUint8(8, soldiers.length);
  d.setUint8(9, tank ? 1 : 0);
  let o = HEAD;
  for (const s of soldiers) {
    d.setInt16(o, clip(Math.round(s.u * 90), -32767, 32767), true);
    d.setInt16(o + 2, clip(Math.round(s.v * 90), -32767, 32767), true);
    d.setInt16(o + 4, clip(Math.round((s.y - ground) * 100), -32767, 32767), true);
    d.setUint16(o + 6, Math.round((((s.yaw % TAU) + TAU) % TAU) * 10430) & 65535, true);
    d.setInt8(o + 8, clip(Math.round(s.pitch * 80), -127, 127));
    d.setInt8(o + 9, clip(Math.round(s.vu * 12), -127, 127));
    d.setInt8(o + 10, clip(Math.round(s.vv * 12), -127, 127));
    d.setUint8(o + 11, clip(Math.round(s.crouch * 255), 0, 255));
    d.setUint8(o + 12, clip(Math.round(s.aim * 255), 0, 255));
    d.setUint8(o + 13, s.alive ? clip(Math.ceil(s.hp), 1, 255) : 0);
    d.setUint8(o + 14, clip(Math.round(s.armor || 0), 0, 255));
    d.setUint8(o + 15, (s.alive ? ALIVE : 0) | (s.inside ? INSIDE : 0) | (s.reload > 0 ? RELOAD : 0) | (s.throwing > 0 ? THROW : 0) | (s.sprint ? SPRINT : 0) | (s.gun === 'lmg' ? LMG : 0) | (s.down ? DOWN : 0) | (s.burnUntil > time ? HOT : 0));
    d.setUint8(o + 16, s.lives & 255);
    d.setFloat32(o + 17, s.alive ? (s.down ? s.down - time : 0) : clip(s.respawnAt - time, 0, 1e4), true);
    d.setUint8(o + 21, Math.max(0, GUN_IDS.indexOf(s.arm || s.gun)));
    d.setUint8(o + 22, clip(Math.round((s.lift || 0) * 255), 0, 255));
    d.setUint8(o + 23, s.alive ? s.air || 0 : 0);
    o += EACH;
  }
  if (tank) {
    const list = [tank.u, tank.v, tank.y, tank.yaw, tank.pitch, tank.roll, tank.speed, tank.turret, tank.gun, tank.mgYaw, tank.mgPitch, tank.hp, tank.repair || 0, tank.left, tank.right];
    list.forEach((x, i) => d.setFloat32(o + i * 4, x, true));
    o += TANK_FLOATS * 4;
    d.setUint8(o, (tank.dead ? 1 : 0) | (tank.broken ? 2 : 0) | (tank.moving ? 4 : 0) | (tank.used ? 8 : 0) | (tank.side ? 16 : 0) | (tank.hot ? 32 : 0));
    tank.seats.forEach((q, i) => d.setUint8(o + 1 + i, q.who ? q.who.id : 255));
  }
  return buffer;
}

export function readSnapshot(buffer, ground) {
  const d = new DataView(buffer);
  const count = d.getUint8(8);
  const snap = { t: d.getFloat64(0, true), men: new Array(count), tank: null };
  let o = HEAD;
  for (let i = 0; i < count; i++) {
    snap.men[i] = {
      u: d.getInt16(o, true) / 90, v: d.getInt16(o + 2, true) / 90, y: d.getInt16(o + 4, true) / 100 + ground, yaw: d.getUint16(o + 6, true) / 10430, pitch: d.getInt8(o + 8) / 80,
      vu: d.getInt8(o + 9) / 12, vv: d.getInt8(o + 10) / 12, crouch: d.getUint8(o + 11) / 255, aim: d.getUint8(o + 12) / 255, hp: d.getUint8(o + 13), armor: d.getUint8(o + 14), flags: d.getUint8(o + 15), lives: d.getUint8(o + 16), back: d.getFloat32(o + 17, true), arm: GUN_IDS[d.getUint8(o + 21)] || 'rifle', lift: d.getUint8(o + 22) / 255, air: d.getUint8(o + 23),
    };
    o += EACH;
  }
  if (d.getUint8(9)) {
    const f = Array.from({ length: TANK_FLOATS }, (_, i) => d.getFloat32(o + i * 4, true));
    o += TANK_FLOATS * 4;
    snap.tank = { u: f[0], v: f[1], y: f[2], yaw: f[3], pitch: f[4], roll: f[5], speed: f[6], turret: f[7], gun: f[8], mgYaw: f[9], mgPitch: f[10], hp: f[11], repair: f[12], left: f[13], right: f[14], flags: d.getUint8(o), seats: Array.from({ length: 5 }, (_, i) => d.getUint8(o + 1 + i)) };
  }
  return snap;
}

export function cleanName(text) {
  return String(text || '').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Player';
}
