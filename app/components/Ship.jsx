'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fireBolt, playerBolts } from './bolts.js';
import Afterburner from './Afterburner.jsx';
import EngineGlow from './EngineGlow.jsx';
import { vortexStrength } from './vortices.js';
import WingVortices from './WingVortices.jsx';
import { ownCapital } from './capitals.js';
import { lock } from './missiles.js';
import { cloudDensity, cloudTransmittance } from './cloudField.js';
import { game, killPlayer, PLAYER_BOLT_SPEED } from './game.js';
import { insideCapital } from './hull.js';
import { CLOUD } from './cloudParams.js';
import { terrainHeight } from './terrain.js';
import { FLEET } from './modes.js';
import { initAudio, playLaser, updateEngine, updateListener } from './sfx.js';
import { SHIP_CLASSES } from './classes.js';
import { createShip, setEngineIntensity, SHIP_MODEL_URLS } from './shipModel.js';
import { SUN_DIR } from './sky.js';
import { applyLook, autoLevel, canLevel, DODGE_COOLDOWN, DODGE_SPEED, DODGE_TIME, dodgePhase, THROTTLE_RATE, throttleSpeed, turnFactor, updateRoll } from './flight.js';
import { settings } from './settings.js';

const START = new THREE.Vector3(0, 60, 0);
const CAMERA_OFFSET = new THREE.Vector3(0, 3.0, -15);
const LOOK_AHEAD = new THREE.Vector3(0, 1.8, 30);
const BASE_FOV = 60;
const CONVERGE_DISTANCE = 300;
const MOUSE_SENSITIVITY = 0.0022;
const KEY_RATE = 1.3;
const ZOOM_FOV = 34;
const TAP_TIME = 0.25;
const AIM_ASSIST_COS = Math.cos(THREE.MathUtils.degToRad(10));
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const forward = new THREE.Vector3();
const aimForward = new THREE.Vector3();
const shipRight = new THREE.Vector3();
const frameUp = new THREE.Vector3();
const offset = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const shot = new THREE.Vector3();
const qVisualPitch = new THREE.Quaternion();
const qVisualRoll = new THREE.Quaternion();

const spawnPos = new THREE.Vector3();
const spawnDir = new THREE.Vector3();
const spawnQuat = new THREE.Quaternion();
const spawnMatrix = new THREE.Matrix4();
const homeQuat = new THREE.Quaternion();
const ORIGIN = new THREE.Vector3();
const probe = new THREE.Vector3();

const pathDir = new THREE.Vector3();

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

function spawnPoint(mode, current) {
  if (mode === 'fleet') {
    const home = ownCapital(game.player.team);
    if (!home) return false;
    spawnPos.copy(home.spawn);
    spawnPos.x += (Math.random() - 0.5) * 600;
    spawnDir.copy(home.facing);
  } else {
    const base = current || START;
    for (let i = 0; i < 40; i++) {
      const sx = base.x + (Math.random() - 0.5) * 3000;
      const sz = base.z + (Math.random() - 0.5) * 3000;
      const ground = terrainHeight(sx, sz);
      spawnPos.set(sx, Math.max(ground + 700, 1500 + Math.random() * 600), sz);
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

export default function Ship({ classId = 'fighter', mode = 'ffa' }) {
  const group = useRef(null);
  const keys = useRef({});
  const cls = SHIP_CLASSES[classId] || SHIP_CLASSES.fighter;
  const gltf = useGLTF(SHIP_MODEL_URLS[cls.id] || SHIP_MODEL_URLS.fighter, false, true);
  const ship = useMemo(() => createShip(cls.id, 'player', { shadows: true, source: gltf.scene }), [cls.id, gltf.scene]);
  const flight = useRef(null);
  if (!flight.current) {
    const start = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, Math.atan2(SUN_DIR.x, SUN_DIR.z) - 0.35, 0, 'YXZ'));
    flight.current = {
      aimTarget: start.clone(),
      aim: start.clone(),
      quat: start.clone(),
      turnSpeed: 0,
      camQuat: start.clone(),
      prevQuat: start.clone(),
      pitchRate: 0,
      roll: 0,
      rollRate: 0,
      lastRollInput: -10,
      speed: 70,
      ready: false,
      nextShot: 0,
      gun: 0,
      lastPitchInput: -10,
      dodgeAt: -10,
      dodgeDir: 1,
      look: 0,
      zoomAt: 0,
    };
  }

  useEffect(() => {
    const down = (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && !game.paused) e.preventDefault();
      if (!e.repeat && !game.paused) {
        if (e.code === 'KeyQ') game.input.missile = true;
        if (e.code === 'KeyF') game.input.flare = true;
        if (e.code === 'Space') game.input.dodge = true;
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
      if (e.button === 2) {
        game.input.zoom = true;
        flight.current.zoomAt = game.time;
      }
    };
    const menu = (e) => e.preventDefault();
    const release = (e) => {
      if (e.button === 0) game.input.firing = false;
      if (e.button === 2 && game.input.zoom) {
        game.input.zoom = false;
        if (!game.paused && (lock.locked || game.time - flight.current.zoomAt < TAP_TIME)) game.input.missile = true;
      }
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
    window.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    window.addEventListener('mousemove', move);
    window.addEventListener('blur', blur);
    window.addEventListener('contextmenu', menu);
    return () => {
      window.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release);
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

    if (!f.ready || (player.dead && t >= player.respawnAt && !game.result)) {
      if (!spawnPoint(mode, f.ready ? g.position : null)) return;
      g.position.copy(spawnPos);
      f.aimTarget.copy(spawnQuat);
      f.aim.copy(spawnQuat);
      f.quat.copy(spawnQuat);
      f.camQuat.copy(spawnQuat);
      f.turnSpeed = 0;
      f.rollRate = 0;
      f.roll = 0;
      f.lastRollInput = -10;
      f.speed = cls.speed;
      f.dodgeAt = -10;
      f.look = 0;
      player.throttle = 0.5;
      player.zoom = 0;
      player.dead = false;
      player.alive = true;
      player.shield = 1;
      player.lastHit = -10;
      game.input.look.dx = 0;
      game.input.look.dy = 0;
      f.ready = true;
    }
    g.visible = !player.dead;
    if (player.dead) {
      game.input.look.dx = 0;
      game.input.look.dy = 0;
      offset.set(Math.cos(t * 0.3) * 60, 25, Math.sin(t * 0.3) * 60);
      camera.position.copy(g.position).add(offset);
      camera.up.set(0, 1, 0);
      camera.lookAt(g.position);
      camera.updateMatrixWorld();
      updateListener(camera);
      player.velocity.set(0, 0, 0);
      game.input.missile = false;
      game.input.flare = false;
      game.input.dodge = false;
      updateEngine(0, 0, false);
      return;
    }

    const look = game.input.look;
    player.zoom = damp(player.zoom, game.input.zoom && !k.KeyC ? 1 : 0, 10, dt);
    const sensitivity = MOUSE_SENSITIVITY * settings.sensitivity * (1 - 0.5 * player.zoom);
    let yaw = -look.dx * sensitivity;
    let pitch = look.dy * sensitivity * (settings.invertY ? -1 : 1);
    look.dx = 0;
    look.dy = 0;
    if (k.ArrowLeft) yaw += KEY_RATE * dt;
    if (k.ArrowRight) yaw -= KEY_RATE * dt;
    if (k.ArrowUp) pitch -= KEY_RATE * dt;
    if (k.ArrowDown) pitch += KEY_RATE * dt;
    if (Math.abs(pitch) > 1e-4) f.lastPitchInput = t;
    const rollInput = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    if (game.input.dodge) {
      game.input.dodge = false;
      if (t - f.dodgeAt > DODGE_COOLDOWN) {
        f.dodgeAt = t;
        f.dodgeDir = rollInput || (f.roll >= 0 ? 1 : -1);
      }
    }
    if (rollInput !== 0) f.lastRollInput = t;

    applyLook(f.aimTarget, yaw, pitch);
    updateRoll(f, rollInput, cls.id, dt);
    if (canLevel(f, t)) autoLevel(f.aimTarget, dt);
    if (mode === 'fleet' && !FLEET.bounds.containsPoint(g.position)) {
      spawnMatrix.lookAt(spawnDir.copy(g.position).multiplyScalar(-1).normalize(), ORIGIN, Y_AXIS);
      homeQuat.setFromRotationMatrix(spawnMatrix);
      f.aimTarget.slerp(homeQuat, Math.min(1, dt * 0.9));
    }
    f.aimTarget.normalize();
    f.aim.slerp(f.aimTarget, 1 - Math.exp(-dt * 22));

    f.prevQuat.copy(f.quat);
    const angle = f.quat.angleTo(f.aim);
    f.turnSpeed = damp(f.turnSpeed, Math.min(cls.turn * turnFactor(player.throttle, player.boost), angle * 4.2), 9, dt);
    f.quat.rotateTowards(f.aim, f.turnSpeed * dt);
    f.quat.normalize();

    forward.copy(Z_AXIS).applyQuaternion(f.quat);
    aimForward.copy(Z_AXIS).applyQuaternion(f.aim);
    shipRight.set(-1, 0, 0).applyQuaternion(f.quat);
    frameUp.copy(Y_AXIS).applyQuaternion(f.quat);

    const lateral = aimForward.dot(shipRight);
    const vertical = aimForward.dot(frameUp);
    f.roll = damp(f.roll, THREE.MathUtils.clamp(lateral * 3, -0.85, 0.85), 5.5, dt);
    f.pitchRate = damp(f.pitchRate, THREE.MathUtils.clamp(vertical * 4, -1, 1), 5, dt);

    const boosting = !!(k.ShiftLeft || k.ShiftRight) && !game.input.zoom;
    player.throttle = THREE.MathUtils.clamp(player.throttle + ((k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0)) * THROTTLE_RATE * dt, 0, 1);
    const targetSpeed = boosting ? cls.boost : throttleSpeed(cls, player.throttle);
    f.speed = damp(f.speed, targetSpeed, boosting ? 2.2 : 1.6, dt);
    updateEngine(f.speed / cls.boost, player.boost, !game.paused);
    game.player.boost = damp(game.player.boost, boosting ? 1 : 0, 3, dt);
    setEngineIntensity('player', 0.25 + player.throttle * 0.3 + game.player.boost * 1.3);

    g.position.addScaledVector(forward, f.speed * dt);
    const dodging = t - f.dodgeAt < DODGE_TIME;
    const dodge = dodging ? dodgePhase(t - f.dodgeAt) : null;
    if (dodge) g.position.addScaledVector(shipRight, f.dodgeDir * dodge.push * DODGE_SPEED * dt);
    qVisualPitch.setFromAxisAngle(X_AXIS, -f.pitchRate * 0.18);
    qVisualRoll.setFromAxisAngle(Z_AXIS, f.roll + (dodge ? dodge.angle * f.dodgeDir : 0));
    g.quaternion.copy(f.quat).multiply(qVisualPitch).multiply(qVisualRoll);

    player.position.copy(g.position);
    if (mode !== 'fleet' && dt > 0 && g.position.y < terrainHeight(g.position.x, g.position.z) + 1.5) {
      killPlayer();
      return;
    }
    if (mode === 'fleet' && dt > 0 && insideCapital(g.position, 3)) {
      killPlayer();
      return;
    }
    player.armor = cls.armor;
    player.drop.copy(ship.spec.drop);
    player.hitRadius = cls.hitRadius * 0.6;
    player.hit = ship.spec.hit;
    player.hitQuat.copy(g.quaternion);
    player.quaternion.copy(f.quat);
    player.forward.copy(forward);
    player.aim.copy(aimForward);
    player.velocity.copy(forward).multiplyScalar(f.speed);
    if (t - player.lastHit > 3) player.shield = Math.min(1, player.shield + dt * 0.05 * (cls.regen || 1));

    if (game.input.firing && !game.paused && t >= f.nextShot) {
      f.nextShot = t + cls.fireInterval;
      const muzzles = ship.spec.muzzles;
      f.gun = (f.gun + 1) % muzzles.length;
      muzzle.copy(muzzles[f.gun]).applyQuaternion(g.quaternion).add(g.position);
      const dir = forward.dot(aimForward) > AIM_ASSIST_COS ? aimForward : forward;
      aimPoint.copy(g.position).addScaledVector(dir, CONVERGE_DISTANCE);
      shot.subVectors(aimPoint, muzzle).normalize();
      if (cls.spread) shot.x += (Math.random() - 0.5) * cls.spread, (shot.y += (Math.random() - 0.5) * cls.spread), (shot.z += (Math.random() - 0.5) * cls.spread);
      fireBolt(playerBolts, muzzle, shot, (cls.boltSpeed || PLAYER_BOLT_SPEED) + f.speed, 1.6, -1, cls.laserDamage, cls.boltSize);
      playLaser(false, null, cls.boltSize);
    }

    const camRate = 5 + 4 * Math.min(1, Math.abs(f.rollRate) / 3);
    f.camQuat.slerp(f.aim, 1 - Math.exp(-dt * camRate));

    offset.copy(CAMERA_OFFSET).multiplyScalar(cls.cameraScale * (1 + 0.12 * player.boost - 0.25 * player.zoom)).applyQuaternion(f.camQuat);
    if (k.KeyC) offset.addScaledVector(aimForward, -2 * offset.dot(aimForward));
    camera.position.copy(g.position).add(offset);
    camera.up.copy(Y_AXIS).applyQuaternion(f.camQuat);
    lookTarget.copy(LOOK_AHEAD).multiplyScalar(cls.cameraScale).applyQuaternion(f.camQuat).add(g.position);
    if (k.KeyC) lookTarget.copy(g.position).multiplyScalar(2).sub(camera.position).addScaledVector(camera.up, 4 * cls.cameraScale);
    camera.lookAt(lookTarget);
    camera.rotateZ(-f.roll * 0.08);
    const shake = Math.max(0, 1 - (t - player.lastHit) / 0.3) + player.boost * 0.08;
    if (shake > 0 && dt > 0) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.6;
      camera.position.y += (Math.random() - 0.5) * shake * 0.6;
    }

    camera.updateMatrixWorld();
    updateListener(camera);

    const fov = THREE.MathUtils.lerp(BASE_FOV + (f.speed - cls.speed) * 0.08, ZOOM_FOV, player.zoom);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return (
    <group ref={group}>
      <primitive object={ship.root} />
      {ship.spec.engines.map((o, i) => (
        <EngineGlow key={`${cls.id}-${i}`} color="#7fd4ff" intensity={0.8} size={cls.id === 'gunship' ? 3 : 1.6} offset={o} boost />
      ))}
      <Afterburner engines={ship.spec.engines} classId={cls.id} boost={() => (game.player.dead ? 0 : game.player.boost)} light />
      {mode !== 'fleet' && (
        <WingVortices
          object={ship.root}
          wingtips={ship.spec.wingtips}
          strength={() => vortexStrength({ turnRate: flight.current.turnSpeed, speed: flight.current.speed, boost: game.player.boost })}
        />
      )}
    </group>
  );
}
