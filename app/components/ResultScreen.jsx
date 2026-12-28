'use client';

import { Coins } from './CoinBalance.jsx';
import { battle } from './infantryMaps.js';
import { MenuShell, NavItem, Warning } from './MenuParts.jsx';
import RaceResult from './RaceResult.jsx';
import { playerName } from './settings.js';

const OUTCOMES = {
  fleet: { win: 'The enemy ship is destroyed.', lose: 'Your big ship was destroyed.' },
  assault: { win: 'The enemy base is destroyed.', lose: 'The enemy base held out.' },
  ffa: { win: 'You own the sky.', lose: 'The battle is over.' },
};

export function ResultActions({ again, onAgain, onMainMenu, onGarage, warning }) {
  return (
    <nav aria-label="What next">
      <Warning>{warning}</Warning>
      <NavItem primary autoFocus onClick={onAgain}>
        {again}
      </NavItem>
      <NavItem onClick={onMainMenu}>Main menu</NavItem>
      <NavItem onClick={onGarage}>Garage</NavItem>
    </nav>
  );
}

function Figure({ label, children }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-lg">{label}</dt>
      <dd className="text-5xl leading-tight font-bold tabular-nums">{children}</dd>
    </div>
  );
}

function Board({ list }) {
  return (
    <ol className="mb-7 w-full max-w-[24rem]" aria-label="Best soldiers">
      {list.map((x, i) => (
        <li key={x.id} className={`flex h-9 items-center gap-3 px-3 text-xl ${x.mine ? 'bg-(--ink) font-bold text-(--haze)' : 'bg-(--ink)/10'} ${i ? 'mt-1' : ''}`}>
          <span className="w-5 tabular-nums">{i + 1}</span>
          <span className={`flex-1 truncate ${x.friend ? '' : 'text-(--mark)'}`}>{x.name}</span>
          <b className="tabular-nums">{x.downs}</b>
        </li>
      ))}
    </ol>
  );
}

export default function ResultScreen({ mode, result, ...actions }) {
  if (result.race) return <RaceResult race={result.race} coins={result.coins} {...actions} />;
  const win = result.outcome === 'win';
  const words = mode === 'ground' ? battle.mission : OUTCOMES[mode] || OUTCOMES.ffa;
  return (
    <MenuShell view="result">
      <h2 className={`text-8xl leading-none font-bold ${win ? '' : 'text-(--mark)'}`}>{win ? 'Victory' : 'Defeat'}</h2>
      <p className="mt-3 text-xl">{words[win ? 'win' : 'lose']}</p>
      <p className="mt-6 text-xl font-bold">{playerName()}</p>
      <dl className="mt-1 mb-7 flex gap-14">
        <Figure label={mode === 'ground' ? 'Enemies down' : 'Shot down'}>{result.kills}</Figure>
        <Figure label="Coins earned">
          <Coins amount={result.coins} />
        </Figure>
      </dl>
      {result.board?.length > 1 && <Board list={result.board} />}
      <ResultActions again="Play again" {...actions} />
    </MenuShell>
  );
}
