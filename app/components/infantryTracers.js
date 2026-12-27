import * as THREE from 'three';

const MAX = 220;
const SPEED = 430;
const LENGTH = 11;
const TONES = [[9, 6.6, 3.1], [11, 3.4, 1.4]];

const vertexShader = `
attribute vec4 aHead;
attribute vec4 aTail;
attribute vec3 aTone;
uniform vec2 view;
varying vec3 vTone;
varying vec2 vAt;
void main() {
  vec3 a = (viewMatrix * vec4(aHead.xyz, 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(aTail.xyz, 1.0)).xyz;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float near = -0.32;
  if (aHead.w <= 0.0 || (a.z > near && b.z > near)) return;
  if (a.z > near) a = mix(b, a, (near - b.z) / (a.z - b.z));
  if (b.z > near) b = mix(a, b, (near - a.z) / (b.z - a.z));
  vec3 p = mix(b, a, position.x);
  float depth = max(-p.z, 0.1);
  float pixel = depth / (projectionMatrix[1][1] * view.y * 0.5);
  float width = max(aHead.w, pixel * 1.1);
  vec2 run = a.xy / -a.z - b.xy / -b.z;
  vec2 along = length(run) > 1e-5 ? normalize(run) : vec2(1.0, 0.0);
  p.xy += vec2(-along.y, along.x) * position.y * width;
  gl_Position = projectionMatrix * vec4(p, 1.0);
  vTone = aTone * aTail.w * clamp(aHead.w / width, 0.35, 1.0);
  vAt = position.xy;
}`;

const fragmentShader = `
varying vec3 vTone;
varying vec2 vAt;
void main() {
  float core = 1.0 - abs(vAt.y);
  gl_FragColor = vec4(vTone * core * core * smoothstep(0.0, 0.75, vAt.x), 1.0);
}`;

export class Tracers {
  constructor() {
    this.list = [];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.head = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tail = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tone = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aHead', this.head);
    g.setAttribute('aTail', this.tail);
    g.setAttribute('aTone', this.tone);
    g.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { view: { value: new THREE.Vector2(1, 1) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
  }

  add({ x, y, z, to, team, size }) {
    const dx = to.x - x;
    const dy = to.y - y;
    const dz = to.z - z;
    const reach = Math.hypot(dx, dy, dz);
    if (reach < 2.5) return;
    if (this.list.length >= MAX) this.list.shift();
    this.list.push({ x, y, z, dx: dx / reach, dy: dy / reach, dz: dz / reach, reach, at: Math.random() * 7, team, size: size || 1 });
  }

  update(dt, width, height) {
    this.material.uniforms.view.value.set(width, height);
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.at += SPEED * dt;
      const long = LENGTH * (s.size > 1 ? 2.4 : 1);
      if (s.at - long > s.reach) {
        this.list.splice(i, 1);
        continue;
      }
      const a = Math.min(s.at, s.reach);
      const b = Math.max(0, s.at - long);
      const h = this.head.array;
      const t = this.tail.array;
      const c = this.tone.array;
      h[n * 4] = s.x + s.dx * a;
      h[n * 4 + 1] = s.y + s.dy * a;
      h[n * 4 + 2] = s.z + s.dz * a;
      h[n * 4 + 3] = 0.016 * s.size;
      t[n * 4] = s.x + s.dx * b;
      t[n * 4 + 1] = s.y + s.dy * b;
      t[n * 4 + 2] = s.z + s.dz * b;
      t[n * 4 + 3] = 1;
      const tone = TONES[s.team];
      c[n * 3] = tone[0];
      c[n * 3 + 1] = tone[1];
      c[n * 3 + 2] = tone[2];
      n += 1;
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    this.head.needsUpdate = true;
    this.tail.needsUpdate = true;
    this.tone.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
