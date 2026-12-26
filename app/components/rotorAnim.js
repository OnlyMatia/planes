import * as THREE from 'three';

const TAU = Math.PI * 2;
const JOINT = /^(?:part-)?(?:core|wings\d|engine\d|armor\d)?-?((?:rotor|pusher|fan|blades|ring|gyro|float|star)[A-Z0-9]\w*)$/;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const box = new THREE.Box3();
const inverse = new THREE.Matrix4();
const relative = new THREE.Matrix4();
const corner = new THREE.Vector3();

const LIFT_RATE = 27;
const PUSH_RATE = 34;
const FAN_RATE = 40;

let discMaterial = null;

function blurMaterial() {
  if (discMaterial) return discMaterial;
  discMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {},
    vertexShader: `
      attribute vec3 rim;
      varying vec3 vRim;
      varying float vDepth;
      void main() {
        vRim = rim;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vRim;
      varying float vDepth;
      void main() {
        float r = vRim.x;
        float turn = fract(vRim.y * vRim.z);
        float trail = pow(1.0 - turn, 2.6);
        float inner = smoothstep(0.1, 0.28, r);
        float outer = 1.0 - smoothstep(0.975, 1.0, r);
        float tip = smoothstep(0.93, 0.955, r) * outer;
        float a = inner * outer * (0.07 + 0.3 * trail) + tip * 0.12;
        gl_FragColor = vec4(mix(vec3(0.035, 0.038, 0.042), vec3(0.55, 0.42, 0.12), tip * 0.6), a);
      }`,
  });
  return discMaterial;
}

function discGeometry(radius, blades, axis, height, direction) {
  const rings = [0.06, 0.3, 0.62, 0.92, 0.96, 1];
  const segments = 72;
  const position = [];
  const rim = [];
  const index = [];
  for (let i = 0; i < rings.length; i++) {
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * TAU;
      const r = rings[i] * radius;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (axis === 'y') position.push(x, height, y);
      else position.push(x, y, height);
      rim.push(rings[i], direction > 0 ? j / segments : 1 - j / segments, blades);
    }
  }
  const ring = segments + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * ring + j;
      index.push(a, a + ring, a + 1, a + 1, a + ring, a + ring + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('rim', new THREE.Float32BufferAttribute(rim, 3));
  g.setIndex(index);
  return g;
}

export function rotorJoints(object) {
  let found = null;
  object.traverse((child) => {
    if (child.isMesh || !child.name) return;
    const m = JOINT.exec(child.name);
    if (m) (found ||= {})[m[1]] = child;
  });
  return found;
}

const countOf = (name) => {
  const m = /_(\d+)$/.exec(name);
  return m ? +m[1] : 4;
};

const discCache = new Map();

function addDisc(node, name, axis, direction) {
  node.updateWorldMatrix(true, true);
  inverse.copy(node.matrixWorld).invert();
  let radius = 0;
  let low = Infinity;
  let high = -Infinity;
  node.traverse((child) => {
    if (!child.isMesh) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    box.copy(child.geometry.boundingBox);
    relative.multiplyMatrices(inverse, child.matrixWorld);
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(relative);
      const h = axis === 'y' ? corner.y : corner.z;
      low = Math.min(low, h);
      high = Math.max(high, h);
      radius = Math.max(radius, Math.abs(corner.x), Math.abs(axis === 'y' ? corner.z : corner.y));
    }
  });
  if (!radius) return null;
  const key = `${name}-${axis}-${direction}-${radius.toFixed(2)}`;
  if (!discCache.has(key)) discCache.set(key, discGeometry(radius * 0.995, countOf(name), axis, high * 0.35 + low * 0.65, direction));
  const disc = new THREE.Mesh(discCache.get(key), blurMaterial());
  disc.name = 'blur';
  disc.castShadow = false;
  disc.receiveShadow = false;
  disc.renderOrder = 3;
  disc.raycast = () => {};
  node.add(disc);
  return disc;
}

function seedOf(name) {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return (h / 997) * TAU;
}

export function rotorMotion(joints) {
  const parts = [];
  for (const [name, node] of Object.entries(joints)) {
    const rest = { position: node.position.clone(), rotation: node.rotation.clone() };
    const side = node.position.x < 0 ? -1 : 1;
    if (name.startsWith('rotor')) {
      const direction = name[5] === 'B' ? -1 : 1;
      parts.push({ kind: 'spin', axis: 'y', rate: LIFT_RATE, direction, node, angle: Math.random() * TAU, disc: addDisc(node, name, 'y', direction) });
    } else if (name.startsWith('pusher')) {
      parts.push({ kind: 'push', axis: 'z', rate: PUSH_RATE, direction: 1, node, angle: 0, disc: addDisc(node, name, 'z', 1) });
    } else if (name.startsWith('blades')) {
      const direction = name[6] === 'L' ? 1 : -1;
      parts.push({ kind: 'spin', axis: 'y', rate: FAN_RATE, direction, node, angle: Math.random() * TAU, disc: addDisc(node, name, 'y', direction) });
    } else if (name.startsWith('fan')) {
      parts.push({ kind: 'tilt', node, side: name[3] === 'R' ? -1 : 1, rest });
    } else if (name.startsWith('float')) {
      parts.push({ kind: 'float', node, rest, side, seed: seedOf(name) });
    } else {
      const direction = name.endsWith('B') || name.endsWith('D') ? -1 : 1;
      parts.push({ kind: 'turn', axis: name.startsWith('gyro') ? 'x' : 'z', node, rest, direction, angle: 0, slow: /[CD]$/.test(name) ? 0.55 : 1 });
    }
  }
  let push = 0;
  let lean = 0;
  let nose = 0;
  let thrust = 0.5;
  return ({ time = 0, dt = 0, throttle = 0.5, boost = 0, bank = 0, pitch = 0 }) => {
    const ease = 1 - Math.exp(-dt * 3.2);
    push += (clamp01(boost) - push) * ease;
    thrust += (clamp01(throttle) - thrust) * ease;
    lean += (Math.max(-1, Math.min(1, bank)) - lean) * ease;
    nose += (Math.max(-1, Math.min(1, pitch)) - nose) * ease;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.kind === 'spin') {
        p.angle = (p.angle + p.direction * p.rate * (0.9 + 0.12 * push) * dt) % TAU;
        p.node.rotation.y = p.angle;
      } else if (p.kind === 'push') {
        p.angle = (p.angle + p.rate * (0.35 + 0.4 * thrust + 0.35 * push) * dt) % TAU;
        p.node.rotation.z = p.angle;
      } else if (p.kind === 'tilt') {
        p.node.rotation.x = p.rest.rotation.x + 0.12 + 0.62 * thrust + 0.5 * push - nose * 0.22 + p.side * lean * 0.26;
      } else if (p.kind === 'float') {
        const spread = 1 + 0.02 * Math.sin(time * 0.9 + p.seed) - 0.05 * push;
        p.node.position.x = p.rest.position.x * spread;
        p.node.position.y = p.rest.position.y + 0.045 * Math.sin(time * 1.35 + p.seed) + 0.08 * lean * p.side;
        p.node.position.z = p.rest.position.z + 0.05 * Math.sin(time * 1.1 + p.seed * 1.7) - 0.12 * push;
        p.node.rotation.z = p.rest.rotation.z + 0.022 * Math.sin(time * 1.2 + p.seed) + 0.1 * lean;
        p.node.rotation.x = p.rest.rotation.x + 0.014 * Math.sin(time * 0.8 + p.seed) - 0.08 * nose;
      } else {
        p.angle = (p.angle + p.direction * p.slow * (0.7 + 1.1 * thrust + 4 * push) * dt) % TAU;
        p.node.rotation[p.axis] = p.rest.rotation[p.axis] + p.angle;
      }
    }
  };
}
