'use client';

import { useRef } from 'react';
import { useMenuNav } from './menuNav.js';
import { NavItem, themeFor } from './MenuParts.jsx';

export default function ExitScreen({ mode, onReturn }) {
  const root = useRef(null);
  useMenuNav(root, 'exit');
  return (
    <div ref={root} style={themeFor(mode)} className="absolute inset-0 z-10 flex flex-col justify-center bg-(--haze) px-6 text-(--ink) select-none sm:pl-14">
      <h1 className="text-5xl leading-none font-bold sm:text-6xl">Izašao si iz igre</h1>
      <p className="mt-4 mb-6 text-xl">Karticu sada možeš zatvoriti.</p>
      <div className="w-80 max-w-full">
        <NavItem primary onClick={onReturn}>
          Vrati se u igru
        </NavItem>
      </div>
    </div>
  );
}
