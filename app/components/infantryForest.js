import * as THREE from 'three';
import { depthAt, paintAt } from './infantryDig.js';
import { gustGLSL, gustUniforms } from './infantryGust.js';
import { BEECH, BIRCH, BUSH, PINE, SAPLING, SPRUCE } from './infantryLayout.js';
import { groundAt, nav } from './infantryNav.js';
import { blaze } from './infantryFire.js';
import { SITE, toWorld } from './infantrySite.js';
import { along, FERN, flare, rng, TALL, trunkAt, trunkLine } from './treeStems.js';

const KINDS = 7;
const SKELETONS = 260;
const SHADE = 72;

function shadeNear(mesh) {
  mesh.close = 0;
  mesh.onBeforeShadow = () => {
    mesh.all = mesh.count;
    mesh.count = mesh.close;
  };
  mesh.onAfterShadow = () => {
    mesh.count = mesh.all;
  };
}

function addTree(mesh, matrix, burnt, close) {
  const m = mesh.instanceMatrix.array;
  const c = mesh.char?.array;
  let at = mesh.count;
  if (close) {
    if (mesh.close < at) {
      m.copyWithin(at * 16, mesh.close * 16, mesh.close * 16 + 16);
      if (c && c[at] !== c[mesh.close]) {
        c[at] = c[mesh.close];
        mesh.char.needsUpdate = true;
      }
    }
    at = mesh.close;
    mesh.close += 1;
  }
  m.set(matrix, at * 16);
  if (c && c[at] !== burnt) {
    c[at] = burnt;
    mesh.char.needsUpdate = true;
  }
  mesh.count += 1;
}
const W = 1024;
const H = 1536;
const REACH = {
  high: { near: 28, middle: 72, fern: 40, ferns: 2600 },
  medium: { near: 20, middle: 52, fern: 30, ferns: 1700 },
  low: { near: 11, middle: 34, fern: 0, ferns: 0 },
};
const CAPS = [[260, 1100], [260, 1100], [260, 1100], [200, 700], [160, 500], [900, 0], [190, 700]];
const NEEDLE = [0, 0, 512, 512];
const LEAF = [512, 0, 512, 512];
const CLUMP = [0, 512, 512, 512];
const BARK = [512, 512, 256, 512];
const WHITE = [768, 512, 256, 512];
const FROND = [0, 1024, 512, 512];
const RUST = [512, 1024, 256, 512];
const UP = new THREE.Vector3(0, 1, 0);

function pickTone(r, tones) {
  return tones[Math.min(tones.length - 1, Math.floor(r() * tones.length))];
}

function drawNeedles(c, [x, y, w, h], r) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, y + h / 2);
  c.lineCap = 'round';
  const twig = (sx, sy, ex, ey, long) => {
    const dx = ex - sx;
    const dy = ey - sy;
    const l = Math.hypot(dx, dy);
    const n = Math.round(l / 2.6);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const px = sx + dx * t;
      const py = sy + dy * t;
      const size = long * (1 - 0.45 * t) * r(0.8, 1.15);
      for (const side of [-1, 1]) {
        const a = Math.atan2(dy, dx) + side * r(0.55, 1);
        c.strokeStyle = pickTone(r, ['#2b3d20', '#33482a', '#3d5530', '#476138', '#263619']);
        c.lineWidth = r(2.2, 3.8);
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + Math.cos(a) * size, py + Math.sin(a) * size);
        c.stroke();
      }
    }
    c.strokeStyle = '#43321f';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(sx, sy);
    c.lineTo(ex, ey);
    c.stroke();
  };
  for (let i = 0; i < 15; i++) {
    const t = 0.05 + (i / 15) * 0.88;
    const reach = 215 * (1 - t * 0.72) * Math.min(1, 0.45 + t * 3);
    for (const side of [-1, 1]) twig(t * w, 0, t * w + reach * 0.62, side * reach, 24);
  }
  twig(0, 0, w * 0.97, 0, 28);
  c.restore();
}

function drawLeaves(c, [x, y, w, h], r) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x + w / 2, y + h / 2);
  c.strokeStyle = '#4a3a28';
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + r(-0.2, 0.2);
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * 190, Math.sin(a) * 190);
    c.stroke();
  }
  for (let i = 0; i < 620; i++) {
    const a = r(0, Math.PI * 2);
    const d = Math.sqrt(r()) * 226;
    const lx = Math.cos(a) * d;
    const ly = Math.sin(a) * d;
    if (Math.sin(lx * 0.035) * Math.cos(ly * 0.041) > 0.55) continue;
    c.save();
    c.translate(lx, ly);
    c.rotate(r(0, Math.PI * 2));
    c.fillStyle = pickTone(r, ['#46581f', '#546827', '#61762d', '#3b4c1c', '#6f8236']);
    const s = r(11, 18);
    c.beginPath();
    c.moveTo(-s, 0);
    c.quadraticCurveTo(-s * 0.1, -s * 0.72, s, 0);
    c.quadraticCurveTo(-s * 0.1, s * 0.72, -s, 0);
    c.fill();
    c.strokeStyle = 'rgba(190,200,120,0.35)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-s, 0);
    c.lineTo(s, 0);
    c.stroke();
    c.restore();
  }
  c.restore();
}

function drawClump(c, [x, y, w, h], r) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x + w / 2, y + h / 2);
  c.lineCap = 'round';
  for (let k = 0; k < 26; k++) {
    const a = r(0, Math.PI * 2);
    const d = Math.sqrt(r()) * 172;
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    c.strokeStyle = '#4b3723';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(cx * 0.35, cy * 0.35);
    c.lineTo(cx, cy);
    c.stroke();
    for (let i = 0; i < 62; i++) {
      const b = r(0, Math.PI * 2);
      const l = r(38, 72);
      c.strokeStyle = pickTone(r, ['#374a27', '#435830', '#52683a', '#2e3f20', '#617744']);
      c.lineWidth = r(2, 3.3);
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(b) * l, cy + Math.sin(b) * l);
      c.stroke();
    }
  }
  c.restore();
}

function drawFrond(c, [x, y, w, h], r) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, y + h / 2);
  for (let i = 0; i < 34; i++) {
    const t = 0.05 + (i / 34) * 0.92;
    const l = 205 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.8)) + 8;
    for (const side of [-1, 1]) {
      c.save();
      c.translate(t * w, 0);
      c.rotate(side * r(1.15, 1.3));
      c.fillStyle = pickTone(r, ['#3f5a22', '#4d6b2a', '#5b7a33', '#375020']);
      c.beginPath();
      c.moveTo(0, -4);
      c.lineTo(l * 0.5, -8.5);
      c.lineTo(l, 0);
      c.lineTo(l * 0.5, 8.5);
      c.lineTo(0, 4);
      c.fill();
      c.restore();
    }
  }
  c.strokeStyle = '#5c6a2e';
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(w * 0.97, 0);
  c.stroke();
  c.restore();
}

function drawBark(c, [x, y, w, h], r, base, tones, cracks) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  for (let i = 0; i < 520; i++) {
    const px = x + r(-10, w);
    const py = y + r(-20, h);
    c.globalAlpha = r(0.25, 0.75);
    c.fillStyle = pickTone(r, tones);
    c.fillRect(px, py, r(5, 20), r(18, 74));
  }
  c.globalAlpha = 0.8;
  c.strokeStyle = cracks;
  for (let i = 0; i < 74; i++) {
    let px = x + r(0, w);
    let py = y + r(-40, h);
    c.lineWidth = r(1.5, 5);
    c.beginPath();
    c.moveTo(px, py);
    for (let k = 0; k < 5; k++) {
      px += r(-8, 8);
      py += r(14, 34);
      c.lineTo(px, py);
    }
    c.stroke();
  }
  c.restore();
}

function drawBirch(c, [x, y, w, h], r) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = '#c9c4b6';
  c.fillRect(x, y, w, h);
  for (let i = 0; i < 260; i++) {
    c.globalAlpha = r(0.15, 0.5);
    c.fillStyle = pickTone(r, ['#dcd8cc', '#b3ab9a', '#e4e1d8', '#a59c89']);
    c.fillRect(x + r(-20, w), y + r(0, h), r(20, 90), r(3, 12));
  }
  for (let i = 0; i < 46; i++) {
    c.globalAlpha = r(0.6, 0.95);
    c.fillStyle = '#2a2621';
    c.beginPath();
    c.ellipse(x + r(0, w), y + r(0, h), r(8, 38), r(2, 7), r(-0.12, 0.12), 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const r = rng(4021);
  drawNeedles(c, NEEDLE, r);
  drawLeaves(c, LEAF, r);
  drawClump(c, CLUMP, r);
  drawFrond(c, FROND, r);
  drawBark(c, BARK, r, '#4d4336', ['#5e5345', '#3d3429', '#6b6050', '#514a3a'], '#1f1a14');
  drawBark(c, RUST, r, '#5b4230', ['#76543a', '#45321f', '#83603f', '#594330'], '#241810');
  drawBirch(c, WHITE, r);
  const image = c.getImageData(0, 0, W, H);
  const data = image.data;
  for (const [x, y, w, h] of [NEEDLE, LEAF, CLUMP, FROND]) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let n = 0;
    for (let j = y; j < y + h; j += 3) {
      for (let i = x; i < x + w; i += 3) {
        const o = (j * W + i) * 4;
        if (data[o + 3] < 200) continue;
        sr += data[o];
        sg += data[o + 1];
        sb += data[o + 2];
        n += 1;
      }
    }
    if (!n) continue;
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const o = (j * W + i) * 4;
        if (data[o + 3] > 60) continue;
        data[o] = sr / n;
        data[o + 1] = sg / n;
        data[o + 2] = sb / n;
      }
    }
  }
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

class Builder {
  constructor() {
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.color = [];
    this.sway = [];
    this.index = [];
  }

  vertex(p, n, u, v, shade, sway) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u / W, v / H);
    this.color.push(shade, shade, shade);
    this.sway.push(sway);
    return this.position.length / 3 - 1;
  }

  tube(points, radii, sides, area, repeat) {
    const [ax, ay, aw, ah] = area;
    const axis = new THREE.Vector3();
    const side = new THREE.Vector3();
    const front = new THREE.Vector3();
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const start = this.position.length / 3;
    points.forEach((at, i) => {
      axis.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
      side.set(1, 0, 0);
      if (Math.abs(axis.x) > 0.9) side.set(0, 0, 1);
      front.crossVectors(axis, side).normalize();
      side.crossVectors(front, axis).normalize();
      const flip = (i * repeat) % 2;
      const down = flip <= 1 ? flip : 2 - flip;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(front, Math.sin(a));
        p.copy(at).addScaledVector(n, radii[i]);
        this.vertex(p, n, ax + 4 + (aw - 8) * (k / sides), ay + 4 + (ah - 8) * down, 1, 0);
      }
    });
    for (let i = 0; i < points.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = start + i * (sides + 1) + k;
        const b = a + sides + 1;
        this.index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }

  card(center, right, up, area, normal, shade, sway) {
    const [ax, ay, aw, ah] = area;
    const p = new THREE.Vector3();
    const ids = [];
    for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      p.copy(center).addScaledVector(right, x).addScaledVector(up, y);
      ids.push(this.vertex(p, normal, ax + 3 + (aw - 6) * (x * 0.5 + 0.5), ay + 3 + (ah - 6) * (0.5 - y * 0.5), shade, sway));
    }
    this.index.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
  }

  spray(base, out, length, width, droop, area, normal, shade, sway, tilt = 0) {
    const [ax, ay, aw, ah] = area;
    const side = new THREE.Vector3().crossVectors(UP, out).normalize();
    side.addScaledVector(UP, tilt).normalize();
    const p = new THREE.Vector3();
    let last = null;
    for (let i = 0; i <= 2; i++) {
      const t = i / 2;
      const mid = p.clone().copy(base).addScaledVector(out, length * t);
      mid.y -= droop * length * t * t;
      const row = [];
      for (const s of [-1, 1]) {
        p.copy(mid).addScaledVector(side, s * width * 0.5);
        p.y -= Math.abs(s) * width * 0.08;
        row.push(this.vertex(p, normal, ax + 3 + (aw - 6) * t, ay + 3 + (ah - 6) * (0.5 + s * 0.5), shade * (0.72 + 0.4 * t), sway * t));
      }
      if (last) this.index.push(last[0], last[1], row[0], last[1], row[1], row[0]);
      last = row;
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.setIndex(this.index);
    return g;
  }
}

function outward(p, middle, lift) {
  return new THREE.Vector3(p.x, (p.y - middle) * 0.35 + lift, p.z).normalize();
}

function pine(level) {
  const b = new Builder();
  const r = rng(311);
  const h = TALL[PINE];
  const line = trunkLine(r, h * 0.97, 0.28, [10, 5, 2][level]);
  b.tube(line, flare(line, 0.3, 0.05), [10, 6, 3][level], RUST, 0.5);
  if (level === 0) {
    for (let i = 0; i < 9; i++) {
      const at = along(line, 3.4 + i * 0.95 + r(-0.3, 0.3));
      const a = r(0, 6.28);
      const end = at.clone().add(new THREE.Vector3(Math.cos(a) * r(0.5, 1.2), r(-0.15, 0.2), Math.sin(a) * r(0.5, 1.2)));
      b.tube([at, end], [0.035, 0.008], 3, RUST, 0.3);
    }
  }
  const boughs = [26, 13, 7][level];
  for (let i = 0; i < boughs; i++) {
    const t = (i + 0.5) / boughs;
    const y = 10.6 + t * 10.6;
    const at = along(line, y);
    const a = i * 2.4 + r(-0.3, 0.3);
    const reach = (3.5 * (1 - t) ** 0.6 + 0.5) * r(0.82, 1.15);
    const tip = at.clone().add(new THREE.Vector3(Math.cos(a) * reach, reach * r(0.12, 0.42), Math.sin(a) * reach));
    if (level < 2) b.tube([at, at.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, -0.12, 0)), tip], [0.06 * (1.2 - t), 0.04, 0.012], 3, RUST, 0.4);
    const cards = [4, 3, 2][level];
    for (let k = 0; k < cards; k++) {
      const p = at.clone().lerp(tip, 1 - k * 0.27).add(new THREE.Vector3(r(-0.35, 0.35), r(-0.05, 0.4), r(-0.35, 0.35)));
      const size = r(0.8, 1.12) * [1, 1.25, 1.75][level] * (1 - 0.3 * t);
      const spin = r(0, 6.28);
      const lean = k % 2 ? r(0.7, 1.3) : r(-0.3, 0.3);
      const right = new THREE.Vector3(Math.cos(spin), 0, Math.sin(spin)).multiplyScalar(size);
      const up = new THREE.Vector3(-Math.sin(spin) * Math.cos(lean), Math.sin(lean), Math.cos(spin) * Math.cos(lean)).multiplyScalar(size);
      b.card(p, right, up, CLUMP, outward(p, 14, 0.55), r(0.75, 1.12), 0.12);
    }
  }
  return b.build();
}

function spruce(level, h, first, whorls, longest) {
  const b = new Builder();
  const r = rng(733);
  const line = trunkLine(r, h * 0.98, h * 0.006, [8, 4, 2][level]);
  b.tube(line, flare(line, h * 0.0137, h * 0.001), [9, 5, 3][level], BARK, 0.5);
  const rows = Math.max(4, Math.round(whorls * [1, 0.55, 0.3][level]));
  const around = [6, 5, 4][level];
  const wide = [0.6, 0.86, 1.25][level];
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    const y = first + (h * 0.975 - first) * t ** 0.94;
    const at = along(line, y);
    const reach = longest * ((1 - t) ** 0.86 * 0.94 + 0.07);
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2 + j * 1.13 + r(-0.22, 0.22);
      const out = new THREE.Vector3(Math.cos(a), 0.1 - 0.16 * (1 - t), Math.sin(a)).normalize();
      const l = reach * r(0.84, 1.12);
      const n = new THREE.Vector3(out.x * 0.8, 0.62, out.z * 0.8).normalize();
      b.spray(at, out, l, l * wide, 0.2 + 0.1 * (1 - t), NEEDLE, n, r(0.72, 1.08), 0.1, r(-0.3, 0.3));
      if (level === 0 && t < 0.75) b.spray(at.clone().add(new THREE.Vector3(0, -0.06, 0)), out, l * 0.84, l * 0.46, 0.44, NEEDLE, n, r(0.55, 0.8), 0.1, r(0.5, 0.95));
    }
  }
  const tip = new THREE.Vector3(line[line.length - 1].x, h * 0.965, line[line.length - 1].z);
  for (const a of [0, Math.PI / 2]) b.card(tip, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(longest * 0.1), new THREE.Vector3(0, h * 0.045, 0), NEEDLE, UP, 0.95, 0.1);
  return b.build();
}

function broadleaf(level, kind) {
  const b = new Builder();
  const birch = kind === BIRCH;
  const r = rng(birch ? 991 : 547);
  const h = TALL[kind];
  const bark = birch ? WHITE : BARK;
  const fork = birch ? h * 0.8 : h * 0.4;
  const line = trunkLine(r, fork, birch ? 0.35 : 0.2, [7, 4, 2][level]);
  b.tube(line, flare(line, birch ? 0.15 : 0.32, birch ? 0.035 : 0.19), [10, 6, 3][level], bark, 0.5);
  const limbs = birch ? 13 : 8;
  const middle = birch ? h * 0.68 : h * 0.72;
  for (let i = 0; i < limbs; i++) {
    const a = i * 2.4 + r(-0.3, 0.3);
    const t = i / limbs;
    const from = along(line, birch ? h * (0.32 + 0.47 * t) : fork * (0.86 + 0.14 * t));
    const reach = birch ? r(1.7, 2.7) * (1 - 0.45 * t) : i < 2 ? r(0.6, 1.3) : r(2.6, 4.4);
    const rise = birch ? r(1.3, 2.4) : i < 2 ? h * 0.52 : h * r(0.22, 0.46);
    const tip = from.clone().add(new THREE.Vector3(Math.cos(a) * reach, rise, Math.sin(a) * reach));
    const half = from.clone().lerp(tip, 0.5).add(new THREE.Vector3(Math.cos(a) * reach * 0.12, -rise * 0.06, Math.sin(a) * reach * 0.12));
    const thick = birch ? 0.04 : 0.13;
    if (level < 2) b.tube([from, half, tip], [thick, thick * 0.6, 0.015], [5, 3, 3][level], bark, 0.4);
    const cards = Math.round((birch ? 6 : 15) * [1, 0.6, 0.34][level]);
    for (let k = 0; k < cards; k++) {
      const spread = birch ? 0.8 : 1.55;
      const p = from.clone().lerp(tip, r(0.5, 1.08)).add(new THREE.Vector3(r(-spread, spread), r(-spread * 0.7, spread * 0.8), r(-spread, spread)));
      const size = (birch ? r(0.62, 0.92) : r(0.95, 1.4)) * [1, 1.32, 1.8][level];
      const spin = r(0, 6.28);
      const lean = r(-1.1, 1.1);
      const right = new THREE.Vector3(Math.cos(spin), r(-0.25, 0.25), Math.sin(spin)).multiplyScalar(size);
      const up = new THREE.Vector3(-Math.sin(spin) * Math.cos(lean), Math.sin(lean), Math.cos(spin) * Math.cos(lean)).multiplyScalar(size);
      const depth = Math.min(1, Math.hypot(p.x, p.z) / (birch ? 2.6 : 4.6));
      b.card(p, right, up, LEAF, outward(p, middle, 0.5), (birch ? 1.12 : 0.9) * (0.62 + 0.42 * depth) * r(0.9, 1.1), 0.16);
    }
  }
  return b.build();
}

function bare(kind) {
  const b = new Builder();
  const r = rng(1709 + kind * 37);
  const h = TALL[kind];
  const limb = (from, a, reach, rise, thick, bark, twigs) => {
    const tip = from.clone().add(new THREE.Vector3(Math.cos(a) * reach, rise, Math.sin(a) * reach));
    const half = from.clone().lerp(tip, 0.5).add(new THREE.Vector3(Math.cos(a) * reach * 0.12, -Math.abs(rise) * 0.06, Math.sin(a) * reach * 0.12));
    b.tube([from, half, tip], [thick, thick * 0.6, 0.014], 4, bark, 0.4);
    for (let k = 0; k < twigs; k++) {
      const at = half.clone().lerp(tip, r(0, 0.8));
      const q = a + r(-1.1, 1.1);
      const l = reach * r(0.22, 0.42);
      b.tube([at, at.clone().add(new THREE.Vector3(Math.cos(q) * l, l * r(0.3, 1), Math.sin(q) * l))], [thick * 0.34, 0.006], 3, bark, 0.4);
    }
  };
  if (kind === PINE) {
    const line = trunkLine(rng(311), h * 0.97, 0.28, 8);
    b.tube(line, flare(line, 0.3, 0.05), 8, RUST, 0.5);
    for (let i = 0; i < 15; i++) {
      const t = (i + 0.5) / 15;
      const reach = (3.3 * (1 - t) ** 0.6 + 0.4) * r(0.7, 1.05);
      limb(along(line, 9.4 + t * 11.4), i * 2.4 + r(-0.3, 0.3), reach, reach * r(0.12, 0.42), 0.065 * (1.2 - t), RUST, 2);
    }
  } else if (kind === SPRUCE || kind === SAPLING) {
    const small = kind === SAPLING;
    const line = trunkLine(rng(733), h * 0.98, h * 0.006, 7);
    b.tube(line, flare(line, h * 0.0137, h * 0.001), 7, BARK, 0.5);
    const n = small ? 9 : 24;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const reach = (small ? 0.62 : 2.1) * ((1 - t) ** 0.86 + 0.06) * r(0.7, 1.1);
      limb(along(line, h * (small ? 0.1 : 0.13) + t * h * 0.82), i * 2.4 + r(-0.3, 0.3), reach, reach * r(-0.2, 0.08), (small ? 0.009 : 0.036) * (1.25 - t), BARK, small ? 0 : 1);
    }
  } else if (kind === BUSH) {
    for (let i = 0; i < 7; i++) limb(new THREE.Vector3(0, -0.04, 0), i * 0.9 + r(-0.2, 0.2), r(0.25, 0.5), h * r(0.5, 0.85), 0.018, BARK, 2);
  } else {
    const birch = kind === BIRCH;
    const bark = birch ? WHITE : BARK;
    const fork = birch ? h * 0.8 : h * 0.4;
    const line = trunkLine(rng(birch ? 991 : 547), fork, birch ? 0.35 : 0.2, 7);
    b.tube(line, flare(line, birch ? 0.15 : 0.32, birch ? 0.035 : 0.19), 8, bark, 0.5);
    const n = birch ? 13 : 8;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const reach = birch ? r(1.6, 2.5) * (1 - 0.45 * t) : i < 2 ? r(0.6, 1.3) : r(2.6, 4.2);
      const rise = birch ? r(1.2, 2.2) : i < 2 ? h * 0.5 : h * r(0.22, 0.44);
      limb(along(line, birch ? h * (0.32 + 0.47 * t) : fork * (0.86 + 0.14 * t)), i * 2.4 + r(-0.3, 0.3), reach, rise, birch ? 0.04 : 0.125, bark, birch ? 1 : 4);
    }
  }
  return b.build();
}

function fern() {
  const b = new Builder();
  const r = rng(1213);
  const base = new THREE.Vector3(0, 0.02, 0);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r(-0.2, 0.2);
    const out = new THREE.Vector3(Math.cos(a), r(0.55, 1), Math.sin(a)).normalize();
    b.spray(base, out, r(0.66, 0.9), r(0.24, 0.32), r(0.55, 0.8), FROND, new THREE.Vector3(out.x * 0.4, 1, out.z * 0.4).normalize(), r(0.8, 1.15), 0.05);
  }
  return b.build();
}

function bush(level) {
  const b = new Builder();
  const r = rng(2711);
  const h = TALL[BUSH];
  for (let i = 0; i < 5 && level < 2; i++) {
    const a = i * 1.26 + r(-0.3, 0.3);
    b.tube([new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(Math.cos(a) * 0.45, h * 0.7, Math.sin(a) * 0.45)], [0.022, 0.006], 3, BARK, 0.4);
  }
  const cards = [30, 17, 9][level];
  for (let i = 0; i < cards; i++) {
    const t = (i + 0.5) / cards;
    const a = i * 2.4 + r(-0.3, 0.3);
    const y = 0.16 + t * (h - 0.32);
    const wide = 0.62 * Math.sqrt(Math.max(0.05, 1 - (Math.abs(y / h - 0.42) * 1.5) ** 2));
    const p = new THREE.Vector3(Math.cos(a) * wide * r(0.35, 1), y, Math.sin(a) * wide * r(0.35, 1));
    const size = r(0.27, 0.38) * [1, 1.35, 1.9][level];
    const spin = r(0, 6.28);
    const lean = r(-1, 1);
    const right = new THREE.Vector3(Math.cos(spin), r(-0.25, 0.25), Math.sin(spin)).multiplyScalar(size);
    const up = new THREE.Vector3(-Math.sin(spin) * Math.cos(lean), Math.sin(lean), Math.cos(spin) * Math.cos(lean)).multiplyScalar(size);
    b.card(p, right, up, LEAF, outward(p, h * 0.4, 0.5), (0.5 + 0.5 * (y / h)) * r(0.85, 1.12), 0.1);
  }
  return b.build();
}

function shapes() {
  const list = [];
  list[PINE] = [0, 1, 2].map(pine);
  list[SPRUCE] = [0, 1, 2].map((l) => spruce(l, TALL[SPRUCE], 2.1, 25, 3.1));
  list[BEECH] = [0, 1, 2].map((l) => broadleaf(l, BEECH));
  list[BIRCH] = [0, 1, 2].map((l) => broadleaf(l, BIRCH));
  list[SAPLING] = [0, 1, 2].map((l) => spruce(l, TALL[SAPLING], 0.14, 11, 0.95));
  list[FERN] = [fern(), null, null];
  list[BUSH] = [0, 1, 2].map(bush);
  return list;
}

const stem = { u: 0, v: 0, r: 0 };
const spin = new THREE.Quaternion();
const lean = new THREE.Quaternion();
const axis = new THREE.Vector3();
const spot = new THREE.Vector3();
const size = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const ahead = new THREE.Vector3();

export class BattleForest {
  constructor(quality) {
    this.reach = REACH[quality] || REACH.high;
    this.origin = new THREE.Vector3(SITE.x, SITE.y, SITE.z);
    this.group = new THREE.Group();
    this.group.position.copy(this.origin);
    this.time = { value: 0 };
    this.atlas = buildAtlas();
    this.material = new THREE.MeshStandardMaterial({ map: this.atlas, alphaTest: 0.38, vertexColors: true, roughness: 0.94, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.75 });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.forestTime = this.time;
      Object.assign(shader.uniforms, gustUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSway;\nattribute float aChar;\nvarying float vChar;\nvarying float vLeaf;\nuniform float forestTime;' + gustGLSL)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChar = aChar;\nvLeaf = step(0.001, aSway);\n#ifdef USE_INSTANCING\nfloat gust = forestTime * 1.3 + instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.09;\ntransformed.x += (sin(gust + position.y * 0.4) + 0.4 * sin(gust * 2.7 + position.z)) * aSway * 0.55;\ntransformed.z += cos(gust * 0.8 + position.x * 0.5) * aSway * 0.45;\nif (instanceMatrix[1].y > 0.05) {\n  vec2 blown = gustPush(instanceMatrix[3].xz);\n  float lift = position.y * (0.02 + min(position.y, 9.0) * 0.011);\n  vec2 side = vec2(dot(blown, normalize(instanceMatrix[0].xz)), dot(blown, normalize(instanceMatrix[2].xz)));\n  transformed.xz += side * (lift + aSway * 3.0) / max(length(instanceMatrix[0].xyz), 0.2);\n  transformed += vec3(sin(gustTime * 31.0 + position.y * 7.0), cos(gustTime * 27.0 + position.x * 9.0), sin(gustTime * 29.0 + position.z * 8.0)) * aSway * min(length(blown), 1.5) * 0.7;\n}\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vChar;\nvarying float vLeaf;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (vChar > 0.01) {\n  float bit = fract(sin(dot(floor(vMapUv * 260.0), vec2(12.9898, 78.233))) * 43758.5453);\n  if (vLeaf > 0.2 && bit < vChar * 1.25 - 0.1) discard;\n  float ember = smoothstep(0.93, 1.0, bit) * vChar * (1.0 - vChar) * 4.0;\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.01, 0.009), min(1.0, vChar * 1.4)) + vec3(1.0, 0.28, 0.05) * ember;\n}')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    };
    this.trees = nav.trees.map((t) => ({ tree: t, kind: t.kind, matrix: new Float32Array(16), x: 0, z: 0, tilt: 0, down: false }));
    this.plantFerns(this.reach.ferns);
    const counts = Array(KINDS).fill(0);
    for (const e of this.trees) counts[e.kind] += 1;
    this.shapes = shapes();
    this.meshes = this.shapes.map((levels, kind) =>
      levels.map((geometry, level) => {
        if (!geometry || !counts[kind]) return null;
        const cap = level < 2 ? Math.min(counts[kind], CAPS[kind][level]) : counts[kind];
        const mesh = new THREE.InstancedMesh(geometry, this.material, Math.max(1, cap));
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const char = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap)), 1);
        char.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('aChar', char);
        mesh.char = char;
        mesh.frustumCulled = false;
        mesh.castShadow = level < 2 && kind !== FERN;
        mesh.receiveShadow = true;
        mesh.count = 0;
        shadeNear(mesh);
        this.group.add(mesh);
        return mesh;
      }),
    );
    this.skeletons = this.shapes.map((_, kind) => {
      if (kind === FERN || !counts[kind]) return null;
      const mesh = new THREE.InstancedMesh(bare(kind), this.material, SKELETONS);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('aChar', new THREE.InstancedBufferAttribute(new Float32Array(SKELETONS).fill(1), 1));
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.count = 0;
      shadeNear(mesh);
      this.group.add(mesh);
      return mesh;
    });
    for (const e of this.trees) this.pose(e, 0);
    this.last = { x: 1e9, z: 0, fx: 0, fz: 0 };
  }

  plantFerns(limit) {
    const r = rng(8123);
    const woods = nav.trees.filter((t) => t.kind < SAPLING);
    const count = Math.min(limit, woods.length * 2);
    for (let i = 0; i < count && woods.length; i++) {
      const t = woods[Math.floor(r(0, woods.length - 0.001))];
      const a = r(0, 6.28);
      const d = r(0.7, 3.2);
      const u = t.u + Math.cos(a) * d;
      const v = t.v + Math.sin(a) * d;
      if (Math.abs(depthAt(u, v)) > 0.05 || paintAt(u, v) < -0.2) continue;
      this.trees.push({ tree: { u, v, y: groundAt(u, v) - 0.03, size: r(0.7, 1.25), wide: r(0.7, 1.2), yaw: r(0, 6.28), fallAt: -1 }, kind: FERN, matrix: new Float32Array(16), x: 0, z: 0, tilt: 0, down: false });
    }
  }

  pose(e, tilt) {
    const t = e.tree;
    toWorld(t.u, t.v, spot);
    e.x = spot.x - this.origin.x;
    e.z = spot.z - this.origin.z;
    spot.set(e.x, t.y - this.origin.y, e.z);
    spin.setFromAxisAngle(UP, (t.turn ?? t.yaw) + SITE.heading);
    if (tilt > 0) {
      axis.set(Math.cos(t.yaw + SITE.heading), 0, -Math.sin(t.yaw + SITE.heading));
      spin.premultiply(lean.setFromAxisAngle(axis, tilt));
      spot.y += Math.sin(tilt) * 0.25;
    }
    size.set(t.wide, t.size / TALL[e.kind], t.wide);
    matrix.compose(spot, spin, size).toArray(e.matrix);
    if (t.squash > 0) for (let k = 0; k < 12; k++) e.matrix[k] = 0;
    e.squash = t.squash || 0;
    e.tilt = tilt;
  }

  holeAt(hole, out) {
    const t = hole.tree;
    if (!trunkAt(t, hole.height, stem)) return false;
    toWorld(stem.u + Math.sin(hole.angle) * (stem.r * 0.985 + 0.004), stem.v + Math.cos(hole.angle) * (stem.r * 0.985 + 0.004), spot);
    spot.set(spot.x - this.origin.x, t.y + hole.height - this.origin.y, spot.z - this.origin.z);
    spin.setFromAxisAngle(UP, hole.angle + SITE.heading);
    size.setScalar(hole.size);
    out.compose(spot, spin, size);
    return true;
  }

  settle(time) {
    let moving = false;
    for (const e of this.trees) {
      const at = e.tree.fallAt;
      if (at < 0) {
        if (e.tilt > 0) {
          this.pose(e, 0);
          moving = true;
        }
        continue;
      }
      const rest = e.tree.rest || 1.53;
      if (e.tilt >= rest) {
        if ((e.tree.squash || 0) !== e.squash) {
          this.pose(e, e.tilt);
          moving = true;
        }
        continue;
      }
      const age = Math.max(0, time - at);
      this.pose(e, Math.max(0.0001, Math.min(rest, (0.05 * age + 0.42 * age * age) * (e.kind === SAPLING || e.kind === BUSH ? 3 : 1))));
      moving = true;
    }
    return moving;
  }

  update(camera, time) {
    this.time.value = time;
    camera.getWorldDirection(ahead);
    const flat = Math.hypot(ahead.x, ahead.z);
    const x = camera.position.x - this.origin.x;
    const z = camera.position.z - this.origin.z;
    const fx = ahead.x / Math.max(flat, 1e-3);
    const fz = ahead.z / Math.max(flat, 1e-3);
    let moving = this.settle(time);
    if ((blaze.list.length || this.burning) && Math.abs(time - (this.charAt ?? -9)) > 0.25) {
      this.burning = blaze.list.length > 0;
      this.charAt = time;
      moving = true;
    }
    const last = this.last;
    if (!moving && Math.hypot(x - last.x, z - last.z) < 0.4 && fx * last.fx + fz * last.fz > 0.9995 && last.fov === camera.fov) return;
    Object.assign(last, { x, z, fx, fz, fov: camera.fov });
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.12;
    const edge = flat < 0.55 ? -2 : Math.cos(Math.min(3, half));
    const { near, middle, fern: fernReach } = this.reach;
    for (const levels of [...this.meshes, this.skeletons]) {
      for (const m of levels) {
        if (!m) continue;
        m.count = 0;
        m.close = 0;
      }
    }
    for (const e of this.trees) {
      const dx = e.x - x;
      const dz = e.z - z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (e.kind === BUSH && d > 130) continue;
      if (d > 190 && e.kind < SAPLING && d > 190 + e.tree.seed * 260) continue;
      const small = e.kind >= SAPLING;
      if (e.kind === FERN && d > fernReach) continue;
      if (e.kind === SAPLING && d > 130) continue;
      if ((d > 58 || e.kind === FERN) && dx * fx + dz * fz < d * edge - (small ? 2 : 12)) continue;
      let level = d < near ? 0 : d < middle ? 1 : 2;
      if (e.kind === FERN) level = 0;
      const bones = e.tree.charred >= 0.999 ? this.skeletons[e.kind] : null;
      if (bones && bones.count < SKELETONS) {
        addTree(bones, e.matrix, 1, d < SHADE);
        continue;
      }
      const levels = this.meshes[e.kind];
      while (level < 2 && levels[level] && levels[level].count >= levels[level].instanceMatrix.count) level += 1;
      const mesh = levels[level];
      if (!mesh || mesh.count >= mesh.instanceMatrix.count) continue;
      addTree(mesh, e.matrix, e.tree.charred || 0, d < SHADE);
    }
    for (const levels of [...this.meshes, this.skeletons]) {
      for (const m of levels) {
        if (!m) continue;
        m.visible = m.count > 0;
        if (!m.count) continue;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose() {
    for (const levels of this.meshes) for (const m of levels) m?.dispose();
    for (const m of this.skeletons) {
      m?.geometry.dispose();
      m?.dispose();
    }
    for (const levels of this.shapes) for (const g of levels) g?.dispose();
    this.material.dispose();
    this.atlas.dispose();
  }
}
