import * as THREE from 'three';
import { eyeOf, field, place } from './infantry.js';
import { veiled } from './infantryGear.js';
import { glares } from './infantryGuns.js';
import { clearLine } from './infantryNav.js';
import { toField } from './infantrySite.js';

const MOST = 10;
const CHECK = 0.12;
const way = new THREE.Vector3();
const here = { u: 0, v: 0 };

function starTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  c.translate(size / 2, size / 2);
  c.globalCompositeOperation = 'lighter';
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, size * 0.42);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.07, 'rgba(255,255,250,0.95)');
  glow.addColorStop(0.18, 'rgba(255,244,222,0.3)');
  glow.addColorStop(0.5, 'rgba(255,232,196,0.07)');
  glow.addColorStop(1, 'rgba(255,226,186,0)');
  c.fillStyle = glow;
  c.fillRect(-size / 2, -size / 2, size, size);
  for (const [turn, long, thick] of [[0, 0.49, 0.016], [Math.PI / 2, 0.36, 0.016], [Math.PI / 4, 0.17, 0.011], [-Math.PI / 4, 0.17, 0.011]]) {
    c.save();
    c.rotate(turn);
    for (const s of [-1, 1]) {
      const l = size * long * s;
      const ray = c.createLinearGradient(0, 0, l, 0);
      ray.addColorStop(0, 'rgba(255,255,255,0.95)');
      ray.addColorStop(0.35, 'rgba(255,244,222,0.45)');
      ray.addColorStop(1, 'rgba(255,234,204,0)');
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(0, -size * thick);
      c.lineTo(l, 0);
      c.lineTo(0, size * thick);
      c.fill();
    }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class ScopeGlare {
  constructor() {
    this.group = new THREE.Group();
    this.texture = starTexture();
    this.plane = new THREE.PlaneGeometry(1, 1);
    this.stars = Array.from({ length: MOST }, () => {
      const material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
      const mesh = new THREE.Mesh(this.plane, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 46;
      this.group.add(mesh);
      return mesh;
    });
    this.seen = new Map();
  }

  update(dt, camera) {
    let n = 0;
    const t = field.time;
    toField(camera.position.x, camera.position.z, here);
    for (const s of field.soldiers) {
      if (s === field.me || !glares(s) || s.inside) continue;
      if (n >= MOST) break;
      const star = this.stars[n];
      const ey = eyeOf(s);
      const flat = Math.cos(s.pitch);
      const fu = Math.sin(s.yaw) * flat;
      const fv = Math.cos(s.yaw) * flat;
      const u = s.u + fu * 0.5;
      const v = s.v + fv * 0.5;
      const y = ey + Math.sin(s.pitch) * 0.5;
      const du = here.u - u;
      const dy = camera.position.y - y;
      const dv = here.v - v;
      const d = Math.hypot(du, dy, dv);
      const facing = (du * fu + dy * Math.sin(s.pitch) + dv * fv) / (d || 1);
      const own = this.seen.get(s.id) || { at: -1, open: false, k: 0 };
      this.seen.set(s.id, own);
      if (t - own.at > CHECK || t < own.at) {
        own.at = t + Math.random() * 0.05;
        own.open = facing > 0.1 && d > 3 && clearLine(here.u, camera.position.y, here.v, u, y, v, true) && !veiled(here.u, camera.position.y, here.v, u, y, v);
      }
      own.k += ((own.open ? 1 : 0) - own.k) * (1 - Math.exp(-dt * 16));
      const turn = Math.min(1, Math.max(0, (facing - 0.35) / 0.62));
      const power = own.k * Math.min(1, (s.aim - 0.55) / 0.3) * (0.14 + 0.86 * turn * turn * (3 - 2 * turn)) * (0.86 + 0.14 * Math.sin(t * 9 + s.id * 2.1));
      if (power < 0.02) continue;
      const size = Math.min(7.5, 0.65 + d * 0.029) * (0.5 + 0.5 * power);
      const near = Math.min(d * 0.35, size * 0.55);
      place(u, y, v, star.position);
      way.subVectors(camera.position, star.position).normalize();
      star.position.addScaledVector(way, near);
      star.quaternion.copy(camera.quaternion);
      star.scale.setScalar(size * ((d - near) / d));
      star.material.color.setRGB(5.6, 5.5, 5.2).multiplyScalar(power);
      star.visible = true;
      n += 1;
    }
    for (let i = n; i < MOST; i++) this.stars[i].visible = false;
  }

  dispose() {
    this.plane.dispose();
    this.texture.dispose();
    for (const s of this.stars) s.material.dispose();
  }
}
