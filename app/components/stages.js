import { SHIP_CLASSES } from './classes.js';

export const STAGE_STARTS = [0, 5, 10, 15];
export const STAGE_NAMES = ['Service', 'Prototype', 'Experimental', 'Space-age'];
export const STAGE_PARTS = ['engine', 'wings', 'armor', 'gun', 'missile'];
export const BASE_STAGES = { engine: 0, wings: 0, armor: 0, gun: 0, missile: 0 };

export const ENERGY_COLORS = {
  f35: [0.02, 0.27, 1],
  f22: [0.27, 0.06, 1],
  su35: [0.02, 0.9, 0.24],
  f15e: [1, 0.23, 0.012],
  orni: [0.01, 0.78, 0.58],
};

export function energyColor(classId) {
  return ENERGY_COLORS[classId] || SHIP_CLASSES[classId]?.energyColor || ENERGY_COLORS.f35;
}

export function stageOf(level) {
  if (level >= STAGE_STARTS[3]) return 3;
  if (level >= STAGE_STARTS[2]) return 2;
  return level >= STAGE_STARTS[1] ? 1 : 0;
}

export function stagesFromLevels(levels) {
  return {
    engine: stageOf(Math.max(levels.engine || 0, levels.fuel || 0)),
    wings: stageOf(levels.handling || 0),
    armor: stageOf(levels.armor || 0),
    gun: stageOf(levels.gun || 0),
    missile: stageOf(Math.max(levels.missile || 0, levels.flares || 0)),
  };
}

export function stageKey(stages) {
  return stages ? STAGE_PARTS.map((p) => stages[p] || 0).join('') : '00000';
}

export function isEvolved(stages) {
  return !!stages && STAGE_PARTS.some((p) => stages[p] > 0);
}

export function capStages(stages, look = 3) {
  if (look >= 3) return stages;
  return Object.fromEntries(STAGE_PARTS.map((p) => [p, Math.min(stages[p] || 0, look)]));
}

export function topStage(stages) {
  return Math.max(...STAGE_PARTS.map((p) => stages[p] || 0));
}
