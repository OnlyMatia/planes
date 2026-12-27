'use client';

import { Coins } from './CoinBalance.jsx';
import { MenuShell, NavItem } from './MenuParts.jsx';
import RaceResult from './RaceResult.jsx';

const OUTCOMES = {
  fleet: { win: 'The enemy ship is destroyed.', lose: 'Your fleet ship was destroyed.' },
  assault: { win: 'The enemy base is destroyed.', lose: 'The enemy base held out.' },
  ground: { win: 'You took the whole base with your squad.', lose: 'Your army ran out of soldiers.' },
  ffa: { win: 'You own the sky.', lose: 'The battle is over.' },
};

export default function ResultScreen({ mode, race = null, result, kills = 0, coins = 0, onAgain, onGarage, onMainMenu }) {
  if (race) return <RaceResult race={race} coins={coins} onAgain={onAgain} onGarage={onGarage} onMainMenu={onMainMenu} />;
  const win = result === 'win';
  return (
    <MenuShell view="result" footer="Arrow keys to move, Enter to choose">
      <h2 className={`mb-3 text-7xl leading-none font-bold ${win ? '' : 'text-(--mark)'}`}>{win ? 'Victory' : 'Defeat'}</h2>
      <p className="text-xl">{(OUTCOMES[mode] || OUTCOMES.ffa)[win ? 'win' : 'lose']}</p>
      <dl className="mt-5 mb-6 text-xl">
        <div className="flex items-baseline justify-between border-b border-(--ink)/15 py-1">
          <dt>{mode === 'ground' ? 'Enemies down' : 'Shot down'}</dt>
          <dd className="text-4xl leading-tight font-bold tabular-nums">{kills}</dd>
        </div>
        <div className="flex items-baseline justify-between border-b border-(--ink)/15 py-1">
          <dt>Coins earned</dt>
          <dd className="text-4xl leading-tight font-bold">
            <Coins amount={coins} />
          </dd>
        </div>
      </dl>
      <NavItem primary onClick={onAgain}>
        Play again
      </NavItem>
      <NavItem onClick={onGarage}>Garage</NavItem>
      <NavItem onClick={onMainMenu}>Main menu</NavItem>
    </MenuShell>
  );
}
