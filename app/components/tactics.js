import { enemyCapital, ownCapital } from './capitals.js';
import { game } from './game.js';

const STRIKERS = 3;

export const POSTURES = {
  attack: { name: 'Attack', split: [0.5, 0.3] },
  balanced: { name: 'Balanced', split: [1 / 3, 1 / 3] },
  defense: { name: 'Defense', split: [0.2, 0.3] },
};

export const tactics = { teams: {} };

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function assign(plan) {
  const [a, e] = POSTURES[plan.posture].split;
  const n = plan.members.length;
  const attack = Math.round(n * a);
  const escort = Math.round(n * e);
  plan.members.forEach((m, i) => {
    const duty = i < attack ? 'attack' : i < attack + escort ? 'escort' : 'defend';
    if (m.duty !== duty) {
      m.duty = duty;
      m.dutyChanged = true;
    }
  });
  plan.counts = { attack, escort, defend: n - attack - escort };
}

function nextPosture(team, current) {
  const own = ownCapital(team);
  const foe = enemyCapital(team);
  const lead = (foe ? foe.hits : 0) - (own ? own.hits : 0);
  const weights = { attack: 1 + Math.max(0, lead) * 0.7, balanced: 1, defense: 1 + Math.max(0, -lead) * 0.7 };
  weights[current] *= 0.2;
  const total = weights.attack + weights.balanced + weights.defense;
  let roll = Math.random() * total;
  for (const key of ['attack', 'balanced', 'defense']) {
    roll -= weights[key];
    if (roll <= 0) return key;
  }
  return 'balanced';
}

function assignStrike(plan) {
  const jets = game.enemies.reduce((n, e) => n + (e.team === 1 && e.alive ? 1 : 0), 0);
  const targets = game.turrets.reduce((n, tu) => n + (tu.alive ? 1 : 0), 0);
  const strikers = targets ? Math.min(plan.members.length, STRIKERS + (jets < 4 ? 1 : 0)) : 0;
  plan.members.forEach((m, i) => {
    const duty = i < strikers ? 'strike' : 'cover';
    if (m.duty === duty) return;
    m.duty = duty;
    m.dutyChanged = true;
  });
  plan.counts = { attack: strikers, escort: 0, defend: plan.members.length - strikers };
}

export function setupTactics() {
  tactics.teams = {};
  for (const e of game.enemies) {
    e.duty = null;
    e.dutyChanged = false;
  }
  if (game.mode === 'assault') {
    const members = shuffle(game.enemies.filter((e) => e.team === 0 && !e.pilot));
    tactics.teams[0] = { posture: 'attack', until: game.time + rand(35, 50), members, counts: null, changedAt: -10 };
    assignStrike(tactics.teams[0]);
    return;
  }
  if (game.mode !== 'fleet') return;
  for (const team of [0, 1]) {
    const members = shuffle(game.enemies.filter((e) => e.team === team && e.role !== 'heavy' && !e.pilot));
    const plan = { posture: 'balanced', until: game.time + rand(25, 40), members, counts: null, changedAt: -10 };
    assign(plan);
    tactics.teams[team] = plan;
  }
}

export function updateTactics() {
  if (game.result) return;
  if (game.mode === 'assault') {
    const plan = tactics.teams[0];
    if (!plan || game.time < plan.until) return;
    plan.until = game.time + rand(35, 55);
    plan.changedAt = game.time;
    plan.members.push(plan.members.shift());
    assignStrike(plan);
    return;
  }
  if (game.mode !== 'fleet') return;
  for (const team of [0, 1]) {
    const plan = tactics.teams[team];
    if (!plan || game.time < plan.until) continue;
    plan.posture = nextPosture(team, plan.posture);
    plan.until = game.time + rand(30, 50);
    plan.changedAt = game.time;
    assign(plan);
  }
}
