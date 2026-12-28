'use client';

import { useSyncExternalStore } from 'react';
import BagIcon from './bagIcons.jsx';
import { field } from './infantry.js';
import { readFeed, watchFeed } from './infantryHudSync.js';

const NONE = [];
const ICONS = { rocket: 'launcher', shell: 'launcher', bomb: 'radio', '': 'rifle' };

function Name({ text, team }) {
  return <b style={{ color: team === field.me?.team ? 'rgb(110,200,255)' : 'rgb(255,92,74)' }}>{text}</b>;
}

export default function KillFeed() {
  const list = useSyncExternalStore(watchFeed, readFeed, () => NONE);
  return (
    <div className="flex flex-col items-end gap-1">
      {list.map((x) => (
        <div key={`${x.at}${x.who}`} className="flex animate-[bagfind_0.22s_ease-out_both] items-center gap-2 px-2.5 py-0.5 text-base whitespace-nowrap" style={{ background: 'rgba(9,13,18,0.72)' }}>
          <Name text={x.by} team={x.byTeam} />
          <BagIcon id={ICONS[x.how] ?? x.how} className="h-5 w-11" />
          <Name text={x.who} team={x.team} />
        </div>
      ))}
    </div>
  );
}
