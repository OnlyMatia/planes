'use client';

import { Strip } from './MenuParts.jsx';
import { BUILD_NAMES, switchBuild } from './profile.js';
import { useProfile } from './useProfile.js';

const OPTIONS = BUILD_NAMES.map((name, i) => ({ id: i, name: `Setup ${name}` }));

export default function BuildStrip({ classId, className = '' }) {
  const active = useProfile().jets[classId].build;
  return (
    <div className={className}>
      <Strip label="Saved setup" options={OPTIONS} value={active} onChange={(i) => switchBuild(classId, i)} />
    </div>
  );
}
