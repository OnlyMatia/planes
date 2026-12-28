import { clamp, clearSpot, field, finish, notice, rand, respawn, reward } from './infantry.js';
import { blast, harm } from './infantryFight.js';
import { floorAt, groundAt, openSpot } from './infantryNav.js';
import { renewField } from './infantryRenew.js';
import { cm, net } from './netState.js';
import { playBombSet, playFuse } from './sfxInfantry.js';
import { YARD } from './yardPlan.js';

export const BOMB = { wins: 5, half: 4, buy: 9, long: 13, time: 100, fuse: 35, plant: 3, defuse: 5, after: 6, reach: 17, squad: 5 };
export const CASH = { start: 1000, win: 3000, lose: 2000, down: 300, bomb: 500, most: 12000 };

const human = (s) => s.player && !field.auto;
const near = (s, p, d) => (s.u - p.u) ** 2 + (s.v - p.v) ** 2 < d * d;
const gap = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
const clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const spotOf = ([u, v]) => ({ u, v });

export function bombTask() {
  const score = [0, 0];
  const bomb = { state: 'gone', by: null, u: 0, v: 0, y: 0, site: -1, fuseAt: 0 };
  const task = { bomb, score, sites: YARD.sites, round: 0, phase: 'buy', endAt: 0, last: -1, why: '', best: '', versus: () => score };
  const downs = new Map();
  const works = new Map();
  let plan = { site: 0, aim: { u: 0, v: 0 }, split: false };
  let heat = [0, 0];
  let anchor = null;
  let beepAt = 0;
  let doneAt = 0;
  let thinkAt = 0;

  const squad = (team) => field.soldiers.filter((s) => !s.benched && s.team === team && !(net.role === 'server' && s.id === 0));
  const up = (team) => squad(team).filter((s) => s.alive);
  const siteAt = (s) => YARD.sites.findIndex((q) => near(s, q, q.reach));
  const attacks = (s) => s.team === field.attacker;
  const tellBoth = (hit, guard) => notice(field.attacker === 0 ? hit : guard, field.attacker === 1 ? hit : guard);

  const letGo = () => {
    if (bomb.by) bomb.by.carry = null;
    bomb.by = null;
  };
  const give = (s) => {
    letGo();
    bomb.state = 'carried';
    bomb.by = s;
    s.carry = bomb;
    s.order = null;
  };
  const drop = (s) => {
    letGo();
    bomb.state = 'dropped';
    openSpot(s.u, s.v, bomb);
    bomb.y = floorAt(bomb.u, bomb.v, groundAt(bomb.u, bomb.v) + 0.4);
    tellBoth('The bomb was dropped. Pick it up!', 'They dropped the bomb!');
  };

  const makePlan = () => {
    const site = Math.random() < 0.5 ? 0 : 1;
    const q = YARD.sites[site];
    const aim = openSpot(q.u + rand(-4, 4), q.v + rand(-4, 4), { u: 0, v: 0 });
    plan = { site, aim, split: Math.random() < 0.85, main: Math.floor(rand(0, YARD.routes[site].length - 0.001)), wait: rand(4, 24), goAt: 0 };
    heat = [0, 0];
    works.clear();
    for (const team of [0, 1]) {
      squad(team).forEach((s, i) => {
        s.leg = 0;
        s.lane = null;
        s.duty = i;
        s.order = null;
        s.arm = human(s) ? s.arm : i % 5 === 2 ? 'marks' : '';
      });
    }
  };

  const begin = (n) => {
    task.round = n;
    field.attacker = n <= BOMB.half ? 1 : 0;
    task.phase = 'buy';
    task.endAt = field.time + (n === 1 || n === BOMB.half + 1 ? BOMB.long : BOMB.buy);
    letGo();
    bomb.state = 'gone';
    bomb.site = -1;
    downs.clear();
    if (n > 1) {
      renewField();
      for (const team of [0, 1]) for (const s of squad(team)) respawn(s);
    }
    makePlan();
    const men = squad(field.attacker);
    const people = men.filter(human);
    const pool = people.length && Math.random() < 0.6 ? people : men;
    give(pool[Math.floor(rand(0, pool.length - 0.001))]);
    const swap = n === BOMB.half + 1 ? 'You switch sides. ' : '';
    tellBoth(`${swap}Plant the bomb at A or B`, `${swap}Guard the sites A and B`);
  };

  const end = (team, ours, theirs) => {
    if (task.phase === 'after') return;
    task.phase = 'after';
    task.last = team;
    task.endAt = field.time + BOMB.after;
    score[team] += 1;
    let best = null;
    for (const [s, k] of downs) if (s.team === team && (!best || k > downs.get(best))) best = s;
    const who = best ? (best.human || (net.role !== 'server' && best === field.me ? 'you' : '')) : '';
    const add = (text) => (who ? `${text}${text.endsWith('!') ? '' : '.'} Best: ${who}` : text);
    reward(team, 'Round won', 2500);
    notice(add(team === 0 ? ours : theirs), add(team === 1 ? ours : theirs));
    if (score[team] >= BOMB.wins) doneAt = field.time + 3;
  };

  const boom = () => {
    const { u, v, y } = bomb;
    letGo();
    bomb.state = 'gone';
    end(field.attacker, 'The bomb went off. Round won!', 'The bomb went off. Round lost');
    blast('bomb', u, y + 0.6, v, null);
    for (const s of field.soldiers) if (s.alive && near(s, { u, v }, BOMB.reach)) harm(s, 420 * (1 - gap(s, { u, v }) / (BOMB.reach * 1.25)), null, false);
  };

  const setBomb = (s) => {
    const site = siteAt(s);
    letGo();
    Object.assign(bomb, { state: 'planted', u: s.u + Math.sin(s.yaw) * 0.45, v: s.v + Math.cos(s.yaw) * 0.45, y: s.y, site, fuseAt: field.time + BOMB.fuse });
    beepAt = 0;
    works.clear();
    playBombSet(bomb);
    reward(field.attacker, 'The bomb is set', 1500);
    reward(field.attacker, 'You set the bomb', 1500, s);
    const { letter } = YARD.sites[site] || { letter: 'A' };
    tellBoth(`Bomb is set at ${letter}. Protect it!`, `Bomb is set at ${letter}. Go and stop it!`);
  };

  const stopBomb = (s) => {
    letGo();
    bomb.state = 'gone';
    reward(s.team, 'You stopped the bomb', 3000, s);
    end(1 - field.attacker, 'The bomb is stopped. Round won!', 'They stopped the bomb. Round lost');
  };

  task.reach = (s) => {
    if (task.phase !== 'live' || !s.alive) return null;
    if (attacks(s)) {
      if (bomb.state !== 'carried' || bomb.by !== s || siteAt(s) < 0) return null;
      if (anchor?.type !== 'set' || !near(s, anchor, 0.8)) anchor = { type: 'set', first: true, span: BOMB.plant, u: s.u, v: s.v };
      return anchor;
    }
    if (bomb.state !== 'planted' || !near(s, bomb, 2.1) || Math.abs(s.y - bomb.y) > 1.6) return null;
    if (anchor?.type !== 'stop') anchor = { type: 'stop', first: true, span: BOMB.defuse, u: bomb.u, v: bomb.v };
    return anchor;
  };
  task.plant = (s) => {
    if (task.phase !== 'live') return;
    if (attacks(s)) setBomb(s);
    else stopBomb(s);
  };

  task.start = () => begin(1);
  task.spawnAt = (s, out) => {
    const base = attacks(s) ? YARD.attack : YARD.defend;
    return clearSpot(base.u, base.v, 5.5, out);
  };
  task.faceFor = (s) => (attacks(s) ? YARD.attack.yaw : YARD.defend.yaw);
  task.canReturn = () => false;
  task.respawnIn = () => 1e6;
  task.counts = () => false;
  task.fallen = (s, by) => {
    if (by && by.team !== s.team) downs.set(by, (downs.get(by) || 0) + 1);
    works.delete(s);
  };
  task.frozen = () => task.phase === 'buy';

  const laneFor = (s) => {
    const list = YARD.routes[plan.site];
    const at = plan.split && s.duty % 5 > 2 ? (plan.main + 1) % list.length : plan.main;
    return list[at].map(([u, v]) => openSpot(u + rand(-2, 2), v + rand(-2, 2), { u: 0, v: 0 }));
  };

  const hunter = (s) => {
    const north = { fu: 0, fv: -1 };
    if (bomb.state === 'planted') {
      if (bomb.fuseAt - field.time < 8) {
        const l = gap(s, bomb) || 1;
        return { ...openSpot(bomb.u + ((s.u - bomb.u) / l) * 26, bomb.v + ((s.v - bomb.v) / l) * 26, { u: 0, v: 0 }), radius: 6, push: true, rush: true, ...north };
      }
      return { u: bomb.u, v: bomb.v, radius: 13, push: false, rush: gap(s, bomb) > 24 && !s.visible, ...north };
    }
    if (bomb.state === 'dropped') {
      const line = up(field.attacker).filter((o) => !human(o)).sort((a, b) => gap(a, bomb) - gap(b, bomb));
      if (line.indexOf(s) < 2) return { u: bomb.u, v: bomb.v, radius: 1.5, push: true, rush: true, ...north };
    }
    if (bomb.by && human(bomb.by) && siteAt(bomb.by) < 0) {
      const q = YARD.sites.reduce((a, b) => (gap(bomb.by, a) < gap(bomb.by, b) ? a : b));
      if (gap(bomb.by, q) < 34) plan.site = YARD.sites.indexOf(q);
    }
    const q = YARD.sites[plan.site];
    const late = task.endAt - field.time < 38;
    s.lane ??= laneFor(s);
    while (s.leg < s.lane.length && gap(s, s.lane[s.leg]) < 7) s.leg += 1;
    const calm = !s.visible && field.time - s.lastHit > 1.4;
    const lead = s === bomb.by;
    if (field.time < plan.goAt && !(bomb.by && human(bomb.by))) {
      const hold = s.lane[0];
      if (s.leg > 0 || gap(s, hold) < 9) return { ...hold, radius: 8, push: false, rush: false, ...north };
    }
    if (s.leg < s.lane.length && gap(s, q) > 11) {
      if (lead && !late && s.leg === s.lane.length - 1 && !up(field.attacker).some((o) => o !== s && gap(o, q) < gap(s, q))) return { ...s.lane[s.leg], radius: 7, push: true, rush: false, ...north };
      return { ...s.lane[s.leg], radius: 7, push: true, rush: calm || late, ...north };
    }
    if (lead) {
      const helped = late || up(field.attacker).some((o) => o !== s && gap(o, q) < 15) || up(field.attacker).length === 1;
      return { u: plan.aim.u, v: plan.aim.v, radius: 1.5, push: true, rush: helped && (calm || late), ...north };
    }
    return { u: q.u, v: q.v, radius: 12, push: true, rush: gap(s, q) > 16 && calm, ...north };
  };

  const keeper = (s) => {
    const south = { fu: 0, fv: 1 };
    if (bomb.state === 'planted') {
      const left = bomb.fuseAt - field.time;
      if (left < BOMB.defuse + 1 && !works.has(s)) return { u: YARD.defend.u, v: YARD.defend.v, radius: 8, push: true, rush: true, ...south };
      const line = up(1 - field.attacker).filter((o) => !human(o)).sort((a, b) => gap(a, bomb) - gap(b, bomb));
      const first = line[0] === s;
      return { u: bomb.u, v: bomb.v, radius: first ? 1.4 : 8, push: true, rush: gap(s, bomb) > 15 ? !s.visible || left < 16 : first && (!s.visible || left < 13), ...south };
    }
    const hot = heat[0] > heat[1] ? 0 : 1;
    const alarm = heat[hot] > 0.5;
    const k = s.duty % 5;
    let site = k === 4 ? -1 : k % 2;
    if (alarm && site !== hot && (k === 4 || k > 1 || heat[hot] > 2)) site = hot;
    if (site < 0) return { u: YARD.middle[0], v: YARD.middle[1], radius: 9, push: false, rush: false, ...south };
    const list = YARD.holds[site];
    const at = spotOf(list[(k + task.round) % list.length]);
    return { ...at, radius: 9.5, push: false, rush: gap(s, at) > 26 && !s.visible, ...south };
  };

  task.goalFor = (s) => (attacks(s) ? hunter(s) : keeper(s));
  task.settled = (s) => !attacks(s) && bomb.state !== 'planted' && Math.hypot(s.vu, s.vv) < 1.2;

  const listen = () => {
    heat[0] *= 0.93;
    heat[1] *= 0.93;
    for (const s of up(1 - field.attacker)) {
      if (!s.visible || !s.target?.alive) continue;
      YARD.sites.forEach((q, i) => {
        if (gap(s.target, q) < 38) heat[i] += s.target === bomb.by ? 0.9 : 0.35;
      });
    }
  };

  const labour = (dt) => {
    for (const s of field.soldiers) {
      if (!s.alive || human(s) || s.benched) continue;
      let span = 0;
      if (attacks(s)) {
        if (bomb.by === s && siteAt(s) >= 0 && (near(s, plan.aim, 2.2) || task.endAt - field.time < 12)) span = BOMB.plant;
      } else if (bomb.state === 'planted' && near(s, bomb, 1.9)) span = BOMB.defuse;
      const hurried = attacks(s) ? task.endAt - field.time < 20 : bomb.fuseAt - field.time < 12;
      if (!span || (s.visible && !hurried)) {
        works.delete(s);
        continue;
      }
      const k = (works.get(s) || 0) + dt;
      works.set(s, k);
      if (k < span) continue;
      works.delete(s);
      task.plant(s);
      return;
    }
  };

  const tick = () => {
    if (bomb.state !== 'planted' || field.time < beepAt) return;
    const left = bomb.fuseAt - field.time;
    beepAt = field.time + clamp(left * 0.045, 0.1, 1.1);
    playFuse({ u: bomb.u, v: bomb.v });
  };

  const ride = () => {
    if (bomb.state === 'carried' && bomb.by) Object.assign(bomb, { u: bomb.by.u, v: bomb.by.v, y: bomb.by.y });
  };

  task.step = (dt) => {
    if (bomb.state === 'carried' && !bomb.by.alive) drop(bomb.by);
    if (!dt || field.over) return true;
    ride();
    field.progress = clamp((task.endAt - field.time) / (task.phase === 'buy' ? BOMB.long : task.phase === 'after' ? BOMB.after : BOMB.time), 0, 1);
    if (doneAt && field.time > doneAt) {
      const ours = score[0] > score[1];
      finish(ours ? 'win' : 'lose', ours ? 'Your team wins!' : 'The enemy team wins', ours ? 'The enemy team wins' : 'Your team wins!');
      return true;
    }
    if (task.phase === 'buy') {
      if (field.time < task.endAt) return true;
      task.phase = 'live';
      task.endAt = field.time + BOMB.time;
      plan.goAt = field.time + 7 + plan.wait;
      tellBoth('Go!', 'Go! Take your places');
      return true;
    }
    if (task.phase === 'after') {
      if (!doneAt && field.time > task.endAt) begin(task.round + 1);
      return true;
    }
    if (bomb.state === 'planted') field.progress = clamp((bomb.fuseAt - field.time) / BOMB.fuse, 0, 1);
    if (field.time > thinkAt || thinkAt > field.time + 1) {
      thinkAt = field.time + 0.25;
      listen();
    }
    tick();
    if (bomb.state === 'dropped') {
      const s = up(field.attacker).find((o) => near(o, bomb, 1.6) && Math.abs(o.y - bomb.y) < 2);
      if (s) {
        give(s);
        const line = s === field.me ? 'You have the bomb' : `${s.human || 'A friend'} has the bomb`;
        notice(field.attacker === 0 ? line : 'They have the bomb again', field.attacker === 1 ? line : 'They have the bomb again');
      }
    }
    labour(dt);
    if (task.phase !== 'live') return true;
    const hit = up(field.attacker).length;
    const guard = up(1 - field.attacker).length;
    if (bomb.state === 'planted' && field.time >= bomb.fuseAt) boom();
    else if (!guard) end(field.attacker, 'Every enemy is out. Round won!', 'Your team is out. Round lost');
    else if (!hit && bomb.state !== 'planted') end(1 - field.attacker, 'Every enemy is out. Round won!', 'Your team is out. Round lost');
    else if (bomb.state !== 'planted' && field.time >= task.endAt) end(1 - field.attacker, 'Time is up. Round won!', 'Time is up. Round lost');
    return true;
  };

  task.pack = () => [task.round, task.phase, cm(task.endAt), score[0], score[1], task.last, bomb.state, bomb.by ? bomb.by.id : -1, cm(bomb.u), cm(bomb.v), cm(bomb.y), bomb.site, cm(bomb.fuseAt)];
  task.unpack = (d, side) => {
    const before = bomb.state;
    [task.round, task.phase, task.endAt] = d;
    score[0] = d[3 + side];
    score[1] = d[4 - side];
    task.last = d[5] < 0 ? -1 : d[5] ^ side;
    for (const s of field.soldiers) s.carry = null;
    const [state, by, u, v, y, site, fuseAt] = d.slice(6);
    Object.assign(bomb, { state, u, v, y, site, fuseAt, by: by >= 0 ? field.soldiers[by] : null });
    if (bomb.by) bomb.by.carry = bomb;
    if (state === 'planted' && before !== 'planted') {
      beepAt = 0;
      playBombSet({ u, v });
    }
  };
  task.follow = () => {
    ride();
    tick();
    const span = task.phase === 'buy' ? BOMB.long : task.phase === 'after' ? BOMB.after : BOMB.time;
    field.progress = bomb.state === 'planted' ? clamp((bomb.fuseAt - field.time) / BOMB.fuse, 0, 1) : clamp((task.endAt - field.time) / span, 0, 1);
  };

  task.squads = () => [0, 1].map((team) => field.soldiers.reduce((n, s) => n + (s.alive && s.team === team ? 1 : 0), 0));
  task.title = () => {
    if (task.phase === 'after') return task.last === 0 ? 'Round won' : 'Round lost';
    if (bomb.state === 'planted') return `Bomb ${clock(Math.max(0, Math.ceil(bomb.fuseAt - field.time)))}`;
    const left = Math.max(0, Math.ceil(task.endAt - field.time));
    return task.phase === 'buy' ? `Starts in ${left}` : clock(left);
  };
  task.urgent = () => bomb.state === 'planted';
  task.state = () => {
    const ours = field.attacker === 0;
    if (task.phase === 'buy') return `Round ${task.round} · ${ours ? 'You attack' : 'You defend'}`;
    if (task.phase === 'after') return `Round ${task.round}`;
    if (bomb.state === 'planted') return ours ? `Protect the bomb at ${YARD.sites[bomb.site]?.letter}` : `Run to ${YARD.sites[bomb.site]?.letter} and press F at the bomb`;
    if (field.me.carry === bomb) return 'You have the bomb. Take it to A or B';
    if (ours) return bomb.state === 'dropped' ? 'The bomb is on the ground. Pick it up' : 'Help the one with the bomb';
    return bomb.state === 'dropped' ? 'The bomb is on the ground. Guard it' : 'Guard A and B';
  };
  return task;
}
