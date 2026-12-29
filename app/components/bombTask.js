import { BOMB, CASH, roundPay, shopForBot } from './bombRules.js';
import { clamp, clearSpot, field, finish, notice, respawn, reward } from './infantry.js';
import { blast, harm } from './infantryFight.js';
import { GUNS, gunOf } from './infantryGuns.js';
import { floorAt, groundAt, openSpot } from './infantryNav.js';
import { renewField } from './infantryRenew.js';
import { cm, net } from './netState.js';
import { payFor, wallet } from './roundShop.js';
import { playBombSet, playFuse } from './sfxInfantry.js';
import { tactics } from './squadPlan.js';
import { YARD } from './yardPlan.js';

const human = (s) => s.player && !field.auto;
const near = (s, p, d) => (s.u - p.u) ** 2 + (s.v - p.v) ** 2 < d * d;
const gap = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
const clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

export function bombTask() {
  const score = [0, 0];
  const bomb = { state: 'gone', by: null, u: 0, v: 0, y: 0, site: -1, fuseAt: 0, seenAt: -99 };
  const task = { bomb, score, sites: YARD.sites, round: 0, phase: 'buy', endAt: 0, shopEnds: 0, last: -1, how: '', set: false, side: 1, lost: [1, 1], versus: () => score };
  const downs = new Map();
  let anchor = null;
  let beepAt = 0;
  let doneAt = 0;
  let thinkAt = 0;

  const squad = (team) => field.soldiers.filter((s) => !s.benched && s.team === team && !(net.role === 'server' && s.id === 0));
  const up = (team) => squad(team).filter((s) => s.alive);
  const siteAt = (s) => YARD.sites.findIndex((q) => near(s, q, q.reach));
  const attacks = (s) => s.team === field.attacker;
  const tellBoth = (hit, guard) => notice(field.attacker === 0 ? hit : guard, field.attacker === 1 ? hit : guard);
  const brain = tactics({ task, bomb, up, human, attacks, siteAt });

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
    bomb.seenAt = field.time;
    tellBoth('The bomb was dropped. Pick it up!', 'They dropped the bomb!');
  };

  const armBots = (fresh) => {
    for (const team of [0, 1]) {
      const men = squad(team);
      const guards = team !== field.attacker;
      const tight = score[1 - team] >= BOMB.wins - 1 || task.round === BOMB.half;
      for (const s of men) {
        if (human(s)) continue;
        s.pocket ??= {};
        if (fresh) Object.assign(s, { cash: CASH.start, arm: 'pistol', armor: 0, tool: false, pocket: {} });
        else s.cash = Math.min(CASH.most, (s.cash ?? CASH.start) + roundPay(task, team));
        shopForBot(s, men, guards, tight);
        s.rounds = gunOf(s).mag;
        s.grenadeAt = Infinity;
      }
    }
  };

  const begin = (n) => {
    const swap = n === BOMB.half + 1;
    const fresh = n === 1 || swap;
    task.round = n;
    field.attacker = n <= BOMB.half ? 1 : 0;
    task.phase = 'buy';
    task.endAt = field.time + (fresh ? BOMB.long : BOMB.buy);
    task.shopEnds = task.endAt + BOMB.shop;
    if (fresh) task.lost = [1, 1];
    letGo();
    bomb.state = 'gone';
    bomb.site = -1;
    downs.clear();
    if (n > 1) {
      renewField();
      for (const team of [0, 1]) {
        for (const s of squad(team)) {
          const keep = s.alive && !fresh ? { arm: s.arm, armor: s.armor, tool: s.tool, pocket: s.pocket } : { arm: human(s) ? '' : 'pistol', armor: 0, tool: false, pocket: {} };
          respawn(s);
          Object.assign(s, keep);
        }
      }
    }
    armBots(fresh);
    brain.reset(squad);
    const men = squad(field.attacker);
    const people = men.filter(human);
    const pool = people.length && Math.random() < 0.5 ? people : men;
    give(pool[Math.floor(Math.random() * pool.length)]);
    const head = swap ? 'You switch sides. ' : '';
    tellBoth(`${head}Plant the bomb at A or B`, `${head}Guard the sites A and B`);
  };

  const end = (team, how, ours, theirs) => {
    if (task.phase === 'after') return;
    task.phase = 'after';
    task.last = team;
    task.how = how;
    task.side = field.attacker;
    task.lost[team] = Math.max(0, task.lost[team] - 1);
    task.lost[1 - team] = Math.min(5, task.lost[1 - team] + 1);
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
    end(field.attacker, 'bomb', 'The bomb went off. Round won!', 'The bomb went off. Round lost');
    blast('bomb', u, y + 0.6, v, null);
    for (const s of field.soldiers) if (s.alive && near(s, { u, v }, BOMB.reach)) harm(s, 420 * (1 - gap(s, { u, v }) / (BOMB.reach * 1.25)), null, false);
  };

  const setBomb = (s) => {
    const site = siteAt(s);
    letGo();
    Object.assign(bomb, { state: 'planted', u: s.u + Math.sin(s.yaw) * 0.45, v: s.v + Math.cos(s.yaw) * 0.45, y: s.y, site, fuseAt: field.time + BOMB.fuse });
    task.set = true;
    beepAt = 0;
    brain.works.clear();
    playBombSet(bomb);
    if (!human(s)) s.cash += CASH.act;
    reward(field.attacker, 'The bomb is set', 1500);
    reward(field.attacker, 'You set the bomb', 1500, s);
    const { letter } = YARD.sites[site] || { letter: 'A' };
    tellBoth(`Bomb is set at ${letter}. Protect it!`, `Bomb is set at ${letter}. Go and stop it!`);
  };

  const stopBomb = (s) => {
    letGo();
    bomb.state = 'gone';
    if (!human(s)) s.cash += CASH.act;
    reward(s.team, 'You stopped the bomb', 3000, s);
    end(1 - field.attacker, 'bomb', 'The bomb is stopped. Round won!', 'They stopped the bomb. Round lost');
  };

  task.reach = (s) => {
    if (task.phase !== 'live' || !s.alive) return null;
    if (attacks(s)) {
      if (bomb.state !== 'carried' || bomb.by !== s || siteAt(s) < 0) return null;
      if (anchor?.type !== 'set' || !near(s, anchor, 0.8)) anchor = { type: 'set', first: true, span: BOMB.plant, u: s.u, v: s.v };
      return anchor;
    }
    if (bomb.state !== 'planted' || !near(s, bomb, 2.1) || Math.abs(s.y - bomb.y) > 1.6) return null;
    if (anchor?.type !== 'stop') anchor = { type: 'stop', first: true, u: bomb.u, v: bomb.v };
    anchor.span = (s === field.me ? wallet.tool : s.tool) ? BOMB.quick : BOMB.defuse;
    return anchor;
  };
  task.plant = (s) => {
    if (task.phase !== 'live') return;
    if (attacks(s)) setBomb(s);
    else stopBomb(s);
  };

  task.start = () => begin(1);
  task.homeOf = (s) => (attacks(s) ? YARD.attack : YARD.defend);
  task.spawnAt = (s, out) => {
    const base = task.homeOf(s);
    return clearSpot(base.u, base.v, 5.5, out);
  };
  task.faceFor = (s) => task.homeOf(s).yaw;
  task.canReturn = () => false;
  task.respawnIn = () => 1e6;
  task.counts = () => false;
  task.paid = (how) => payFor(how);
  task.fallen = (s, by) => {
    if (by && by.team !== s.team) {
      downs.set(by, (downs.get(by) || 0) + 1);
      if (!human(by)) by.cash = Math.min(CASH.most, (by.cash || 0) + (GUNS[s.how]?.pay || CASH.grenade));
    }
    brain.drop(s);
  };
  task.frozen = () => task.phase === 'buy';
  task.goalFor = brain.goalFor;
  task.plan = brain.plan;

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
      task.set = false;
      task.endAt = field.time + BOMB.time;
      brain.goLive();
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
      brain.think();
    }
    tick();
    if (bomb.state === 'dropped') {
      if (up(1 - field.attacker).some((o) => near(o, bomb, 22))) bomb.seenAt = field.time;
      const s = up(field.attacker).find((o) => near(o, bomb, 1.6) && Math.abs(o.y - bomb.y) < 2);
      if (s) {
        give(s);
        const line = s === field.me ? 'You have the bomb' : `${s.human || 'A friend'} has the bomb`;
        notice(field.attacker === 0 ? line : 'They have the bomb again', field.attacker === 1 ? line : 'They have the bomb again');
      }
    }
    brain.labour(dt);
    if (task.phase !== 'live') return true;
    const hit = up(field.attacker).length;
    const guard = up(1 - field.attacker).length;
    if (bomb.state === 'planted' && field.time >= bomb.fuseAt) boom();
    else if (!guard) end(field.attacker, 'out', 'Every enemy is out. Round won!', 'Your team is out. Round lost');
    else if (!hit && bomb.state !== 'planted') end(1 - field.attacker, 'out', 'Every enemy is out. Round won!', 'Your team is out. Round lost');
    else if (bomb.state !== 'planted' && field.time >= task.endAt) end(1 - field.attacker, 'out', 'Time is up. Round won!', 'Time is up. Round lost');
    return true;
  };

  task.pack = () => [task.round, task.phase, cm(task.endAt), score[0], score[1], task.last, bomb.state, bomb.by ? bomb.by.id : -1, cm(bomb.u), cm(bomb.v), cm(bomb.y), bomb.site, cm(bomb.fuseAt), task.lost[0], task.lost[1], task.how, task.set ? 1 : 0, task.side, cm(task.shopEnds)];
  task.unpack = (d, side) => {
    const before = bomb.state;
    [task.round, task.phase, task.endAt] = d;
    score[0] = d[3 + side];
    score[1] = d[4 - side];
    task.last = d[5] < 0 ? -1 : d[5] ^ side;
    for (const s of field.soldiers) s.carry = null;
    const [state, by, u, v, y, site, fuseAt] = d.slice(6);
    Object.assign(bomb, { state, u, v, y, site, fuseAt, by: by >= 0 ? field.soldiers[by] : null });
    task.lost = [d[13 + side], d[14 - side]];
    Object.assign(task, { how: d[15], set: !!d[16], side: d[17] ^ side, shopEnds: d[18] });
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
