'use client';

import { useCallback, useState } from 'react';
import ControlsPanel from './ControlsPanel.jsx';
import { useMenuBack } from './menuNav.js';
import { ConfirmPanel, MenuShell, NavItem, Warning } from './MenuParts.jsx';
import SettingsPanel from './SettingsPanel.jsx';

export default function PauseMenu({ mode, shipClass, onResume, onRestart, onMainMenu, onExit, warning, backRef }) {
  const [view, setView] = useState('root');
  const [origin, setOrigin] = useState('resume');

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

  const lost = 'Bitka u tijeku bit će izgubljena.';
  const confirms = {
    restart: { title: 'Pokrenuti bitku ispočetka?', confirm: 'Pokreni ponovno', onConfirm: onRestart },
    main: { title: 'Napustiti bitku?', confirm: 'Glavni izbornik', onConfirm: onMainMenu },
    exit: { title: 'Izaći iz igre?', confirm: 'Izađi', onConfirm: onExit },
  };
  const item = (id) => ({ autoFocus: origin === id, onClick: () => open(id) });

  return (
    <MenuShell
      mode={mode}
      view={view}
      wide={view === 'settings' || view === 'controls'}
      footer={view === 'root' ? 'Strelice za kretanje, Enter za odabir, Esc za nastavak' : null}
    >
      {view === 'root' && (
        <>
          <h2 className="mb-6 text-7xl leading-none font-bold">Pauza</h2>
          <Warning>{warning}</Warning>
          <nav aria-label="Pauza">
            <NavItem primary autoFocus={origin === 'resume'} onClick={onResume}>
              Nastavi
            </NavItem>
            <NavItem {...item('settings')}>Postavke</NavItem>
            <NavItem {...item('controls')}>Upravljanje</NavItem>
            <NavItem {...item('restart')}>Ponovno pokreni bitku</NavItem>
            <NavItem {...item('main')}>Glavni izbornik</NavItem>
            <NavItem {...item('exit')}>Izlaz iz igre</NavItem>
          </nav>
        </>
      )}
      {view === 'settings' && <SettingsPanel onBack={back} />}
      {view === 'controls' && <ControlsPanel shipClass={shipClass} onBack={back} />}
      {confirms[view] && <ConfirmPanel text={lost} onCancel={back} {...confirms[view]} />}
    </MenuShell>
  );
}
