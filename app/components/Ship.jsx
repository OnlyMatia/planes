'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { fireBolt, playerBolts } from './bolts.js';
import Afterburner from './Afterburner.jsx';
import EngineGlow from './EngineGlow.jsx';
import { vortexStrength } from './vortices.js';
import WingVortices from './WingVortices.jsx';
import { ownCapital } from './capitals.js';
import { cloudDensity, cloudTransmittance } from './cloudField.js';
import { damageTarget, game, isDisabled, killPlayer } from './game.js';
import { insideCapital } from './hull.js';
import { CLOUD } from './cloudParams.js';
import { obstacleTopAt, terrainHeight, terrainState, treeTopAt } from './terrain.js';
import { FLEET } from './modes.js';
import { crashCrater } from './groundHits.js';
import { env } from './environment.js';
import { missiles } from './missiles.js';
import { engineCharacter, initAudio, playLaser, senseTerrain, updateAmbience, updateEngine, updateListener, updatePilot, updateTraffic } from './sfx.js';
import { classFor } from './classes.js';
import { consumeGun, resetArsenal, updateArsenal } from './arsenal.js';
import { assaultSpawn } from './base.js';
import { raceLocked, raceRail, raceRespawn, raceSpawn } from './race.js';
import { shakePursuers } from './enemies.js';
import { computeFit } from './loadout.js';
import LightTrail from './LightTrail.jsx';
import { MANEUVERS } from './maneuvers.js';
import { getProfile } from './profile.js';
import { setEngineIntensity } from './shipModel.js';
import { START_DIR } from './sky.js';
import { createFlight, resetFlight, stepFlight } from './flight.js';
import { settings, updateSettings } from './settings.js';
import Cockpit from './Cockpit.jsx';
import { useProfile } from './useProfile.js';
import { usePlayerShip, useShipScene } from './useShip.js';

const START = new THREE.Vector3(0, 60, 0);
const shakeSide = new THREE.Vector3();
const CAMERA_OFFSET = new THREE.Vector3(0, 3.0, -15);
const LOOK_AHEAD = new THREE.Vector3(0, 1.8, 30);
const BASE_FOV = 60;
const RUSH_FOV = 24;
const COCKPIT_FOV = 74;
const COCKPIT_RUSH = 15;
const EYE = new THREE.Vector3(0, 1.05, 2.4);
const HEAD_TURN = 0.4;
const CONVERGE_DISTANCE = 300;
const MOUSE_SENSITIVITY = 0.0022;
const KEY_RATE = 1.3;
const ZOOM_FOV = 26;
const AIM_ASSIST_COS = Math.cos(THREE.MathUtils.degToRad(10));
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const forward = new THREE.Vector3();
const aimForward = new THREE.Vector3();
const offset = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const shot = new THREE.Vector3();

const spawnPos = new THREE.Vector3();
const spawnDir = new THREE.Vector3();
const spawnQuat = new THREE.Quaternion();
const spawnMatrix = new THREE.Matrix4();
const homeQuat = new THREE.Quaternion();
const ORIGIN = new THREE.Vector3();
const controls = { yaw: 0, pitch: 0, roll: 0, push: false, brake: false, boost: false, maneuver: false, zoom: 0, clearance: Infinity };
const motion = { time: 0, dt: 0, throttle: 0, boost: 0, bank: 0, pitch: 0 };
const probe = new THREE.Vector3();
const head = new THREE.Vector3();
const turned = new THREE.Quaternion();

const pathDir = new THREE.Vector3();

function openSide(pos) {
  let best = 0;
  let low = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const h = Math.max(terrainHeight(pos.x + Math.cos(a) * 62, pos.z + Math.sin(a) * 62), terrainHeight(pos.x + Math.cos(a) * 30, pos.z + Math.sin(a) * 30));
    if (h < low) {
      low = h;
      best = a;
    }
  }
  return best;
}

function pathClear(pos, sx, sz) {
  for (let k = 0; k < 6; k++) {
    const a = Math.random() * Math.PI * 2;
    pathDir.set(Math.cos(a), 0, Math.sin(a));
    let ok = true;
    for (let d = 200; d <= 3600 && ok; d += 200) {
      if (terrainHeight(sx + pathDir.x * d, sz + pathDir.z * d) > pos.y - 250) ok = false;
    }
    if (ok) {
      spawnDir.copy(pathDir);
      return true;
    }
  }
  return false;
}

let sorties = 0;
let lastMusic = 0.5;

function toggleMusic() {
  if (settings.music > 0) lastMusic = settings.music;
  updateSettings({ music: settings.music > 0 ? 0 : lastMusic });
}

function spawnPoint(mode, current) {
  if (mode === 'race') return terrainState.active && (current ? raceRespawn(spawnPos, spawnQuat) : raceSpawn(spawnPos, spawnQuat));
  if (mode === 'assault') {
    if (!terrainState.active) return false;
    sorties = current ? sorties + 1 : 0;
    return assaultSpawn(sorties, spawnPos, spawnQuat);
  }
  if (mode === 'fleet') {
    const home = ownCapital(game.player.team);
    if (!home) return false;
    spawnPos.copy(home.spawn);
    spawnPos.x += (Math.random() - 0.5) * 900;
    spawnDir.copy(home.facing);
  } else {
    if (!terrainState.active) return false;
    const base = current || START;
    for (let i = 0; i < 40; i++) {
      const sx = base.x + (Math.random() - 0.5) * 3000;
      const sz = base.z + (Math.random() - 0.5) * 3000;
      const ground = terrainHeight(sx, sz);
      spawnPos.set(sx, Math.max(ground + 480, 1050 + Math.random() * 450), sz);
      if (spawnPos.y > CLOUD.bottom - 150 && i < 30) continue;
      if (i < 36 && !pathClear(spawnPos, sx, sz)) continue;
      if (i >= 36) {
        const a = Math.random() * Math.PI * 2;
        spawnDir.set(Math.cos(a), 0, Math.sin(a));
      }
      if (cloudDensity(spawnPos.x, spawnPos.y, spawnPos.z) > 0) continue;
      probe.copy(spawnPos).addScaledVector(spawnDir, 500);
      if (cloudTransmittance(spawnPos, probe) > 0.7) break;
    }
  }
  spawnMatrix.lookAt(spawnDir, ORIGIN, Y_AXIS);
  spawnQuat.setFromRotationMatrix(spawnMatrix);
  return true;
}

function equip(cls, spec) {
  const player = game.player;
  const fit = computeFit(cls.id, getProfile().jets[cls.id]);
  player.fit = fit;
  player.pylons = spec.pylons;
  player.armor = fit.armor;
  resetArsenal(player);
  return fit;
}

export default function Ship({ classId = 'f35', mode = 'ffa' }) {
  const group = useRef(null);
  const body = useRef(null);
  const cabin = useRef({ inside: false, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() });
  const keys = useRef({});
  const model = useShipScene(classId);
  const cls = classFor(model.id);
  const jet = useProfile().jets[cls.id];
  const paint = jet.paint;
  const first = useRef(paint);
  first.current = paint;
  const ship = usePlayerShip(cls.id, model.scene, first);
  const stage = ship.stages.engine;
  const flight = useRef(null);
  if (!flight.current) {
    const start = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, Math.atan2(START_DIR.x, START_DIR.z) - 0.35, 0, 'YXZ'));
    flight.current = { ...createFlight(start), ready: false, gun: 0, branchAt: 0 };
  }

  useEffect(() => {
    const f = flight.current;
    if (f.ready && game.time === 0) f.speed = equip(cls, ship.spec).speed;
  }, [cls, ship, jet]);

  useEffect(() => {
    ship.setPaint?.(paint);
  }, [ship, paint]);

  useEffect(() => {
    const down = (e) => {
      if (e.code === 'KeyM' && !e.repeat && document.pointerLockElement) game.input.map = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && !game.paused) e.preventDefault();
      if (!e.repeat && !game.paused) {
        if (e.code === 'KeyQ') game.input.missile = true;
        if (e.code === 'KeyE') game.input.aux = true;
        if (e.code === 'KeyF') game.input.flare = true;
        if (e.code === 'Space') game.input.maneuver = true;
        if (e.code === 'KeyB') game.input.bomb = true;
        if (e.code === 'KeyN') toggleMusic();
        if (e.code === 'KeyV') updateSettings({ view: settings.view === 'cockpit' ? 'chase' : 'cockpit' });
      }
      keys.current[e.code] = true;
    };
    const up = (e) => {
      keys.current[e.code] = false;
    };
    const press = (e) => {
      if (game.paused) return;
      initAudio();
      if (e.button === 0) game.input.firing = true;
      if (e.button === 2) game.input.zoom = true;
    };
    const menu = (e) => e.preventDefault();
    const release = (e) => {
      if (e.button === 0) game.input.firing = false;
      if (e.button === 2) game.input.zoom = false;
    };
    const move = (e) => {
      if (!document.pointerLockElement || game.paused) return;
      game.input.look.dx += e.movementX;
      game.input.look.dy += e.movementY;
    };
    const blur = () => {
      game.input.firing = false;
      game.input.zoom = false;
      keys.current = {};
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('mousedown', press);
    window.addEventListener('mouseup', release);
    window.addEventListener('mousemove', move);
    window.addEventListener('blur', blur);
    window.addEventListener('contextmenu', menu);
    return () => {
      window.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('mousedown', press);
      window.removeEventListener('mouseup', release);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    const f = flight.current;
    const k = keys.current;
    const damp = THREE.MathUtils.damp;
    game.time += dt;
    const t = game.time;
    const player = game.player;
    const camera = state.camera;
    const input = game.input;

    if (!f.ready || (player.dead && t >= player.respawnAt && !game.result)) {
      if (!spawnPoint(mode, f.ready ? g.position : null)) return;
      const fit = equip(cls, ship.spec);
      g.position.copy(spawnPos);
      g.quaternion.copy(spawnQuat);
      resetFlight(f, spawnQuat, fit.speed);
      player.dead = false;
      player.alive = true;
      player.shield = 1;
      player.lastHit = -10;
      player.throttle = mode === 'race' ? 1 : 0.5;
      player.zoom = 0;
      player.fuel = 1;
      player.energy = 1;
      player.maneuver = null;
      player.stalled = false;
      player.gLoad = 1;
      player.empUntil = 0;
      player.barrier = player.fit.barrier ? 1 : 0;
      player.spawnedAt = t;
      input.look.dx = 0;
      input.look.dy = 0;
      f.ready = true;
      if (!game.ready) {
        game.ready = true;
        game.onReady?.();
      }
    }
    g.visible = !player.dead;
    if (player.dead) {
      cabin.current.inside = false;
      if (body.current) body.current.visible = true;
    }
    if (player.dead) {
      input.look.dx = 0;
      input.look.dy = 0;
      if (f.wreckAt !== player.respawnAt) {
        f.wreckAt = player.respawnAt;
        f.wreckAngle = mode === 'fleet' ? 0 : openSide(g.position);
      }
      const orbit = f.wreckAngle + (player.respawnAt - t) * 0.12;
      offset.set(Math.cos(orbit) * 60, 25, Math.sin(orbit) * 60);
      camera.position.copy(g.position).add(offset);
      camera.up.set(0, 1, 0);
      if (mode !== 'fleet') camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 9);
      camera.lookAt(g.position);
      camera.updateMatrixWorld();
      updateListener(camera);
      player.velocity.set(0, 0, 0);
      player.maneuver = null;
      player.stalled = false;
      input.missile = false;
      input.aux = false;
      input.flare = false;
      input.maneuver = false;
      input.bomb = false;
      updateEngine(0, 0, false);
      updatePilot({ gLoad: 1, hull: 0 });
      updateTraffic(game.enemies, dt, missiles);
      return;
    }

    const fit = player.fit;
    const look = input.look;
    player.zoom = damp(player.zoom, input.zoom && !k.KeyC ? 1 : 0, 10, dt);
    const sensitivity = MOUSE_SENSITIVITY * settings.sensitivity * (1 - 0.68 * player.zoom);
    controls.yaw = -look.dx * sensitivity;
    controls.pitch = look.dy * sensitivity * (settings.invertY ? -1 : 1);
    look.dx = 0;
    look.dy = 0;
    if (k.ArrowLeft) controls.yaw += KEY_RATE * dt;
    if (k.ArrowRight) controls.yaw -= KEY_RATE * dt;
    if (k.ArrowUp) controls.pitch -= KEY_RATE * dt;
    if (k.ArrowDown) controls.pitch += KEY_RATE * dt;
    controls.roll = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    controls.push = !!k.KeyW;
    controls.brake = !!k.KeyS;
    controls.boost = !!(k.ShiftLeft || k.ShiftRight) && !input.zoom;
    controls.maneuver = !!input.maneuver;
    controls.zoom = player.zoom;
    controls.clearance = mode === 'fleet' ? Infinity : g.position.y - terrainHeight(g.position.x, g.position.z);
    input.maneuver = false;

    if (mode === 'fleet' && !FLEET.bounds.containsPoint(g.position)) {
      spawnMatrix.lookAt(spawnDir.copy(g.position).multiplyScalar(-1).normalize(), ORIGIN, Y_AXIS);
      homeQuat.setFromRotationMatrix(spawnMatrix);
      f.aimTarget.slerp(homeQuat, Math.min(1, dt * 0.9));
    }

    const rails = mode === 'race' && raceLocked();
    if (rails) raceRail(f, g.position, dt);
    if (dt > 0) {
      const move = rails ? null : stepFlight(f, player, cls, fit, controls, dt, t);
      if (move) shakePursuers(player, MANEUVERS[move].free ? (MANEUVERS[move].ghost ? 0.8 : 0.35) : 0.85);
      updateArsenal(player, dt);
    }
    const voice = engineCharacter(cls);
    voice.stage = fit.stages?.engine || 0;
    updateEngine(f.speed / fit.boost, player.boost, !game.paused, voice.kind, voice);
    if (dt > 0) {
      updatePilot({ gLoad: player.gLoad, hull: player.shield, emp: isDisabled(player) });
      const land = mode === 'fleet' ? null : senseTerrain(terrainHeight, g.position);
      updateAmbience({
        rain: land ? env.rain * (1 - Math.min(1, Math.max(0, (g.position.y - 2500) / 700))) : 0,
        wind: land ? env.storm : 0,
        altitude: land ? land.altitude : 5000,
        canyon: land ? land.canyon : 0,
        night: land ? env.night : 0,
        speed: f.speed / fit.boost,
      });
    }
    updateTraffic(game.enemies, dt, missiles);
    setEngineIntensity('player', 0.25 + player.throttle * 0.3 + player.boost * 1.3);

    forward.copy(Z_AXIS).applyQuaternion(f.quat);
    aimForward.copy(Z_AXIS).applyQuaternion(f.aim);
    g.position.addScaledVector(f.velocity, dt);
    if (player.push) g.position.addScaledVector(player.push, dt);
    g.quaternion.copy(f.visual);
    if (ship.animate) {
      motion.time = t;
      motion.dt = dt;
      motion.throttle = player.throttle;
      motion.boost = player.boost;
      motion.bank = f.roll;
      motion.pitch = f.pitchRate;
      ship.animate(motion);
    }

    player.position.copy(g.position);
    if (mode !== 'fleet' && dt > 0 && g.position.y < terrainHeight(g.position.x, g.position.z) + 1.5) {
      crashCrater(g.position, player.velocity, cls.hitRadius / 7);
      killPlayer();
      return;
    }
    if (mode !== 'fleet' && dt > 0) {
      const solid = obstacleTopAt(g.position.x, g.position.z);
      if (solid > 0 && g.position.y < terrainHeight(g.position.x, g.position.z) + solid) {
        killPlayer();
        return;
      }
    }
    if (mode !== 'fleet' && dt > 0 && t > f.branchAt) {
      const canopy = treeTopAt(g.position.x, g.position.z);
      if (canopy > 0 && g.position.y < terrainHeight(g.position.x, g.position.z) + canopy) {
        f.branchAt = t + 0.2;
        damageTarget(player, 0.12, null, g.position);
        if (player.dead) return;
      }
    }
    if (mode === 'fleet' && dt > 0 && insideCapital(g.position, 3)) {
      killPlayer();
      return;
    }
    player.drop.copy(ship.spec.drop);
    player.hitRadius = cls.hitRadius * 0.6;
    player.hit = ship.spec.hit;
    player.hitQuat.copy(g.quaternion);
    player.quaternion.copy(f.quat);
    player.forward.copy(forward);
    player.aim.copy(aimForward);
    player.velocity.copy(f.velocity);
    if (t - player.lastHit > 5) player.shield = Math.min(1, player.shield + dt * 0.03);

    const steady = !player.maneuver || !!MANEUVERS[player.maneuver].shoot;
    if (input.firing && !rails && !game.paused && steady && consumeGun(player)) {
      const muzzles = ship.spec.muzzles;
      f.gun = (f.gun + 1) % muzzles.length;
      muzzle.copy(muzzles[f.gun]).applyQuaternion(g.quaternion).add(g.position);
      const dir = forward.dot(aimForward) > AIM_ASSIST_COS ? aimForward : forward;
      aimPoint.copy(g.position).addScaledVector(dir, CONVERGE_DISTANCE);
      shot.subVectors(aimPoint, muzzle).normalize();
      const spread = fit.gun.spread * (1 - 0.7 * player.zoom);
      if (spread) {
        shot.x += (Math.random() - 0.5) * spread;
        shot.y += (Math.random() - 0.5) * spread;
        shot.z += (Math.random() - 0.5) * spread;
      }
      fireBolt(playerBolts, muzzle, shot, fit.gun.speed + f.speed, 1.7, -1, fit.gun.damage, fit.gun.size);
      playLaser(false, null, fit.gun.size, fit.gun.id);
    }

    const top = Math.max(fit.boost, fit.speed + 1);
    const rushGoal = THREE.MathUtils.smoothstep(f.speed, fit.speed * 0.95, fit.speed + (top - fit.speed) * 0.92);
    player.rush = damp(player.rush || 0, Math.min(1, rushGoal * 0.85 + player.boost * 0.15), 3, dt);
    const inside = settings.view === 'cockpit' && !k.KeyC && t > 0.05;
    const view = cabin.current;
    view.inside = inside;
    if (body.current) body.current.visible = !inside;
    const camRate = 5 + 4 * Math.min(1, Math.abs(f.rollRate) / 3) + 5 * player.zoom;
    f.camQuat.slerp(f.aim, 1 - Math.exp(-dt * camRate));
    if (inside) {
      view.quaternion.copy(g.quaternion);
      camera.position.copy(EYE).multiplyScalar(cls.cameraScale).applyQuaternion(g.quaternion).add(g.position);
      view.position.copy(camera.position);
      head.copy(aimForward).applyQuaternion(turned.copy(g.quaternion).invert());
      const turn = HEAD_TURN + (1 - HEAD_TURN) * player.zoom;
      const yaw = THREE.MathUtils.clamp(Math.atan2(head.x, Math.max(0.05, head.z)), -1.1, 1.1) * turn;
      const pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(head.y, -1, 1)), -0.7, 0.9) * turn;
      f.headYaw = damp(f.headYaw || 0, yaw, 9, dt);
      f.headPitch = damp(f.headPitch || 0, pitch, 9, dt);
      head.set(Math.sin(f.headYaw) * Math.cos(f.headPitch), Math.sin(f.headPitch), Math.cos(f.headYaw) * Math.cos(f.headPitch)).applyQuaternion(g.quaternion);
      camera.up.copy(Y_AXIS).applyQuaternion(g.quaternion);
      camera.lookAt(lookTarget.copy(camera.position).add(head));
    } else {
      offset.copy(CAMERA_OFFSET).multiplyScalar(cls.cameraScale * (1 + 0.14 * player.boost - 0.12 * player.rush - 0.3 * player.zoom)).applyQuaternion(f.camQuat);
      if (k.KeyC) offset.addScaledVector(aimForward, -2 * offset.dot(aimForward));
      camera.position.copy(g.position).add(offset);
      camera.up.copy(Y_AXIS).applyQuaternion(f.camQuat);
      lookTarget.copy(LOOK_AHEAD).multiplyScalar(cls.cameraScale).applyQuaternion(f.camQuat).add(g.position);
      if (player.zoom > 0.01) lookTarget.lerp(aimPoint.copy(g.position).addScaledVector(aimForward, CONVERGE_DISTANCE), player.zoom);
      if (k.KeyC) lookTarget.copy(g.position).multiplyScalar(2).sub(camera.position).addScaledVector(camera.up, 4 * cls.cameraScale);
      camera.lookAt(lookTarget);
      f.lean = damp(f.lean || 0, THREE.MathUtils.clamp(f.roll, -1.5, 1.5), 3.5, dt);
      camera.rotateZ(-f.lean * 0.17 * (1 - 0.85 * player.zoom));
    }
    const buffet = player.stalled ? 0.35 : player.maneuver && !MANEUVERS[player.maneuver].free ? 0.22 : player.boost * 0.02 + player.rush * (0.015 + 0.09 * Math.max(0, 1 - controls.clearance / 160)) + Math.max(0, player.gLoad - 6.5) * 0.035;
    const shake = (Math.max(0, 1 - (t - player.lastHit) / 0.3) + buffet) * (1 - 0.85 * player.zoom);
    if (shake > 0 && dt > 0) {
      const jolt = inside ? 0.12 : 0.6;
      const sway = (Math.sin(t * 53) * 0.6 + Math.sin(t * 87.1 + 1.3) * 0.4) * 0.5 * shake * jolt;
      const heave = (Math.sin(t * 61.7 + 2.1) * 0.6 + Math.sin(t * 95.3 + 0.4) * 0.4) * 0.5 * shake * jolt;
      camera.position.addScaledVector(shakeSide.set(1, 0, 0).applyQuaternion(camera.quaternion), sway);
      camera.position.addScaledVector(shakeSide.set(0, 1, 0).applyQuaternion(camera.quaternion), heave);
    }
    camera.updateMatrixWorld();
    updateListener(camera);

    const wide = inside ? COCKPIT_FOV + COCKPIT_RUSH * player.rush : BASE_FOV + RUSH_FOV * player.rush;
    const fov = THREE.MathUtils.lerp(wide, ZOOM_FOV, player.zoom);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return (
    <>
      <Cockpit classId={classId} frame={cabin} />
      <group ref={group}>
        <group ref={body}>
          <primitive object={ship.root} />
          {ship.spec.engines.map((o, i) => (
            <EngineGlow key={`${cls.id}-${stage}-${i}`} stage={stage} classId={cls.id} color="#7fd4ff" intensity={0.8} size={1.6} offset={o} boost />
          ))}
          {ship.spec.engines.length > 0 && <Afterburner key={`burner-${cls.id}-${stage}`} stage={stage} engines={ship.spec.engines} classId={cls.id} boost={() => (game.player.dead ? 0 : game.player.boost)} light />}
        </group>
        <LightTrail wingtips={ship.spec.wingtips} trail={jet.trail} />
        {!cls.flapping && (
          <WingVortices
            object={ship.root}
            wingtips={ship.spec.wingtips}
            strength={() => vortexStrength({ turnRate: flight.current.turnSpeed * 1.7, speed: flight.current.speed, boost: game.player.boost })}
          />
        )}
      </group>
    </>
  );
}
