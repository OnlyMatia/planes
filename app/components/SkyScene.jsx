'use client';

import { useGLTF, useTexture } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Base from './Base.jsx';
import Bombs from './Bombs.jsx';
import { clearBombs } from './bombs.js';
import { clearCraters } from './craters.js';
import { clearBolts } from './bolts.js';
import { CAPITAL_MODEL_URLS, TURRET_MODEL_URLS } from './capitalModel.js';
import Capitals from './Capitals.jsx';
import Effects from './Effects.jsx';
import Enemies from './Enemies.jsx';
import ExitScreen from './ExitScreen.jsx';
import DamageSmoke from './DamageSmoke.jsx';
import Explosions from './Explosions.jsx';
import { explosions } from './explosions.js';
import Flares from './Flares.jsx';
import { clearFlares } from './flares.js';
import FlightHelp from './FlightHelp.jsx';
import { game, resetGame } from './game.js';
import Hud from './Hud.jsx';
import HudSync from './HudSync.jsx';
import Infantry from './Infantry.jsx';
import InfantryHud from './InfantryHud.jsx';
import Lasers from './Lasers.jsx';
import Lightning from './Lightning.jsx';
import MainMenu from './MainMenu.jsx';
import MapPanel from './MapPanel.jsx';
import { FrozenRefresh, MenuCamera } from './MenuCamera.jsx';
import Missiles from './Missiles.jsx';
import { clearOrdnance } from './ordnance.js';
import Ordnance from './Ordnance.jsx';
import { countMatch, earn, loadProfile } from './profile.js';
import { useProfile } from './useProfile.js';
import { clearMissiles, lock as missileLock, missiles } from './missiles.js';
import PauseMenu from './PauseMenu.jsx';
import ResultScreen from './ResultScreen.jsx';
import { MODES } from './modes.js';
import { loadSettings, QUALITY, updateSettings } from './settings.js';
import { useSetting } from './SettingsPanel.jsx';
import { clearSounds, endSounds, initAudio, suspendAudio, updateEngine } from './sfx.js';
import Ship from './Ship.jsx';
import Terrain from './Terrain.jsx';
import { loadTerrain, TERRAIN } from './terrain.js';
import { SHIP_LOD_URLS } from './shipLod.js';
import { SHIP_MODEL_URLS } from './shipModel.js';
import FrameClock from './FrameClock.jsx';
import PerfGovernor from './PerfGovernor.jsx';
import SkyEnvironment from './SkyEnvironment.jsx';
import SpaceSky from './SpaceSky.jsx';
import SpeedLines from './SpeedLines.jsx';
import { atmosphere, flashes } from './storm.js';
import { listenForMusic, setMusic } from './music.js';
import MusicMood from './MusicMood.jsx';
import NavLights from './NavLights.jsx';
import Rain from './Rain.jsx';
import { race } from './race.js';
import Race from './Race.jsx';
import RaceHud from './RaceHud.jsx';
import SunLight from './SunLight.jsx';
import Weather from './Weather.jsx';
import { resetWeather } from './weather.js';

if (typeof window !== 'undefined') {
  [...Object.values(SHIP_MODEL_URLS), ...Object.values(SHIP_LOD_URLS)].forEach((url) => useGLTF.preload(url, false, true));
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 4000));
  setTimeout(() => idle(() => [...Object.values(CAPITAL_MODEL_URLS), ...Object.values(TURRET_MODEL_URLS)].forEach((url) => useGLTF.preload(url, false, true))), 5000);
  useTexture.preload(Object.values(TERRAIN.textures));
  loadTerrain().catch(() => {});
}

function CameraSetup({ mode, onFoot }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    camera.near = onFoot ? 0.3 : mode === 'fleet' ? 0.5 : 1;
    camera.far = mode === 'fleet' ? 60000 : 180000;
    camera.updateProjectionMatrix();
  }, [camera, mode, onFoot]);
  return null;
}

function GroundWorld({ shipClass, quality, onFoot }) {
  return (
    <>
      <CameraSetup mode="ground" onFoot={onFoot} />
      <Weather />
      <SunLight mode="ground" quality={quality} onFoot={onFoot} />
      <SkyEnvironment mode="ground" />
      <Suspense fallback={null}>
        <Terrain />
        <Base mode="ground" />
        {!onFoot && <Ship classId={shipClass} mode="ground" />}
        <Infantry live={onFoot} shipClass={shipClass} quality={quality} />
      </Suspense>
      <Explosions />
      <MusicMood />
      <Lightning />
      <Rain quality={quality} />
      <Effects mode="ground" />
    </>
  );
}

function World({ mode, shipClass, quality, onFoot }) {
  const fleet = mode === 'fleet';
  if (mode === 'ground') return <GroundWorld shipClass={shipClass} quality={quality} onFoot={onFoot} />;
  return (
    <>
      <CameraSetup mode={mode} />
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
      <MusicMood />
      {!fleet && <Lightning />}
      {!fleet && <Rain quality={quality} />}
      {!fleet && <NavLights />}
      <Effects mode={mode} />
    </>
  );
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

export default function SkyScene() {
  const container = useRef(null);
  const menuBack = useRef(null);
  const lostAt = useRef(0);
  const phaseRef = useRef('menu');
  const [phase, setPhase] = useState('menu');
  const [mode, setMode] = useState('ffa');
  const [matchKey, setMatchKey] = useState(0);
  const [lockFailed, setLockFailed] = useState(false);
  const shipClass = useProfile().selected;
  const [garage, setGarage] = useState(false);
  const [ready, setReady] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [menuView, setMenuView] = useState('root');
  const [result, setResult] = useState(null);
  const quality = useSetting('quality');

  const changePhase = useCallback((next) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const lock = useCallback(() => {
    const el = container.current;
    if (!el || document.pointerLockElement === el) return;
    setLockFailed(false);
    try {
      const r = el.requestPointerLock({ unadjustedMovement: true });
      if (r && typeof r.catch === 'function') {
        r.catch((err) => {
          if (err?.name !== 'NotSupportedError') return setLockFailed(true);
          const again = el.requestPointerLock();
          if (again && typeof again.catch === 'function') again.catch(() => setLockFailed(true));
        });
      }
    } catch {
      setLockFailed(true);
    }
  }, []);

  const newMatch = useCallback(
    (nextMode) => {
      resetAll(nextMode);
      game.onResult = (r) => {
        countMatch(r);
        setResult({ outcome: r, kills: game.kills, coins: game.earned, race: nextMode === 'race' ? { place: race.place, time: race.time, best: race.best, record: race.record, standings: race.standings } : null });
        changePhase('result');
        if (document.pointerLockElement) document.exitPointerLock();
      };
      game.onAward = earn;
      game.onMap = () => setMapOpen(true);
      setMapOpen(false);
      game.ready = false;
      game.onReady = () => setReady(true);
      setReady(false);
      setResult(null);
      setMatchKey((k) => k + 1);
    },
    [changePhase],
  );

  useEffect(() => {
    newMatch('ffa');
  }, [newMatch]);

  const chooseMode = useCallback(
    (id) => {
      setMode(id);
      updateSettings({ mode: id });
      newMatch(id);
    },
    [newMatch],
  );

  const restart = useCallback(() => {
    newMatch(mode);
    changePhase('menu');
    lock();
  }, [changePhase, lock, mode, newMatch]);

  const mainMenu = useCallback(() => {
    setLockFailed(false);
    setMenuView('root');
    newMatch(mode);
    changePhase('menu');
  }, [changePhase, mode, newMatch]);

  const openGarage = useCallback(() => {
    mainMenu();
    setMenuView('garage');
  }, [mainMenu]);

  const exitGame = useCallback(async () => {
    changePhase('exit');
    if (document.pointerLockElement) document.exitPointerLock();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {}
    window.close();
  }, [changePhase]);

  useEffect(() => {
    const saved = loadSettings();
    loadProfile();
    if (saved.mode !== 'ffa' && MODES[saved.mode]) {
      setMode(saved.mode);
      newMatch(saved.mode);
    }
  }, [newMatch]);

  const closeMap = useCallback(() => setMapOpen(false), []);

  useEffect(() => {
    const onChange = () => {
      if (document.pointerLockElement === container.current) {
        if (phaseRef.current === 'result' || phaseRef.current === 'exit') {
          document.exitPointerLock();
          return;
        }
        game.input.look.dx = 0;
        game.input.look.dy = 0;
        setLockFailed(false);
        changePhase('playing');
      } else {
        lostAt.current = performance.now();
        setMapOpen(false);
        if (phaseRef.current === 'playing') changePhase('pause');
      }
    };
    const onError = () => setLockFailed(true);
    const onKey = (e) => {
      if (e.code !== 'Escape' || e.repeat || document.pointerLockElement) return;
      if (performance.now() - lostAt.current < 400) return;
      if (phaseRef.current === 'result' || phaseRef.current === 'exit') return;
      e.preventDefault();
      if (menuBack.current?.()) return;
      if (phaseRef.current === 'pause') lock();
    };
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      window.removeEventListener('keydown', onKey);
    };
  }, [changePhase, lock]);

  useEffect(() => {
    game.playerClass = shipClass;
  }, [shipClass]);

  useEffect(() => {
    game.paused = phase !== 'playing' || !ready || mapOpen;
    if (mapOpen) {
      game.input.firing = false;
      game.input.zoom = false;
      updateEngine(0, 0, false);
    }
    if (phase === 'playing') {
      initAudio();
      return;
    }
    game.input.firing = false;
    updateEngine(0, false, false);
    if (phase === 'pause') suspendAudio();
    else endSounds();
  }, [phase, ready, mapOpen]);

  useEffect(listenForMusic, []);

  useEffect(() => {
    if (phase === 'exit') setMusic(null);
    else if (phase === 'playing' || phase === 'pause') setMusic(mode, phase === 'pause' || mapOpen);
    else setMusic('menu');
  }, [phase, mode, mapOpen]);

  const playing = phase === 'playing';
  const onFoot = mode === 'ground' && ready && phase !== 'menu';
  const frozen = phase === 'pause' || phase === 'result' || phase === 'exit';
  const maxDpr = QUALITY[quality].dpr;
  const warning = lockFailed ? 'The browser did not capture the mouse. Wait a moment and try again.' : null;

  return (
    <div ref={container} className={`relative h-full w-full ${playing ? 'cursor-none' : 'cursor-default'}`}>
      <Canvas
        flat
        shadows="percentage"
        frameloop={frozen ? 'never' : 'always'}
        dpr={[Math.min(1, maxDpr), maxDpr]}
        gl={{ antialias: false, stencil: false, powerPreference: 'high-performance' }}
        camera={{ fov: 60, near: 0.5, far: 12000, position: [0, 60, -12] }}
      >
        <FrameClock />
        <World key={`${mode}-${matchKey}`} mode={mode} shipClass={shipClass} quality={quality} onFoot={onFoot} />
        <PerfGovernor quality={quality} />
        <MenuCamera active={phase === 'menu'} shipClass={shipClass} garage={garage} />
        <FrozenRefresh frozen={frozen} quality={quality} />
      </Canvas>
      <div className={playing && !mapOpen ? '' : 'invisible opacity-0'}>
        {mode === 'ground' ? <InfantryHud key={`foot-${matchKey}`} /> : <Hud key={`hud-${mode}-${matchKey}`} mode={mode} />}
        {mode === 'race' && <RaceHud key={`race-${matchKey}`} />}
      </div>
      <FlightHelp key={`help-${matchKey}`} playing={playing && ready && !mapOpen} mode={mode} shipClass={shipClass} />
      <MapPanel mode={mode} open={playing && ready && mapOpen && mode !== 'ground'} onClose={closeMap} />
      {playing && !ready && <p role="status" className="absolute inset-0 grid place-items-center bg-[#0b131a] text-2xl font-bold text-white">Loading</p>}
      {phase === 'menu' && (
        <MainMenu
          mode={mode}
          onMode={chooseMode}
          shipClass={shipClass}
          initialView={menuView}
          onGarageView={setGarage}
          onPlay={lock}
          onExit={exitGame}
          warning={warning}
          backRef={menuBack}
        />
      )}
      {phase === 'pause' && (
        <PauseMenu
          mode={mode}
          shipClass={shipClass}
          onResume={lock}
          onRestart={restart}
          onMainMenu={mainMenu}
          onExit={exitGame}
          warning={warning}
          backRef={menuBack}
        />
      )}
      {phase === 'result' && result && (
        <ResultScreen mode={mode} race={result.race} result={result.outcome} kills={result.kills} coins={result.coins} onAgain={restart} onGarage={openGarage} onMainMenu={mainMenu} />
      )}
      {phase === 'exit' && <ExitScreen mode={mode} onReturn={mainMenu} />}
    </div>
  );
}
