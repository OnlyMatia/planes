import { env } from './environment.js';
import { game } from './game.js';
import { terrainHeight } from './terrain.js';

const S = 256;
const GREEN = '#8ff0b4';
const DIM = 'rgba(143,240,180,0.35)';
const AMBER = '#ffcf70';
const RED = '#ff6a50';
const FONT = "Bahnschrift, 'Roboto Condensed', 'Arial Narrow', sans-serif";

export const SCREEN_SIZE = S;

function arc(c, x, y, r, from, to, color, width) {
  c.beginPath();
  c.arc(x, y, r, from, to);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function label(c, text, x, y, size, color, align = 'center') {
  c.font = `600 ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, x, y);
}

function bar(c, x, y, w, h, value, color) {
  c.fillStyle = 'rgba(143,240,180,0.14)';
  c.fillRect(x, y, w, h);
  c.fillStyle = color;
  c.fillRect(x, y, w * Math.max(0, Math.min(1, value)), h);
}

function drawEngine(c, p, speed) {
  const top = p.fit ? p.fit.boost : 300;
  const from = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  arc(c, 128, 118, 84, from, from + sweep, 'rgba(143,240,180,0.18)', 14);
  arc(c, 128, 118, 84, from, from + sweep * Math.min(1, speed / top), p.boost > 0.4 ? AMBER : GREEN, 14);
  label(c, String(Math.round(speed * 3.6)), 128, 112, 54, GREEN);
  label(c, 'km/h', 128, 150, 20, DIM);
  bar(c, 40, 214, 78, 9, p.fuel ?? 1, AMBER);
  bar(c, 138, 214, 78, 9, p.energy ?? 1, '#8cc8f5');
  label(c, 'Burner', 79, 236, 17, DIM);
  label(c, 'Energy', 177, 236, 17, DIM);
}

function drawAttitude(c, p) {
  const f = p.forward;
  const pitch = Math.asin(Math.max(-1, Math.min(1, f.y)));
  const q = p.hitQuat;
  const leftY = 2 * (q.x * q.y + q.w * q.z);
  const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
  const bank = Math.atan2(leftY, upY);
  c.save();
  c.beginPath();
  c.arc(128, 128, 100, 0, Math.PI * 2);
  c.clip();
  c.translate(128, 128);
  c.rotate(-bank);
  const y = pitch * 150;
  c.fillStyle = '#1d5f92';
  c.fillRect(-180, -420 + y, 360, 420);
  c.fillStyle = '#6b4a28';
  c.fillRect(-180, y, 360, 420);
  c.strokeStyle = '#ffffff';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(-180, y);
  c.lineTo(180, y);
  c.stroke();
  c.lineWidth = 2;
  for (let d = -6; d <= 6; d++) {
    if (!d) continue;
    const at = y - (d * 10 * Math.PI * 150) / 180;
    const w = d % 2 ? 16 : 32;
    c.beginPath();
    c.moveTo(-w, at);
    c.lineTo(w, at);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = AMBER;
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(66, 128);
  c.lineTo(104, 128);
  c.lineTo(104, 138);
  c.moveTo(190, 128);
  c.lineTo(152, 128);
  c.lineTo(152, 138);
  c.stroke();
  arc(c, 128, 128, 102, 0, Math.PI * 2, 'rgba(255,255,255,0.35)', 4);
  const heading = Math.round(((Math.atan2(-f.x, f.z) * 180) / Math.PI + 360) % 360);
  label(c, String(heading).padStart(3, '0'), 128, 14, 22, GREEN);
  if (game.mode === 'fleet') return;
  const ground = terrainHeight(p.position.x, p.position.z);
  if (ground > -1e8) label(c, `${Math.round(Math.max(0, p.position.y - ground) / 10) * 10} m`, 128, 243, 24, GREEN);
}

function drawHull(c, p) {
  const hull = p.shield;
  const color = hull < 0.3 ? RED : hull < 0.6 ? AMBER : GREEN;
  const barrier = p.fit && p.fit.barrier ? p.barrier || 0 : 0;
  c.save();
  c.translate(128, 104);
  c.beginPath();
  c.moveTo(0, -78);
  c.lineTo(11, -34);
  c.lineTo(70, 26);
  c.lineTo(70, 38);
  c.lineTo(17, 28);
  c.lineTo(13, 50);
  c.lineTo(32, 68);
  c.lineTo(0, 62);
  c.lineTo(-32, 68);
  c.lineTo(-13, 50);
  c.lineTo(-17, 28);
  c.lineTo(-70, 38);
  c.lineTo(-70, 26);
  c.lineTo(-11, -34);
  c.closePath();
  c.fillStyle = color;
  c.globalAlpha = 0.22 + 0.5 * hull;
  c.fill();
  c.globalAlpha = 1;
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.stroke();
  c.restore();
  if (barrier > 0) arc(c, 128, 104, 90, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * barrier, 'rgb(127,231,255)', 6);
  label(c, `${Math.ceil(hull * 100)}%`, 128, 222, 46, color);
}

const SCREENS = [(c, p) => drawEngine(c, p, p.velocity.length()), drawAttitude, drawHull];

export function drawScreens(c) {
  const p = game.player;
  c.fillStyle = '#050b0c';
  c.fillRect(0, 0, S * 3, S);
  if ((p.empUntil || 0) > game.time) {
    for (let i = 0; i < 3; i++) label(c, 'NO SIGNAL', S * i + 128, 128, 26, 'rgba(255,255,255,0.4)');
    return;
  }
  for (let i = 0; i < 3; i++) {
    c.save();
    c.translate(S * i, 0);
    c.beginPath();
    c.rect(0, 0, S, S);
    c.clip();
    SCREENS[i](c, p);
    c.restore();
  }
}

export function screenGlow() {
  return game.mode === 'fleet' ? 1.1 : 0.42 + 2.2 * env.day;
}
