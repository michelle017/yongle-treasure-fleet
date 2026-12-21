// One sample deals the same 800 games as review-seats.js. Pass extra seeds to pool samples.
import { active, applyAction, createGame, CURRENT_VERSION } from '../public/game.js';
import { computerAction, decisionSeat } from '../public/opponent.js';
import { strict as assert } from 'node:assert';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(1);
const rows = {};
for (let seed of seeds) {
  assert(Number.isSafeInteger(seed));
  const random = () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 2**32);
  for (const mode of ['beginner','standard']) for (const n of [2,3,4,5]) {
    const members = Array.from({length:n},(_,id)=>({id:String(id),name:'船'+id}));
    for (let i=0;i<100;i++) {
      const initial = createGame(members,random,9,mode);
      for (const version of [9,CURRENT_VERSION]) {
        const row = rows[mode+' '+n+' v'+version] ??= {
          games:0,ok:0,ties:0,offers:0,accepted:0,tradeGames:0,supply:0,goods:0,
          smiths:0,self:0,aid:0,home:0,roles:Array.from({length:5},()=>[0,0])
        };
        let g = {...initial,version};
        row.games++;
        row.smiths += Number(g.players.some(p=>p.role===4));
        let deals = 0, steps = 0;
        while (!g.result) {
          assert(++steps < 8*7*n);
          const action = computerAction(g);
          if (action.type==='offer') row.offers++;
          if (action.type==='accept-offer') {
            row.accepted++;
            row[g.offer.take.supplies?'supply':'goods']++;
            deals++;
          }
          if (action.type==='repair') row[active(g).id===action.to?'self':'aid']++;
          g = applyAction(g,decisionSeat(g),action);
          g.log = [];
        }
        row.tradeGames+=Number(deals>0);
        row.home+=g.result.ranking.filter(p=>p.returned).length;
        if (!g.result.success) continue;
        row.ok++;
        row.ties+=Number(g.result.winners.length>1);
        for (const p of g.players) {
          row.roles[p.role][0]++;
          if (g.result.winners.includes(p.id)) row.roles[p.role][1]+=1/g.result.winners.length;
        }
      }
    }
  }
}
console.log(JSON.stringify(rows,null,2));
