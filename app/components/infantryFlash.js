import * as THREE from 'three';

const FLASHES = 14;
const CASINGS = 40;
const LIFE = 0.06;
const spin = new THREE.Quaternion();
const euler = new THREE.Euler();
const matrix = new THREE.Matrix4();
const one = new THREE.Vector3(1, 1, 1);
const Z = new THREE.Vector3(0, 0, 1);
const rand = (a, b) => a + Math.random() * (b - a);

function flashTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  c.translate(size / 2, size / 2);
  c.globalCompositeOperation = 'lighter';
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, size * 0.46);
  glow.addColorStop(0, 'rgba(255,240,205,1)');
  glow.addColorStop(0.16, 'rgba(255,196,104,0.85)');
  glow.addColorStop(0.45, 'rgba(255,112,34,0.26)');
  glow.addColorStop(1, 'rgba(255,60,10,0)');
  c.fillStyle = glow;
  c.fillRect(-size / 2, -size / 2, size, size);
  const rays = [1, 0.52, 0.86, 0.44, 0.96, 0.56, 0.78, 0.48];
  rays.forEach((long, i) => {
    const l = size * 0.48 * long;
    c.save();
    c.rotate((i / rays.length) * Math.PI * 2);
    const ray = c.createLinearGradient(0, 0, l, 0);
    ray.addColorStop(0, 'rgba(255,236,190,0.95)');
    ray.addColorStop(0.5, 'rgba(255,160,64,0.6)');
    ray.addColorStop(1, 'rgba(255,90,20,0)');
    c.fillStyle = ray;
    c.beginPath();
    c.moveTo(0, -size * 0.05);
    c.lineTo(l, 0);
    c.lineTo(0, size * 0.05);
    c.fill();
    c.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class GunEffects {
  constructor() {
    this.group = new THREE.Group();
    this.texture = flashTexture();
    this.flashMaterial = new THREE.MeshBasicMaterial({ map: this.texture, color: new THREE.Color(5.5, 4.4, 3.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.plane = new THREE.PlaneGeometry(1, 1);
    this.flashes = Array.from({ length: FLASHES }, () => {
      const mesh = new THREE.Mesh(this.plane, this.flashMaterial);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 45;
      this.group.add(mesh);
      return { mesh, age: 1, roll: 0 };
    });
    this.nextFlash = 0;
    this.shell = new THREE.CylinderGeometry(0.0052, 0.0058, 0.034, 8);
    this.brass = new THREE.MeshStandardMaterial({ color: '#d2a24a', metalness: 0.75, roughness: 0.32 });
    this.casings = new THREE.InstancedMesh(this.shell, this.brass, CASINGS);
    this.casings.count = 0;
    this.casings.frustumCulled = false;
    this.group.add(this.casings);
    this.list = [];
  }

  flash(x, y, z, size) {
    const f = this.flashes[this.nextFlash];
    this.nextFlash = (this.nextFlash + 1) % FLASHES;
    f.age = 0;
    f.roll = Math.random() * Math.PI * 2;
    f.mesh.position.set(x, y, z);
    f.mesh.scale.setScalar(size * rand(0.8, 1.2));
    f.mesh.visible = true;
  }

  casing(camera, size, ground) {
    if (this.list.length >= CASINGS) this.list.shift();
    const position = new THREE.Vector3(0.12, -0.11, -0.46).applyQuaternion(camera.quaternion).add(camera.position);
    const velocity = new THREE.Vector3(rand(1.7, 2.6), rand(1.1, 1.9), rand(-0.1, 0.5)).applyQuaternion(camera.quaternion);
    this.list.push({ position, velocity, age: 0, size, ground, turn: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0), rate: rand(14, 26) });
  }

  update(dt, camera) {
    for (const f of this.flashes) {
      if (!f.mesh.visible) continue;
      if (f.age > LIFE) {
        f.mesh.visible = false;
        continue;
      }
      f.mesh.quaternion.copy(camera.quaternion).multiply(spin.setFromAxisAngle(Z, f.roll));
      f.age += dt;
    }
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.age += dt;
      if (s.age > 1.6) {
        this.list.splice(i, 1);
        continue;
      }
      s.velocity.y -= 9.8 * dt;
      s.position.addScaledVector(s.velocity, dt);
      if (s.position.y < s.ground + 0.012) {
        s.position.y = s.ground + 0.012;
        s.velocity.set(s.velocity.x * 0.4, Math.abs(s.velocity.y) * 0.28, s.velocity.z * 0.4);
        s.rate *= 0.4;
      }
      s.turn.x += s.rate * dt;
      s.turn.z += s.rate * 0.6 * dt;
      euler.set(s.turn.x, s.turn.y, s.turn.z);
      one.setScalar(s.size);
      this.casings.setMatrixAt(n, matrix.compose(s.position, spin.setFromEuler(euler), one));
      n += 1;
    }
    this.casings.count = n;
    this.casings.visible = n > 0;
    if (n) this.casings.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.plane.dispose();
    this.flashMaterial.dispose();
    this.texture.dispose();
    this.shell.dispose();
    this.brass.dispose();
    this.casings.dispose();
  }
}
