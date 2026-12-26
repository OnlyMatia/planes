'use client';

import { useCallback, useState } from 'react';
import { SHIP_CLASSES } from './classes.js';
import ControlsPanel from './ControlsPanel.jsx';
import HangarPanel from './HangarPanel.jsx';
import { useMenuBack } from './menuNav.js';
import { ConfirmPanel, MenuShell, NavItem, Warning } from './MenuParts.jsx';
import ModePanel from './ModePanel.jsx';
import { MODES } from './modes.js';
import SettingsPanel from './SettingsPanel.jsx';

export default function MainMenu({ mode, onMode, shipClass, onShip, onPlay, onExit, warning, backRef }) {
  const [view, setView] = useState('root');
  const [origin, setOrigin] = useState('play');

  const open = (id) => {
    setOrigin(id);
    setView(id);
  };
  const back = useCallback(() => setView('root'), []);
  const onEscape = useCallback(() => {
    setView('root');
    return true;
  }, []);
  useMenuBack(backRef, onEscape);

  const modeName = MODES[mode].name;
  const shipName = SHIP_CLASSES[shipClass].name;
  const item = (id) => ({ autoFocus: origin === id, onClick: () => open(id) });

  return (
    <MenuShell
      mode={mode}
      view={view}
      wide={view === 'settings' || view === 'controls'}
      footer={view === 'root' ? null : `Način igre: ${modeName}, brod: ${shipName}`}
    >
      {view === 'root' && (
        <>
          <h1 className="mb-7 text-7xl leading-[0.88] font-bold lg:text-8xl lg:leading-[0.88]">
            Olujna
            <br />
            krila
          </h1>
          <Warning>{warning}</Warning>
          <nav aria-label="Glavni izbornik">
            <NavItem primary autoFocus={origin === 'play'} onClick={onPlay}>
              Igraj
            </NavItem>
            <NavItem value={shipName} {...item('hangar')}>
              Hangar
            </NavItem>
            <NavItem value={modeName} {...item('mode')}>
              Način igre
            </NavItem>
            <NavItem {...item('settings')}>Postavke</NavItem>
            <NavItem {...item('controls')}>Upravljanje</NavItem>
            <NavItem {...item('exit')}>Izlaz</NavItem>
          </nav>
        </>
      )}
      {view === 'hangar' && <HangarPanel selected={shipClass} onSelect={onShip} onBack={back} />}
      {view === 'mode' && <ModePanel mode={mode} onMode={onMode} onBack={back} />}
      {view === 'settings' && <SettingsPanel onBack={back} />}
      {view === 'controls' && <ControlsPanel shipClass={shipClass} onBack={back} />}
      {view === 'exit' && (
        <ConfirmPanel title="Izaći iz igre?" text="Postavke ostaju spremljene." confirm="Izađi" onConfirm={onExit} onCancel={back} />
      )}
    </MenuShell>
  );
}
