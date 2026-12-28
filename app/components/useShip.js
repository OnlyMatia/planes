import { use, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { loadedModel, loadModel } from './modelLoader.js';
import { createShip, SHIP_MODEL_URLS, SHIP_PARTS_URLS } from './shipModel.js';
import { capStages, isEvolved, stageKey, stagesFromLevels } from './stages.js';
import { useProfile } from './useProfile.js';

let preview = null;
const listeners = new Set();

export function previewStages(classId, stages) {
  const next = stages ? { classId, stages } : null;
  if (!next && !preview) return;
  if (next && preview && preview.classId === classId && stageKey(preview.stages) === stageKey(stages)) return;
  preview = next;
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const current = () => preview;
const nothing = () => null;

let shown = null;
let first = null;

function firstModel(classId) {
  const id = SHIP_MODEL_URLS[classId] ? classId : 'f35';
  return loadModel(SHIP_MODEL_URLS[id])
    .then((scene) => ({ id, scene }))
    .catch(() => loadModel(SHIP_MODEL_URLS.f35).then((scene) => ({ id: 'f35', scene })));
}

export function useShipScene(classId) {
  const [, refresh] = useState(0);
  const url = SHIP_MODEL_URLS[classId] || SHIP_MODEL_URLS.f35;
  if (!first) first = firstModel(classId);
  const start = use(first);
  const scene = loadedModel(url);
  if (scene && shown?.scene !== scene) shown = { id: SHIP_MODEL_URLS[classId] ? classId : 'f35', scene };
  else if (!shown) shown = start;
  useEffect(() => {
    if (loadedModel(url)) return;
    let live = true;
    loadModel(url)
      .then(() => {
        if (live) refresh((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);
  return shown;
}

export function preloadShipParts(classId) {
  const url = SHIP_PARTS_URLS[classId];
  return url ? loadModel(url).catch(() => null) : Promise.resolve(null);
}

export function useShipParts(classId, needed) {
  const url = needed ? SHIP_PARTS_URLS[classId] : null;
  const [, refresh] = useState(0);
  const scene = url ? loadedModel(url) : null;
  useEffect(() => {
    if (!url || loadedModel(url)) return;
    let live = true;
    loadModel(url)
      .then(() => {
        if (live) refresh((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);
  return scene;
}

export function useShipStages(classId) {
  const { levels, look } = useProfile().jets[classId];
  const shown = useSyncExternalStore(subscribe, current, nothing);
  const own = useMemo(() => capStages(stagesFromLevels(levels), look), [levels, look]);
  return shown && shown.classId === classId ? shown.stages : own;
}

export function usePlayerShip(classId, source, paint) {
  const wanted = useShipStages(classId);
  const key = stageKey(wanted);
  const parts = useShipParts(classId, isEvolved(wanted));
  return useMemo(() => {
    const [engine, wings, armor, gun, missile] = key.split('').map(Number);
    const ship = createShip(classId, 'player', { shadows: true, source, paint: null, stages: { engine, wings, armor, gun, missile }, parts });
    if (paint.current) ship.setPaint(paint.current);
    return ship;
  }, [classId, source, key, parts, paint]);
}
