// node scripts/review-dispatches.js [--rotate] [--passive] [seed ...]
// The independent letter stream keeps every V11 deal identical to review-finale.
import assert from 'node:assert/strict';
import {active, applyAction, createGame, describe} from '../public/game.js';
import {computerAction, decisionSeat} from '../public/opponent.js';
import {currentDispatch,dealDispatches} from '../public/dispatches.js';

const args=process.argv.slice(2);
const seeds=args.filter(x=>!x.startsWith('--')).map(Number);
const rotate=args.includes('--rotate');
const versions=args.includes('--passive')?['v11','passive','v12']:['v11','v12'];
const rng=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
const rows={};
const ratio=()=>[0,0];
function record(game,n,key) {
  const row=rows[n+' '+key]??={games:0,ok:0,ties:0,split:0,champa:0,west:0,far:[0,0,0],
    home:0,reported:0,mission:0,relief:0,swaps:0,swapGames:0,westWin:ratio(),nearWin:ratio(),
    roles:Array.from({length:5},ratio),seats:Array.from({length:n},ratio),
    card:{},paidGames:0,multi:0,paid:0,changeStart:0,changeWest:0,changeRoute:0,changeWinner:0};
  row.games++;
  const routes=Array.from({length:n},()=>[]);
  const west=Array.from({length:n},()=>new Set());
  let swaps=0,paid=0,steps=0;
  const earned={};
  for(const id of game.dispatchSchedule??[]) {
    row.card[id]??={draws:0,signed:0,paid:0,used:0};
    row.card[id].draws++;
  }
  while(!game.result) {
    assert(++steps<8*8*n);
    const ship=active(game),card=currentDispatch(game);
    const choice=computerAction(key==='passive'?{...game,version:11}:game);
    if(choice.type==='accept-offer') swaps++;
    if(choice.type==='sail') {
      routes[ship.id].push(choice.port);
      if(game.round>=5 && ['adan','hormuz','mogadishu'].includes(choice.port)) west[ship.id].add(choice.port);
    }
    if(card && ship.port===card.port && ['pact','diplomacy'].includes(choice.type)){
      const id=game.dispatchId;
      row.card[id].signed++;
      const prize=describe(game,choice).prize;
      if(prize && (prize.fame || prize.gold || prize.supplies)){
        row.card[id].paid++;paid++;
        if(!earned[id])row.card[id].used++;
        earned[id]=(earned[id]||0)+1;
      }
    }
    game=applyAction(game,decisionSeat(game),choice);
    game.log=[];
  }
  row.swaps+=swaps;
  row.swapGames+=Number(swaps>0);
  row.paid+=paid;
  row.paidGames+=Number(paid>0);
  row.multi+=Number(Object.values(earned).some(v=>v>1));
  row.split+=Number(new Set(routes.map(r=>r[0])).size>1);
  const {success,ranking,winners}=game.result;
  row.ok+=Number(success);
  row.ties+=Number(winners.length>1);
  for(const p of ranking) {
    const s=game.players[p.order];
    row.champa+=Number(routes[p.id][0]==='champa');
    row.home+=Number(p.returned);
    row.mission+=Number(p.missionBonus>0);
    row.relief+=Number(!!s.relief);
    row.reported+=Number(!!s.reported);
    row.west+=Number(west[p.id].size>0);
    for(const [i,port] of ['adan','hormuz','mogadishu'].entries())row.far[i]+=Number(west[p.id].has(port));
    if(!success)continue;
    for(const counts of [row.roles[s.role],row.seats[p.order],west[p.id].size?row.westWin:row.nearWin]) {
      counts[0]++;
      if(winners.includes(p.id)) counts[1]+=1/winners.length;
    }
  }
  return {row,routes,west,winners:winners.slice().sort().join(',')};
}
for(const seed of seeds.length?seeds:[1]){
  assert(Number.isSafeInteger(seed));
  const random=rng(seed),letters=rng(seed^0xeba2b935);
  for (const n of [2,3,4,5]){
    const members=Array.from({length:n},(_,id)=>({id:String(id),name:'船'+id}));
    for(let i=0;i<100;i++){
      const g=createGame(members,random,11,'standard');
      const pack=dealDispatches(g.invitationSchedule,letters);
      for(let seat=0;seat<(rotate?n:1);seat++){
        const players=g.players.slice(seat).concat(g.players.slice(0,seat));
        const base={...g,players};
        const old=record(base,n,'v11');
        for(const key of versions.slice(1)) {
          const run=record({...base,version:12,...pack},n,key);
          for(let j=0;j<n;j++){
            run.row.changeStart+=Number(run.routes[j][0]!==old.routes[j][0]);
            run.row.changeRoute+=Number(run.routes[j].join()!==old.routes[j].join());
            run.row.changeWest+=Number([...run.west[j]].join()!==[...old.west[j]].join());
          }
          run.row.changeWinner+=Number(run.winners!==old.winners);
        }
      }
    }
  }
}
console.log(JSON.stringify(rows,null,2));
