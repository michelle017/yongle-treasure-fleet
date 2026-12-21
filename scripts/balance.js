// Replay fixed itineraries with the real rules. No look-ahead at events or adversarial search.
import { active, applyAction, createGame, describe, PORTS, score } from '../public/game.js';
import { TRIBUTES } from '../public/court.js';

const ports = { M:'melaka', C:'champa', S:'sumatra', T:'ceylon', K:'calicut', H:'hormuz', A:'adan', F:'mogadishu' };
// b build, d audience (prefer gift), p prefer alternative, x explore, + buy, $ sell, r report.
export const plans = {
  near: 'b d + x C d x + M b S d x $ + T d x + S M r $',
  central: 'b d + S d + T d x + K d x + T S + x M r b $',
  market: 'b p + S $ p + T $ x p + K $ d x + T S M r b',
  gulf: 'b d + S + T d K d + H d x + K x T x S M r',
  aden: 'b d + S + T d + K d A d + x K x T x S M r',
  africa: 'b d S + T d + K A d F p x + A x K x T S M r'
};
const names = Object.keys(plans);
const act = (type, good) => ({type, good});
export function choose(g, queue) {
  const p = active(g);
  const possible = a => describe(g,a).enabled;
  for (;;) {
    const token = queue[0];
    if (!token) {
      for (const type of ['report','build','diplomacy','pact','explore','sell']) {
        const goods = type === 'sell' ? Object.keys(p.cargo) : type === 'report' ? [undefined,...TRIBUTES] : [undefined];
        for (const good of goods) if (possible(act(type,good))) return act(type,good);
      }
      return act('end');
    }
    if (token === 'r' && g.round < 6) return act('end');
    if (ports[token]) {
      const sail = {type:'sail',port:ports[token]};
      if (possible(sail)) { queue.shift(); return sail; }
      if (possible(act('resupply'))) return act('resupply');
      if (possible(act('relief'))) return act('relief');
      for (const good in p.cargo) if (possible(act('sell',good))) return act('sell',good);
      return act('end');
    }
    queue.shift();
    const choices = {b:['build'],d:['diplomacy','pact'],p:['pact','diplomacy'],x:['explore'],'+':['buy'],'$':['sell'],r:['report']};
    for (const type of choices[token]) {
      const goods = type==='sell' ? [PORTS[p.port].gift,...Object.keys(p.cargo)] : type==='report' ? [undefined,...TRIBUTES] : [undefined];
      for (const good of goods) if (possible(act(type,good))) return act(type,good);
    }
  }
}
export function replay(n, random, routes, version = 3) {
  let game = createGame(Array.from({length:n},(_,i)=>({id:String(i),name:routes[i]})),random,version);
  const queues = routes.map(r => plans[r].split(' '));
  while (!game.result) {
    const a = choose(game,queues[game.turn]);
    game = applyAction(game,active(game).id,a);
    game.log.length=0; // logs have no influence on scoring
  }
  return game;
}
function rng(seed) {
  return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed / 4294967296; };
}
export function measure(n, runs, version, coordinated) {
  const random = rng(14703+n);
  let success = 0, ties = 0;
  const reasons = {}, stats = {};
  for(let i=0;i<runs;i++){
    const routes = Array.from({length:n},()=>names[Math.floor(random()*names.length)]);
    if (coordinated) {
      // At least one coastal captain, plus a long route to a different destination.
      const lead = i%n;
      routes[lead]='near';
      routes[(lead+1)%n]=names[3+Math.floor(random()*3)];
    }
    const g=replay(n,random,routes,version);
    const {result} = g;
    for (const t of result.tasks) if(t.count<t.goal) reasons[t.key]=(reasons[t.key]||0)+1;
    if(result.success) success++;
    if(result.winners.length>1) ties++;
    for (const p of g.players) for (const key of [p.name,'seat'+p.id,'role'+p.role]) {
      const row = stats[key] ??= {count:0,score:0,eligible:0,credit:0,home:0};
      row.count++; row.score+=score(p);
      row.home+=Number(p.port==='melaka');
      if(result.success) row.eligible++;
      if(result.winners.includes(p.id)) row.credit+=1/result.winners.length;
    }
  }
  return {n,runs,version,coordinated,success,ties,reasons,stats};
}
if (process.argv[1]?.endsWith('/balance.js')) {
  const runs = Number(process.argv[2]||500);
  for (const n of [2,3,4,5]) for (const [v,c] of [[2,false],[3,false],[3,true]]) {
    console.log(JSON.stringify(measure(n,runs,v,c)));
  }
}
