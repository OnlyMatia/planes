import { useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { PARKED } from './baseLayout.js';
import { BASE_MODEL_URLS } from './baseModel.js';
import { CAPITAL_MODEL_URLS, TURRET_MODEL_URLS } from './capitalModel.js';
import { raiseProgress } from './loading.js';
import { loadModel } from './modelLoader.js';
import { FLEET } from './modes.js';
import { SHIP_LOD_URLS } from './shipLod.js';
import { SHIP_MODEL_URLS } from './shipModel.js';
import { loadTerrain, TERRAIN } from './terrain.js';

const LAND_PARTS = 4;
const FROM = 0.1;
const TO = 0.85;

const JETS = [...Object.values(SHIP_MODEL_URLS), ...Object.keys(SHIP_MODEL_URLS).map((id) => SHIP_LOD_URLS[id])];
const PARKED_JETS = [...new Set(PARKED.map((p) => p.jet))].filter((id) => SHIP_LOD_URLS[id]).map((id) => SHIP_LOD_URLS[id]);
const SHIPS = [...FLEET.capitals.map((c) => CAPITAL_MODEL_URLS[c.design]), ...FLEET.capitals.map((c) => TURRET_MODEL_URLS[c.design])];

function modelsFor(mode) {
  if (mode === 'ground') return [BASE_MODEL_URLS[0]];
  return [JETS, mode === 'fleet' ? SHIPS : [...BASE_MODEL_URLS, ...PARKED_JETS]];
}

export function fetchWorld(mode, shipClass) {
  const manager = THREE.DefaultLoadingManager;
  const before = manager.onProgress;
  const land = mode === 'fleet' ? 0 : LAND_PARTS;
  let seen = { loaded: 0, total: 0 };
  let base = null;
  let ground = 0;
  const report = () => {
    const total = seen.total - (base?.total || 0) + land;
    const loaded = seen.loaded - (base?.loaded || 0) + ground;
    if (total > 0) raiseProgress(FROM + (TO - FROM) * Math.min(1, loaded / total));
  };
  manager.onProgress = (url, loaded, total) => {
    base ||= { loaded: loaded - 1, total: loaded - 1 };
    seen = { loaded, total };
    report();
  };
  raiseProgress(FROM);
  loadModel(SHIP_MODEL_URLS[shipClass] || SHIP_MODEL_URLS.f35).catch(() => {});
  if (land) {
    useTexture.preload(Object.values(TERRAIN.textures));
    loadTerrain()
      .then(() => {
        ground = land;
        report();
      })
      .catch(() => {});
  }
  modelsFor(mode).forEach((urls) => useGLTF.preload(urls, false, true));
  return () => {
    manager.onProgress = before;
  };
}
