'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { dressPilot, emptySeat, readSeats, updatePuppet, watchSeats } from './airLink.js';
import { air, puppet, SEATS } from './airState.js';
import { updateCollisions } from './collisions.js';
import { arena, createEnemy, updateArena, updateEnemy } from './enemies.js';
import Afterburner from './Afterburner.jsx';
import EngineGlow from './EngineGlow.jsx';
import { game } from './game.js';
import { ASSAULT, FFA_LINEUP, FLEET, RACE_LINEUP } from './modes.js';
import { ENEMY_PAINTS } from './paint.js';
import { updateRace } from './race.js';
import { updateRacer } from './raceAi.js';
import { createShipLod, DETAIL_DISTANCE, LOD_DISTANCE, SHIP_LOD_URLS } from './shipLod.js';
import { createShip, lodColors, paletteColor, scaleHitShape, SHIP_MODEL_URLS } from './shipModel.js';
import { setupTactics, updateTactics } from './tactics.js';
import { vortexStrength } from './vortices.js';
import WingVortices from './WingVortices.jsx';

const HEAVY_SCALE = 3;
const motion = { time: 0, dt: 0, throttle: 0.6, boost: 0, bank: 0, pitch: 0 };
const CLASS_IDS = Object.keys(SHIP_MODEL_URLS);
const URLS = [...CLASS_IDS.map((id) => SHIP_MODEL_URLS[id]), ...CLASS_IDS.map((id) => SHIP_LOD_URLS[id])];

function enemyBoost(i) {
  const e = game.enemies[i];
  if (!e || !e.alive) return 0;
  return 0.1 + 0.75 * e.boost;
}

function enemyVortex(i) {
  const e = game.enemies[i];
  if (!e || !e.alive) return 0;
  return vortexStrength({ turnRate: e.turnRate || 0, speed: e.speed, boost: e.boost });
}

const FRIEND_GLOW = '#5ab8ff';
const FOE_GLOW = '#ff5a2a';
const SEAT_PAINT = { primary: '#dfe6ea', secondary: '#c8472b', pattern: 'stripes' };
const teamOfSeat = (mode, card) => (mode === 'fleet' || mode === 'assault' ? (card.side === air.side ? 0 : 1) : 100 + air.first + card.seat);

function pilotShip(card, mode, gltfs) {
  const team = teamOfSeat(mode, card);
  const paint = card.jet.paint || SEAT_PAINT;
  const palette = team === 0 ? 'ally' : 'enemy';
  const at = CLASS_IDS.indexOf(card.cls);
  const built = createShip(card.cls, palette, { source: gltfs[at].scene, paint });
  const lod = createShipLod(card.cls, `${palette}-${paint.primary}-${paint.secondary}`, gltfs[CLASS_IDS.length + at].scene, lodColors(palette, paint, card.cls));
  return { cls: card.cls, palette, team, role: 'fighter', card, ...built, lod, anchor: new THREE.Object3D(), engines: built.spec.engines };
}

function usePilots(mode, gltfs) {
  const seats = useSyncExternalStore(watchSeats, readSeats, readSeats);
  const kept = useRef(new Map());
  return useMemo(() => {
    const crew = seats.map((card, i) => {
      if (!card) {
        kept.current.delete(i);
        return null;
      }
      if (kept.current.get(i)?.card !== card) kept.current.set(i, pilotShip(card, mode, gltfs));
      return kept.current.get(i);
    });
    return air.on ? crew : [];
  }, [seats, mode, gltfs]);
}

function roster(mode) {
  if (mode === 'fleet' && air.side) return sides(mode).map((r) => ({ ...r, team: 1 - r.team, palette: r.team ? 'ally' : 'enemy' }));
  return sides(mode);
}

function sides(mode) {
  if (mode === 'assault') {
    return [
      ...ASSAULT.allies.map((cls) => ({ cls, palette: 'ally', team: 0, role: 'fighter' })),
      ...ASSAULT.defenders.map((cls) => ({ cls, palette: 'enemy', team: 1, role: 'fighter' })),
    ];
  }
  if (mode !== 'fleet') return (mode === 'race' ? RACE_LINEUP : FFA_LINEUP).map((cls, i) => ({ cls, palette: 'enemy', team: 100 + i, role: 'fighter' }));
  const list = [];
  FLEET.lineup.forEach((cls) => list.push({ cls, palette: 'ally', team: 0, role: 'fighter' }));
  FLEET.lineup.forEach((cls) => list.push({ cls, palette: 'enemy', team: 1, role: 'fighter' }));
  for (const team of [0, 1]) {
    for (let k = 0; k < FLEET.heavyPerTeam; k++) list.push({ cls: 'bomber', palette: team === 0 ? 'ally' : 'enemy', team, role: 'heavy' });
  }
  return list;
}

export default function Enemies({ mode = 'ffa' }) {
  const groups = useRef([]);
  const banks = useRef([]);
  const details = useRef([]);
  const bombMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b2f36', metalness: 0.8, roughness: 0.35 }), []);
  const gltfs = useGLTF(URLS, false, true);
  const herd = useMemo(
    () =>
      roster(mode).map((r, index) => {
        const paint = (mode === 'ffa' || mode === 'race') && r.role !== 'heavy' ? ENEMY_PAINTS[(index * 3 + Math.floor(index / 8)) % ENEMY_PAINTS.length] : null;
        const built = createShip(r.cls, r.palette, { source: gltfs[CLASS_IDS.indexOf(r.cls)].scene, paint });
        const lod = createShipLod(
          r.cls,
          paint ? `${r.palette}-${paint.primary}-${paint.secondary}` : r.palette,
          gltfs[CLASS_IDS.length + CLASS_IDS.indexOf(r.cls)].scene,
          paint ? lodColors(r.palette, paint, r.cls) : paletteColor(r.palette),
        );
        if (r.role === 'heavy') {
          lod.scale.setScalar(HEAVY_SCALE);
          built.root.scale.setScalar(HEAVY_SCALE);
          const bomb = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 2.4, 6, 12).rotateX(Math.PI / 2), bombMaterial);
          bomb.position.set(0, -1.35, -0.6);
          built.root.add(bomb);
          built.spec = { ...built.spec, hit: scaleHitShape(built.spec.hit, HEAVY_SCALE) };
        }
        return { ...r, ...built, lod, anchor: new THREE.Object3D(), engines: built.spec.engines.map((o) => o.map((v) => v * (r.role === 'heavy' ? HEAVY_SCALE : 1))) };
      }),
    [mode, bombMaterial, gltfs],
  );

  const pilots = usePilots(mode, gltfs);
  const ships = useMemo(() => [...herd, ...pilots], [herd, pilots]);

  useEffect(() => {
    game.enemies = herd.map((ship, i) => createEnemy(i, ship.cls, ship.spec, { team: ship.team, role: ship.role }));
    if (air.on) {
      for (let i = 0; i < SEATS; i++) {
        const e = createEnemy(air.first + i);
        emptySeat(e);
        game.enemies.push(e);
      }
    }
    arena.ready = false;
    setupTactics();
    return () => {
      game.enemies = [];
    };
  }, [herd]);

  useEffect(() => {
    pilots.forEach((ship, i) => {
      const e = game.enemies[herd.length + i];
      if (!e) return;
      if (!ship) {
        if (e.seated) emptySeat(e);
      } else if (e.card !== ship.card) {
        e.card = ship.card;
        e.team = ship.team;
        dressPilot(e, ship.card, ship.spec);
      }
    });
  }, [pilots, herd]);

  useFrame(({ camera }, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    const racing = mode === 'race';
    if (racing) updateRace(dt);
    else if (dt > 0) {
      updateArena(dt);
      if (!air.on || air.host) updateTactics();
    }
    game.enemies.forEach((enemy, i) => {
      if (puppet(enemy)) updatePuppet(enemy, dt);
      else if (racing) updateRacer(enemy, dt);
      else updateEnemy(enemy, dt);
      const group = groups.current[i];
      const bank = banks.current[i];
      if (group) {
        group.visible = enemy.alive;
        if (dt > 0) enemy.turnRate = THREE.MathUtils.damp(enemy.turnRate || 0, enemy.role === 'heavy' ? 0 : Math.max(0, enemy.pull) * 1.7, 6, dt);
        group.position.copy(enemy.position);
        group.quaternion.copy(enemy.quaternion);
      }
      if (bank) {
        if (enemy.maneuver) bank.rotation.set(enemy.pose.pitch, enemy.pose.yaw, enemy.pose.roll, 'YXZ');
        else bank.rotation.set(0, 0, enemy.role === 'heavy' ? enemy.roll : 0);
      }
      const ship = ships[i];
      if (enemy.alive && ship) {
        const reach = enemy.role === 'heavy' ? HEAVY_SCALE : 1;
        const d = (enemy.position.distanceTo(camera.position) * (camera.fov / 60)) / reach;
        const far = d > LOD_DISTANCE * (ship.lod.visible ? 0.92 : 1.08);
        ship.lod.visible = far;
        ship.root.visible = !far;
        if (ship.animate && !far) {
          motion.time = game.time + i * 1.7;
          motion.dt = dt;
          motion.throttle = 0.6;
          motion.boost = enemy.boost || 0;
          motion.bank = enemy.roll;
          ship.animate(motion);
        }
        const detail = details.current[i];
        if (detail) detail.visible = d < DETAIL_DISTANCE;
      }
    });
    if (!racing) updateCollisions(dt);
  });

  return ships.map((ship, i) => {
    if (!ship) return null;
    const scale = ship.role === 'heavy' ? HEAVY_SCALE : 1;
    const glow = mode === 'race' ? '#8fc8ff' : ship.team === 0 ? FRIEND_GLOW : FOE_GLOW;
    return (
      <group
        key={ship.card ? `${i}-${ship.root.uuid}` : i}
        visible={false}
        ref={(el) => {
          groups.current[i] = el;
        }}
      >
        <group
          ref={(el) => {
            banks.current[i] = el;
          }}
        >
          <primitive object={ship.root} />
          <primitive object={ship.lod} />
          <primitive object={ship.anchor} />
          {ship.spec.engines.map((o, j) => (
            <EngineGlow
              key={j}
              color={glow}
              intensity={mode === 'race' ? 2 : 6}
              size={(mode === 'race' ? 2.4 : 5) * scale}
              offset={o.map((v) => v * scale)}
            />
          ))}
          <group
            ref={(el) => {
              details.current[i] = el;
            }}
          >
            <Afterburner engines={ship.engines} classId={ship.cls} scale={scale} boost={() => enemyBoost(i)} />
          </group>
          {ship.cls !== 'orni' && <WingVortices object={ship.anchor} wingtips={ship.spec.wingtips} strength={() => enemyVortex(i)} />}
        </group>
      </group>
    );
  });
}
