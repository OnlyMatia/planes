'use client';

import { duel } from './infantryGuns.js';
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

const TIPS = [
  'You turn tightest at the right speed, not at full speed.',
  'Every move costs energy.',
  'Run out of energy or speed and the jet stalls.',
  'To leave a spin, hold W and keep the mouse centered.',
  'Missiles lose jets that hug the ground. Use the gun down there.',
];

const SOLDIER = {
  fly: [
    ['Mouse', 'Look around'],
    ['W A S D', 'Walk, or drive the tank'],
    ['Left Shift', 'Hold to run'],
    ['Left Ctrl', 'Hold to crouch, let go to stand up'],
    ['Space', 'Jump, leave the plane, open the parachute'],
    ['Space twice', 'Climb on what is in front of you'],
    ['F', 'Open a chest, search a soldier, help a friend up, get in or out of the tank'],
    ['Tab', 'Open your bag. Drag guns where you want them'],
    ['H', 'Heal yourself. Hold it when you are down to use a self revive'],
    ['N', 'Music on or off'],
    ['Esc', 'Pause'],
  ],
  fight: [
    ['Left click', 'Shoot, or dig with the pickaxe'],
    ['Right click', 'Hold to aim'],
    ['R', 'Reload'],
    ['1 to 6', 'What you carry in your hands'],
    ['2', 'Pickaxe at the start: dig a trench or break a wall'],
    ['Q', 'Rocket launcher and back, when you have one'],
    ['G', 'Take a grenade in your hand, or go back to your gun'],
    ['Scroll', 'With a grenade: smoke, flash, mine. With a gun: next gun'],
    ['Left click', 'With a grenade: hold to aim, let go to throw'],
    ['Middle click twice', 'Mark a place. A few soldiers near you go there. Twice on the mark removes it'],
    ['E', 'Air strike where you look, when you have a gold radio'],
    ['1 to 3', 'In the tank: drive, cannon, machine gun'],
  ],
  brief: [
    ['W A S D', 'walk'],
    ['Left Shift', 'run'],
    ['Left Ctrl', 'crouch'],
    ['Left click', 'shoot'],
    ['Right click', 'aim'],
    ['1 to 6', 'guns and pickaxe'],
    ['Tab', 'bag'],
    ['G, then left click', 'throw a grenade'],
    ['Middle click twice', 'send soldiers there'],
    ['H', 'heal'],
    ['F', 'chest or tank'],
    ['Space twice', 'climb'],
  ],
  tips: [
    'Colors show how good a thing is: gray, green, blue, purple and gold. Gold is the best.',
    'In Attack you jump from a plane. Land inside the ring, or you jump again. Every zone you take is a new checkpoint.',
    'Your health does not come back by itself. Collect white first aid kits and press H.',
    'Break a window and climb through it with Space twice. Most houses have stairs.',
    'Every shot breaks only the part you hit. Break the walls at the bottom and the whole building falls.',
    'The tank drives over cars, walls and trees.',
    'Aim to shoot straighter. Crouching helps too.',
    'Every gun has its distance. Open your bag to see it: shotgun and SMG close, rifles in the middle, snipers far away.',
  ],
};

const SQUAD = {
  ...SOLDIER,
  fight: [
    ['Left click', 'Shoot, or cut with the knife'],
    ['Right click', 'Hold to aim. With the knife: a strong stab'],
    ['R', 'Reload'],
    ['1, 2, 3', 'Rifle, pistol, knife'],
    ['V', 'Knife trick'],
    ['B', 'Buy, at the start of a round'],
    ['G', 'Take a grenade in your hand. Scroll changes it'],
    ['F', 'Door, bomb, or take a gun from the ground'],
    ['Tab', 'Hold to see the score'],
  ],
  brief: [
    ['W A S D', 'walk'],
    ['Left Shift', 'run (loud)'],
    ['Left Ctrl', 'crouch'],
    ['1, 2, 3', 'rifle, pistol, knife'],
    ['V', 'knife trick'],
    ['B', 'buy'],
    ['G, then left click', 'throw a grenade'],
    ['F', 'door or bomb'],
    ['Tab', 'score'],
  ],
  tips: [
    'Everybody starts with a pistol. Win rounds and take enemies down to earn money.',
    'If you fall you lose your guns. If you stay alive you keep them.',
    'Walk or crouch near the enemy. Running is loud.',
    'Stopping the bomb takes 10 seconds, or 5 with a defuse kit.',
    'A closed door blocks bullets and eyes. A few grenades break it.',
    'You can break the wooden walls and open a new way.',
  ],
};

export function useControls(shipClass, mode) {
  const cls = SHIP_CLASSES[shipClass];
  const aux = PARTS.aux[useProfile().jets[shipClass]?.aux];
  const moves = movesFor(cls);
  const utility = aux?.active ? { rockets: 'rockets', mines: 'mines', jammer: 'jammer' }[aux.id] || aux.name : null;
  if (mode === 'ground') return duel ? SQUAD : SOLDIER;
  return {
    tips: TIPS,
    fly: [
      ['Mouse', 'Steer'],
      ['W / S', 'Throttle up / down'],
      ['Shift', 'Afterburner'],
      ['A / D', cls.rotor ? 'Slide left / right' : 'Roll left / right'],
      ['V', 'Cockpit or outside view'],
      ['C', 'Look back'],
      ['M', 'Map: track jets, set a waypoint'],
      ['N', 'Music on or off'],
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
      ['W / S', 'speed'],
      ['Shift', 'afterburner'],
      ['Left click', 'shoot'],
      ['Right click', 'zoom'],
      ['Q', 'missile'],
      ...(utility ? [['E', utility]] : []),
      ['F', 'flares'],
      ['B', 'bomb'],
      ['Space', 'dodge'],
      ['V', 'cockpit'],
      ['M', 'map'],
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
  const { fly, fight, moves, tips } = useControls(shipClass, mode);
  return (
    <>
      <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
        <Group title={mode === 'ground' ? 'Move' : 'Fly'} rows={fly} keyWidth="w-20" />
        <Group title="Fight" rows={fight} keyWidth="w-20" />
        {moves && <Group title="Moves" rows={moves} keyWidth="w-32" />}
        <section className="sm:col-span-2">
          <h3 className="mb-1 text-xl font-bold">Tips</h3>
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {tips.map((tip) => (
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
