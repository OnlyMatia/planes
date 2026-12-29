'use client';

import { useSyncExternalStore } from 'react';
import { readTable, watchTable } from './infantryHudSync.js';

const CLOSED = { open: false, teams: [] };

export default function ScoreTable() {
  const table = useSyncExternalStore(watchTable, readTable, () => CLOSED);
  if (!table.open) return null;
  return (
    <div className="absolute inset-x-0 top-[22%] flex justify-center gap-4 text-base">
      {table.teams.map((team) => (
        <div key={team.name} className="w-84 px-4 py-3" style={{ background: 'rgba(9,13,18,0.86)' }}>
          <div className="mb-2 flex items-baseline justify-between text-xl font-bold" style={{ color: team.tone }}>
            <span>{team.name}</span>
            <span className="tabular-nums">{team.score}</span>
          </div>
          <div className="mb-1 flex text-sm">
            <span className="flex-1">Player</span>
            <span className="w-12 text-right">Kills</span>
            <span className="w-14 text-right">Deaths</span>
          </div>
          {team.men.map((s) => (
            <div key={s.id} className="flex h-7 items-center" style={{ opacity: s.alive ? 1 : 0.5, fontWeight: s.mine ? 700 : 400 }}>
              <span className="flex-1 truncate">{s.name}</span>
              <span className="w-12 text-right tabular-nums">{s.downs}</span>
              <span className="w-14 text-right tabular-nums">{s.outs}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
