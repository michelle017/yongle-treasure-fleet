// Seeded fixed-route and adaptive comparisons using the shared rules engine.
import { active, applyAction, createGame } from '../public/game.js';
import { missionDone, relation } from '../public/campaign.js';
import { choose, plans } from './balance.js';

const baseline = Object.keys(plans);
const mixed = 'b d + S p $ + T d x + K d x + A d x K T S M r b';
const plansByMission = {
  straits: 'b d + C d x M S p $ + T d x + K d x T S M r',
  atlas: 'b d + C x d M S x p + T x d + K p T S M r',
  market: plans.market,
  india: 'b d + S p $ + T d x + K d x + T S x M r b',
  gulf: 'b d + S p $ + T d x K d + H d x + K T S M r',
  redsea: mixed
};
const central = 'b d + S p $ + T d x + K d x';
const detours = {
  adan: '+ A d x K T S M r b',
  hormuz: '+ H d x + K T S M r b',
  mogadishu: '+ A d F p x + A K T S M r'
};
const portCode = { hormuz: 'H', adan: 'A', mogadishu: 'F' };

function replayReview(size, random, version, strategy, seat, routes) {
  let g = createGame(routes.map((name, i) => ({name, id: String(i)})), random, version);
  const adaptive = id => strategy === 'all-adapt' || (strategy === 'adapt' && id === seat)
    || (strategy === 'mixed-vs-adapt' && id !== seat);
  for (const [index, player] of g.players.entries()) {
    if (adaptive(index)) routes[index] = plansByMission[player.mission];
  }
  if (['mixed','mixed-vs-adapt'].includes(strategy)) routes[seat] = mixed;
  if (strategy === 'invite') routes[seat] = central + ' ' + detours.adan;
  let choices = routes.map(route => route.split(' '));
  const pivoted = new Set();
  while (!g.result) {
    const p = active(g);
    const queue = choices[g.turn];
    const nextPort = queue.find(token => /^[A-Z]$/.test(token));
    const canPivot = !pivoted.has(p.id) && p.port === 'calicut' && g.round <= 5
      && Object.values(portCode).includes(nextPort);
    if (canPivot && (adaptive(g.turn) || (strategy === 'invite' && g.turn === seat))) {
      const invited = g.invited.find(id => id in detours && relation(g,id).invited);
      const preferred = p.mission === 'gulf' && adaptive(g.turn) ? 'hormuz'
        : invited === 'mogadishu' && g.round >= 5 ? 'adan' : invited ?? 'adan';
      if (portCode[preferred] !== nextPort) {
        queue.splice(0, queue.length, ...detours[preferred].split(' '));
        pivoted.add(p.id);
      }
    }
    g = applyAction(g,p.id,choose(g,queue));
    g.log.length = 0;
  }
  return { g, player: g.players[seat], pivoted: pivoted.has(String(seat)) };
}

function rng(seed) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const runs = Number(process.argv[2] || 1200);
for (const n of [2,3,4,5]) for (const [version, mode] of [[3,'baseline'],[4,'baseline'],[3,'mixed'],[4,'mixed'],[4,'invite'],[4,'adapt'],[4,'all-adapt'],[4,'mixed-vs-adapt']]) {
  const random = rng(18827+n);
  const result = { n,version,mode,runs, success:0, returned:0, credit:0, points:0, pivots:0, missions:{}, roles:{}, winners:{}, lost:{} };
  for (let i=0; i<runs; i++) {
    const seat=i%n;
    const routes=Array.from({length:n},()=>plans[baseline[Math.floor(random()*baseline.length)]]);
    const {g,player,pivoted}=replayReview(n,rng(Math.floor(random()*4294967296)),version,mode,seat,routes);
    const rank = g.result.ranking.find(p=>p.id===player.id);
    const credit = g.result.winners.includes(player.id) ? 1/g.result.winners.length : 0;
    result.success+=Number(g.result.success);
    result.returned+=Number(rank.returned);
    result.credit+=credit;
    result.points+=rank.score;
    result.pivots+=Number(pivoted);
    for (const goal of g.result.tasks) if (goal.count<goal.goal) result.lost[goal.key]=(result.lost[goal.key]??0)+1;
    for (const p of g.players) {
      if (mode !== 'baseline' && p.id !== player.id) continue;
      if (p.mission) {
        const m=result.missions[p.mission]??={runs:0,done:0};
        m.runs++; m.done+=Number(p.port==='melaka' && missionDone(p));
      }
      const row=result.roles[p.role]??={runs:0,eligible:0,credit:0};
      row.runs++;
      row.eligible+=Number(g.result.success);
      if (g.result.winners.includes(p.id)) row.credit+=1/g.result.winners.length;
      for (const port of ['hormuz','adan','mogadishu']) if (p.diplomacy.includes(port)) {
        const west=result.winners[port]??={visits:0,credit:0};
        west.visits++;
        if (g.result.winners.includes(p.id)) west.credit+=1/g.result.winners.length;
      }
    }
  }
  console.log(JSON.stringify(result));
}
