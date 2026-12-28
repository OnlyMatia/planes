'use client';

import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { holdKeys } from './footKeys.js';
import { setProgress } from './loading.js';
import LoadingScreen from './LoadingScreen.jsx';
import MainMenu from './MainMenu.jsx';
import MenuScene from './MenuScene.jsx';
import { MODE_INFO } from './modeInfo.js';
import { listenForMusic, setMusic } from './music.js';
import PauseMenu from './PauseMenu.jsx';
import { loadProfile } from './profile.js';
import { loadSettings, settings, settleQuality } from './settings.js';
import { useProfile } from './useProfile.js';
import { useSetting } from './useSetting.js';

const openWorld = () => import('./GameWorld.jsx');
const GameWorld = lazy(openWorld);

const NO_MOUSE = 'The browser did not capture the mouse. Wait a moment and try again.';
const NO_WORLD = 'The battle did not load. Reload the page and try again.';

class WorldGuard extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.broken ? null : this.props.children;
  }
}

export default function SkyScene() {
  const container = useRef(null);
  const menuBack = useRef(null);
  const info = useRef(null);
  const lostAt = useRef(0);
  const phaseRef = useRef('menu');
  const wanted = useRef(false);
  const promised = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [phase, setPhase] = useState('menu');
  const [match, setMatch] = useState(0);
  const [warning, setWarning] = useState(null);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [menuView, setMenuView] = useState('home');
  const [result, setResult] = useState(null);
  const shipClass = useProfile().selected;
  const quality = useSetting('quality');
  const saved = useSetting('mode');
  const mode = MODE_INFO[saved] ? saved : 'ffa';

  const changePhase = useCallback((next) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const lock = useCallback(() => {
    const el = container.current;
    if (!el || document.pointerLockElement === el) return;
    setWarning(null);
    const locked = () => {
      if (settings.mode === 'ground') holdKeys();
    };
    const refused = () => {
      wanted.current = false;
      setWarning(NO_MOUSE);
    };
    try {
      const r = el.requestPointerLock({ unadjustedMovement: true });
      promised.current = typeof r?.then === 'function';
      if (promised.current) {
        r.then(locked, (err) => {
          if (err?.name !== 'NotSupportedError') return refused();
          const again = el.requestPointerLock();
          if (again && typeof again.then === 'function') again.then(locked, refused);
          else locked();
        });
      } else locked();
    } catch {
      refused();
    }
  }, []);

  const play = useCallback(() => {
    wanted.current = true;
    lock();
  }, [lock]);

  const resume = useCallback(() => {
    wanted.current = false;
    lock();
  }, [lock]);

  const startMatch = useCallback(() => {
    settleQuality();
    setProgress(0.03);
    setReady(false);
    setShown(false);
    setMapOpen(false);
    setResult(null);
    setMatch((n) => n + 1);
  }, []);

  const toMenu = useCallback(
    (view, message = null) => {
      setMenuView(view);
      setWarning(message);
      setMapOpen(false);
      setReady(false);
      setShown(false);
      setResult(null);
      changePhase('menu');
      if (document.pointerLockElement) document.exitPointerLock();
    },
    [changePhase],
  );
  const mainMenu = useCallback(() => toMenu('home'), [toMenu]);
  const openGarage = useCallback(() => toMenu('garage'), [toMenu]);
  const fail = useCallback(() => toMenu('home', NO_WORLD), [toMenu]);
  const lost = useCallback((message) => toMenu('home', message), [toMenu]);

  const onReady = useCallback(() => setReady(true), []);
  const onShown = useCallback(() => setShown(true), []);
  const onResult = useCallback(
    (r) => {
      setResult(r);
      changePhase('result');
      if (document.pointerLockElement) document.exitPointerLock();
    },
    [changePhase],
  );

  useLayoutEffect(() => {
    loadSettings();
    loadProfile();
    setLoaded(true);
  }, []);

  useEffect(() => {
    const warm = () => {
      settleQuality();
      openWorld()
        .then(() => Promise.all([import('./GarageStage.jsx'), import('./HangarPanel.jsx'), import('./ControlsPanel.jsx')]))
        .catch(() => {});
    };
    if (!window.requestIdleCallback) {
      const id = setTimeout(warm, 1500);
      return () => clearTimeout(id);
    }
    const id = window.requestIdleCallback(warm);
    return () => window.cancelIdleCallback(id);
  }, []);

  useEffect(() => {
    const onChange = () => {
      if (document.pointerLockElement === container.current) {
        if (wanted.current) startMatch();
        else if (phaseRef.current !== 'pause') {
          document.exitPointerLock();
          return;
        }
        wanted.current = false;
        setWarning(null);
        changePhase('playing');
      } else {
        lostAt.current = performance.now();
        setMapOpen(false);
        if (phaseRef.current === 'playing') changePhase('pause');
      }
    };
    const onError = () => {
      if (promised.current) return;
      wanted.current = false;
      setWarning(NO_MOUSE);
    };
    const onKey = (e) => {
      if (e.code !== 'Escape' || e.repeat || document.pointerLockElement) return;
      if (performance.now() - lostAt.current < 400) return;
      if (phaseRef.current === 'result') return;
      e.preventDefault();
      if (menuBack.current?.()) return;
      if (phaseRef.current === 'pause') resume();
    };
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      window.removeEventListener('keydown', onKey);
    };
  }, [changePhase, resume, startMatch]);

  useEffect(listenForMusic, []);

  useEffect(() => {
    if (phase === 'playing' || phase === 'pause') setMusic(mode, phase === 'pause' || mapOpen);
    else setMusic('menu');
  }, [phase, mode, mapOpen]);

  const menu = phase === 'menu';
  const waiting = !menu && !shown;

  return (
    <div ref={container} className={`relative h-full w-full overflow-hidden bg-[#0a131c] ${phase === 'playing' ? 'cursor-none' : 'cursor-default'}`}>
      {menu ? (
        <>
          <MenuScene mode={loaded ? mode : null} />
          <div className={`transition-opacity duration-300 motion-reduce:transition-none ${loaded ? '' : 'opacity-0'}`}>
            <MainMenu mode={mode} shipClass={shipClass} initialView={menuView} onPlay={play} warning={warning} backRef={menuBack} />
          </div>
        </>
      ) : (
        <WorldGuard onFail={fail}>
          <Suspense fallback={null}>
            <GameWorld
              mode={mode}
              match={match}
              phase={phase}
              ready={ready}
              shown={shown}
              mapOpen={mapOpen}
              result={result}
              shipClass={shipClass}
              quality={quality}
              info={info}
              warning={warning}
              onReady={onReady}
              onShown={onShown}
              onMap={setMapOpen}
              onResult={onResult}
              onAgain={play}
              onLost={lost}
              onStale={startMatch}
              onGarage={openGarage}
              onMainMenu={mainMenu}
            />
          </Suspense>
        </WorldGuard>
      )}
      {waiting && <LoadingScreen key={match} mode={mode} quiet={phase === 'pause'} />}
      {phase === 'pause' && <PauseMenu mode={mode} shipClass={shipClass} info={info} onResume={resume} onRestart={play} onMainMenu={mainMenu} warning={warning} backRef={menuBack} />}
    </div>
  );
}
