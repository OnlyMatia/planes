import { LANES } from './infantryArena.js';
import { clamp, clearSpot, field, finish, notice, rand, reward, sectorNow, shuffle, startPush, zoneCount } from './infantry.js';
import { blast } from './infantryFight.js';
import { battle } from './infantryMaps.js';
import { groundAt, nav, openSpot } from './infantryNav.js';
import { breakProp } from './infantryNature.js';
import { cm } from './netState.js';
import { playFuse } from './sfxInfantry.js';

const alive = (team) => field.soldiers.reduce((n, s) => n + (s.alive && s.team === team ? 1 : 0), 0);

function escort() {
  const spot = { u: 0, v: 0, radius: 24 };
  return {
    focus() {
      const tank = field.tank;
      if (!tank) return null;
      const zone = sectorNow();
      const l = Math.hypot(zone.u - tank.u, zone.v - tank.v) || 1;
      const ahead = Math.min(l, 11);
      spot.u = tank.u + ((zone.u - tank.u) / l) * ahead;
      spot.v = tank.v + ((zone.v - tank.v) / l) * ahead;
      return spot;
    },
    step() {
      const tank = field.tank;
      if (!tank) return true;
      field.progress = clamp(1 - tank.leftToGo() / Math.max(1, tank.leg), 0, 1);
      if (tank.arrived) {
        tank.arrived = false;
        startPush();
      }
      return true;
    },
    state() {
      const tank = field.tank;
      if (!tank) return '';
      if (field.attacker === 1) return tank.broken ? 'The enemy tank is broken. Keep them away from it' : tank.moving ? 'The enemy tank is rolling. Stop it!' : 'The enemy tank stands still';
      if (tank.broken) return `Tank is broken. Stay close to repair it: ${Math.round(tank.repair * 100)}%`;
      return tank.moving ? 'The tank is rolling' : 'Stay near the tank to move it';
    },
  };
}

const WAVES = 8;
const REST = 14;
const SQUAD = 13;

function survive() {
  const wave = { n: 0, quota: 0, restAt: 6, fighting: false };
  return {
    wave,
    start() {
      field.tickets = 50;
      field.troops = 50;
      for (const s of field.soldiers) {
        const extra = s.team === 1 || s.id > SQUAD;
        if (!extra) continue;
        s.alive = false;
        s.diedAt = -100;
        s.fall = 1;
        s.respawnAt = s.team === 1 ? 0 : Infinity;
      }
    },
    canReturn(s) {
      if (s.team === 0) return field.tickets > 0;
      if (!wave.fighting || wave.quota <= 0) return false;
      wave.quota -= 1;
      return true;
    },
    respawnIn: (s) => (s.team === 1 ? rand(1.5, 4) : rand(5, 9)),
    counts: (s) => s.team === 0,
    step() {
      if (!wave.fighting) {
        if (field.time < wave.restAt) return false;
        wave.n += 1;
        wave.quota = 7 + wave.n * 4;
        wave.fighting = true;
        field.stage = clamp(Math.floor((wave.n - 1) * 0.65), 0, 4);
        notice(`Wave ${wave.n} of ${WAVES}`);
        for (const s of field.soldiers) if (s.team === 1) s.respawnAt = field.time + rand(0, 4);
        return false;
      }
      if (wave.quota > 0 || alive(1) > 0) return false;
      wave.fighting = false;
      wave.restAt = field.time + REST;
      field.supplyAt = field.time;
      field.tickets += 4;
      field.progress = 0;
      reward(0, `Wave ${wave.n} beaten`, 2000 + wave.n * 1000);
      if (wave.n >= WAVES) finish('win', 'You survived every wave!');
      else notice('Wave beaten. Your ammo is full again');
      return false;
    },
    state() {
      if (wave.fighting) return `Wave ${wave.n} · ${wave.quota + alive(1)} enemies left`;
      return `Next wave in ${Math.max(1, Math.ceil(wave.restAt - field.time))} s`;
    },
    steps: () => [WAVES, wave.n - (wave.fighting ? 1 : 0)],
  };
}

const GOAL = 100;

function hunt() {
  const score = [0, 0];
  let moveAt = 80;
  return {
    score,
    start() {
      field.tickets = GOAL;
      field.troops = GOAL;
    },
    canReturn: () => true,
    respawnIn: () => rand(4.5, 8),
    counts: () => false,
    fallen(s) {
      if (field.over) return;
      const side = 1 - s.team;
      score[side] += 1;
      field.stage = clamp(Math.floor((score[0] / GOAL) * 4), 0, 4);
      if (score[side] < GOAL) return;
      finish(side === 0 ? 'win' : 'lose', side === 0 ? 'Your squad wins!' : 'The enemy squad wins', side === 1 ? 'Your squad wins!' : 'The enemy squad wins');
    },
    step() {
      field.progress = score[0] / GOAL;
      if (field.time < moveAt) return true;
      moveAt = field.time + 80;
      field.attacker = 1 - field.attacker;
      const n = zoneCount();
      field.at = 1 + ((field.at + Math.floor(rand(0, n - 1.001))) % n);
      shuffle(field.attacker);
      notice(`The fight moves to the ${sectorNow().name.toLowerCase()}`);
      return true;
    },
    state: () => `First to ${GOAL}`,
    versus: () => score,
    pack: () => score,
    unpack(data, side) {
      score[0] = data[side];
      score[1] = data[1 - side];
    },
  };
}

const PLANT_REACH = 3;
const FUSE = 6;

export function targetNow() {
  const z = sectorNow();
  return nav.props.find((p) => p.type === 'fuel' && p.zone === z.id && !p.dead) || null;
}

function raid() {
  let target = null;
  let near = 0;
  let beepAt = 0;
  const task = {
    planted: -1,
    hp: 1,
    target: () => target,
    step(dt) {
      if (!target || target.dead) {
        target = targetNow();
        task.hp = 1;
        task.planted = -1;
        near = 0;
        if (!target) return false;
      }
      field.progress = clamp(1 - task.hp, 0, 1);
      if (task.planted < 0) {
        let friend = false;
        let foe = false;
        for (const s of field.soldiers) {
          if (!s.alive || s.player) continue;
          const d = Math.hypot(s.u - target.u, s.v - target.v);
          if (s.team === 0 && d < 9) friend = true;
          if (s.team === 1 && d < 13) foe = true;
        }
        near = friend && !foe ? near + dt : Math.max(0, near - dt * 0.5);
        if (near > 11) task.plant(null);
      } else {
        if (field.time > beepAt) {
          const left = task.planted + FUSE - field.time;
          beepAt = field.time + clamp(left * 0.16, 0.12, 0.8);
          playFuse({ u: target.u, v: target.v });
        }
        if (field.time > task.planted + FUSE) task.blow(task.by);
      }
      return true;
    },
    plant(by) {
      if (task.planted >= 0 || !target) return false;
      task.planted = field.time;
      task.by = by;
      notice('Charge is set. Get back!', 'The enemy set a charge on the fuel!');
      return true;
    },
    pack: () => [task.planted, task.hp],
    unpack(data) {
      task.planted = data[0];
      task.hp = data[1];
      if (!target || target.dead) target = targetNow();
    },
    reach(me) {
      return me.team === field.attacker && target && task.planted < 0 && Math.hypot(target.u - me.u, target.v - me.v) < PLANT_REACH ? target : null;
    },
    hurt(kind, u, y, v, by) {
      if (!target || target.dead) return;
      const off = Math.max(0, Math.hypot(target.u - u, target.v - v) - 1.2);
      const share = { grenade: 0.14, rocket: 0.4, shell: 0.55, bomb: 0.8 }[kind] || 0;
      if (off > 4) return;
      task.hp -= share * (1 - off / 4);
      if (task.hp <= 0.001) task.blow(by);
    },
    blow(by) {
      const t = target;
      if (!t || t.dead) return;
      target = null;
      task.planted = -1;
      breakProp(t, rand(-1, 1), rand(-1, 1), 2, true);
      blast('bomb', t.u, t.solids[0].y + 0.8, t.v, by);
      field.progress = 1;
      startPush();
    },
    state() {
      if (field.attacker === 1) return task.planted >= 0 ? `They set a charge! ${Math.max(1, Math.ceil(task.planted + FUSE - field.time))}` : 'Guard the fuel';
      if (task.planted >= 0) return `Charge goes off in ${Math.max(1, Math.ceil(task.planted + FUSE - field.time))}`;
      return 'Blow up the fuel: F, rockets or the tank';
    },
  };
  return task;
}

export const CTF = { goal: 3, time: 600, extra: 180, back: 120, touch: 1.7, home: 2.6 };

function ctf() {
  const flags = [battle.home, battle.far].map((at, team) => ({ team, home: { u: at.u, v: at.v }, u: at.u, v: at.v, y: groundAt(at.u, at.v), state: 'home', by: null, until: 0 }));
  const score = [0, 0];
  const errands = new Map();
  let planAt = 0;
  const task = { flags, score, endAt: CTF.time, extra: false, versus: () => score };

  const stolen = (flag) => flag.state === 'carried' && flag.by.team !== flag.team;
  const letGo = (flag) => {
    if (flag.by) flag.by.carry = null;
    flag.by = null;
  };
  const sendHome = (flag) => {
    letGo(flag);
    flag.state = 'home';
    flag.u = flag.home.u;
    flag.v = flag.home.v;
    flag.y = groundAt(flag.u, flag.v);
  };
  const drop = (flag, s) => {
    letGo(flag);
    flag.state = 'dropped';
    openSpot(s.u, s.v, flag);
    flag.y = groundAt(flag.u, flag.v);
    flag.until = field.time + CTF.back;
    const text = 'Your flag is on the ground. Pick it up and bring it back';
    notice(flag.team === 0 ? text : 'The red flag was dropped. Grab it!', flag.team === 1 ? text : 'The red flag was dropped. Grab it!');
  };
  const take = (flag, s) => {
    flag.state = 'carried';
    flag.by = s;
    s.carry = flag;
    s.order = null;
    const ours = s === field.me ? 'You have the red flag! Run home' : s.human ? `${s.human} has the red flag!` : 'Your team has the red flag!';
    notice(flag.team === 1 ? ours : 'The enemy took your flag!', flag.team === 0 ? ours : 'The enemy took your flag!');
    reward(s.team, 'Red flag taken', 1500, s);
  };
  const rescue = (flag, s) => {
    flag.state = 'carried';
    flag.by = s;
    s.carry = flag;
    s.order = null;
    const ours = s === field.me ? 'You have your flag. Bring it back to its place' : `${s.human || 'A friend'} is bringing your flag back`;
    notice(flag.team === 0 ? ours : 'The enemy is bringing the red flag back', flag.team === 1 ? ours : 'The enemy is bringing the red flag back');
  };
  const putBack = (flag, s) => {
    sendHome(flag);
    reward(s.team, 'You saved the flag', 3000, s);
    notice(flag.team === 0 ? 'Your flag is home again' : 'The red flag is home again', flag.team === 1 ? 'Your flag is home again' : 'The red flag is home again');
  };
  const bringHome = (flag, s) => {
    score[s.team] += 1;
    sendHome(flag);
    reward(s.team, 'Flag brought home', 6000, null);
    reward(s.team, 'You carried it all the way', 6000, s);
    const text = `${score[0]} : ${score[1]}`;
    const other = `${score[1]} : ${score[0]}`;
    if (score[s.team] >= CTF.goal || task.extra) {
      finish(s.team === 0 ? 'win' : 'lose', s.team === 0 ? 'Your team wins!' : 'The enemy team wins', s.team === 1 ? 'Your team wins!' : 'The enemy team wins');
      return;
    }
    notice(s.team === 0 ? `Your team scored! ${text}` : `The enemy scored. ${text}`, s.team === 1 ? `Your team scored! ${other}` : `The enemy scored. ${other}`);
  };

  const nearest = (team, u, v, count, reach, visit) => {
    const list = [];
    for (const s of field.soldiers) {
      if (!s.alive || s.team !== team || s.player || s.carry || s.post || s.rescue || s.order?.tag || errands.has(s.id)) continue;
      const d = Math.hypot(s.u - u, s.v - v);
      if (d < reach) list.push({ s, d });
    }
    list.sort((a, b) => a.d - b.d);
    for (const { s, d } of list.slice(0, count)) visit(s, d);
  };

  const plan = () => {
    errands.clear();
    for (const own of flags) {
      const { team } = own;
      const prize = flags[1 - team];
      if (own.state === 'dropped') nearest(team, own.u, own.v, 4, 400, (s) => errands.set(s.id, { u: own.u, v: own.v, radius: 2, push: true, rush: true }));
      if (own.state === 'carried' && !stolen(own)) nearest(team, own.u, own.v, 2, 60, (s, d) => errands.set(s.id, { u: own.u, v: own.v, radius: 9, push: true, rush: d > 11 }));
      if (stolen(own)) nearest(team, own.u, own.v, prize.state === 'home' ? 7 : 10, 400, (s, d) => errands.set(s.id, { u: own.u, v: own.v, radius: 8, push: true, rush: d > 14 }));
      if (prize.state === 'dropped') nearest(team, prize.u, prize.v, 5, 400, (s) => errands.set(s.id, { u: prize.u, v: prize.v, radius: 2, push: true, rush: true }));
      if (stolen(prize)) nearest(team, prize.u, prize.v, 4, 90, (s, d) => errands.set(s.id, { u: prize.u, v: prize.v + (team === 0 ? 5 : -5), radius: 9, push: true, rush: d > 11 }));
    }
  };

  const groups = {};
  const wayFor = (s) => {
    const side = s.team === 0 ? 1 : -1;
    const key = `${s.team}:${s.id % 2}:${Math.floor(field.time / 24)}`;
    groups[key] ??= Math.floor(rand(0, LANES.length - 0.001));
    const at = s.id % 7 === 3 ? Math.floor(rand(0, LANES.length - 0.001)) : groups[key];
    const first = LANES[at];
    const shift = () => LANES[clamp(at + Math.round(rand(-1.4, 1.4)), 0, LANES.length - 1)];
    return [{ u: first, v: side * 72 }, { u: shift(), v: side * rand(-14, 14) }, { u: shift(), v: side * -72 }];
  };

  task.spawnAt = (s, out) => {
    const side = s.team === 0 ? 1 : -1;
    s.lane = wayFor(s);
    s.leg = 0;
    s.carry = null;
    return clearSpot((Math.random() < 0.5 ? -1 : 1) * rand(24, 66), side * rand(108, 127), 5, out);
  };
  task.faceFor = (s) => (s.team === 0 ? Math.PI : 0);
  task.canReturn = () => true;
  task.respawnIn = () => (task.extra ? rand(14, 20) : rand(10, 16));
  const downs = [0, 0];
  task.fallen = (s) => {
    downs[1 - s.team] += 1;
  };
  task.counts = () => false;

  task.goalFor = (s) => {
    const side = s.team === 0 ? 1 : -1;
    const own = flags[s.team];
    const prize = flags[1 - s.team];
    const front = { fu: 0, fv: -side };
    if (s.carry === own) return { u: own.home.u, v: own.home.v, radius: 2, push: true, rush: true, carry: true, ...front };
    if (s.carry) return { u: own.home.u, v: own.home.v, radius: 2, push: true, rush: own.state === 'home' || task.extra || Math.hypot(s.u - own.home.u, s.v - own.home.v) > 9, carry: true, ...front };
    const errand = errands.get(s.id);
    if (errand) return { ...errand, ...front };
    const foe = s.target && field.time - s.seenAt < 1.6 ? Math.hypot(s.target.u - s.u, s.target.v - s.v) : 999;
    const deep = (s.v - own.home.v) * -side > 120;
    const calm = foe > (deep ? 16 : 30) && (field.time - s.lastHit > 1.1 || deep);
    if (s.id % 11 === 9 && !task.extra) return { u: own.home.u, v: own.home.v - side * 4, radius: 25, push: false, rush: false, ...front };
    if (!s.lane) {
      s.lane = wayFor(s);
      s.leg = 0;
    }
    while (s.leg < s.lane.length && (Math.hypot(s.lane[s.leg].u - s.u, s.lane[s.leg].v - s.v) < 13 || (s.lane[s.leg].v - s.v) * side > 6)) s.leg += 1;
    if (s.leg < s.lane.length) return { ...s.lane[s.leg], radius: 10, push: true, rush: calm, ...front };
    const d = Math.hypot(prize.home.u - s.u, prize.home.v - s.v);
    return { u: prize.home.u, v: prize.home.v, radius: 14, push: true, rush: prize.state === 'home' && (d < 46 || calm), ...front };
  };

  task.step = () => {
    for (const flag of flags) {
      const { by } = flag;
      if (flag.state === 'carried') {
        if (!by.alive || by.seat || by.down) drop(flag, by);
        else {
          flag.u = by.u;
          flag.v = by.v;
          flag.y = by.y;
        }
      } else if (flag.state === 'dropped' && field.time > flag.until) {
        sendHome(flag);
        notice(flag.team === 0 ? 'Your flag is back home' : 'The red flag went back', flag.team === 1 ? 'Your flag is back home' : 'The red flag went back');
      }
      if (flag.state === 'carried') continue;
      for (const s of field.soldiers) {
        if (!s.alive || s.down || s.seat || s.carry || (s.u - flag.u) ** 2 + (s.v - flag.v) ** 2 > CTF.touch ** 2 || Math.abs(s.y - flag.y) > 2.4) continue;
        if (s.team !== flag.team) {
          take(flag, s);
          break;
        }
        if (flag.state === 'dropped') {
          if (Math.hypot(flag.u - flag.home.u, flag.v - flag.home.v) < CTF.home) putBack(flag, s);
          else rescue(flag, s);
          break;
        }
      }
    }
    for (const flag of flags) {
      const s = flag.by;
      const own = flags[1 - flag.team];
      if (s && s.team === flag.team) {
        if (Math.hypot(s.u - flag.home.u, s.v - flag.home.v) < CTF.home) putBack(flag, s);
        continue;
      }
      if (s && (own.state === 'home' || task.extra) && Math.hypot(s.u - own.home.u, s.v - own.home.v) < CTF.home) bringHome(flag, s);
      if (field.over) return true;
    }
    if (field.time > planAt) {
      planAt = field.time + 0.35;
      plan();
    }
    if (!task.extra && field.time >= task.endAt) {
      if (score[0] !== score[1]) finish(score[0] > score[1] ? 'win' : 'lose', score[0] > score[1] ? 'Time is up. Your team wins!' : 'Time is up. The enemy wins', score[1] > score[0] ? 'Time is up. Your team wins!' : 'Time is up. The enemy wins');
      else {
        task.extra = true;
        notice('Extra time! The next flag wins', 'Extra time! The next flag wins');
      }
    }
    if (task.extra && field.time >= task.endAt + CTF.extra) {
      const ours = downs[0] >= downs[1];
      finish(ours ? 'win' : 'lose', ours ? 'It is a tie, but your team fought better!' : 'It is a tie, but the enemy fought better', ours ? 'It is a tie, but the enemy fought better' : 'It is a tie, but your team fought better!');
    }
    field.progress = clamp(1 - field.time / task.endAt, 0, 1);
    return true;
  };

  task.pack = () => [score[0], score[1], cm(task.endAt), task.extra ? 1 : 0, ...flags.flatMap((f) => [f.state, f.by ? f.by.id : -1, cm(f.u), cm(f.v), cm(f.y), cm(f.until)])];
  task.unpack = (data, side) => {
    score[0] = data[side];
    score[1] = data[1 - side];
    task.endAt = data[2];
    task.extra = !!data[3];
    for (const s of field.soldiers) s.carry = null;
    for (let i = 0; i < 2; i++) {
      const [state, by, u, v, y, until] = data.slice(4 + (i ^ side) * 6, 10 + (i ^ side) * 6);
      const flag = flags[i];
      Object.assign(flag, { state, u, v, y, until, by: by >= 0 ? field.soldiers[by] : null });
      if (flag.by) flag.by.carry = flag;
    }
  };
  task.follow = () => {
    for (const f of flags) if (f.by) Object.assign(f, { u: f.by.u, v: f.by.v, y: f.by.y });
  };

  task.title = () => {
    if (task.extra) return 'Extra time';
    const left = Math.max(0, Math.ceil(task.endAt - field.time));
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  };
  task.state = () => {
    const [own, prize] = flags;
    if (field.me.carry === own) return 'Bring your flag back to its place';
    if (field.me.carry) return own.state === 'home' || task.extra ? 'Bring the red flag home!' : 'Your flag is away! Get it back first';
    if (stolen(own)) return 'The enemy has your flag!';
    if (own.state === 'carried') return 'A friend is bringing your flag back';
    if (own.state === 'dropped') return 'Your flag is on the ground. Bring it back';
    if (stolen(prize)) return 'Your team has the red flag. Protect it';
    if (prize.state === 'carried') return 'The enemy is bringing the red flag back. Stop them!';
    return prize.state === 'dropped' ? 'The red flag is on the ground. Grab it!' : 'Take the red flag';
  };
  return task;
}

const MAKERS = { escort, survive, hunt, raid, ctf };

export function createTask() {
  return MAKERS[battle.mission.id]?.() || null;
}

