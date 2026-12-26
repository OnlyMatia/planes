'use client';

import { SHIP_CLASSES } from './classes.js';
import { PARTS } from './loadout.js';
import { MANEUVERS, movesFor } from './maneuvers.js';
import { BackItem } from './MenuParts.jsx';
import { useProfile } from './useProfile.js';

const MOVE_HELP = {
  break: 'a fast sideways snap',
  barrel: 'a wide roll that is hard to hit',
  skid: 'slide sideways without rolling',
  dart: 'two quick darts, left and right',
  strafe: 'dash to the side',
  phase: 'nothing can hit you for a moment',
  cobra: 'nose up, almost stop',
  hover: 'brake into a hover',
  airbrake: 'brake hard',
  quickstop: 'stop on the spot',
  anchor: 'stop dead',
  kulbit: 'a tight loop on the spot',
  herbst: 'turn around on the spot, nose high',
  splitS: 'roll over and dive back the other way',
  pedal: 'turn around flat',
  dash: 'a burst of speed',
  flip: 'turn and shoot backwards',
  blink: 'jump ahead',
  spin: 'spin on purpose',
  pirouette: 'a full turn while firing',
};

function moveRow(keys, id) {
  return id ? [[keys, `${MANEUVERS[id].name}: ${MOVE_HELP[id]}`]] : [];
}

function moveHint(keys, id) {
  return id ? [[keys, MANEUVERS[id].name.toLowerCase()]] : [];
}

const TIPS = [
  'You turn tightest at the right speed, not at full speed.',
  'Every move costs energy.',
  'Run out of energy or speed and the jet stalls.',
  'To leave a spin, hold W and keep the mouse centered.',
  'Missiles lose jets that hug the ground. Use the gun down there.',
];

export function useControls(shipClass, mode) {
  const cls = SHIP_CLASSES[shipClass];
  const aux = PARTS.aux[useProfile().jets[shipClass]?.aux];
  const moves = movesFor(cls);
  const utility = aux?.active ? { rockets: 'rockets', mines: 'mines', jammer: 'jammer' }[aux.id] || aux.name : null;
  const fleet = mode === 'fleet';
  return {
    fly: [
      ['Mouse', 'Steer'],
      ['W / S', 'Throttle up / down'],
      ['Shift', 'Afterburner'],
      ['A / D', cls.rotor ? 'Slide left / right' : 'Roll left / right'],
      ['C', 'Look back'],
      ['M', 'Map: track jets, set a waypoint'],
      ['Esc', 'Pause'],
    ],
    fight: [
      ['Left click', 'Gun'],
      ['Right click', 'Hold to zoom and steady your aim'],
      ['Q', 'Missile'],
      ['E', utility ? `Utility: ${utility}` : 'Utility, bought in the garage'],
      ['F', 'Flares'],
      ['B', 'Guided bomb'],
    ],
    moves: [
      ...moveRow('Space + A / D', moves.evade),
      ...moveRow('Space + S', moves.stop),
      ...moveRow('Space + W', moves.attack),
      ...moveRow('Space + S + A / D', moves.special),
    ],
    brief: [
      ['Mouse', 'steer'],
      ['W / S', 'throttle'],
      ['Shift', 'afterburner'],
      ['A / D', 'roll'],
      ['Left click', 'gun'],
      ['Right click', 'zoom'],
      ['Q', 'missile'],
      ...(utility ? [['E', utility]] : []),
      ['F', 'flares'],
      ...(fleet ? [] : [['B', 'bomb']]),
      ['M', 'map'],
      ['C', 'look back'],
      ...moveHint('Space + A / D', moves.evade),
      ...moveHint('Space + S', moves.stop),
      ...moveHint('Space + W', moves.attack),
      ['Esc', 'pause'],
    ],
  };
}

function Group({ title, rows, keyWidth }) {
  return (
    <section>
      <h3 className="mb-1 text-xl font-bold">{title}</h3>
      <dl>
        {rows.map(([key, label]) => (
          <div key={key} className="flex gap-3 border-b border-(--ink)/15 py-1 text-base leading-snug">
            <dt className={`${keyWidth} shrink-0 font-bold`}>{key}</dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function ControlsPanel({ shipClass, mode, onBack }) {
  const { fly, fight, moves } = useControls(shipClass, mode);
  return (
    <>
      <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
        <Group title="Fly" rows={fly} keyWidth="w-20" />
        <Group title="Fight" rows={fight} keyWidth="w-20" />
        <Group title="Moves" rows={moves} keyWidth="w-32" />
        <section>
          <h3 className="mb-1 text-xl font-bold">Tips</h3>
          <ul>
            {TIPS.map((tip) => (
              <li key={tip} className="border-b border-(--ink)/15 py-1 text-base leading-snug">
                {tip}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <BackItem onBack={onBack} />
    </>
  );
}
