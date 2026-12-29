'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { beginAir, endAir, restAir, skyWish, stepAir, wakeAir } from './airLink.js';
import { air } from './airState.js';
import Base from './Base.jsx';
import Bombs from './Bombs.jsx';
import { clearBolts } from './bolts.js';
import { clearBombs } from './bombs.js';
import Capitals from './Capitals.jsx';
import { clearCraters } from './craters.js';
import DamageSmoke from './DamageSmoke.jsx';
import Effects from './Effects.jsx';
import Enemies from './Enemies.jsx';
import Explosions from './Explosions.jsx';
import { explosions } from './explosions.js';
import Flares from './Flares.jsx';
import { clearFlares } from './flares.js';
import FlightHelp from './FlightHelp.jsx';
import FrameClock from './FrameClock.jsx';
import { game, resetGame } from './game.js';
import Hud from './Hud.jsx';
import HudSync from './HudSync.jsx';
import Infantry from './Infantry.jsx';
import InfantryHud from './InfantryHud.jsx';
import { battle, rollBattle, setBattle } from './infantryMaps.js';
import Lasers from './Lasers.jsx';
import Lightning from './Lightning.jsx';
import { raiseProgress } from './loading.js';
import MapPanel from './MapPanel.jsx';
import { clearMissiles, lock as missileLock, missiles } from './missiles.js';
import Missiles from './Missiles.jsx';
import NavLights from './NavLights.jsx';
import { pauseRemote, remote, resumeRemote, staleRemote } from './netBattle.js';
import { findBattle, findSky, releaseBattle } from './netClient.js';
import { net } from './netState.js';
import { clearOrdnance } from './ordnance.js';
import Ordnance from './Ordnance.jsx';
import PerfGovernor from './PerfGovernor.jsx';
import { countMatch, earn } from './profile.js';
import { race } from './race.js';
import Race from './Race.jsx';
import RaceHud from './RaceHud.jsx';
import Rain from './Rain.jsx';
import ResultScreen from './ResultScreen.jsx';
import { field } from './infantry.js';
import { playerName, QUALITY, settings } from './settings.js';
import { clearSounds, endSounds, initAudio, suspendAudio, updateEngine } from './sfx.js';
import Ship from './Ship.jsx';
import SkyEnvironment from './SkyEnvironment.jsx';
import SpaceSky from './SpaceSky.jsx';
import SpeedLines from './SpeedLines.jsx';
import { atmosphere, flashes } from './storm.js';
import SunLight from './SunLight.jsx';
import Terrain from './Terrain.jsx';
import Weather from './Weather.jsx';
import { resetWeather } from './weather.js';
import { fetchWorld } from './worldFiles.js';

const GOALS = {
  race: 'Fly through all 20 gates in order.',
  fleet: 'Get your bombers to the enemy ship seven times.',
  assault: 'Destroy the defenses, then the command bunker.',
};
const WARM_FRAMES = 3;

function CameraSetup({ mode, onFoot }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    camera.near = onFoot ? 0.16 : mode === 'fleet' ? 0.5 : 1;
    camera.far = mode === 'fleet' ? 60000 : 180000;
    camera.updateProjectionMatrix();
  }, [camera, mode, onFoot]);
  return null;
}

function GroundWorld({ shipClass, quality, onFoot, onLost, onStale }) {
  return (
    <>
      <CameraSetup mode="ground" onFoot={onFoot} />
      <Weather />
      <SunLight mode="ground" quality={quality} onFoot={onFoot} />
      <SkyEnvironment mode="ground" />
      <Suspense fallback={null}>
        <Terrain />
        {!onFoot && <Ship classId={shipClass} mode="ground" />}
        <Infantry live={onFoot} shipClass={shipClass} quality={quality} onLost={onLost} onStale={onStale} />
      </Suspense>
      <Explosions />
      <Lightning />
      <Rain quality={quality} />
      <Effects mode="ground" />
    </>
  );
}

function AirSync() {
  useFrame(stepAir);
  return null;
}

function World({ mode, shipClass, quality, onFoot, onLost, onStale }) {
  const fleet = mode === 'fleet';
  if (mode === 'ground') return <GroundWorld shipClass={shipClass} quality={quality} onFoot={onFoot} onLost={onLost} onStale={onStale} />;
  return (
    <>
      <CameraSetup mode={mode} />
      {air.on && <AirSync />}
      {!fleet && <Weather />}
      <SunLight mode={mode} quality={quality} />
      <SkyEnvironment mode={mode} />
      {fleet && <SpaceSky />}
      <Suspense fallback={null}>
        {fleet && <Capitals />}
        {!fleet && <Terrain />}
        {!fleet && <Base mode={mode} />}
        <Ship classId={shipClass} mode={mode} />
        <Enemies mode={mode} />
      </Suspense>
      {mode === 'race' && <Race />}
      <Lasers />
      <Missiles />
      <Flares />
      <Ordnance />
      <Bombs />
      <Explosions />
      <SpeedLines />
      <DamageSmoke />
      <HudSync />
      {!fleet && <Lightning />}
      {!fleet && <Rain quality={quality} />}
      {!fleet && <NavLights />}
      <Effects mode={mode} />
    </>
  );
}

function Warmup({ onShown }) {
  const frames = useRef(0);
  useFrame(() => {
    if (!game.ready || frames.current > WARM_FRAMES) return;
    frames.current += 1;
    if (frames.current > WARM_FRAMES) onShown();
  });
  return null;
}

function FrozenRefresh({ frozen, quality }) {
  const advance = useThree((s) => s.advance);
  const clock = useThree((s) => s.clock);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const last = useRef(null);

  useEffect(() => {
    const key = `${size.width}x${size.height}@${dpr}:${quality}`;
    const changed = last.current !== null && last.current !== key;
    last.current = key;
    if (!frozen || !changed) return;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => advance(clock.elapsedTime + 0.001));
    });
    return () => cancelAnimationFrame(id);
  }, [advance, clock, size, dpr, quality, frozen]);

  return null;
}

function resetAll(mode) {
  clearSounds();
  resetGame(mode);
  resetWeather();
  clearBolts();
  for (const m of missiles) m.active = false;
  clearOrdnance();
  clearBombs();
  clearCraters();
  for (const x of explosions) x.active = false;
  for (const f of flashes) f.intensity = 0;
  atmosphere.flash = 0;
  missileLock.target = null;
  missileLock.progress = 0;
  missileLock.locked = false;
  clearMissiles();
  clearFlares();
}

let overKey = -1;

function startGround(info) {
  net.role = info ? 'client' : 'solo';
  net.side = 0;
  net.applying = false;
  if (!info) {
    rollBattle(settings.task);
    return;
  }
  remote.key = info.key;
  setBattle(info.map, info.task, { seed: info.seed, mirror: info.mirror });
}

function newMatch(mode, info, onLost) {
  resetAll(mode);
  if (mode !== 'ground' && info) beginAir(info, onLost);
  if (mode === 'ground') startGround(info);
  game.ready = false;
}

function leaders() {
  const { me } = field;
  return field.soldiers
    .filter((s) => s.downs > 0 || s === me)
    .sort((a, b) => b.downs - a.downs || (b === me ? 1 : 0) - (a === me ? 1 : 0))
    .slice(0, 5)
    .map((s) => ({ id: s.id, name: s === me ? playerName() : s.human || (s.team === me.team ? 'Your soldier' : 'Enemy soldier'), mine: s === me, friend: s.team === me.team, downs: s.downs }));
}

function summary(outcome, mode) {
  return {
    outcome,
    kills: game.kills,
    coins: game.earned,
    board: mode === 'ground' ? leaders() : null,
    race: mode === 'race' ? { place: race.place, time: race.time, best: race.best, record: race.record, standings: race.standings } : null,
  };
}

function goalOf(mode) {
  if (mode === 'ground') return `${battle.mission.name}, ${battle.map.name}. ${battle.mission.order}`;
  return game.mission?.text || GOALS[mode] || null;
}

export default function GameWorld({ mode, match, phase, ready, shown, mapOpen, result, shipClass, quality, info, warning, onReady, onShown, onMap, onResult, onAgain, onGarage, onMainMenu, onLost, onStale }) {
  const [live, setLive] = useState(0);
  const handlers = useRef(null);
  const shipClassRef = useRef(shipClass);
  const playing = phase === 'playing';
  const running = playing && ready && !mapOpen;
  const frozen = !playing;
  const onFoot = mode === 'ground' && ready;
  const maxDpr = QUALITY[quality].dpr;

  useLayoutEffect(() => {
    handlers.current = { onReady, onMap, onResult, onLost, onStale };
    shipClassRef.current = shipClass;
  });

  useLayoutEffect(() => {
    const { online } = settings;
    const sky = online && mode !== 'ground';
    const search = sky ? findSky(skyWish(mode, shipClassRef.current)) : online ? findBattle(overKey) : null;
    let dropped = false;
    if (online) {
      game.paused = true;
      search.promise.then(
        (info) => {
          if (dropped) return;
          newMatch(mode, info, (message) => handlers.current.onLost(message));
          setLive(match);
        },
        (error) => {
          if (!dropped) handlers.current.onLost(error.message);
        },
      );
    } else newMatch(mode);
    game.onReady = () => {
      raiseProgress(1);
      handlers.current.onReady();
    };
    game.onMap = () => handlers.current.onMap(true);
    game.onAward = earn;
    game.onResult = (outcome) => {
      if (net.role === 'client') overKey = remote.key;
      if (air.on && air.host) air.close();
      countMatch(outcome);
      handlers.current.onResult(summary(outcome, mode));
    };
    info.current = () => ({ earned: game.earned || 0, goal: goalOf(mode) });
    if (!online) setLive(match);
    return () => {
      dropped = true;
      search?.cancel();
      if (sky) endAir();
      else if (online) releaseBattle();
      game.onReady = null;
      game.onMap = null;
      game.onAward = null;
      game.onResult = null;
      info.current = null;
    };
  }, [mode, match, info]);

  useEffect(() => {
    if (!air.on || live !== match || !ready) return;
    if (phase === 'pause') restAir();
    else if (phase === 'playing') wakeAir();
  }, [phase, live, match, ready]);

  useEffect(() => {
    if (net.role !== 'client' || live !== match || !ready) return;
    if (phase === 'pause') pauseRemote();
    else if (phase === 'playing' && staleRemote()) handlers.current.onStale();
    else if (phase === 'playing') resumeRemote();
  }, [phase, live, match, ready]);

  useEffect(() => fetchWorld(mode, shipClass), [mode, shipClass]);

  useEffect(() => {
    game.playerClass = shipClass;
  }, [shipClass]);

  useEffect(() => {
    game.paused = !running;
    if (mapOpen) {
      game.input.firing = false;
      game.input.zoom = false;
      updateEngine(0, 0, false);
    }
    if (playing) {
      initAudio();
      return;
    }
    game.input.firing = false;
    updateEngine(0, false, false);
    if (phase === 'pause') suspendAudio();
    else endSounds();
  }, [phase, playing, running, mapOpen]);

  useEffect(() => {
    if (!playing) return;
    game.input.look.dx = 0;
    game.input.look.dy = 0;
  }, [playing]);

  useEffect(
    () => () => {
      game.paused = true;
      game.input.firing = false;
      updateEngine(0, false, false);
      endSounds();
    },
    [],
  );

  return (
    <>
      <Canvas
        flat
        shadows="percentage"
        frameloop={frozen ? 'never' : 'always'}
        dpr={[Math.min(1, maxDpr), maxDpr]}
        gl={{ antialias: false, stencil: false, powerPreference: 'high-performance' }}
        camera={{ fov: 60, near: 0.5, far: 12000, position: [0, 60, -12] }}
      >
        <FrameClock />
        {live === match && <World key={match} mode={mode} shipClass={shipClass} quality={quality} onFoot={onFoot} onLost={onLost} onStale={onStale} />}
        {live === match && <Warmup key={`warm-${match}`} onShown={onShown} />}
        <PerfGovernor quality={quality} />
        <FrozenRefresh frozen={frozen} quality={quality} />
      </Canvas>
      {live === match && (
        <>
          <div className={playing && shown && !mapOpen ? '' : 'invisible opacity-0'}>
            {mode === 'ground' ? <InfantryHud key={`foot-${match}`} /> : <Hud key={`hud-${match}`} mode={mode} />}
            {mode === 'race' && <RaceHud key={`race-${match}`} />}
          </div>
          <FlightHelp key={`help-${match}`} playing={playing && shown && !mapOpen} mode={mode} shipClass={shipClass} />
          <MapPanel mode={mode} open={playing && ready && mapOpen && mode !== 'ground'} onClose={() => onMap(false)} />
        </>
      )}
      {phase === 'result' && result && <ResultScreen mode={mode} result={result} warning={warning} onAgain={onAgain} onGarage={onGarage} onMainMenu={onMainMenu} />}
    </>
  );
}
