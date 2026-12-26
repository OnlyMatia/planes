'use client';

import { SHIP_CLASSES } from './classes.js';
import { PARTS } from './loadout.js';
import { BackItem } from './MenuParts.jsx';
import { useProfile } from './useProfile.js';

const STOPS = { hover: 'hover', cobra: 'cobra', airbrake: 'airbrake' };

const TIPS = [
  'You turn tightest at the right speed, not at full speed.',
  'Every move costs energy.',
  'Run out of energy or speed and the jet stalls.',
  'To leave a spin, hold W and keep the mouse centered.',
];

export function useControls(shipClass) {
  const cls = SHIP_CLASSES[shipClass];
  const aux = PARTS.aux[useProfile().jets[shipClass]?.aux];
  const stop = STOPS[cls.maneuvers.find((m) => STOPS[m])] || 'airbrake';
  const utility = aux?.active ? { rockets: 'rockets', mines: 'mines', jammer: 'jammer' }[aux.id] : null;
  return {
    fly: [
      ['Mouse', 'Steer'],
      ['W / S', 'Throttle up / down'],
      ['Shift', 'Afterburner'],
      ['A / D', 'Roll left / right'],
      ['C', 'Look back'],
      ['Esc', 'Pause'],
    ],
    fight: [
      ['Left click', 'Gun'],
      ['Right click', 'Hold to zoom and steady your aim'],
      ['Q', 'Missile'],
      ['E', `Utility: ${utility || 'rockets, mines or jammer'}`],
      ['F', 'Flares'],
    ],
    moves: [
      ['Space + A / D', 'Break roll'],
      ['Space + S', `Full stop (${stop} on the ${cls.name})`],
      ['Space + W', cls.vectoring ? 'Kulbit, a tight loop' : `Kulbit (not on the ${cls.name})`],
      ['Space + S + A / D', 'Spin on purpose'],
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
      ['C', 'look back'],
      ['Space + A / D', 'break roll'],
      ['Space + S', stop],
      ...(cls.vectoring ? [['Space + W', 'kulbit']] : []),
      ['Space + S + A / D', 'spin'],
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

export default function ControlsPanel({ shipClass, onBack }) {
  const { fly, fight, moves } = useControls(shipClass);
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
