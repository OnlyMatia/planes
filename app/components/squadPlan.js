import { BOMB } from './bombRules.js';
import { field, rand } from './infantry.js';
import { blockedAt, clearLine, groundAt, nav, openSpot } from './infantryNav.js';
import { YARD } from './yardPlan.js';

const near = (s, p, d) => (s.u - p.u) ** 2 + (s.v - p.v) ** 2 < d * d;
const gap = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
const SETUPS = [[0, 0, 1, 1, -1], [0, 1, 0, 1, -1], [0, 0, 1, 1, 1], [1, 1, 0, 0, 0], [0, 1, -1, 0, 1]];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const RECENT = 7;

const EYE = 1.55;
const sight = (a, b, high = 1.3) => clearLine(a.u, groundAt(a.u, a.v) + EYE, a.v, b.u, groundAt(b.u, b.v) + high, b.v);

function bestSpots(q, targets, { from, to, count, apart, least }) {
  const list = [];
  for (let du = -to; du <= to; du += 1.5) {
    for (let dv = -to; dv <= to; dv += 1.5) {
      const p = { u: q.u + du, v: q.v + dv };
      const far = Math.hypot(du, dv);
      if (far < from || far > to || blockedAt(p.u, p.v)) continue;
      let score = 0;
      let look = null;
      let top = 0;
      for (const goal of targets) {
        const d = gap(p, goal);
        if (d < least || d > 46 || !sight(p, goal)) continue;
        const worth = 3 - Math.abs(d - 20) * 0.05;
        score += worth;
        if (worth > top) {
          top = worth;
          look = goal;
        }
      }
      if (!look) continue;
      const shield = nav.covers.reduce((best, c) => (Math.hypot(c.u - p.u, c.v - p.v) < 1.5 ? 2 : best), 0);
      list.push({ ...p, lu: look.u, lv: look.v, look, score: score + shield - far * 0.04 + Math.random() * 0.4 });
    }
  }
  list.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const x of list) {
    const same = kept.filter((k) => k.look === x.look).length;
    if (kept.length < count && same < Math.ceil(count / Math.max(1, targets.length)) + 1 && kept.every((k) => gap(k, x) > apart)) kept.push(x);
  }
  return kept;
}

function plot() {
  return YARD.sites.map((q, i) => {
    const doorsIn = YARD.lanes[i].map((lane) => ({ u: lane[lane.length - 1][0], v: lane[lane.length - 1][1] }));
    const halls = doorsIn.concat(YARD.lanes[i].map((lane) => ({ u: (lane[lane.length - 1][0] * 2 + q.u) / 3, v: (lane[lane.length - 1][1] * 2 + q.v) / 3 })));
    const holds = !YARD.scout ? [] : bestSpots(q, halls, { from: 0, to: 17, count: 5, apart: 5, least: 9 });
    const guards = bestSpots(q, [{ u: q.u, v: q.v }], { from: 7, to: 21, count: 6, apart: 6, least: 6 });
    return { holds: holds.length >= 3 ? holds : YARD.holds[i], guards: guards.length >= 3 ? guards : YARD.holds[i] };
  });
}

export function tactics({ task, bomb, up, human, attacks, siteAt }) {
  let plan = { site: 0, phase: 'walk', aim: { u: 0, v: 0 }, goAt: 0, startAt: 0, turned: false };
  let setup = SETUPS[0];
  let intel = [new Map(), new Map()];
  let retake = false;
  let maps = null;
  const works = new Map();
  const t = () => field.time;
  const left = () => task.endAt - t();
  const bots = (team) => up(team).filter((s) => !human(s));

  const laneTo = (s, site, lane) => {
    s.lane = YARD.lanes[site][lane % YARD.lanes[site].length].map(([u, v]) => openSpot(u + rand(-1.6, 1.6), v + rand(-1.6, 1.6), { u: 0, v: 0 }));
    s.leg = 0;
  };

  const reset = (squad) => {
    maps ??= plot();
    const site = Math.random() < 0.5 ? 0 : 1;
    const q = YARD.sites[site];
    const mode = pick(['rush', 'group', 'group', 'split', 'split']);
    const main = Math.floor(rand(0, YARD.lanes[site].length - 0.001));
    plan = { site, mode, main, phase: 'walk', aim: openSpot(q.u + rand(-3.5, 3.5), q.v + rand(-3.5, 3.5), { u: 0, v: 0 }), goAt: 0, startAt: 0, turned: false, wait: mode === 'rush' ? 0 : rand(2, 11) };
    setup = [...pick(SETUPS)].sort(() => Math.random() - 0.5);
    intel = [new Map(), new Map()];
    retake = false;
    works.clear();
    for (const team of [0, 1]) {
      squad(team).forEach((s, i) => {
        Object.assign(s, { duty: i, order: null, lane: null, leg: 0, spotIn: null, toss: null, heardAt: -9, pathAt: -9, swayAt: 0 });
        if (team === field.attacker) laneTo(s, site, mode === 'split' && i % 5 > 2 ? main + 1 : main);
      });
    }
  };

  const goLive = () => {
    plan.startAt = t();
  };

  const settle = (s) => {
    const q = YARD.sites[plan.site];
    const a = (s.duty / 5) * Math.PI * 2 + s.seed * 2;
    s.spotIn = openSpot(q.u + Math.cos(a) * rand(4, 8.5), q.v + Math.sin(a) * rand(4, 8.5), { u: 0, v: 0 });
  };

  const execute = () => {
    plan.phase = 'go';
    plan.goAt = t();
    const q = YARD.sites[plan.site];
    let sent = 0;
    for (const s of bots(field.attacker)) {
      settle(s);
      const kind = ['flash', 'smoke', 'grenade'].find((k) => s.pocket[k]);
      if (!kind || sent > 2 || gap(s, q) > 44) continue;
      const hold = pick(maps[plan.site].holds);
      s.toss = { kind, u: kind === 'smoke' ? q.u + rand(-5, 5) : hold.u + rand(-1.5, 1.5), v: kind === 'smoke' ? q.v + rand(-5, 5) : hold.v + rand(-1.5, 1.5), until: t() + 3.5 };
      sent += 1;
    }
  };

  const turnAway = () => {
    plan.site = 1 - plan.site;
    plan.turned = true;
    plan.phase = 'walk';
    plan.startAt = t();
    const q = YARD.sites[plan.site];
    plan.aim = openSpot(q.u + rand(-3.5, 3.5), q.v + rand(-3.5, 3.5), { u: 0, v: 0 });
    for (const s of bots(field.attacker)) {
      const lanes = YARD.lanes[plan.site];
      let best = 0;
      lanes.forEach((lane, i) => {
        const [u, v] = lane[lane.length - 1];
        const [bu, bv] = lanes[best][lanes[best].length - 1];
        if (gap(s, { u, v }) < gap(s, { u: bu, v: bv })) best = i;
      });
      laneTo(s, plan.site, best);
      s.leg = s.lane.length - 1;
      s.spotIn = null;
    }
  };

  const listen = () => {
    for (const s of up(1 - field.attacker).concat(up(field.attacker))) {
      const book = intel[s.team];
      const o = s.visible && s.target?.alive ? s.target : null;
      const heard = !o && t() - s.heardAt < 0.5 ? { u: s.heardU, v: s.heardV, id: s.heardId } : null;
      const got = o || heard;
      if (got) book.set(got.id, { u: got.u, v: got.v, at: t(), bomb: o === bomb.by && !!o });
    }
    for (const book of intel) for (const [id, c] of book) if (t() - c.at > RECENT || !field.soldiers[id]?.alive) book.delete(id);
  };
  const around = (team, p, far) => {
    let n = 0;
    for (const c of intel[team].values()) if (near(c, p, far)) n += 1;
    return n;
  };
  const scare = () => {
    for (const s of bots(1 - field.attacker)) {
      if (s.toss || s.visible) continue;
      const kind = ['grenade', 'flash', 'smoke'].find((k) => s.pocket[k]);
      if (!kind) continue;
      const near2 = [...intel[s.team].values()].filter((c) => t() - c.at < 1.2 && gap(c, s) > 11 && gap(c, s) < 34);
      if (near2.length < 2) continue;
      const c = near2[0];
      s.toss = { kind, u: c.u + rand(-1, 1), v: c.v + rand(-1, 1), until: t() + 2.5 };
      return;
    }
  };
  const carrierSeen = (p) => [...intel[1 - field.attacker].values()].some((c) => c.bomb && near(c, p, 40));

  const think = () => {
    listen();
    if (task.phase !== 'live') return;
    if (bomb.state === 'planted') {
      if (!retake) {
        const men = up(1 - field.attacker);
        const ready = men.filter((s) => near(s, bomb, 30)).length;
        const spare = bomb.fuseAt - t();
        const need = men.some((s) => s.tool) ? BOMB.quick : BOMB.defuse;
        retake = ready >= Math.min(3, men.length) || spare < need + 13;
      }
      return;
    }
    scare();
    if (plan.phase !== 'walk') return;
    const team = bots(field.attacker);
    if (!team.length) return;
    const q = YARD.sites[plan.site];
    const lead = bomb.by && human(bomb.by) ? bomb.by : null;
    if (lead && siteAt(lead) < 0) {
      const other = YARD.sites[1 - plan.site];
      if (gap(lead, other) < 32 && gap(lead, other) + 12 < gap(lead, q)) {
        turnAway();
        return;
      }
    }
    const ready = team.filter((s) => s.leg >= s.lane.length - 1 && near(s, s.lane[s.lane.length - 1], 7)).length;
    const waited = t() - plan.startAt;
    const seen = around(field.attacker, q, 26);
    if (!plan.turned && seen >= 3 && left() > 48 && waited > 8 && ready < team.length) {
      turnAway();
      return;
    }
    const most = plan.mode === 'rush' ? 17 : 34;
    if ((ready >= team.length && waited > (plan.mode === 'rush' ? 0 : 9 + plan.wait)) || (ready >= Math.max(2, team.length - 1) && waited > most - 8) || waited > most || left() < 42) execute();
  };

  const hunter = (s) => {
    const back = YARD.back[plan.site];
    if (bomb.state === 'planted') {
      if (bomb.fuseAt - t() < 5.5) {
        const l = gap(s, bomb) || 1;
        return { ...openSpot(bomb.u + ((s.u - bomb.u) / l) * 27, bomb.v + ((s.v - bomb.v) / l) * 27, { u: 0, v: 0 }), radius: 4, run: true, look: bomb };
      }
      const list = maps[bomb.site < 0 ? plan.site : bomb.site].guards;
      const spot = list[s.duty % list.length];
      const b = YARD.back[bomb.site < 0 ? plan.site : bomb.site];
      return { u: spot.u, v: spot.v, radius: 1.6, run: gap(s, spot) > 6, look: s.duty % 2 ? bomb : { u: b[0], v: b[1] } };
    }
    if (bomb.state === 'dropped') {
      const line = bots(field.attacker).sort((a, b) => gap(a, bomb) - gap(b, bomb));
      if (line[0] === s) return { u: bomb.u, v: bomb.v, radius: 0.8, run: true, look: null };
      if (line.indexOf(s) === 1) return { u: bomb.u, v: bomb.v, radius: 7, run: true, look: { u: back[0], v: back[1] } };
    }
    const q = YARD.sites[plan.site];
    const look = { u: q.u, v: q.v };
    if (plan.phase === 'walk') {
      while (s.leg < s.lane.length - 1 && near(s, s.lane[s.leg], 5)) s.leg += 1;
      const at = s.lane[s.leg];
      const last = s.leg === s.lane.length - 1;
      return { ...at, radius: last ? 2.6 : 3, run: plan.mode === 'rush' || !last || gap(s, at) > 16, quiet: plan.mode !== 'rush' && last, look };
    }
    if (!s.spotIn) settle(s);
    if (s === bomb.by) {
      const safe = t() - plan.goAt > 1.6 || left() < 20;
      const alone = up(field.attacker).length === 1;
      const inside = up(field.attacker).some((o) => o !== s && near(o, q, 13));
      if (safe && (inside || alone || left() < 26 || t() - plan.goAt > 7)) return { ...plan.aim, radius: 0.9, run: true, look: null, plant: true };
      return { ...s.lane[s.lane.length - 1], radius: 3, run: true, look };
    }
    return { ...s.spotIn, radius: 1.4, run: true, look: { u: back[0], v: back[1] } };
  };

  const keeper = (s) => {
    const team = 1 - field.attacker;
    if (bomb.state === 'planted') {
      const spare = bomb.fuseAt - t();
      const need = s.tool ? BOMB.quick : BOMB.defuse;
      const line = bots(team).sort((a, b) => gap(a, bomb) + (a.tool ? 0 : 18) - gap(b, bomb) - (b.tool ? 0 : 18));
      const first = line[0] === s;
      if (spare < need + 0.4 + gap(s, bomb) / 5.4 && !works.has(s)) {
        const l = gap(s, bomb) || 1;
        return { ...openSpot(bomb.u + ((s.u - bomb.u) / l) * 30, bomb.v + ((s.v - bomb.v) / l) * 30, { u: 0, v: 0 }), radius: 4, run: true, look: bomb };
      }
      if (!retake) {
        const [u, v] = YARD.back[bomb.site];
        return { u: u + (s.duty - 2) * 1.2, v: v + (s.duty % 2), radius: 3, run: true, look: bomb };
      }
      if (first) return { u: bomb.u, v: bomb.v, radius: 1.3, run: gap(s, bomb) > 4, look: null, stop: true };
      const a = (s.duty / 5) * Math.PI * 2;
      return { ...openSpot(bomb.u + Math.cos(a) * 6, bomb.v + Math.sin(a) * 6, { u: 0, v: 0 }), radius: 1.8, run: true, look: { u: bomb.u + Math.cos(a) * 30, v: bomb.v + Math.sin(a) * 30 } };
    }
    if (bomb.state === 'dropped' && t() - (bomb.seenAt || -99) < 25 && s.duty % 2 === 0) return { ...openSpot(bomb.u + (s.duty - 2) * 3, bomb.v + 4, { u: 0, v: 0 }), radius: 2.5, run: gap(s, bomb) > 14, look: bomb };
    const heat = YARD.sites.map((q) => around(team, q, 34) + (carrierSeen(q) ? 2 : 0));
    const hot = heat[0] >= heat[1] ? 0 : 1;
    let site = setup[s.duty % 5];
    if (site !== hot && (heat[hot] >= 2 || (site < 0 && heat[hot] >= 1)) && heat[hot] > heat[1 - hot]) s.turnTill = t() + 13;
    if (t() < (s.turnTill || 0)) {
      const stays = bots(team).filter((o) => setup[o.duty % 5] === 1 - hot);
      if (site < 0 || stays[0] !== s || heat[hot] >= 4) site = hot;
    }
    if (site < 0) {
      const spot = YARD.middle[(s.duty + task.round) % YARD.middle.length];
      return { u: spot.u, v: spot.v, radius: 1.5, run: gap(s, spot) > 5, look: { u: spot.lu, v: spot.lv } };
    }
    const list = maps[site].holds;
    const spot = list[(s.duty + task.round) % list.length];
    return { u: spot.u, v: spot.v, radius: 1.2, run: gap(s, spot) > 5, look: { u: spot.lu, v: spot.lv } };
  };

  const labour = (dt) => {
    for (const s of field.soldiers) {
      if (!s.alive || human(s) || s.benched) continue;
      let span = 0;
      if (attacks(s)) {
        if (bomb.by === s && siteAt(s) >= 0 && (near(s, plan.aim, 1.6) || left() < 11)) span = BOMB.plant;
      } else if (bomb.state === 'planted' && near(s, bomb, 1.8)) span = s.tool ? BOMB.quick : BOMB.defuse;
      const pressed = attacks(s) ? left() < 14 : bomb.fuseAt - t() < span + 4;
      if (!span || (s.visible && !pressed) || (t() - s.lastHit < 0.7 && !pressed)) {
        works.delete(s);
        s.busy = 0;
        continue;
      }
      const k = (works.get(s) || 0) + dt;
      works.set(s, k);
      s.busy = t();
      if (k < span) continue;
      works.delete(s);
      task.plant(s);
      return;
    }
  };

  return { reset, goLive, think, labour, works, plan: () => plan, goalFor: (s) => (attacks(s) ? hunter(s) : keeper(s)), drop: (s) => works.delete(s) };
}
