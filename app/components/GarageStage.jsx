'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import Afterburner from './Afterburner.jsx';
import { classFor } from './classes.js';
import EngineGlow from './EngineGlow.jsx';
import { look, watchJet } from './garageLook.js';
import { TRAIL_COLORS } from './LightTrail.jsx';
import { menuPanel } from './MenuParts.jsx';
import { QUALITY } from './settings.js';
import { setEngineIntensity } from './shipModel.js';
import { useProfile } from './useProfile.js';
import { useSetting } from './useSetting.js';
import { usePlayerShip, useShipScene } from './useShip.js';

const AIR = '#33424f';
const TOP = '#141d27';
const SPIN = 0.22;
const RESUME = 2.2;
const FILL = 1.1;
const TRAIL = 46;
const bounds = new THREE.Box3();
const motion = { time: 0, dt: 0, throttle: 0.4, boost: 0, bank: 0, pitch: 0 };
const shape = { reach: 0, floor: -3 };

const trailVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const trailFragment = `
uniform vec3 color;
varying vec2 vUv;
void main() {
  float edge = abs(vUv.x * 2.0 - 1.0);
  float px = max(fwidth(edge), 1e-4);
  float rim = smoothstep(1.0 - max(0.03, px * 1.6), 1.0 - px * 0.3, edge);
  float fade = pow(1.0 - vUv.y, 1.35) * smoothstep(0.0, 0.05, vUv.y);
  float sheet = 0.03 + 0.22 * pow(edge, 7.0);
  gl_FragColor = vec4(color * (rim * 2.6 + sheet) * fade, 1.0);
}`;

function softbox(scene, x, y, z, w, h, power, tint = '#ffffff') {
  const color = new THREE.Color(tint).multiplyScalar(power);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  mesh.position.set(x, y, z);
  mesh.lookAt(0, 0, 0);
  scene.add(mesh);
}

function Studio() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#3a4c60').multiplyScalar(0.55);
    softbox(room, 0, 9, 0, 12, 5, 7);
    softbox(room, -10, 3, 5, 4, 9, 5, '#cfe2ff');
    softbox(room, 10, 2, -6, 4, 9, 4, '#ffc3a8');
    softbox(room, 0, 2, -12, 14, 1.6, 4);
    softbox(room, 0, -8, 0, 20, 20, 0.12);
    const pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(room, 0.03);
    scene.environment = target.texture;
    scene.environmentIntensity = 1.05;
    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
      room.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    };
  }, [gl, scene]);
  return null;
}

function Backdrop() {
  const kit = useMemo(() => {
    const geometry = new THREE.SphereGeometry(300, 32, 24);
    const { position } = geometry.attributes;
    const colors = new Float32Array(position.count * 3);
    const low = new THREE.Color(AIR);
    const high = new THREE.Color(TOP);
    const mixed = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      mixed.lerpColors(low, high, THREE.MathUtils.smoothstep(position.getY(i) / 300, 0.02, 0.75)).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { geometry, material: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }) };
  }, []);
  useEffect(
    () => () => {
      kit.geometry.dispose();
      kit.material.dispose();
    },
    [kit],
  );
  return <mesh geometry={kit.geometry} material={kit.material} renderOrder={-1} />;
}

function Finish() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const composer = useRef(null);
  useEffect(() => {
    const c = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType });
    c.addPass(new RenderPass(scene, camera));
    c.addPass(
      new EffectPass(
        camera,
        new BloomEffect({ mipmapBlur: true, intensity: 0.4, luminanceThreshold: 1.6, luminanceSmoothing: 0.3 }),
        new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
        new VignetteEffect({ offset: 0.3, darkness: 0.45 }),
      ),
    );
    c.addPass(new EffectPass(camera, new SMAAEffect()));
    composer.current = c;
    return () => {
      composer.current = null;
      c.dispose();
    };
  }, [gl, scene, camera]);
  useEffect(() => {
    composer.current?.setSize(size.width, size.height);
  }, [size, dpr, gl, scene, camera]);
  useFrame((_, delta) => composer.current?.render(delta), 1);
  return null;
}

function Trail({ wingtips, trail }) {
  const on = !!trail && trail.id !== 'off' && wingtips?.length > 0;
  const color = on ? TRAIL_COLORS[trail.id] || trail.color : '#000000';
  const kit = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const material = new THREE.ShaderMaterial({
      vertexShader: trailVertex,
      fragmentShader: trailFragment,
      uniforms: { color: { value: new THREE.Color() } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    return { geometry, material };
  }, []);
  useEffect(
    () => () => {
      kit.geometry.dispose();
      kit.material.dispose();
    },
    [kit],
  );
  useLayoutEffect(() => {
    kit.material.uniforms.color.value.set(color);
    if (!on) return;
    const a = wingtips[0];
    const b = wingtips[1] || a;
    kit.geometry.attributes.position.array.set([a.x, a.y, a.z, b.x, b.y, b.z, a.x, a.y, a.z - TRAIL, b.x, b.y, b.z - TRAIL]);
    kit.geometry.attributes.position.needsUpdate = true;
  }, [kit, color, on, wingtips]);
  return <mesh geometry={kit.geometry} material={kit.material} visible={on} frustumCulled={false} />;
}

function Jet({ classId }) {
  const model = useShipScene(classId);
  const cls = classFor(model.id);
  const jet = useProfile().jets[cls.id];
  const first = useRef(jet.paint);
  first.current = jet.paint;
  const ship = usePlayerShip(cls.id, model.scene, first);
  const stage = ship.stages.engine;

  useEffect(() => {
    ship.setPaint?.(jet.paint);
  }, [ship, jet.paint]);

  useLayoutEffect(() => {
    bounds.setFromObject(ship.root);
    shape.reach = Math.max(cls.hitRadius, ship.spec.hit.radius * 1.22);
    shape.floor = bounds.min.y - shape.reach * 0.12;
  }, [ship, cls]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    motion.time += dt;
    motion.dt = dt;
    ship.animate?.(motion);
    setEngineIntensity('player', 0.5);
  });

  return (
    <>
      <primitive object={ship.root} />
      {ship.spec.engines.map((o, i) => (
        <EngineGlow key={`${cls.id}-${stage}-${i}`} stage={stage} classId={cls.id} color="#7fd4ff" intensity={0.8} size={1.6} offset={o} boost />
      ))}
      {ship.spec.engines.length > 0 && <Afterburner key={`burner-${cls.id}-${stage}`} stage={stage} engines={ship.spec.engines} classId={cls.id} boost={0} light />}
      <Trail wingtips={ship.spec.wingtips} trail={jet.trail} />
    </>
  );
}

function Rig() {
  const floor = useRef(null);
  const lamp = useRef(null);
  const still = useRef(false);
  const turn = useRef({ yaw: 0.75, rate: SPIN, tilt: 0, zoom: 1, reach: 0, floor: 0 });

  useEffect(() => {
    still.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return watchJet();
  }, []);

  useFrame(({ camera, size }, delta) => {
    if (!shape.reach) return;
    const { damp, clamp, degToRad } = THREE.MathUtils;
    const dt = Math.min(delta, 0.05);
    const s = turn.current;
    look.idle += dt;
    if (!look.held) {
      look.yaw += look.spin * dt;
      look.spin *= Math.exp(-dt * 3.2);
      if (look.idle > 9) look.tilt = damp(look.tilt, 0, 0.8, dt);
    }
    s.rate = look.held ? 0 : damp(s.rate, still.current || look.idle < RESUME ? 0 : SPIN, 1.6, dt);
    s.yaw += s.rate * dt;
    s.tilt = damp(s.tilt, look.tilt, 16, dt);
    s.zoom = damp(s.zoom, look.zoom, 9, dt);
    const jump = still.current || !s.reach;
    s.reach = jump ? shape.reach : damp(s.reach, shape.reach, 4, dt);
    s.floor = jump ? shape.floor : damp(s.floor, shape.floor, 6, dt);

    const aspect = size.width / size.height;
    const tan = Math.tan(degToRad(camera.fov / 2));
    const panel = size.width > 640 ? Math.min(menuPanel.width, size.width * 0.66) / size.width : 0;
    const distance = ((s.reach * FILL) / (tan * Math.min((1 - panel) * aspect, 0.95))) * s.zoom;
    const angle = s.yaw + look.yaw;
    const lift = clamp(0.3 + s.tilt, -0.75, 1.35);
    camera.position.set(Math.sin(angle) * Math.cos(lift), Math.sin(lift), Math.cos(angle) * Math.cos(lift)).multiplyScalar(distance);
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(size.width, size.height, (-panel / 2) * size.width, 0, size.width, size.height);
    camera.updateMatrixWorld();

    floor.current.position.y = s.floor;
    const key = lamp.current;
    const r = s.reach;
    key.position.set(r * 0.9, r * 2.6, r * 0.7);
    const eye = key.shadow.camera;
    if (Math.abs(eye.right - r * 1.7) > 0.01) {
      eye.left = -r * 1.7;
      eye.right = r * 1.7;
      eye.top = r * 1.7;
      eye.bottom = -r * 1.7;
      eye.near = 0.1;
      eye.far = r * 6;
      eye.updateProjectionMatrix();
    }
  }, 0.5);

  return (
    <>
      <directionalLight ref={lamp} castShadow intensity={3.1} color="#fff1e6" shadow-mapSize={[1024, 1024]} shadow-bias={-0.0006} shadow-normalBias={0.04} shadow-radius={5} />
      <hemisphereLight args={['#bcd2ea', '#4a4d58', 0.9]} />
      <mesh ref={floor} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[400, 64]} />
        <meshStandardMaterial color="#1c2937" roughness={0.6} metalness={0.1} envMapIntensity={0.45} />
      </mesh>
    </>
  );
}

export default function GarageStage({ shipClass }) {
  const quality = useSetting('quality');
  const maxDpr = QUALITY[quality].dpr;
  return (
    <div className="absolute inset-0 bg-[#1a2837]">
      <Canvas flat shadows="percentage" dpr={[Math.min(1, maxDpr), maxDpr]} gl={{ antialias: false, stencil: false, powerPreference: 'high-performance' }} camera={{ fov: 42, near: 0.3, far: 700 }}>
        <fog attach="fog" args={[AIR, 16, 80]} />
        <Backdrop />
        <Studio />
        <Rig />
        <Suspense fallback={null}>
          <Jet classId={shipClass} />
        </Suspense>
        <Finish />
      </Canvas>
    </div>
  );
}
