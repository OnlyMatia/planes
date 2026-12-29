'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { pointerDown, pointerMove, pointerUp } from './bagPointer.js';
import { BASE_MODEL_URLS } from './baseModel.js';
import { clearBattle } from './battleClear.js';
import { DropScene } from './dropModel.js';
import { env } from './environment.js';
import { fieldShadowUniforms } from './fieldShadow.js';
import { bag, closeBag, openBag } from './footBag.js';
import { isGameKey } from './footKeys.js';
import { heroOf } from './heroTones.js';
import { game } from './game.js';
import { DUCK, eyeOf, field, MAX_SOLDIERS, place, STAND, startField, stopField, updateSector, worldYaw } from './infantry.js';
import { Flags, medGeometry } from './flagModel.js';
import { MEDS, meds, placeMeds } from './infantryMeds.js';
import { muzzleOf, updateBots } from './infantryAi.js';
import { BODIES, bodies, sunk, updateBodies } from './infantryBodies.js';
import { digUniforms } from './infantryDig.js';
import { drop } from './infantryDrop.js';
import { updateDown } from './infantryDown.js';
import { updateRockets, updateShells, updateStrike } from './infantryFight.js';
import { updateTags } from './infantryTags.js';
import { updateFires } from './infantryFire.js';
import { GearScene } from './gearModel.js';
import { updateGear } from './infantryGear.js';
import { GunEffects } from './infantryFlash.js';
import { BattleForest } from './infantryForest.js';
import { Grass } from './infantryGrass.js';
import { updateGusts } from './infantryGust.js';
import { GUNS, STRIKE_COOLDOWN } from './infantryGuns.js';
import { shop, syncInfantryHud, table } from './infantryHudSync.js';
import { battle, FIELD, WOODS } from './infantryMaps.js';
import { buildNav } from './infantryNav.js';
import { updateNature } from './infantryNature.js';
import { NatureEffects, ThrowPath } from './infantryNatureFx.js';
import { clearPress, deathView, held, IDLE, kit, mateView, press, putAway, resetKit, shareWithGame, stepPlayer, watched } from './infantryPlayer.js';
import { createProps, pouchGeometry } from './infantryProps.js';
import { beginRemote, endRemote, reportRemote, stepRemote } from './netBattle.js';
import { net } from './netState.js';
import { createPropMaterial } from './propKit.js';
import { SITE } from './infantrySite.js';
import { parkTank } from './infantryTank.js';
import { Tracers } from './infantryTracers.js';
import { MeshRay } from './meshRay.js';
import { FLASH, ParticlePool, particleScene, PUFF, SPARK } from './particles.js';
import { settings, updateSettings } from './settings.js';
import { initAudio, senseTerrain, updateAmbience, updateListener } from './sfx.js';
import { createCrowd } from './soldierModel.js';
import StrikeJet from './StrikeJet.jsx';
import { createTank } from './tankModel.js';
import { loadTerrain, TERRAIN, terrainHeight, terrainState } from './terrain.js';
import { useKept } from './useKept.js';
import { createRocketGeometry, createThrowGeometry, createViewModel } from './weaponModel.js';
import { BombScene } from './bombModel.js';
import { updateSupply } from './infantrySupply.js';
import { ScopeGlare } from './scopeGlare.js';
import { canShop, wallet } from './roundShop.js';
import { shopBuy, shopClick, shopMove } from './shopPointer.js';
import { updateDoors } from './yardDoors.js';
import { YARD } from './yardPlan.js';
import { SupplyScene } from './supplyModel.js';

const FOV = 72;
const PUFFS = 3000;
const SHELLS = 16;
const DROPS = 24;
const SINK_AT = 3;
const DOUBLE_CLICK = 420;
const NONE = {};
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
const turned = new THREE.Matrix4();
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

const SHADES = { wood: 0.3, dirt: 0.2, stone: 0.52, metal: 0.4, cloth: 0.36, trail: 0.6 };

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
  if (p.kind === 'dust') {
    for (let i = 0; i < 2; i++) {
      particle.velocity.randomDirection().multiplyScalar(0.9 * p.size);
      particle.velocity.y = rand(0.2, 1.1);
      put(pool, { kind: PUFF, drag: 1.7, gravity: 0.12, life: rand(1.1, 2.6), size: 0.3 * p.size, grow: rand(0.7, 1.25) * p.size, shade: 0.46 * rand(0.85, 1.1), opacity: 0.42, near: 0.9 });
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

function scorchPuff(pool, s) {
  place(s.u + rand(-0.25, 0.25), s.y + rand(0.3, 1.5), s.v + rand(-0.25, 0.25), particle.position);
  particle.velocity.set(rand(-0.3, 0.3), rand(0.8, 1.9), rand(-0.3, 0.3));
  put(pool, { kind: PUFF, drag: 1, gravity: 0.6, life: rand(0.4, 1.1), size: 0.09, grow: rand(0.2, 0.5), heat: rand(0.3, 1), cool: 4, shade: 0.14, opacity: 0.5 });
}

function emitFlash(pool, f) {
  particle.position.set(f.x, f.y, f.z);
  particle.velocity.set(0, 0, 0);
  const s = (f.size || 1) * (1 - 0.55 * env.night);
  put(pool, { kind: FLASH, drag: 0, life: 0.055, size: (f.own ? 0.75 : 0.5) * s, grow: (f.own ? 1.1 : 0.7) * s, heat: f.own ? 5 : 9, cool: 12, near: 0.2 });
}

function barrelSmoke(pool, f, ahead) {
  for (let i = 0; i < 2; i++) {
    particle.position.set(f.x, f.y, f.z);
    particle.velocity.randomDirection().multiplyScalar(0.22).addScaledVector(ahead, rand(0.8, 2.2));
    particle.velocity.y += 0.25;
    put(pool, { kind: PUFF, drag: 3.2, gravity: 0.35, life: rand(0.35, 0.8), size: 0.03, grow: rand(0.16, 0.34) * (f.size || 1), shade: 0.72, opacity: 0.07, near: 0.35 });
  }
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
      if (isGameKey(e.code) && !game.paused) e.preventDefault();
      if (bag.open && !game.paused) {
        if (!e.repeat && ['KeyF', 'Tab', 'KeyI', 'KeyW'].includes(e.code)) closeBag();
        if (e.code !== 'KeyF') keys.current[e.code] = true;
        return;
      }
      if (!e.repeat && !game.paused) {
        const squads = !!field.task?.squads;
        if (squads && e.code === 'Tab') table.held = true;
        if (squads && e.code === 'KeyB' && canShop()) wallet.closed = !wallet.closed;
        if (squads && shop.now.open && /^Digit\d$/.test(e.code)) {
          shopBuy((Number(e.code[5]) + 9) % 10);
          return;
        }
        if (e.code === 'KeyV') press.look = true;
        if (!squads && (e.code === 'Tab' || e.code === 'KeyI') && field.me.alive && !field.me.air && !field.me.down && !field.me.seat && !field.over) openBag();
        if (e.code === 'KeyR') press.reload = true;
        if (e.code === 'KeyG') press.grenade = true;
        if (e.code === 'KeyE') press.strike = true;
        if (e.code === 'KeyQ') press.rocket = true;
        if (e.code === 'Space') press.jump = true;
        if (e.code === 'KeyF') press.use = true;
        if (e.code === 'KeyH') press.heal = true;
        if (e.code === 'KeyN') toggleMusic();
        if (/^Digit[1-8]$/.test(e.code)) press.slot = Number(e.code[5]) - 1;
      }
      keys.current[e.code] = true;
    };
    const up = (e) => {
      if (e.code === 'Tab') table.held = false;
      keys.current[e.code] = false;
    };
    let middle = -1e4;
    const pressed = (e) => {
      if (game.paused) return;
      initAudio();
      if (bag.open) {
        input.firing = false;
        input.zoom = false;
        pointerDown(e);
        return;
      }
      if (shop.now.open) {
        shopClick(e);
        return;
      }
      if (e.button === 0) {
        input.firing = true;
        press.fire = true;
      }
      if (e.button === 2) input.zoom = true;
      if (e.button === 1) {
        e.preventDefault();
        const now = e.timeStamp;
        if (now - middle < DOUBLE_CLICK) {
          press.tag = true;
          middle = -1e4;
        } else middle = now;
      }
    };
    const release = (e) => {
      if (bag.open) pointerUp(e);
      if (e.button === 0) input.firing = false;
      if (e.button === 2) input.zoom = false;
    };
    const wheel = (e) => {
      if (e.ctrlKey) e.preventDefault();
      if (!game.paused && !bag.open && Math.abs(e.deltaY) > 4) press.wheel = e.deltaY > 0 ? 1 : -1;
    };
    const move = (e) => {
      if (bag.open && !game.paused) {
        pointerMove(e);
        return;
      }
      if (shop.now.open && !game.paused) {
        shopMove(e);
        return;
      }
      if (!document.pointerLockElement || game.paused) return;
      input.look.dx += e.movementX;
      input.look.dy += e.movementY;
    };
    const blur = () => {
      table.held = false;
      input.firing = false;
      input.zoom = false;
      if (kit.throwing > 0) putAway();
      keys.current = {};
      clearPress();
    };
    const menu = (e) => e.preventDefault();
    const leave = (e) => {
      if (!keys.current.ControlLeft) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const list = [['keydown', down], ['keyup', up], ['mousedown', pressed], ['mouseup', release], ['wheel', wheel], ['mousemove', move], ['blur', blur], ['contextmenu', menu], ['beforeunload', leave]];
    for (const [name, fn] of list) window.addEventListener(name, fn, { passive: false });
    return () => {
      closeBag();
      for (const [name, fn] of list) window.removeEventListener(name, fn);
    };
  }, [live, keys]);
}

function buildWorld(scene) {
  withTerrain(buildNav);
  const origin = new THREE.Vector3(SITE.x, 0, SITE.z);
  const props = withTerrain(() => createProps(scene, origin));
  const crowd = createCrowd(MAX_SOLDIERS + BODIES);
  const view = createViewModel();
  const tracers = new Tracers();
  const pool = new ParticlePool(PUFFS, 2);
  const effects = new GunEffects();
  const material = createPropMaterial();
  const many = (geometry, count, use = material) => {
    const mesh = new THREE.InstancedMesh(geometry, use, count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    return mesh;
  };
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
  const shells = ['grenade', 'smoke', 'flash'].map((kind) => many(createThrowGeometry(kind), SHELLS, plain));
  const rockets = many(createRocketGeometry(), 8, plain);
  const drops = many(pouchGeometry(), DROPS);
  const aid = many(medGeometry(), DROPS + MEDS);
  const flags = new Flags(material);
  const flash = new THREE.PointLight('#ffb765', 0, 14, 1.6);
  const nature = new NatureEffects();
  const path = new ThrowPath();
  const drops3d = new DropScene(material);
  const gear = new GearScene(material);
  const glare = new ScopeGlare();
  const bomb = new BombScene();
  const supplies = new SupplyScene(material);
  const tank = createTank();
  tank.group.rotation.order = 'YXZ';
  const skin = (name) => new MeshRay(tank.group.getObjectByName(name).geometry);
  const tankSkin = { hull: skin('tank-hull-body'), turret: skin('tank-turret-body') };
  const root = new THREE.Group();
  root.add(crowd.mesh, view.root, tracers.mesh, ...shells, rockets, drops, aid, flags.group, props.group, effects.group, nature.group, path.group, tank.group, drops3d.group, gear.group, glare.group, bomb.group, supplies.group);
  const poses = Array.from({ length: MAX_SOLDIERS + BODIES }, () => ({ position: new THREE.Vector3(), yaw: 0, pitch: 0, moveX: 0, moveZ: 0, stride: 0, crouch: 0, aim: 0, recoil: 0, reload: 0, throwing: 0, hurt: 0, fall: 0, crawl: 0, fallSide: 1, team: 0, seed: 0, hero: 0, time: 0 }));
  return {
    root, props, crowd, view, tracers, pool, effects, nature, path, landing: drops3d, gear, glare, bomb, supply: supplies, tank, tankSkin, shells, rockets, drops, aid, flags, flash, poses,
    dispose() {
      props.dispose();
      crowd.dispose();
      view.dispose();
      tracers.dispose();
      pool.dispose();
      effects.dispose();
      nature.dispose();
      path.dispose();
      drops3d.dispose();
      gear.dispose();
      glare.dispose();
      bomb.dispose();
      supplies.dispose();
      tank.dispose();
      flags.dispose();
      for (const m of [...shells, rockets, drops, aid]) {
        m.geometry.dispose();
        m.dispose();
      }
      material.dispose();
      plain.dispose();
    },
  };
}

const shown = new Uint8Array(BODIES);
const sizeOfArm = (id) => (GUNS[id]?.side ? 1 : GUNS[id]?.knife ? 2 : 0);

function poseCrowd(world) {
  const { crowd, poses } = world;
  const t = field.time;
  for (const s of field.soldiers) {
    const since = t - s.diedAt;
    const sink = s.alive ? 0 : Math.max(0, since - SINK_AT) * 0.55;
    if ((s === field.me && s.alive) || s.inside || (!s.alive && (s.laid || since > SINK_AT + 1.4 || s.diedAt < 0))) {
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
    p.small = sizeOfArm(s.arm);
    p.stride = s.stride;
    p.crouch = s.crouch;
    p.aim = s.aim;
    p.recoil = s.recoil;
    p.reload = s.player ? kit.reload : s.reload;
    p.throwing = s.throwing;
    p.hurt = s.hurt;
    p.fall = s.alive && !s.down ? Math.max(0, s.fall) : s.fall;
    p.crawl = s.alive && s.down ? 1 : 0;
    p.fallSide = s.fallSide;
    p.team = s.team;
    p.seed = s.seed;
    p.hero = s.human || s === field.me ? heroOf(s) : 0;
    p.time = t;
    crowd.set(s.id, p);
  }
  shown.fill(0);
  for (const b of bodies.list) {
    const id = MAX_SOLDIERS + b.slot;
    const p = poses[id];
    shown[b.slot] = 1;
    place(b.u, b.y - sunk(b), b.v, p.position);
    Object.assign(p, { yaw: worldYaw(b.yaw), small: GUNS[b.items[0]?.id]?.side ? 1 : 0, crawl: 0, pitch: 0, moveX: 0, moveZ: 0, stride: 0, crouch: 0, aim: 0, recoil: 0, reload: 0, throwing: 0, hurt: 0, fall: Math.min(1, (t - b.at) / 0.8), fallSide: b.side, team: b.team, seed: b.seed, hero: b.hero, time: b.at });
    crowd.set(id, p);
  }
  for (let i = 0; i < BODIES; i++) if (!shown[i]) crowd.hide(MAX_SOLDIERS + i);
  crowd.commit();
}

function poseTank(world, dt) {
  const { tank } = world;
  const t = field.tank;
  tank.group.visible = !!t;
  if (!t) return;
  place(t.u, t.y - 0.02, t.v, tank.group.position);
  tank.group.rotation.set(-t.pitch, worldYaw(t.yaw), t.roll);
  tank.hull.rotation.x = Math.max(-0.03, Math.min(0.03, t.rock * 0.5));
  tank.turret.rotation.y = t.turret - t.yaw;
  tank.barrel.rotation.x = -t.gun;
  tank.mg.rotation.y = t.mgYaw - t.turret;
  tank.mgPitch.rotation.x = -t.mgPitch;
  state.left = t.left;
  state.right = t.right;
  state.recoil = t.recoil;
  state.damage = t.dead ? 1 : Math.min(1, (1 - t.hp / 1100) * 1.1);
  state.dead = t.dead;
  tank.update(dt, state);
}

const state = { left: 0, right: 0, recoil: 0, damage: 0, dead: false };

function poseThings(world) {
  const { shells, rockets, drops, aid } = world;
  const t = field.time;
  for (const m of shells) m.count = 0;
  for (const g of field.shells) {
    const m = shells[g.kind === 'smoke' ? 1 : g.kind === 'flash' ? 2 : 0];
    if (m.count >= SHELLS) continue;
    place(g.u, g.y, g.v, spot);
    euler.set(g.spin * 2.3, g.spin, 0);
    m.setMatrixAt(m.count++, matrix.compose(spot, turn.setFromEuler(euler), one));
  }
  for (const m of shells) m.instanceMatrix.needsUpdate = true;
  let n = 0;
  for (const r of field.rockets) {
    if (n >= 8) break;
    place(r.u, r.y, r.v, spot);
    place(r.u + r.du, r.y + r.dy, r.v + r.dv, way).sub(spot).normalize();
    rockets.setMatrixAt(n++, matrix.compose(spot, turn.setFromUnitVectors(Z, way), one));
  }
  rockets.count = n;
  rockets.instanceMatrix.needsUpdate = true;
  n = 0;
  let m = 0;
  const box = (u, y, v, spin) => {
    place(u, y + 0.2 + Math.sin(t * 2.2 + spin) * 0.06, v, spot);
    aid.setMatrixAt(m++, matrix.compose(spot, turn.setFromAxisAngle(UP, spin + t * 0.9), one));
  };
  for (const q of meds) if (t >= q.at) box(q.u, q.y, q.v, q.u);
  for (const d of field.drops) {
    if (d.med) {
      if (m < DROPS + MEDS) box(d.u, d.y, d.v, d.spin);
      continue;
    }
    if (n >= DROPS) break;
    place(d.u, d.y + 0.16 + Math.sin(t * 2.4 + d.spin) * 0.05, d.v, spot);
    drops.setMatrixAt(n++, matrix.compose(spot, turn.setFromAxisAngle(UP, d.spin + t * 1.3), one));
  }
  drops.count = n;
  drops.instanceMatrix.needsUpdate = true;
  aid.count = m;
  aid.instanceMatrix.needsUpdate = true;
}

const eyeStand = (s) => s.y + STAND - 0.15 - DUCK * s.crouch;

export default function Infantry({ live = false, shipClass = 'f35', quality = 'high', onLost = null, onStale = null }) {
  useLoader(HeightLoader, TERRAIN.heightUrl);
  const base = useGLTF(BASE_MODEL_URLS[0], false, true);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const keys = useRef({});
  const [fight] = useState(() => battle.id);
  const world = useKept(() => buildWorld(base.scene), [base, fight]);
  const grass = useKept(() => {
    withTerrain(buildNav);
    return new Grass(quality, new THREE.Vector3(SITE.x, SITE.y, SITE.z));
  }, [quality, fight]);
  const forest = useKept(() => {
    withTerrain(buildNav);
    return withTerrain(() => new BattleForest(quality));
  }, [quality, fight]);
  const eyes = useRef({ dead: 0, shown: false, roll: 0, tilt: 0, low: 0 });
  const hand = useMemo(() => ({ aim: 0, sprint: 0, speed: 0, stride: 0, lookX: 0, lookY: 0, recoil: 0, fired: false, reload: 0, cycle: 0, empty: false, throwing: 0, crouch: 0, land: 0, time: 0, swing: 0 }), []);

  const report = useRef(null);
  useEffect(() => {
    report.current = { onLost, onStale };
  });
  const link = useMemo(() => ({ onLost: (text) => report.current?.onLost?.(text), onStale: () => report.current?.onStale?.() }), []);

  useSoldierInput(live, keys);

  useEffect(() => {
    particleScene.add(world.pool.mesh);
    gl.compileAsync?.(world.root, camera, scene).catch(() => {});
    gl.compileAsync?.(forest.group, camera, scene).catch(() => {});
    if (grass.mesh) gl.compileAsync?.(grass.mesh, camera, scene).catch(() => {});
    return () => {
      particleScene.remove(world.pool.mesh);
    };
  }, [world, grass, forest, gl, camera, scene]);

  useEffect(() => {
    if (!live) return;
    resetKit();
    startField();
    parkTank();
    placeMeds();
    if (field.tank) field.tank.skin = world.tankSkin;
    if (net.role === 'client') beginRemote(link);
    const woods = battle.map.type === 'forest';
    if (woods) clearBattle(WOODS.u, WOODS.v);
    else clearBattle(FIELD.u1 + 6, FIELD.v1 + 6);
    digUniforms.digOn.value = 1;
    digUniforms.digLook.value = battle.map.yard ? YARD.ground : 0;
    fieldShadowUniforms.fieldWoods.value = woods ? 1 : 0;
    env.onFoot = 1;
    muzzleOf.find = (s, out) => world.crowd.muzzle(s.id, out);
    for (let i = 0; i < MAX_SOLDIERS; i++) world.crowd.hide(i);
    game.player.maneuver = null;
    game.player.stalled = false;
    game.player.incoming = null;
    return () => {
      muzzleOf.find = null;
      clearBattle(0, 0);
      digUniforms.digOn.value = 0;
      env.onFoot = 0;
      endRemote();
      stopField();
    };
  }, [live, world, link]);

  useFrame(({ camera: cam, size, viewport }, delta) => {
    world.root.visible = live;
    if (!live || !field.active) return;
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    game.time += dt;
    const online = net.role === 'client';
    if (!online) field.time += dt;
    const here = !online || stepRemote(dt);
    const me = field.me;
    const player = game.player;
    const hands = bag.open ? NONE : keys.current;
    if (dt > 0 && online && here) {
      stepPlayer(dt, hands, game.input, () => world.view.muzzle(muzzle));
      reportRemote();
      updateShells(dt);
      updateRockets(dt);
      updateGear();
      updateDoors(dt);
      updateSupply();
      updateTags();
      updateFires();
      updateBodies();
      updateNature();
      shareWithGame();
      field.shake = Math.max(0, (field.shake || 0) - dt * 2.4);
    } else if (dt > 0 && !online) {
      stepPlayer(dt, hands, game.input, () => world.view.muzzle(muzzle));
      field.tank?.update(dt);
      updateSector(dt);
      updateBots(dt);
      updateShells(dt);
      updateRockets(dt);
      updateStrike(STRIKE_COOLDOWN);
      updateDown(dt);
      updateGear();
      updateDoors(dt);
      updateSupply();
      updateTags();
      updateFires();
      updateBodies();
      updateNature();
      shareWithGame();
      field.shake = Math.max(0, (field.shake || 0) - dt * 2.4);
    }
    place(me.u, eyeOf(me), me.v, eye);
    player.position.copy(eye);
    place(me.u + Math.sin(me.yaw), eyeOf(me), me.v + Math.cos(me.yaw), way).sub(eye);
    player.forward.copy(way);
    player.velocity.copy(way).multiplyScalar(kit.speed);
    player.quaternion.setFromUnitVectors(Z, way);

    fieldShadowUniforms.fieldNight.value = env.night;
    updateGusts();
    const look = eyes.current;
    const riding = me.alive && me.seat ? field.tank : null;
    const t = field.time;
    const gun = GUNS[kit.gun];
    if (riding) {
      look.dead = 0;
      const e = riding.view(me, me.seat.id === 'gunner' ? kit.aim : 0);
      const jolt = (field.shake || 0) * 0.018;
      place(e.u, e.y, e.v, spot);
      const far = cam.position.distanceTo(spot);
      if (dt > 0) cam.position.lerp(spot, me.seat.id === 'mg' || kit.aim > 0.5 || far > 14 ? 1 : 1 - Math.exp(-dt * 22));
      euler.set(me.pitch + Math.sin(t * 43) * jolt, worldYaw(me.yaw) + Math.PI + Math.sin(t * 37 + 1) * jolt, 0);
      cam.quaternion.setFromEuler(euler);
      cam.up.copy(UP);
    } else if (me.alive) {
      look.dead = 0;
      const pace = Math.min(1, kit.speed / 6.5) * (1 - 0.85 * kit.aim) * (kit.air ? 0 : 1);
      const bob = Math.sin(me.stride * 2) * 0.022 * pace;
      const swing = Math.sin(me.stride) * 0.018 * pace;
      const jolt = (field.shake || 0) * 0.02;
      look.tilt += ((me.down ? 0.5 * me.fallSide : 0) - look.tilt) * (1 - Math.exp(-dt * 6));
      look.low += ((me.down ? 1 : 0) - look.low) * (1 - Math.exp(-dt * 7));
      const gap = eyeStand(me) - me.y - 0.47;
      eye.y += me.down ? gap * (1 - look.low) : -gap * look.low;
      look.roll += ((me.vu * Math.cos(me.yaw) - me.vv * Math.sin(me.yaw)) * 0.0022 * (me.air ? 0.3 : 1) - look.roll) * (1 - Math.exp(-dt * 7));
      euler.set(me.pitch + Math.sin(t * 43) * jolt + me.hurt * 0.006, worldYaw(me.yaw) + Math.PI + Math.sin(t * 37 + 1) * jolt, look.roll + look.tilt + Math.sin(t * 31 + 2) * jolt * 0.7);
      cam.quaternion.setFromEuler(euler);
      cam.position.copy(eye);
      cam.position.y += bob - kit.land * 0.09;
      cam.position.x += Math.cos(worldYaw(me.yaw)) * swing;
      cam.position.z -= Math.sin(worldYaw(me.yaw)) * swing;
      cam.up.copy(UP);
    } else if (watched()) {
      const goal = mateView(watched(), spot);
      const far = cam.position.distanceTo(spot) > 9;
      cam.position.lerp(spot, far ? 1 : 1 - Math.exp(-dt * 14));
      cam.up.copy(UP);
      lookAt.set(goal.x, goal.y, goal.z);
      turned.lookAt(cam.position, lookAt, UP);
      turn.setFromRotationMatrix(turned);
      if (far) cam.quaternion.copy(turn);
      else cam.quaternion.slerp(turn, 1 - Math.exp(-dt * 12));
    } else {
      const goal = deathView(me, spot);
      if (!look.dead) cam.position.lerp(spot, 0.35);
      look.dead += dt;
      cam.position.lerp(spot, 1 - Math.exp(-dt * 3));
      cam.up.copy(UP);
      cam.lookAt(lookAt.set(goal.x, goal.y, goal.z));
    }
    const fov = THREE.MathUtils.lerp(FOV + 5 * kit.sprint, riding ? (me.seat.id === 'gunner' ? 22 : 46) : gun.fov, me.alive ? kit.aim * kit.aim * (3 - 2 * kit.aim) : 0);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    updateListener(cam);

    const { view, pool, tracers, flash, effects } = world;
    const scoped = gun.scope && kit.aim > 0.85 && !riding;
    if (view.current() !== kit.gun) view.equip(kit.gun);
    if (bag.open) for (const item of kit.slots) if (item) view.prepare(item.id);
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
    hand.empty = (held()?.mag || 0) === 0;
    hand.toss = kit.throwing > 0 ? kit.toss : kit.pick;
    hand.throwing = kit.throwing > 0 ? kit.throwing : kit.lob && kit.healing === 0 ? IDLE * kit.ready : 0;
    hand.crouch = me.crouch;
    hand.land = kit.land;
    hand.time = t;
    hand.swing = kit.swing;
    hand.stab = kit.stab;
    hand.side = kit.side || 1;
    hand.look = kit.look;
    hand.drawn = t - kit.drawnAt - 0.12;
    hand.heal = kit.healing;
    hand.light = 1 - 0.88 * env.night;
    view.root.position.copy(cam.position);
    view.root.quaternion.copy(cam.quaternion);
    if (kit.toss === 'mine' && kit.throwing > IDLE) view.root.translateY(-0.62 * Math.min(1, (kit.throwing - IDLE) / 0.08) * (kit.throwing > 0.62 ? (1 - kit.throwing) / 0.38 : 1));
    view.root.visible = me.alive && !me.down && !me.air && !riding && !scoped && !field.over;
    view.update(dt, hand);
    view.root.updateMatrixWorld(true);

    poseCrowd(world);
    poseTank(world, dt);
    poseThings(world);
    world.flags.update();
    world.path.update(kit.arc, cam.position);
    world.landing.update(dt);
    world.gear.update(dt, pool);
    world.bomb.update();
    world.supply.update();
    world.glare.update(dt, cam);
    world.props.update(dt, cam.position, field.fx.wrecks, field.fx.cuts);
    world.nature.update(dt, pool, forest);
    grass.update(me.u, me.v, cam.position, t);
    forest.update(cam, t);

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
        if (kit.gun === 'launcher') flash.intensity = 3;
        if (kit.aim < 0.4) effects.flash(f.x, f.y, f.z, 0.085 * (f.size || 1));
        if (kit.gun !== 'launcher') effects.casing(cam, (gun.scope && !gun.auto) || gun.pellets ? 1.7 : 1, me.y);
        if (kit.aim < 0.4 && !f.quiet) barrelSmoke(pool, f, player.forward);
        continue;
      } else effects.flash(f.x, f.y, f.z, (0.75 - 0.35 * env.night) * (f.size || 1));
      if (!f.quiet) emitFlash(pool, f);
    }
    for (const s of fx.streams) {
      const own = s.s === me;
      if (own) view.muzzle(muzzle);
      else world.crowd.muzzle(s.s.id, muzzle);
      place(s.s.u + s.du, s.s.y + s.dy, s.s.v + s.dv, way).sub(place(s.s.u, s.s.y, s.s.v, spot)).normalize();
      world.nature.stream(pool, muzzle, way, s.d, own);
    }
    fx.streams.length = 0;
    for (const s of field.soldiers) if (s !== me && s.alive && t < s.burnUntil && Math.random() < 0.35) scorchPuff(pool, s);
    for (const p of fx.puffs) emitPuff(pool, p);
    for (const s of fx.tracers) tracers.add(s);
    fx.flashes.length = 0;
    fx.puffs.length = 0;
    fx.tracers.length = 0;
    pool.update(dt);
    effects.update(dt, cam);
    tracers.update(dt, size.width * viewport.dpr, size.height * viewport.dpr);

    if (dt > 0) {
      const land = senseTerrain(terrainHeight, eye);
      updateAmbience({ rain: env.rain, wind: Math.max(env.storm, drop.stage === 'fall' ? 1 : drop.stage ? 0.6 : 0), altitude: 2, canyon: land.canyon, night: env.night, speed: 0 });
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
      {live && <primitive object={forest.group} />}
      {live && grass.mesh && <primitive object={grass.mesh} />}
      {live && <StrikeJet classId={shipClass} />}
    </>
  );
}
