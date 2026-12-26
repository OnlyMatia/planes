'use client';

import { useRef } from 'react';
import { useMenuNav } from './menuNav.js';
import { NavItem, THEME } from './MenuParts.jsx';

export default function ExitScreen({ onReturn }) {
  const root = useRef(null);
  useMenuNav(root, 'exit');
  return (
    <div ref={root} style={THEME} className="absolute inset-0 z-10 flex flex-col justify-center bg-(--haze) px-6 text-(--ink) select-none sm:pl-14">
      <h1 className="text-5xl leading-none font-bold sm:text-6xl">You left the game</h1>
      <p className="mt-4 mb-6 text-xl">Your progress is saved. You can close this tab.</p>
      <div className="w-80 max-w-full">
        <NavItem primary onClick={onReturn}>
          Back to the game
        </NavItem>
      </div>
    </div>
  );
}
