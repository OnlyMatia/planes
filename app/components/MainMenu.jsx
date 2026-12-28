'use client';

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { SHIP_CLASSES } from './classes.js';
import CoinBalance from './CoinBalance.jsx';
import { useMenuBack, useMenuNav } from './menuNav.js';
import { MenuShell, NavItem, PlayButton, THEME, Warning } from './MenuParts.jsx';
import { ModeDetails, ModeList } from './ModePanel.jsx';
import NameField from './NameField.jsx';
import { settleJet } from './profile.js';
import SettingsPanel from './SettingsPanel.jsx';

const ControlsPanel = lazy(() => import('./ControlsPanel.jsx'));
const GarageStage = lazy(() => import('./GarageStage.jsx'));
const HangarPanel = lazy(() => import('./HangarPanel.jsx'));

const WIDTH = { garage: '36rem', settings: '72rem', controls: '74rem' };
const TITLES = { garage: 'Garage', settings: 'Settings', controls: 'Controls' };

function Home({ mode, shipClass, start, onOpen, onPlay, warning }) {
  const root = useRef(null);
  useMenuNav(root, 'home');
  const item = (id) => ({ inline: true, autoFocus: start === id, onClick: () => onOpen(id) });
  return (
    <div ref={root} data-menu style={THEME} className="menu-size absolute inset-0 z-10 flex flex-col overflow-hidden px-14 pt-9 pb-6 text-(--ink) select-none">
      <header className="flex items-start justify-between gap-8">
        <h1 className="text-[5.75rem] leading-[0.9] font-bold whitespace-nowrap">Storm Wings</h1>
        <div className="flex flex-col items-end gap-3 pt-3">
          <NameField />
          <CoinBalance />
        </div>
      </header>
      <div className="mt-auto mb-9 grid grid-cols-[19rem_minmax(0,33rem)] items-end gap-x-14">
        <ModeList mode={mode} />
        <div>
          <ModeDetails mode={mode} />
          <Warning>{warning}</Warning>
          <PlayButton data-play autoFocus={start === 'play'} onClick={onPlay} className="w-80 py-3.5 text-5xl leading-none">
            Play
          </PlayButton>
        </div>
      </div>
      <nav aria-label="More" className="flex gap-6">
        <NavItem value={SHIP_CLASSES[shipClass].name} {...item('garage')}>
          Garage
        </NavItem>
        <NavItem {...item('settings')}>Settings</NavItem>
        <NavItem {...item('controls')}>Controls</NavItem>
      </nav>
    </div>
  );
}

export default function MainMenu({ mode, shipClass, onPlay, warning, backRef, initialView = 'home' }) {
  const [view, setView] = useState(initialView);
  const [last, setLast] = useState(initialView === 'home' ? 'play' : initialView);
  const garage = view === 'garage';

  const open = (id) => {
    setLast(id);
    setView(id);
  };
  const back = useCallback(() => setView('home'), []);
  const onEscape = useCallback(() => {
    setView('home');
    return true;
  }, []);
  useMenuBack(backRef, onEscape);

  useEffect(() => {
    if (garage) return () => settleJet();
  }, [garage]);

  if (view === 'home') return <Home mode={mode} shipClass={shipClass} start={last} onOpen={open} onPlay={onPlay} warning={warning} />;
  return (
    <>
      {garage && (
        <Suspense fallback={null}>
          <GarageStage shipClass={shipClass} />
        </Suspense>
      )}
      <MenuShell key={view} view={view} title={TITLES[view]} coins={garage} width={WIDTH[view]} top tall={garage} footer={view === 'controls' ? 'Esc goes back' : null} hint={garage ? 'Drag to turn the jet, scroll to zoom' : null}>
        {garage && (
          <Suspense fallback={null}>
            <HangarPanel onPlay={onPlay} onBack={back} warning={warning} />
          </Suspense>
        )}
        {view === 'settings' && <SettingsPanel onBack={back} />}
        {view === 'controls' && (
          <Suspense fallback={null}>
            <ControlsPanel shipClass={shipClass} mode={mode} onBack={back} />
          </Suspense>
        )}
      </MenuShell>
    </>
  );
}
