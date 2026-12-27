'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { base, clearBase, prepareBase, startAssault, updateBase } from './base.js';
import BaseFire from './BaseFire.jsx';
import { PARKED } from './baseLayout.js';
import { baseUniforms, CLOUD_CELL_COUNT, cloudShadeTexture, createGroundMaterial, createLampMaterial, createShadowMaterial, createStructureMaterial, createVeilMaterial, shadeClouds, SHADOW_HALF } from './baseMaterial.js';
import { assembleBase, BASE_MODEL_URLS, buildGround, buildLamps, buildSiteMap, buildVeil, partGeometry, readJet, readPrototypes } from './baseModel.js';
import { cloudDensity } from './cloudField.js';
import { CLOUD, cloudState } from './cloudParams.js';
import { env } from './environment.js';
import { game } from './game.js';
import { onSettings, settings } from './settings.js';
import { SHIP_LOD_URLS } from './shipLod.js';
import { setupTactics } from './tactics.js';
import { BASE_SITE, loadTerrain, segmentBlockedByTerrain, TERRAIN, terrainState } from './terrain.js';

const LOD_NEAR = 2600;
const FAR_LIMIT = 26000;
const JET_IDS = [...new Set(PARKED.map((p) => p.jet))].filter((id) => SHIP_LOD_URLS[id]);
const URLS = [...BASE_MODEL_URLS, ...JET_IDS.map((id) => SHIP_LOD_URLS[id])];
const SHADOW_SIZE = { low: 1024, medium: 2048, high: 3072 };
const DOOR_TRAVEL = 11.6;

const matrix = new THREE.Matrix4();
const tilt = new THREE.Quaternion();
const spin = new THREE.Quaternion();
const spot = new THREE.Vector3();
const size = new THREE.Vector3(1, 1, 1);
const none = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);

class HeightLoader extends THREE.Loader {
  load(url, onLoad, onProgress, onError) {
    loadTerrain(url).then(onLoad, onError);
  }
}

function withTerrain(fn) {
  const before = terrainState.active;
  terrainState.active = true;
  const out = fn();
  terrainState.active = before;
  return out;
}

function createWorld(gltfs) {
  const protos = readPrototypes(gltfs[0].scene);
  const simple = readPrototypes(gltfs[1].scene);
  const jets = new Map(JET_IDS.map((id, i) => [id, readJet(gltfs[2 + i].scene)]));
  const origin = new THREE.Vector3(BASE_SITE.x, base.home.y, BASE_SITE.z);
  const list = base.structures;
  cloudShadeTexture();
  const structure = createStructureMaterial({ center: BASE_SITE });
  const wreck = createStructureMaterial({ center: BASE_SITE, wreck: true });
  const instanced = createStructureMaterial({ center: BASE_SITE, instanced: true });
  const make = (geometry, material, order = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(origin);
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  };
  const near = make(assembleBase(list, protos, jets, origin), structure);
  const far = make(assembleBase(list, simple, jets, origin, { detail: false }), structure);
  const ruins = make(assembleBase(list, protos, jets, origin, { wrecks: true }), wreck);
  const ground = make(buildGround(origin), createGroundMaterial(BASE_SITE), 9);
  const veil = make(buildVeil(origin), createVeilMaterial(BASE_SITE), 10);
  const lampMaterial = createLampMaterial();
  const lamps = new THREE.Points(buildLamps(list, origin), lampMaterial);
  lamps.position.copy(origin);
  const guns = list.filter((s) => s.kind === 'gun').length;
  const sams = list.filter((s) => s.kind === 'sam').length;
  const part = (name, count) => {
    const mesh = new THREE.InstancedMesh(partGeometry(protos, name), instanced, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    return mesh;
  };
  const heads = { gunYaw: part('gunYaw', guns), gunPitch: part('gunPitch', guns), samYaw: part('samYaw', sams), samPitch: part('samPitch', sams) };
  const bunkerIndex = list.findIndex((s) => s.kind === 'bunker');
  const dishes = list.flatMap((s, i) => {
    if (s.kind !== 'radar') return [];
    const mesh = new THREE.Mesh(partGeometry(protos, 'radarHead', i), structure);
    mesh.position.set(s.x, s.y + 17.1, s.z);
    return [mesh];
  });
  const doorGeometry = partGeometry(protos, 'bunkerDoor', bunkerIndex);
  const b = list[bunkerIndex];
  const doors = [0, Math.PI].map((turn) => {
    const mesh = new THREE.Mesh(doorGeometry, structure);
    mesh.position.set(b.x, b.y + 13.5, b.z);
    mesh.rotation.y = b.heading + turn;
    return mesh;
  });
  const caster = new THREE.Scene();
  caster.matrixAutoUpdate = false;
  caster.add(make(near.geometry, createShadowMaterial()), make(ruins.geometry, createShadowMaterial(true)));
  baseUniforms.baseSite.value = buildSiteMap(list);
  const root = new THREE.Group();
  root.add(ground, near, far, ruins, veil, lamps, ...Object.values(heads), ...dishes, ...doors);
  far.visible = false;
  return { root, near, far, ruins, ground, veil, lamps, lampMaterial, heads, dishes, doors, caster, structure, wreck, instanced, origin };
}

const sunFrom = new THREE.Vector3();
const sunTo = new THREE.Vector3();

function sunAt(dx, dz) {
  const dir = env.lightDir;
  sunFrom.set(BASE_SITE.x + dx, base.home.y + 14, BASE_SITE.z + dz);
  if (segmentBlockedByTerrain(sunFrom, sunTo.copy(sunFrom).addScaledVector(dir, 5200))) return 0;
  if (!cloudState.data) return 1;
  let depth = 0;
  const lift = Math.max(dir.y, 0.16);
  for (let i = 0; i < 3; i++) {
    const y = CLOUD.bottom + 250 + (CLOUD.top - CLOUD.bottom - 1150) * ((i + 0.5) / 3);
    const k = (y - sunFrom.y) / lift;
    depth += cloudDensity(sunFrom.x + dir.x * k, y, sunFrom.z + dir.z * k);
  }
  return 0.15 + 0.85 * Math.exp(-depth * 1.7);
}

function createShadow() {
  const camera = new THREE.OrthographicCamera(-SHADOW_HALF, SHADOW_HALF, SHADOW_HALF, -SHADOW_HALF, 10, 3200);
  return { camera, target: null, size: 0, dir: new THREE.Vector3(), serial: -1 };
}

function renderShadow(gl, world, shadow, serial) {
  const wanted = SHADOW_SIZE[settings.quality] || 2048;
  if (!shadow.target || shadow.size !== wanted) {
    shadow.target?.dispose();
    const depth = new THREE.DepthTexture(wanted, wanted, THREE.UnsignedIntType);
    shadow.target = new THREE.WebGLRenderTarget(wanted, wanted, { depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    shadow.size = wanted;
    shadow.serial = -1;
  }
  if (serial === shadow.serial && env.lightDir.dot(shadow.dir) > 0.99997) return;
  shadow.serial = serial;
  shadow.dir.copy(env.lightDir);
  const { camera } = shadow;
  spot.copy(env.lightDir);
  spot.y = Math.max(spot.y, 0.08);
  spot.normalize();
  camera.position.copy(world.origin).addScaledVector(spot, 1600);
  camera.up.set(Math.abs(spot.y) > 0.98 ? 1 : 0, Math.abs(spot.y) > 0.98 ? 0 : 1, 0);
  camera.lookAt(world.origin);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  baseUniforms.baseShadowMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  baseUniforms.baseShadow.value = shadow.target.depthTexture;
  baseUniforms.baseShadowSize.value = wanted;
  const before = gl.getRenderTarget();
  const auto = gl.shadowMap.autoUpdate;
  gl.shadowMap.autoUpdate = false;
  gl.setRenderTarget(shadow.target);
  gl.clear(true, true, false);
  gl.render(world.caster, camera);
  gl.setRenderTarget(before);
  gl.shadowMap.autoUpdate = auto;
}

function poseHeads(world) {
  const { gunYaw, gunPitch, samYaw, samPitch } = world.heads;
  let g = 0;
  let s = 0;
  for (const def of base.targets) {
    if (def.kind !== 'gun' && def.kind !== 'sam') continue;
    const tu = game.turrets.length ? game.turrets.find((x) => x.index === def.index) : null;
    const shown = !def.wreck;
    const gun = def.kind === 'gun';
    const yaw = tu ? tu.yaw : def.heading;
    const pitch = tu ? tu.pitch : 0.35;
    spin.setFromAxisAngle(UP, yaw);
    spot.set(def.x, def.y + (gun ? 0.6 : 0.5), def.z);
    matrix.compose(spot, spin, shown ? size : none);
    const turn = gun ? gunYaw : samYaw;
    const lift = gun ? gunPitch : samPitch;
    const k = gun ? g++ : s++;
    turn.setMatrixAt(k, matrix);
    spot.y += gun ? 2.35 : 2.7;
    tilt.setFromAxisAngle(RIGHT, -pitch);
    spin.multiply(tilt);
    const kick = tu ? tu.recoil * (gun ? 0.35 : 0) : 0;
    if (kick && tu) spot.addScaledVector(tu.aim, -kick);
    matrix.compose(spot, spin, shown ? size : none);
    lift.setMatrixAt(k, matrix);
  }
  for (const m of [gunYaw, gunPitch, samYaw, samPitch]) m.instanceMatrix.needsUpdate = true;
}

export default function Base({ mode = 'ffa' }) {
  const active = mode === 'assault';
  const onFoot = mode === 'ground';
  useLoader(HeightLoader, TERRAIN.heightUrl);
  const gltfs = useGLTF(URLS, false, true);
  const gl = useThree((s) => s.gl);
  const world = useMemo(
    () =>
      withTerrain(() => {
        prepareBase();
        return createWorld(gltfs);
      }),
    [gltfs],
  );
  const shadow = useMemo(createShadow, []);
  const started = useRef(false);
  const serial = useRef({ wrecks: 0, value: 0, shaded: false });

  useEffect(() => {
    started.current = false;
    baseUniforms.baseState.value.fill(0);
    cloudShadeTexture();
    serial.current.shaded = false;
    if (!base.ready) withTerrain(prepareBase);
    const off = onSettings(() => {
      serial.current.value += 1;
    });
    return () => {
      off();
      clearBase();
      for (const m of world.root.children) {
        m.geometry?.dispose();
        if (m.isInstancedMesh) m.dispose();
      }
      for (const m of [world.structure, world.wreck, world.instanced, world.ground.material, world.veil.material, world.lampMaterial]) m.dispose();
      baseUniforms.baseSite.value?.dispose();
      shadow.target?.dispose();
      shadow.target = null;
      baseUniforms.baseShadow.value = null;
    };
  }, [world, shadow]);

  useEffect(() => {
    if (!onFoot) return;
    world.root.traverse((m) => {
      if (m.isMesh && (m === world.near || m.material === world.ground.material || m.material === world.instanced)) m.receiveShadow = true;
    });
    world.near.castShadow = true;
  }, [world, onFoot]);

  useFrame(({ camera, size: view }, delta) => {
    if (!base.ready || !terrainState.active) return;
    if (active && !started.current && game.enemies.length && game.ready) {
      if (startAssault()) {
        setupTactics();
        started.current = true;
      }
    }
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    if (active) updateBase(dt);
    const u = baseUniforms;
    const distance = camera.position.distanceTo(world.origin);
    world.root.visible = distance < FAR_LIMIT;
    if (!world.root.visible) return;
    const t = game.time;
    u.baseTime.value = t;
    u.baseNight.value = env.night;
    u.baseWet.value = env.wet;
    u.baseCore.value = base.doors;
    u.baseSun.value.copy(env.lightColor).multiplyScalar(env.lightIntensity);
    if (!serial.current.shaded && cloudState.data) {
      serial.current.shaded = true;
      shadeClouds(CLOUD_CELL_COUNT, sunAt);
    } else if (distance < 12000) shadeClouds(6, sunAt);
    let wrecks = 0;
    const list = base.structures;
    let bunkerGone = 0;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.wreck) wrecks += 1;
      u.baseState.value[i] = s.wreck ? 1 + Math.max(0, 1 - (t - s.wreckAt) / 90) : 0;
      if (s.kind === 'bunker') bunkerGone = u.baseState.value[i];
    }
    if (base.finaleAt) {
      for (let i = 0; i < PARKED.length; i++) u.baseState.value[list.length + i] = t > base.finaleAt + 0.9 + i * 0.13 ? bunkerGone : 0;
    }
    if (wrecks !== serial.current.wrecks) {
      serial.current.wrecks = wrecks;
      serial.current.value += 1;
    }
    const close = distance < LOD_NEAR * (world.near.visible ? 1.08 : 0.92);
    world.near.visible = close;
    world.far.visible = !close;
    world.ruins.visible = wrecks > 0;
    world.veil.visible = distance < 9000;
    renderShadow(gl, world, shadow, serial.current.value);
    world.dishes.forEach((mesh, i) => {
      mesh.rotation.y = t * 0.75 + i * 1.9;
    });
    const travel = base.doors * base.doors * (3 - 2 * base.doors) * DOOR_TRAVEL;
    world.doors.forEach((mesh) => {
      const a = mesh.rotation.y;
      const b = list.find((s) => s.kind === 'bunker');
      mesh.position.set(b.x + Math.cos(a) * travel, b.y + 13.5, b.z - Math.sin(a) * travel);
      mesh.visible = !b.wreck;
    });
    poseHeads(world);
    world.lampMaterial.uniforms.lampScale.value = (view.height * gl.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  });

  return (
    <>
      <primitive object={world.root} />
      <BaseFire />
    </>
  );
}
