'use client';

import { lazy, Suspense, useCallback, useState } from 'react';
import { Coins } from './CoinBalance.jsx';
import { useMenuBack } from './menuNav.js';
import { MenuShell, NavItem, Warning } from './MenuParts.jsx';
import { playerName } from './settings.js';
import SettingsPanel from './SettingsPanel.jsx';
import { useSetting } from './useSetting.js';

const ControlsPanel = lazy(() => import('./ControlsPanel.jsx'));

const TITLES = { root: 'Paused', settings: 'Settings', controls: 'Controls' };
const WIDTH = { settings: '72rem', controls: '74rem' };

export default function PauseMenu({ mode, shipClass, info, onResume, onRestart, onMainMenu, warning, backRef }) {
  const [view, setView] = useState('root');
  const [origin, setOrigin] = useState('resume');
  const [{ earned, goal }] = useState(() => info.current?.() || { earned: 0, goal: null });
  const shared = useSetting('online') && mode === 'ground';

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

  const item = (id) => ({ autoFocus: origin === id, onClick: () => open(id) });

  return (
    <MenuShell key={view} view={view} title={TITLES[view]} width={WIDTH[view]} top={view !== 'root'} footer={view === 'controls' ? 'Esc goes back' : null}>
      {view === 'root' && (
        <>
          <p className="flex items-baseline gap-4 text-xl">
            <span className="font-bold">{playerName()}</span>
            <span className="flex items-baseline gap-1.5">
              <Coins amount={earned} />
              earned
            </span>
          </p>
          {goal && <p className="mt-2 max-w-sm text-lg leading-snug">{goal}</p>}
          <nav aria-label="Pause menu" className="mt-6">
            <Warning>{warning}</Warning>
            <NavItem primary autoFocus={origin === 'resume'} onClick={onResume}>
              Resume
            </NavItem>
            <NavItem {...item('settings')}>Settings</NavItem>
            <NavItem {...item('controls')}>Controls</NavItem>
            {!shared && <NavItem onClick={onRestart}>{mode === 'race' ? 'Restart race' : 'Restart battle'}</NavItem>}
            <NavItem onClick={onMainMenu}>{shared ? 'Leave battle' : 'Main menu'}</NavItem>
          </nav>
        </>
      )}
      {view === 'settings' && <SettingsPanel onBack={back} />}
      {view === 'controls' && (
        <Suspense fallback={null}>
          <ControlsPanel shipClass={shipClass} mode={mode} onBack={back} />
        </Suspense>
      )}
    </MenuShell>
  );
}
