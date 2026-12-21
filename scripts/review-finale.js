// Replay each deal with unchanged seats, letters, markets, weather and invitations.
import assert from 'node:assert/strict';
import { active, applyAction, createGame, CURRENT_VERSION, describe, returnPlan } from '../public/game.js';
import { computerAction, decisionSeat } from '../public/opponent.js';

const seeds = process.argv.slice(2).map(Number);
const rows = {};
for (let seed of seeds.length ? seeds : [1]) {
  assert(Number.isSafeInteger(seed));
  const random = () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 2**32);
  for (const n of [2,3,4,5]) {
    const members = Array.from({length:n},(_,id)=>({id:String(id),name:'船'+id}));
    for (let i=0;i<100;i++) {
      const start = createGame(members,random,10,'standard');
      for (const version of [10,CURRENT_VERSION]) {
        const row = rows[n+' v'+version] ??= {games:0,ok:0,ties:0,ships:0,home:0,reports:0,lastReport:0,
          lastHome:0,early:0,earlyReport:0,west:0,far:0,grain:0,welcome:0,light:0,relief:0,thin:0,westWins:0,eligibleWest:0,eligibleNear:0,missing:{},
          roles:Array.from({length:5},()=>[0,0])};
        let g={...start,version}, steps=0;
        const west=new Set();
        row.games++;
        row.ships+=n;
        while (!g.result) {
          assert(++steps < 8*8*n);
          const p=active(g), a=computerAction(g);
          if(a.variant==='granary') row.grain++;
          if(a.variant==='envoy') row.welcome++;
          if(a.variant==='lighten') row.light++;
          if(a.type==='relief') row.relief++;
          if(g.round>=5 && a.type==='sell' && g.demand[1]===p.port && describe(g,a).demand) row.far++;
          if(g.round>=5 && a.type==='sail' && ['adan','hormuz','mogadishu'].includes(a.port)) west.add(p.id);
          if(g.round===7 && g.ap===3 && !g.offer && !p.returned && returnPlan(g,p).spare<=1) {
            if (!['repair','relief','offer'].includes(a.type)) row.thin++;
          }
          if(a.port==='liujiagang') {
            row.early+=Number(g.round<8);
            row.lastHome+=Number(g.round===8 && g.ap===1);
          }
          if(a.type==='report' && g.round < 8) row.earlyReport++;
          if(a.type==='report') row.lastReport+=Number(g.round===8 && g.ap===1);
          g=applyAction(g,decisionSeat(g),a);
          g.log=[];
        }
        row.west+=west.size;
        row.home+=g.players.filter(p=>p.returned).length;
        row.reports+=g.players.filter(p=>p.reported).length;
        for(const t of g.result.tasks) if(t.count<t.goal) row.missing[t.key]=(row.missing[t.key]??0)+1;
        if (!g.result.success) continue;
        row.ok++;
        row.ties+=Number(g.result.winners.length>1);
        for (const p of g.players) {
          if (p.returned) {
            if (west.has(p.id)) row.eligibleWest++;
            else row.eligibleNear++;
          }
          if(west.has(p.id) && g.result.winners.includes(p.id)) row.westWins+=1/g.result.winners.length;
          row.roles[p.role][0]++;
          if (g.result.winners.includes(p.id)) row.roles[p.role][1]+=1/g.result.winners.length;
        }
      }
    }
  }
}
console.log(JSON.stringify(rows,null,2));
