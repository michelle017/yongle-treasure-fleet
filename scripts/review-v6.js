// Replay the same assigned roles, missions, event deck and invitations in every seat.
// node scripts/review-v6.js 300 [circular|full] [mission mixed ...]
import assert from 'node:assert/strict';
import { active, applyAction, cargoCount, createGame, describe, PORTS } from '../public/game.js';
import { invitationValue } from '../public/campaign.js';
import { TRIBUTES } from '../public/court.js';

const plans = {
  trade: 'M b d + S $ $ p + T x p K p x T S M L r',
  straits: 'M b p + C $ p x + M S p x + T x p S M L r',
  atlas: 'M b p S p x + T x p K x p T S M L r',
  market: 'M b p + S $ p + T $ x p K $ p x T S M L r',
  india: 'M b p S p + T x p K p x + T S M L r',
  gulf: 'M b p S p + T d x K p + H d x K T S M L r',
  redsea: 'M b p S p + T x p K x p A p x + K T S M L r',
  shared: 'M b p + C $ p x M S p + T x p K p x T S M L r'
};
// A shared six-port route via Champa and Aden; all ships sell tin in Champa.
plans.convoy = 'M b p + C $ p M S x + T x p K p A p K T S M L r';
// Mix ships that seek a quick pact in Calicut with others unlocking it, via Ceylon and Sumatra.
plans.rush = 'M b p S p + T K p x T x S x M L r';
plans.alt = 'M b p S p + T x p K x p T S M L r';
plans.coast = 'M b p + C $ p M S p + x T x p S M L r';
plans.long = 'M b p S p + T x p K p A p x K T S M L r';
plans.retry = 'M b p S p + T K p x p T x S x M L r';
plans.direct = 'M b p S p + T x p K p x A p x K T S M L r';
plans.india2 = 'M b p S p + T x p K p x T S x M b L r';
plans.gulf2 = 'M b p S p + T x p K p + H d x K x T S M L r';
const portCode = { L:'liujiagang', M:'melaka', C:'champa', S:'sumatra', T:'ceylon', K:'calicut', A:'adan', H:'hormuz' };
function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function choose(game, queue) {
  const player = active(game);
  const available = (type, goods=[undefined]) => goods
    .map(good => good ? {type,good} : {type})
    .find(action => describe(game,action).enabled);
  const report = () => available('report',[undefined,...TRIBUTES]);
  for (;;) {
    const next = queue[0];
    if (!next) return report() || {type:'end'};
    if (portCode[next]) {
      const sail = {type:'sail',port:portCode[next]};
      const info = describe(game,sail);
      assert.ok(info.route, `不相邻航线 ${player.port} → ${sail.port}`);
      if (info.enabled) { queue.shift(); return sail; }

      return available('resupply') || available('relief') || available('sell',Object.keys(player.cargo)) || {type:'end'};
    }
    if (next === 'r' && game.round < 6) return {type:'end'};
    queue.shift();
    const choices = {
      b: () => available('build'),
      p: () => available('pact') || available('diplomacy'),
      d: () => available('diplomacy') || available('pact'),
      x: () => available('explore'),
      '+': () => available('buy'),
      '$': () => available('sell',[PORTS[player.port].gift,...Object.keys(player.cargo)].filter(good=>good && !TRIBUTES.includes(good))),
      r: report
    };
    const action = choices[next]();
    if (action) return action;
  }
}
const profiles = {
  retry: p=>['coast','retry','alt','long','gulf'][p.id],
  direct: (p,n)=>n===5&&p.id===0?'coast':'direct',
  adapt:p=>['india','gulf'].includes(p.mission)?p.mission+'2':p.mission,
  mission: p => p.mission,
  shared: p => 'shared',
  convoy: p => 'convoy',
  trade: (p,n) => p.id===0?'straits':n===5&&p.id===1?'redsea':'trade',
  storm: p => p.mission,
  mixed: (p,n) => ['coast','rush','alt','long','gulf'][p.id],
};
function play(setup, permutation, routes) {
  let game = structuredClone(setup);
  const n = game.players.length;
  game.players = permutation.map(i=>game.players[i]);
  const queues=routes.map(key=>plans[key].split(' '));
  let turns=0, previous=null;
  const invitations=new Map();
  let sequence=0;
  while(!game.result){
    assert.ok(++sequence<=n*33);
    const p=active(game), last=game.round+'-'+game.turn;
    if (previous!==last) {
      assert.equal(game.ap,3);
      assert.equal(game.turn,turns % n);
      previous=last; turns++;
    }

    const action=choose(game,queues[p.id]);
    const info=describe(game,action);
    assert.ok(info.enabled);
    if(['pact','diplomacy'].includes(action.type)) {
      const key = (game.round<3?1:game.round<5?2:3)+'-'+p.port;
      const expected = game.invited.includes(p.port) && (!invitations.has(key)||invitations.get(key)===game.round);
      assert.equal(info.invitation,expected?invitationValue(p.port):0);
      if(info.invitation) invitations.set(key,game.round);
    }
    const oldAP=game.ap, oldRound=game.round, oldTurn=game.turn;
    game=applyAction(game,p.id,action);
    if(oldRound===game.round&&oldTurn===game.turn&&!game.result) assert.equal(game.ap,oldAP-Number(action.type!=='relief'));
    game.log.length=0;
  }
  assert.equal(turns,8*n);
  assert.equal(game.round,8);
  for (const p of game.players) {
    assert.ok(p.gold>=0 && p.supplies>=0 && p.supplies<=8 && cargoCount(p)<=4);
  }
  const eligible = game.result.success ? game.result.ranking.filter(p=>p.returned) : [];
  const oldTies = eligible.filter(p=>p.score===eligible[0].score && p.sole===eligible[0].sole);
  return {
    winners: game.result.winners.toSorted((a,b)=>a-b),
    tiedBefore: oldTies.length>1,
    scores: game.result.ranking.map(({id,score,returned})=>[id,score,returned]).sort(([a],[b])=>a-b)
  };
}
function permutations(list) {
  if(list.length<=1)return [list];
  return list.flatMap(x=>permutations(list.filter(y=>x!==y)).map(rest=>[x,...rest]));
}
const count=Number(process.argv[2]??200);
const full=process.argv[3]==='full';
const types=process.argv.slice(4);
for (const n of [2,3,4,5]) {
  const members=Array.from({length:n},(_,id)=>({id,name:'ABCDE'[id]}));
  const ids=members.map(p=>p.id);
  const seats = full?permutations(ids):ids.map(i=>ids.slice(i).concat(ids.slice(0,i)));
  for (const profile of types.length?types:Object.keys(profiles)){
    const stats={n,profile,games:0,success:0,tiedBefore:0,tiedNow:0};
    for(let i=1;i<=count;i++){
      const seed=Math.imul(i,0x9e3779b1)>>>0;
      const setup=createGame(members,randomFrom(seed),6);
      if(profile==='storm')setup.events=[2,0,2,0,2,2,0];
      const routes=setup.players.map(p=>profiles[profile](p,n));
      let reference;
      for (const seat of seats) {
        const run=play(setup,seat,routes);
        reference ??= run;
        assert.deepEqual(run,reference,JSON.stringify({seed,n,profile,seat}));
        stats.games++;
        if (run.winners.length) stats.success++;
        if (run.tiedBefore) stats.tiedBefore++;
        if (run.winners.length>1) stats.tiedNow++;
      }
    }
    console.log(JSON.stringify(stats));
  }
}
