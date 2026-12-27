'use client';

import { useCallback, useState } from 'react';
import { Coins } from './CoinBalance.jsx';
import ControlsPanel from './ControlsPanel.jsx';
import { game } from './game.js';
import { useMenuBack } from './menuNav.js';
import { ConfirmPanel, MenuShell, NavItem, Warning } from './MenuParts.jsx';
import SettingsPanel from './SettingsPanel.jsx';
import SoundPanel from './SoundPanel.jsx';

const GOALS = {
  race: 'Fly through all 20 gates in order, faster than the others.',
  fleet: 'Get your bombers to the enemy ship seven times.',
  ground: 'Take all five zones with your squad. Stand in a zone to capture it.',
  assault: 'Destroy the defenses, then the command bunker.',
};
const WIDTH = { settings: '38rem', sound: '38rem', controls: '50rem' };

export default function PauseMenu({ mode, shipClass, onResume, onRestart, onMainMenu, onExit, warning, backRef }) {
  const [view, setView] = useState('root');
  const [origin, setOrigin] = useState('resume');
  const [earned] = useState(() => game.earned || 0);
  const [goal] = useState(() => (game.mission && game.mission.text) || GOALS[mode] || null);

  const open = (id) => {
    setOrigin(id);
    setView(id);
  };
  const back = useCallback(() => setView('root'), []);
  const onEscape = useCallback(() => {
    if (view === 'root') return false;
    setView('root');
    return true;
  }, [view]);
  useMenuBack(backRef, onEscape);

  const confirms = {
    exit: { title: 'Exit the game?', confirm: 'Exit game', onConfirm: onExit },
  };
  const titles = { root: 'Paused', settings: 'Settings', sound: 'Sound', controls: 'Controls' };
  const item = (id) => ({ autoFocus: origin === id, onClick: () => open(id) });

  return (
    <MenuShell
      view={view}
      title={titles[view] || confirms[view]?.title}
      width={WIDTH[view]}
      footer={view === 'root' ? 'Arrow keys to move, Enter to choose, Esc to resume' : undefined}
    >
      {view === 'root' && (
        <>
          <p className="mb-4 flex items-baseline gap-2 text-lg">
            Earned this battle
            <Coins amount={earned} className="font-bold" />
          </p>
          {goal && <p className="-mt-2 mb-4 max-w-sm text-lg leading-snug">{goal}</p>}
          <Warning>{warning}</Warning>
          <nav aria-label="Pause menu">
            <NavItem primary autoFocus={origin === 'resume'} onClick={onResume}>
              Resume
            </NavItem>
            <NavItem {...item('settings')}>Settings</NavItem>
            <NavItem {...item('sound')}>Sound</NavItem>
            <NavItem {...item('controls')}>Controls</NavItem>
            <NavItem onClick={onRestart}>Restart battle</NavItem>
            <NavItem onClick={onMainMenu}>Main menu</NavItem>
            <NavItem {...item('exit')}>Exit game</NavItem>
          </nav>
        </>
      )}
      {view === 'settings' && <SettingsPanel onBack={back} />}
      {view === 'sound' && <SoundPanel onBack={back} />}
      {view === 'controls' && <ControlsPanel shipClass={shipClass} mode={mode} onBack={back} />}
      {confirms[view] && <ConfirmPanel text="This battle will end. You keep the coins you earned." onCancel={back} {...confirms[view]} />}
    </MenuShell>
  );
}
