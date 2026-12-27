'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BASE_MODEL_URLS } from './baseModel.js';
import { env } from './environment.js';
import { game } from './game.js';
import { eyeOf, field, MAX_SOLDIERS, place, startField, stopField, updateSector, worldYaw } from './infantry.js';
import { muzzleOf, updateBots } from './infantryAi.js';
import { updateRockets, updateShells, updateStrike } from './infantryFight.js';
import { Grass } from './infantryGrass.js';
import { GUNS, STRIKE_COOLDOWN } from './infantryGuns.js';
import { syncInfantryHud } from './infantryHudSync.js';
import { buildNav, nav } from './infantryNav.js';
import { clearPress, deathView, kit, press, resetKit, shareWithGame, stepPlayer } from './infantryPlayer.js';
import { createPropMaterial, createProps, pouchGeometry } from './infantryProps.js';
import { Tracers } from './infantryTracers.js';
import { FLASH, ParticlePool, particleScene, PUFF, SPARK } from './particles.js';
import { settings, updateSettings } from './settings.js';
import { initAudio, senseTerrain, updateAmbience, updateListener } from './sfx.js';
import { createCrowd } from './soldierModel.js';
import StrikeJet from './StrikeJet.jsx';
import { BASE_SITE, loadTerrain, TERRAIN, terrainHeight, terrainState } from './terrain.js';
import { createGrenadeGeometry, createRocketGeometry, createViewModel } from './weaponModel.js';

const FOV = 72;
const PUFFS = 900;
const SHELLS = 16;
const DROPS = 24;
const SINK_AT = 3;
const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const eye = new THREE.Vector3();
const spot = new THREE.Vector3();
const way = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const lookAt = new THREE.Vector3();
const particle = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), drag: 2, gravity: 0, life: 1, size: 0.1, grow: 0.5, kind: PUFF, heat: 0, cool: 1, shade: 0.4, opacity: 0.6, delay: 0, near: 0.6 };
const rand = (a, b) => a + Math.random() * (b - a);
let lastMusic = 0.5;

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

function put(pool, values) {
  particle.heat = 0;
  particle.cool = 1;
  particle.delay = 0;
  particle.near = 0.6;
  pool.emit(Object.assign(particle, values));
}

function sparks(pool, count, speed, size) {
  for (let i = 0; i < count; i++) {
    particle.velocity.randomDirection().multiplyScalar(speed * rand(0.3, 1)).addScaledVector(way, speed * 0.6);
    put(pool, { kind: SPARK, drag: 2.4, gravity: -11, life: rand(0.12, 0.34), size: size * rand(0.6, 1.2), grow: size, heat: 1.35, cool: 4 });
  }
}

const SHADES = { dirt: 0.2, stone: 0.52, metal: 0.4, cloth: 0.36, trail: 0.6 };

function emitPuff(pool, p) {
  place(p.u, p.y, p.v, particle.position);
  place(p.u + p.nu, p.y + p.ny, p.v + p.nv, way).sub(particle.position).normalize();
  if (p.kind === 'trail') {
    const n = Math.max(1, Math.min(6, Math.round(p.run / 0.7)));
    const x = particle.position.x;
    const y = particle.position.y;
    const z = particle.position.z;
    for (let i = 0; i < n; i++) {
      const k = (i / n) * p.run;
      particle.position.set(x + way.x * k, y + way.y * k, z + way.z * k);
      particle.velocity.randomDirection().multiplyScalar(0.5).addScaledVector(way, 2);
      put(pool, { kind: PUFF, drag: 2, gravity: 0.3, life: rand(0.7, 1.5), size: 0.12, grow: rand(0.5, 0.9), heat: 0.7, cool: 9, shade: SHADES.trail, opacity: 0.42 });
    }
    return;
  }
  const big = p.size > 1 ? 1.7 : 1;
  if (p.kind === 'metal' || (p.kind === 'stone' && Math.random() < 0.5)) sparks(pool, p.kind === 'metal' ? 6 : 3, 9, 0.012);
  const n = p.kind === 'cloth' ? 2 : 4;
  for (let i = 0; i < n; i++) {
    particle.velocity.randomDirection().multiplyScalar(0.7).addScaledVector(way, rand(0.6, p.kind === 'dirt' ? 3.6 : 2.4) * big);
    if (p.kind === 'dirt') particle.velocity.y += rand(0.6, 2);
    put(pool, { kind: PUFF, drag: 3.4, gravity: p.kind === 'dirt' ? -1.4 : -0.3, life: rand(0.45, 1.1), size: 0.05 * big, grow: rand(0.24, 0.55) * big, shade: SHADES[p.kind] * rand(0.8, 1.15), opacity: p.kind === 'cloth' ? 0.4 : 0.66 });
  }
}

function emitFlash(pool, f) {
  particle.position.set(f.x, f.y, f.z);
  particle.velocity.set(0, 0, 0);
  const s = f.size || 1;
  put(pool, { kind: FLASH, drag: 0, life: 0.055, size: (f.own ? 0.75 : 0.5) * s, grow: (f.own ? 1.1 : 0.7) * s, heat: f.own ? 5 : 9, cool: 12, near: 0.2 });
}

function toggleMusic() {
  if (settings.music > 0) lastMusic = settings.music;
  updateSettings({ music: settings.music > 0 ? 0 : lastMusic });
}

function useSoldierInput(live, keys) {
  useEffect(() => {
    if (!live) return;
    const input = game.input;
    const down = (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && !game.paused) e.preventDefault();
      if (!e.repeat && !game.paused) {
        if (e.code === 'KeyR') press.reload = true;
        if (e.code === 'KeyG') press.grenade = true;
        if (e.code === 'KeyE') press.strike = true;
        if (e.code === 'KeyQ') press.rocket = true;
        if (e.code === 'Space') press.jump = true;
        if (e.code === 'KeyC') press.crouch = true;
        if (e.code === 'KeyN') toggleMusic();
        if (/^Digit[1-4]$/.test(e.code)) press.slot = Number(e.code[5]) - 1;
      }
      keys.current[e.code] = true;
    };
    const up = (e) => {
      keys.current[e.code] = false;
    };
    const pressed = (e) => {
      if (game.paused) return;
      initAudio();
      if (e.button === 0) {
        input.firing = true;
        press.fire = true;
      }
      if (e.button === 2) input.zoom = true;
    };
    const release = (e) => {
      if (e.button === 0) input.firing = false;
      if (e.button === 2) input.zoom = false;
    };
    const wheel = (e) => {
      if (!game.paused && Math.abs(e.deltaY) > 4) press.wheel = e.deltaY > 0 ? 1 : -1;
    };
    const move = (e) => {
      if (!document.pointerLockElement || game.paused) return;
      input.look.dx += e.movementX;
      input.look.dy += e.movementY;
    };
    const blur = () => {
      input.firing = false;
      input.zoom = false;
      keys.current = {};
      clearPress();
    };
    const menu = (e) => e.preventDefault();
    const list = [['keydown', down], ['keyup', up], ['mousedown', pressed], ['mouseup', release], ['wheel', wheel], ['mousemove', move], ['blur', blur], ['contextmenu', menu]];
    for (const [name, fn] of list) window.addEventListener(name, fn, { passive: name === 'wheel' });
    return () => {
      for (const [name, fn] of list) window.removeEventListener(name, fn);
    };
  }, [live, keys]);
}

function buildWorld(scene) {
  if (!nav.ready) withTerrain(buildNav);
  const origin = new THREE.Vector3(BASE_SITE.x, 0, BASE_SITE.z);
  const props = withTerrain(() => createProps(scene, origin));
  const crowd = createCrowd(MAX_SOLDIERS);
  const view = createViewModel();
  const tracers = new Tracers();
  const pool = new ParticlePool(PUFFS, 2);
  const material = createPropMaterial();
  const many = (geometry, count, use = material) => {
    const mesh = new THREE.InstancedMesh(geometry, use, count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    return mesh;
  };
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
  const shells = many(createGrenadeGeometry(), SHELLS, plain);
  const rockets = many(createRocketGeometry(), 8, plain);
  const drops = many(pouchGeometry(), DROPS);
  const flash = new THREE.PointLight('#ffb765', 0, 14, 1.6);
  const root = new THREE.Group();
  root.add(crowd.mesh, view.root, tracers.mesh, shells, rockets, drops, props.group);
  const poses = Array.from({ length: MAX_SOLDIERS }, () => ({ position: new THREE.Vector3(), yaw: 0, pitch: 0, moveX: 0, moveZ: 0, stride: 0, crouch: 0, aim: 0, recoil: 0, reload: 0, throwing: 0, hurt: 0, fall: 0, fallSide: 1, team: 0, seed: 0, time: 0 }));
  return {
    root, props, crowd, view, tracers, pool, shells, rockets, drops, flash, poses,
    dispose() {
      props.dispose();
      crowd.dispose();
      view.dispose();
      tracers.dispose();
      pool.dispose();
      for (const m of [shells, rockets, drops]) {
        m.geometry.dispose();
        m.dispose();
      }
      material.dispose();
      plain.dispose();
    },
  };
}

function poseCrowd(world) {
  const { crowd, poses } = world;
  const t = field.time;
  for (const s of field.soldiers) {
    const since = t - s.diedAt;
    const sink = s.alive ? 0 : Math.max(0, since - SINK_AT) * 0.55;
    if ((s.player && s.alive) || (!s.alive && (since > SINK_AT + 1.4 || s.diedAt < 0))) {
      crowd.hide(s.id);
      continue;
    }
    const p = poses[s.id];
    place(s.u, s.y - sink, s.v, p.position);
    p.yaw = worldYaw(s.yaw);
    p.pitch = s.pitch;
    const sin = Math.sin(s.yaw);
    const cos = Math.cos(s.yaw);
    p.moveX = s.alive ? s.vu * cos - s.vv * sin : 0;
    p.moveZ = s.alive ? s.vu * sin + s.vv * cos : 0;
    p.stride = s.stride;
    p.crouch = s.crouch;
    p.aim = s.aim;
    p.recoil = s.recoil;
    p.reload = s.player ? kit.reload : s.reload;
    p.throwing = s.throwing;
    p.hurt = s.hurt;
    p.fall = s.alive ? 0 : s.fall;
    p.fallSide = s.fallSide;
    p.team = s.team;
    p.seed = s.seed;
    p.time = t;
    crowd.set(s.id, p);
  }
  crowd.commit();
}

function poseThings(world) {
  const { shells, rockets, drops } = world;
  const t = field.time;
  let n = 0;
  for (const g of field.shells) {
    if (n >= SHELLS) break;
    place(g.u, g.y, g.v, spot);
    euler.set(g.spin * 2.3, g.spin, 0);
    shells.setMatrixAt(n++, matrix.compose(spot, turn.setFromEuler(euler), one));
  }
  shells.count = n;
  shells.instanceMatrix.needsUpdate = true;
  n = 0;
  for (const r of field.rockets) {
    if (n >= 8) break;
    place(r.u, r.y, r.v, spot);
    place(r.u + r.du, r.y + r.dy, r.v + r.dv, way).sub(spot).normalize();
    rockets.setMatrixAt(n++, matrix.compose(spot, turn.setFromUnitVectors(Z, way), one));
  }
  rockets.count = n;
  rockets.instanceMatrix.needsUpdate = true;
  n = 0;
  for (const d of field.drops) {
    if (n >= DROPS) break;
    place(d.u, d.y + 0.16 + Math.sin(t * 2.4 + d.spin) * 0.05, d.v, spot);
    drops.setMatrixAt(n++, matrix.compose(spot, turn.setFromAxisAngle(UP, d.spin + t * 1.3), one));
  }
  drops.count = n;
  drops.instanceMatrix.needsUpdate = true;
}

export default function Infantry({ live = false, shipClass = 'f35', quality = 'high' }) {
  useLoader(HeightLoader, TERRAIN.heightUrl);
  const base = useGLTF(BASE_MODEL_URLS[0], false, true);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const keys = useRef({});
  const world = useMemo(() => buildWorld(base.scene), [base]);
  const grass = useMemo(() => new Grass(quality, new THREE.Vector3(BASE_SITE.x, 469, BASE_SITE.z)), [quality]);
  const eyes = useRef({ dead: 0, shown: false, roll: 0 });
  const hand = useMemo(() => ({ aim: 0, sprint: 0, speed: 0, stride: 0, lookX: 0, lookY: 0, recoil: 0, fired: false, reload: 0, cycle: 0, empty: false, throwing: 0, crouch: 0, land: 0, time: 0 }), []);

  useSoldierInput(live, keys);

  useEffect(() => () => grass.dispose(), [grass]);

  useEffect(() => {
    particleScene.add(world.pool.mesh);
    gl.compileAsync?.(world.root, camera, scene).catch(() => {});
    if (grass.mesh) gl.compileAsync?.(grass.mesh, camera, scene).catch(() => {});
    return () => {
      particleScene.remove(world.pool.mesh);
      world.dispose();
    };
  }, [world, grass, gl, camera, scene]);

  useEffect(() => {
    if (!live) return;
    resetKit();
    startField();
    muzzleOf.find = (s, out) => world.crowd.muzzle(s.id, out);
    for (let i = 0; i < MAX_SOLDIERS; i++) world.crowd.hide(i);
    game.player.maneuver = null;
    game.player.stalled = false;
    game.player.incoming = null;
    return () => {
      muzzleOf.find = null;
      stopField();
    };
  }, [live, world]);

  useFrame(({ camera: cam, size, viewport }, delta) => {
    world.root.visible = live;
    if (!live || !field.active) return;
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    game.time += dt;
    field.time += dt;
    const me = field.me;
    const player = game.player;
    if (dt > 0) {
      stepPlayer(dt, keys.current, game.input, () => world.view.muzzle(muzzle));
      updateSector(dt);
      updateBots(dt);
      updateShells(dt);
      updateRockets(dt);
      updateStrike(STRIKE_COOLDOWN);
      shareWithGame();
      field.shake = Math.max(0, (field.shake || 0) - dt * 2.4);
    }
    place(me.u, eyeOf(me), me.v, eye);
    player.position.copy(eye);
    place(me.u + Math.sin(me.yaw), eyeOf(me), me.v + Math.cos(me.yaw), way).sub(eye);
    player.forward.copy(way);
    player.velocity.copy(way).multiplyScalar(kit.speed);
    player.quaternion.setFromUnitVectors(Z, way);

    const look = eyes.current;
    const t = field.time;
    const gun = GUNS[kit.gun];
    if (me.alive) {
      look.dead = 0;
      const pace = Math.min(1, kit.speed / 6.5) * (1 - 0.85 * kit.aim) * (kit.air ? 0 : 1);
      const bob = Math.sin(me.stride * 2) * 0.022 * pace;
      const swing = Math.sin(me.stride) * 0.018 * pace;
      const jolt = (field.shake || 0) * 0.02;
      look.roll += ((me.vu * Math.cos(me.yaw) - me.vv * Math.sin(me.yaw)) * 0.0022 - look.roll) * (1 - Math.exp(-dt * 7));
      euler.set(me.pitch + Math.sin(t * 43) * jolt + me.hurt * 0.006, worldYaw(me.yaw) + Math.PI + Math.sin(t * 37 + 1) * jolt, look.roll + Math.sin(t * 31 + 2) * jolt * 0.7);
      cam.quaternion.setFromEuler(euler);
      cam.position.copy(eye);
      cam.position.y += bob - kit.land * 0.09;
      cam.position.x += Math.cos(worldYaw(me.yaw)) * swing;
      cam.position.z -= Math.sin(worldYaw(me.yaw)) * swing;
      cam.up.copy(UP);
    } else {
      const goal = deathView(me, spot);
      if (!look.dead) cam.position.lerp(spot, 0.35);
      look.dead += dt;
      cam.position.lerp(spot, 1 - Math.exp(-dt * 3));
      cam.up.copy(UP);
      cam.lookAt(lookAt.set(goal.x, goal.y, goal.z));
    }
    const fov = THREE.MathUtils.lerp(FOV + 5 * kit.sprint, gun.fov, me.alive ? kit.aim * kit.aim * (3 - 2 * kit.aim) : 0);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    updateListener(cam);

    const { view, pool, tracers, flash } = world;
    const scoped = gun.scope && kit.aim > 0.85;
    if (view.current() !== kit.gun) view.equip(kit.gun);
    hand.aim = kit.aim;
    hand.sprint = kit.sprint;
    hand.speed = kit.air ? 0 : kit.speed;
    hand.stride = me.stride;
    hand.lookX = kit.lookX;
    hand.lookY = kit.lookY;
    hand.recoil = kit.recoil;
    hand.fired = kit.fired;
    hand.reload = kit.reload;
    hand.cycle = kit.cycle;
    hand.empty = (kit.stock[kit.gun]?.mag || 0) === 0;
    hand.throwing = kit.throwing;
    hand.crouch = me.crouch;
    hand.land = kit.land;
    hand.time = t;
    view.root.position.copy(cam.position);
    view.root.quaternion.copy(cam.quaternion);
    view.root.visible = me.alive && !scoped && !field.over;
    view.update(dt, hand);
    view.root.updateMatrixWorld(true);

    poseCrowd(world);
    poseThings(world);
    grass.update(me.u, me.v, cam.position, t);

    const fx = field.fx;
    flash.intensity *= Math.exp(-dt * 38);
    for (const f of fx.flashes) {
      if (f.own) {
        if (scoped) continue;
        view.muzzle(muzzle);
        f.x = muzzle.x;
        f.y = muzzle.y;
        f.z = muzzle.z;
        flash.position.copy(muzzle);
        flash.intensity = 13 - 10.5 * env.night;
      }
      emitFlash(pool, f);
    }
    for (const p of fx.puffs) emitPuff(pool, p);
    for (const s of fx.tracers) tracers.add(s);
    fx.flashes.length = 0;
    fx.puffs.length = 0;
    fx.tracers.length = 0;
    pool.update(dt);
    tracers.update(dt, size.width * viewport.dpr, size.height * viewport.dpr);

    if (dt > 0) {
      const land = senseTerrain(terrainHeight, eye);
      updateAmbience({ rain: env.rain, wind: env.storm, altitude: 2, canyon: land.canyon, night: env.night, speed: 0 });
    }
    syncInfantryHud(cam, size, dt);
    if (game.result && game.time >= game.resultAt && game.onResult) {
      const done = game.onResult;
      game.onResult = null;
      done(game.result);
    }
  });

  return (
    <>
      <primitive object={world.root} />
      <primitive object={world.flash} />
      {live && grass.mesh && <primitive object={grass.mesh} />}
      {live && <StrikeJet classId={shipClass} />}
    </>
  );
}
