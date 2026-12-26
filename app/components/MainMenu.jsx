'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SHIP_CLASSES } from './classes.js';
import ControlsPanel from './ControlsPanel.jsx';
import HangarPanel from './HangarPanel.jsx';
import LoadoutPanel from './LoadoutPanel.jsx';
import { useMenuBack } from './menuNav.js';
import { ConfirmPanel, MenuShell, NavItem, Warning } from './MenuParts.jsx';
import ModePanel from './ModePanel.jsx';
import { MODES } from './modes.js';
import { settleJet } from './profile.js';
import PaintPanel from './PaintPanel.jsx';
import SettingsPanel from './SettingsPanel.jsx';
import UpgradePanel from './UpgradePanel.jsx';

const PARENT = { paint: 'garage', loadout: 'garage', upgrades: 'garage' };
const WIDTH = {
  garage: '47rem',
  paint: 'clamp(28rem, 64vw, 38rem)',
  loadout: '49rem',
  upgrades: '46rem',
  mode: '34rem',
  settings: '38rem',
  controls: '50rem',
};
const GARAGE = ['garage', 'paint', 'loadout', 'upgrades'];

export default function MainMenu({ mode, onMode, shipClass, onPlay, onExit, warning, backRef, initialView = 'root', onPreviewPaint, onGarageView }) {
  const [view, setView] = useState(initialView);
  const [visited, setVisited] = useState({});
  const panelBack = useRef(null);
  const reportGarage = useRef(onGarageView);

  const parent = PARENT[view] || 'root';
  const open = (id) => {
    setVisited((v) => ({ ...v, [PARENT[id] || 'root']: id }));
    setView(id);
  };
  const back = useCallback(() => setView(parent), [parent]);
  const onEscape = useCallback(() => {
    if (!panelBack.current?.()) setView(parent);
    return true;
  }, [parent]);
  useMenuBack(backRef, onEscape);

  const inGarage = GARAGE.includes(view);
  useEffect(() => {
    reportGarage.current = onGarageView;
  });
  useEffect(() => {
    reportGarage.current?.(inGarage);
    if (!inGarage) settleJet();
  }, [inGarage]);
  useEffect(
    () => () => {
      reportGarage.current?.(false);
      settleJet();
    },
    [],
  );

  const jetName = SHIP_CLASSES[shipClass].name;
  const titles = {
    garage: 'Garage',
    paint: `${jetName} paint`,
    loadout: `${jetName} loadout`,
    upgrades: `${jetName} upgrades`,
    mode: 'Game mode',
    settings: 'Settings',
    controls: 'Controls',
    exit: 'Exit the game?',
  };
  const last = visited.root || (inGarage ? 'garage' : 'play');
  const item = (id) => ({ autoFocus: last === id, onClick: () => open(id) });

  return (
    <MenuShell view={view} title={titles[view]} coins={view === 'root' || inGarage} width={WIDTH[view]}>
      {view === 'root' && (
        <>
          <h1 className="mb-6 leading-[0.88] font-bold" style={{ fontSize: 'clamp(4rem, 14vh, 6.5rem)' }}>
            Storm
            <br />
            Wings
          </h1>
          <Warning>{warning}</Warning>
          <nav aria-label="Main menu">
            <NavItem primary autoFocus={last === 'play'} onClick={onPlay}>
              Play
            </NavItem>
            <NavItem value={jetName} {...item('garage')}>
              Garage
            </NavItem>
            <NavItem value={MODES[mode].name} {...item('mode')}>
              Game mode
            </NavItem>
            <NavItem {...item('settings')}>Settings</NavItem>
            <NavItem {...item('controls')}>Controls</NavItem>
            <NavItem {...item('exit')}>Exit</NavItem>
          </nav>
        </>
      )}
      {view === 'garage' && <HangarPanel onOpen={open} last={visited.garage} onBack={back} />}
      {view === 'paint' && <PaintPanel classId={shipClass} onPreviewPaint={onPreviewPaint} onBack={back} backRef={panelBack} />}
      {view === 'loadout' && <LoadoutPanel classId={shipClass} onBack={back} />}
      {view === 'upgrades' && <UpgradePanel classId={shipClass} onBack={back} />}
      {view === 'mode' && <ModePanel mode={mode} onMode={onMode} onBack={back} />}
      {view === 'settings' && <SettingsPanel onBack={back} />}
      {view === 'controls' && <ControlsPanel shipClass={shipClass} onBack={back} />}
      {view === 'exit' && (
        <ConfirmPanel title={titles.exit} text="Your coins, jets and settings are saved." confirm="Exit" onConfirm={onExit} onCancel={back} />
      )}
    </MenuShell>
  );
}
