'use client';

import { lazy, Suspense } from 'react';
import { MISSION_ORDER, MISSIONS } from './infantryMaps.js';
import { Strip } from './MenuParts.jsx';
import { MODE_INFO, MODE_LIST, ONLINE_TEXT } from './modeInfo.js';
import { updateSettings } from './settings.js';
import { useSetting } from './useSetting.js';

const OnlineLobby = lazy(() => import('./OnlineLobby.jsx'));

const TASKS = [...MISSION_ORDER.map((id) => ({ id, name: MISSIONS[id].name })), { id: 'random', name: 'Surprise me' }];
const MODE_TEXT = Object.fromEntries(MODE_LIST.map((m) => [m.id, m.text]));
const PLACES = [
  { id: 'alone', name: 'Alone' },
  { id: 'online', name: 'Online' },
];

export function ModeList({ mode }) {
  return (
    <div role="radiogroup" aria-label="Game mode" className="grid gap-1">
      {MODE_LIST.map(({ id, name }) => {
        const active = id === mode;
        const choose = () => {
          if (!active) updateSettings({ mode: id });
        };
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            data-nav
            data-mode={id}
            tabIndex={active ? 0 : -1}
            onFocus={choose}
            onClick={choose}
            style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 20px) 100%, 0 100%)' }}
            className={`flex h-15 cursor-pointer items-center pr-10 pl-5 text-left text-[1.75rem] leading-none outline-none focus-visible:bg-(--mark) focus-visible:text-(--haze) ${active ? 'bg-(--ink) font-bold text-(--haze)' : 'bg-(--ink)/10 hover:bg-(--ink)/25'}`}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}

function PlayOptions({ mode, task, online }) {
  return (
    <>
      <div className="mb-4 w-80">
        <Strip big label="Alone or online" options={PLACES} value={online ? 'online' : 'alone'} onChange={(id) => updateSettings({ online: id === 'online' })} />
      </div>
      {online ? (
        <Suspense fallback={null}>
          <OnlineLobby mode={mode} />
        </Suspense>
      ) : (
        mode === 'ground' && (
          <>
            <p className="mb-1.5 text-lg">Mission</p>
            <Strip big label="Mission" options={TASKS} value={task} onChange={(id) => updateSettings({ task: id })} columns={3} />
          </>
        )
      )}
    </>
  );
}

export function ModeDetails({ mode }) {
  const saved = useSetting('task');
  const room = useSetting('room');
  const online = useSetting('online');
  const task = MISSIONS[saved] ? saved : 'random';
  const ground = mode === 'ground';
  const text = !ground ? (online ? ONLINE_TEXT : MODE_TEXT)[mode] : online ? (MISSIONS[room] || MISSIONS.bomb).order : task === 'random' ? MODE_INFO.ground.text : MISSIONS[task].order;
  return (
    <>
      <PlayOptions mode={mode} task={task} online={online} />
      <p className={`mb-5 max-w-[30rem] text-xl leading-snug mt-4 min-h-[2lh]`}>{text}</p>
    </>
  );
}
