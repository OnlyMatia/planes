import * as THREE from 'three';

const PI = Math.PI;
const TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const HAND = new THREE.Vector3(0, -0.0315, 0.088);

const POSES = {
  idle: [[0.128, -0.142, -0.41], [-0.36, 0.52, -0.76], [-0.3, -0.76, -0.4]],
  high: [[0.2, -0.045, -0.36], [0.22, 0.8, -0.5], [-0.5, -0.4, -0.78]],
  across: [[0.02, -0.095, -0.5], [-0.62, 0.22, -0.74], [-0.72, -0.3, 0.5]],
  low: [[-0.13, -0.19, -0.42], [-0.95, -0.2, -0.24], [-0.1, -0.8, 0.6]],
  back: [[-0.12, -0.17, -0.42], [-0.93, 0.06, -0.36], [-0.16, -0.9, 0.3]],
  sweep: [[0.05, -0.1, -0.49], [-0.5, 0.52, -0.69], [-0.62, -0.7, -0.1]],
  wide: [[0.23, -0.035, -0.37], [0.3, 0.84, -0.44], [-0.5, -0.3, -0.8]],
  drawn: [[0.15, -0.1, -0.24], [-0.12, 0.2, -0.97], [-0.1, -0.97, -0.2]],
  thrust: [[0.03, -0.075, -0.62], [-0.06, 0.05, -1], [-0.1, -1, -0.05]],
  show: [[0.035, -0.095, -0.36], [-0.3, 0.93, -0.18], [-0.93, -0.32, -0.12]],
  turned: [[0.055, -0.085, -0.36], [-0.88, 0.42, -0.2], [-0.36, -0.88, -0.28]],
  spin: [[0.05, -0.11, -0.39], [-0.55, 0.62, -0.55], [-0.6, -0.72, -0.2]],
};
const CLAW = {
  idle: [[0.12, -0.12, -0.41], [-0.62, 0.3, -0.72], [-0.52, -0.82, 0.1]],
  show: [[0.03, -0.1, -0.36], [-0.5, 0.82, -0.25], [-0.86, -0.5, 0.05]],
  turned: [[0.06, -0.08, -0.36], [-0.95, 0.1, -0.25], [-0.15, -0.95, 0.2]],
};

const B = new THREE.Vector3();
const E = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const LEAN = 0.6;
const C = Math.cos(LEAN);
const S = Math.sin(LEAN);
const HOLD = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(S, 0, -C), new THREE.Vector3(-C, 0, -S)).setPosition(HAND);
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);

function handAt([at, blade, edge], q, p) {
  B.set(...blade).normalize();
  E.set(...edge);
  E.addScaledVector(B, -E.dot(B)).normalize();
  X.copy(B).multiplyScalar(C).addScaledVector(E, -S);
  Z.copy(B).multiplyScalar(S).addScaledVector(E, C);
  Y.crossVectors(Z, X);
  q.setFromRotationMatrix(m1.makeBasis(X, Y, Z));
  p.copy(HAND).applyQuaternion(q).negate();
  p.x += at[0];
  p.y += at[1];
  p.z += at[2];
}

const pathOf = (list, t) => {
  let i = 0;
  while (i < list.length - 2 && t > list[i + 1][1]) i += 1;
  const [a, from] = list[i];
  const [b, to] = list[i + 1];
  return [a, b, ease(from, to, t)];
};

const CUTS = [
  [['idle', 0], ['high', 0.18], ['across', 0.34], ['low', 0.56], ['idle', 1]],
  [['idle', 0], ['back', 0.18], ['sweep', 0.34], ['wide', 0.56], ['idle', 1]],
];
const STAB = [['idle', 0], ['drawn', 0.2], ['thrust', 0.34], ['thrust', 0.46], ['idle', 1]];
const LOOK = {
  karambit: [['idle', 0], ['spin', 0.12], ['spin', 0.4], ['show', 0.52], ['show', 0.64], ['turned', 0.76], ['turned', 0.88], ['idle', 1]],
  flip: [['idle', 0], ['show', 0.12], ['show', 0.34], ['spin', 0.46], ['turned', 0.62], ['turned', 0.86], ['idle', 1]],
  bayonet: [['idle', 0], ['show', 0.14], ['show', 0.26], ['spin', 0.36], ['spin', 0.62], ['turned', 0.72], ['turned', 0.88], ['idle', 1]],
  butterfly: [['idle', 0], ['spin', 0.1], ['spin', 0.56], ['show', 0.66], ['show', 0.76], ['turned', 0.84], ['turned', 0.91], ['idle', 1]],
};

const out = { hand: new THREE.Matrix4(), tool: new THREE.Matrix4(), blade: 0, wing: 0, body: 0, open: false };

export function moveKnife(kind, { swing = 0, stab = false, side = 1, look = 0, drawn = 9 }, pivot) {
  const poses = kind === 'karambit' ? { ...POSES, ...CLAW } : POSES;
  const list = swing > 0 ? (stab ? STAB : CUTS[side > 0 ? 0 : 1]) : look > 0 ? LOOK[kind] : [['idle', 0], ['idle', 1]];
  const [a, b, k] = pathOf(list, swing > 0 ? swing : look);
  handAt(poses[a], q1, p1);
  handAt(poses[b], q2, p2);
  out.hand.compose(p1.lerp(p2, k), q1.slerp(q2, k), one);
  const early = clamp(drawn / 0.95, 0, 1);
  let turn = 0;
  let lift = 0;
  let slip = 0;
  out.blade = 0;
  out.wing = 0;
  out.body = 0;
  out.open = false;
  if (kind === 'karambit') {
    turn = -TAU * (1 - ease(0.2, 0.95, early)) - (look > 0 ? TAU * (2 * ease(0.1, 0.42, look) + ease(0.64, 0.77, look)) : 0);
    out.open = (early > 0.15 && early < 0.95) || (look > 0.1 && look < 0.42) || (look > 0.64 && look < 0.77);
  } else if (kind === 'flip') {
    const shut = look > 0 ? ease(0.13, 0.21, look) - ease(0.27, 0.33, look) + ease(0.4, 0.47, look) - ease(0.53, 0.59, look) : 0;
    out.blade = PI * Math.max(1 - ease(0.42, 0.78, early), shut);
    turn = look > 0 ? TAU * ease(0.44, 0.6, look) : 0;
    slip = Math.sin(clamp((look - 0.44) / 0.16, 0, 1) * PI) * 0.05;
    out.open = look > 0.42 && look < 0.62;
  } else if (kind === 'bayonet') {
    const air = clamp((look - 0.37) / 0.24, 0, 1);
    turn = look > 0 ? -TAU * 2 * air : TAU * (1 - ease(0.1, 0.8, early));
    lift = Math.sin(air * PI) * 0.17;
    out.open = (air > 0.02 && air < 0.97) || (early > 0.12 && early < 0.78);
  } else {
    const beat = look > 0 && look < 0.6 ? clamp((look - 0.08) / 0.48, 0, 1) * 3 : 0;
    const start = (1 - ease(0.2, 0.9, early)) * 2;
    const go = beat > 0 ? beat : start;
    const swingOf = (x) => (1 - Math.cos((x % 1) * TAU)) / 2;
    if (go > 0 && go < 3) {
      out.blade = PI * swingOf(go);
      out.wing = TAU * (go % 1) * (beat > 0 ? 1 : -1);
      out.body = Math.sin(go * PI) * 0.35;
    }
    turn = beat > 0 ? Math.sin((beat / 3) * TAU) * 0.6 + TAU * ease(1, 2, beat) : 0;
    out.open = go > 0.04 && go < 2.96;
  }
  out.tool.multiplyMatrices(out.hand, HOLD);
  if (turn || lift || slip) {
    m1.makeTranslation(-pivot.x, -pivot.y, -pivot.z);
    m2.makeRotationX(turn).multiply(m1);
    m1.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(m2);
    out.tool.multiply(m1);
    if (lift || slip) out.tool.premultiply(m2.makeTranslation(slip * -0.4, lift + slip, 0));
  }
  return out;
}

export function lookAtGun(pose, t) {
  const up = ease(0, 0.16, t) * (1 - ease(0.86, 1, t));
  const over = ease(0.4, 0.56, t);
  pose[0] += (-0.03 + 0.05 * over) * up;
  pose[1] += 0.055 * up;
  pose[2] += 0.03 * up;
  pose[3] += (0.22 - 0.1 * over) * up;
  pose[4] += (0.55 - 1.25 * over) * up;
  pose[5] += (-0.75 + 1.35 * over) * up;
}
