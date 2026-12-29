'use client';

import { useEffect } from 'react';
import { SKY_TEAMS } from './airState.js';
import { MAPS, MISSIONS, ONLINE } from './infantryMaps.js';
import { Strip } from './MenuParts.jsx';
import { closeLobby, enterRoom, openLobby, useLobby } from './netClient.js';
import { updateSettings } from './settings.js';
import { useSetting } from './useSetting.js';

const TEAM_LIST = [
  { id: 'auto', name: 'With friends' },
  { id: '2', name: 'Against friends' },
];
const LIGHTS = { ready: 'bg-(--good)', connecting: 'bg-(--coin)', failed: 'bg-(--mark)' };

function describe({ status, players, map }) {
  if (status === 'failed') return 'The server is not running';
  if (status !== 'ready') return 'Getting the battle ready';
  const crowd = players === 1 ? '1 player is in this battle' : players ? `${players} players are in this battle` : 'Nobody is in this battle yet';
  return map ? `${crowd} · ${MAPS[map]?.name || map}` : crowd;
}

export default function OnlineLobby({ mode }) {
  const ground = mode === 'ground';
  const teams = ground || SKY_TEAMS.includes(mode);
  const team = useSetting('team');
  const room = useSetting('room');
  const lobby = useLobby();
  const modes = ONLINE.map((id) => ({ id, name: lobby.rooms[id] ? `${MISSIONS[id].name} (${lobby.rooms[id]})` : MISSIONS[id].name }));

  useEffect(() => {
    openLobby();
    return () => closeLobby();
  }, []);

  useEffect(() => {
    enterRoom();
  }, [mode]);

  const choose = (id) => {
    updateSettings({ room: id });
    enterRoom();
  };

  return (
    <>
      {ground && (
        <>
          <p className="mb-1.5 text-lg">Mission</p>
          <Strip big label="Mission" options={modes} value={room} onChange={choose} columns={3} />
        </>
      )}
      {teams && (
        <>
          <p className="mt-4 mb-1.5 text-lg">How do you want to play?</p>
          <Strip big label="How do you want to play?" options={TEAM_LIST} value={team === '2' ? '2' : 'auto'} onChange={(id) => updateSettings({ team: id })} />
        </>
      )}
      <p role="status" className="mt-4 flex items-center gap-2.5 text-lg">
        <span className={`size-2.5 rounded-full ${LIGHTS[lobby.status] || LIGHTS.connecting}`} />
        {describe(lobby)}
      </p>
    </>
  );
}
