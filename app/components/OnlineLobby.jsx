'use client';

import { useEffect } from 'react';
import { MAPS, MISSIONS } from './infantryMaps.js';
import { Strip } from './MenuParts.jsx';
import { closeLobby, openLobby, useLobby } from './netClient.js';
import { updateSettings } from './settings.js';
import { useSetting } from './useSetting.js';

const TEAM_LIST = [
  { id: 'auto', name: 'With friends' },
  { id: '2', name: 'Against them' },
];
const LIGHTS = { ready: 'bg-(--good)', connecting: 'bg-(--coin)', failed: 'bg-(--mark)' };

function describe({ status, players, map, mission }) {
  if (status === 'failed') return 'The server is not running';
  if (status !== 'ready') return 'Connecting to the server';
  const crowd = players === 1 ? '1 player online' : players ? `${players} players online` : 'Nobody is playing yet';
  const battle = [MISSIONS[mission]?.name || mission, MAPS[map]?.name || map].filter(Boolean).join(', ');
  return battle ? `${crowd} · ${battle}` : crowd;
}

export default function OnlineLobby() {
  const team = useSetting('team');
  const lobby = useLobby();

  useEffect(() => {
    openLobby();
    return () => closeLobby();
  }, []);

  return (
    <>
      <p className="mb-1.5 text-lg">Team</p>
      <Strip big label="Team" options={TEAM_LIST} value={team === '2' ? '2' : 'auto'} onChange={(id) => updateSettings({ team: id })} />
      <p role="status" className="mt-4 flex items-center gap-2.5 text-lg">
        <span className={`size-2.5 rounded-full ${LIGHTS[lobby.status] || LIGHTS.connecting}`} />
        {describe(lobby)}
      </p>
    </>
  );
}
