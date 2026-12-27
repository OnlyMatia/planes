'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SHIP_CLASSES } from './classes.js';
import ControlsPanel from './ControlsPanel.jsx';
import HangarPanel from './HangarPanel.jsx';
import { useMenuBack } from './menuNav.js';
import { ConfirmPanel, MenuShell, NavItem, Warning } from './MenuParts.jsx';
import ModePanel from './ModePanel.jsx';
import { settleJet } from './profile.js';
import SettingsPanel from './SettingsPanel.jsx';
import SoundPanel from './SoundPanel.jsx';

const WIDTH = { root: '36rem', garage: '36rem', settings: '38rem', sound: '38rem', controls: '50rem' };
const TITLES = { garage: 'Garage', settings: 'Settings', sound: 'Sound', controls: 'Controls', exit: 'Exit the game?' };

export default function MainMenu({ mode, onMode, shipClass, onPlay, onExit, warning, backRef, initialView = 'root', onGarageView }) {
  const [view, setView] = useState(initialView);
  const [last, setLast] = useState(initialView === 'root' ? 'play' : initialView);
  const reportGarage = useRef(onGarageView);
  const garage = view === 'garage';

  const open = (id) => {
    setLast(id);
    setView(id);
  };
  const back = useCallback(() => setView('root'), []);
  const onEscape = useCallback(() => {
    setView('root');
    return true;
  }, []);
  useMenuBack(backRef, onEscape);

  useEffect(() => {
    reportGarage.current = onGarageView;
  });
  useEffect(() => {
    reportGarage.current?.(garage);
    if (!garage) settleJet();
  }, [garage]);
  useEffect(
    () => () => {
      reportGarage.current?.(false);
      settleJet();
    },
    [],
  );

  const item = (id) => ({ autoFocus: last === id, onClick: () => open(id) });

  return (
    <MenuShell view={view} title={TITLES[view]} coins={view === 'root' || garage} width={WIDTH[view]} tall={garage} footer={garage ? null : undefined} hint={garage ? 'Drag to turn the jet, scroll to zoom' : null}>
      {view === 'root' && (
        <>
          <h1 className="mb-5 leading-[0.88] font-bold" style={{ fontSize: 'clamp(4rem, 14vh, 6.5rem)' }}>
            Storm
            <br />
            Wings
          </h1>
          <Warning>{warning}</Warning>
          <nav aria-label="Main menu">
            <NavItem primary autoFocus={last === 'play'} onClick={onPlay}>
              Play
            </NavItem>
            <ModePanel mode={mode} onMode={onMode} />
            <NavItem value={SHIP_CLASSES[shipClass].name} {...item('garage')}>
              Garage
            </NavItem>
            <NavItem {...item('settings')}>Settings</NavItem>
            <NavItem {...item('sound')}>Sound</NavItem>
            <NavItem {...item('controls')}>Controls</NavItem>
            <NavItem {...item('exit')}>Exit</NavItem>
          </nav>
        </>
      )}
      {garage && <HangarPanel onPlay={onPlay} onBack={back} />}
      {view === 'settings' && <SettingsPanel onBack={back} />}
      {view === 'sound' && <SoundPanel onBack={back} />}
      {view === 'controls' && <ControlsPanel shipClass={shipClass} mode={mode} onBack={back} />}
      {view === 'exit' && <ConfirmPanel title={TITLES.exit} text="Your coins, jets and settings are saved." confirm="Exit" onConfirm={onExit} onCancel={back} />}
    </MenuShell>
  );
}
