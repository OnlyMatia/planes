'use client';

import { useState } from 'react';
import { cleanName, filterName, updateSettings } from './settings.js';
import { useSetting } from './useSetting.js';

export default function NameField() {
  const saved = useSetting('name');
  const [draft, setDraft] = useState(null);
  const write = (text, composing) => {
    setDraft(composing ? text : filterName(text));
    updateSettings({ name: cleanName(text) });
  };
  return (
    <label className="flex items-center gap-4 text-xl">
      Your name
      <input
        type="text"
        data-nav
        data-name
        value={draft ?? saved}
        placeholder="Type it here"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => write(e.target.value, e.nativeEvent.isComposing)}
        onCompositionEnd={(e) => write(e.currentTarget.value, false)}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if ((e.code !== 'Enter' && e.code !== 'NumpadEnter') || e.nativeEvent.isComposing) return;
          e.preventDefault();
          document.querySelector('[data-play]')?.focus();
        }}
        className="h-12 w-60 border-b-3 border-(--ink)/60 bg-(--haze)/70 px-3 text-2xl font-bold text-(--ink) outline-none placeholder:font-normal placeholder:text-(--ink)/60 hover:border-(--ink) focus:border-(--mark)"
      />
    </label>
  );
}
