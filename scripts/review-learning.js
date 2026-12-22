// Scripted feasibility check. The two plans share deals, events and cyclic seat orders.
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, objectives, PORTS, returnPlan } from '../public/game.js';
import { TRIBUTES } from '../public/court.js';
import { missionDone } from '../public/campaign.js';

// Capital letters are ports. + buy, $ sell, p diplomacy, b build, x explore, r report.
const ports = { L:'liujiagang', M:'melaka', C:'champa', S:'sumatra', T:'ceylon', K:'calicut', A:'adan' };
const paths = {
  straits:   'C $ p M b p S $ p + T x p K p T S M L r',
  atlas:     'M b p S x p + T x p K x p T S M L r',
  market:    'M b p + S $ p + T $ x p K $ p T S M L r',
  pilots:    'C x $ p M b S x p + T x p K p T S M L r',
  emporium:  'M b p S $ p + T $ x p K p T S M L r',
  provision: 'M b p b S $ p + T x p $ K p T S M L r'
};

function routes(players, coordinate) {
  const plans = players.map(p => paths[p.mission]);
  if (players.length === 5) {
    const i = players.findIndex(p => ['atlas','emporium'].includes(p.mission));
    // Adan waives gifts with two foreign charts. The merchant needs one more.
    const visit = coordinate && players[i].mission === 'emporium' ? 'A x p K' : 'A p K';
    plans[i] = plans[i].replace('p T S M L', `p ${visit} T S M L`);
  }
  if (coordinate && players.length >= 3 && !plans.some(path => path.startsWith('C '))) {
    const i = players.findIndex(p => ['atlas','provision'].includes(p.mission));
    plans[i] = 'C $ p ' + plans[i];
  }
  return plans.map(path => path.split(' ').map(move => ports[move] ?? move));
}

function nextAction(game, player, queue) {
  const option = (type, good) => describe(game,{type,good}).enabled ? {type,good} : null;
  const sell = () => [PORTS[player.port].gift,...Object.keys(player.cargo)]
    .filter(id => id && !TRIBUTES.includes(id)).map(id => option('sell',id)).find(Boolean);
  if (game.round >= 6 && player.port !== 'liujiagang') {
    const home = returnPlan(game,player);
    if (home.spare <= 1) queue.splice(0,queue.length,...home.route.slice(1),'r');
  }
  while (queue.length) {
    const move = queue[0];
    if (move === 'r' && game.round < 6) break;
    if (PORTS[move]) {
      const action = {type:'sail',port:move};
      const info = describe(game,action);
      assert.ok(info.route);
      if (!info.enabled) return option('resupply') || option('relief') || sell() || {type:'end'};
      queue.shift();
      return action;
    }
    queue.shift();
    let action;
    switch (move) {
      case 'p': action = option('pact') || (!describe(game,{type:'diplomacy'}).lastTribute && option('diplomacy')); break;
      case 'b': action = option('build'); break;
      case 'x': action = option('explore'); break;
      case '+': action = option('buy'); break;
      case '$': action = sell(); break;
      case 'r': action = TRIBUTES.map(id => option('report',id)).find(Boolean); break;
      default: throw new Error(move);
    }
    if (action) return action;
  }
  return {type:'end'};
}

function play(setup, offset, coordinate) {
  let game = structuredClone(setup);
  const queues = routes(game.players,coordinate);
  game.players = game.players.slice(offset).concat(game.players.slice(0,offset));
  while (!game.result) {
    const p = active(game);
    game = applyAction(game,p.id,nextAction(game,p,queues[p.id]));
    game.log = [];
  }
  return game;
}

const runs = Number(process.argv[2] ?? 10);
assert.ok(Number.isSafeInteger(runs) && runs > 0);
const rows = [];
for (const n of [2,3,4,5]) {
  const members = Array.from({length:n},(_,id) => ({id,name:String(id)}));
  const pair = ['按密函','分工缔约'].map(plan => ({
    人数:n, 方案:plan, 对局:runs*n, 达标:0, 缔约港不足:0, 船次:runs*n*n, 返航:0, 复命:0, 密函并返航:0
  }));
  for (let i=0; i<runs; i++) {
    let seed = Math.imul(i+1,0x9e3779b1) >>> 0;
    const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
    const setup = createGame(members,random,8,'beginner');
    for (let offset=0; offset<n; offset++) {
      pair.forEach((row,index) => {
        const g = play(setup,offset,index===1);
        row.达标 += Number(g.result.success);
        row.缔约港不足 += Number(objectives(g).some(t => t.key === 'ports' && t.count < t.goal));
        row.返航 += g.players.filter(p => p.returned).length;
        row.复命 += g.players.filter(p => p.reported).length;
        row.密函并返航 += g.players.filter(p => missionDone(p) && p.returned).length;
      });
    }
  }
  rows.push(...pair);
}
console.table(rows);
