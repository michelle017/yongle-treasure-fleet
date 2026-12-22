// Holdout: one player follows a chain of pacts, against the original routes.
import { replay, plans } from './balance.js';
import { score } from '../public/game.js';
const baseline = Object.keys(plans);
const additional = {
  convoy: 'b d + S p $ + T d x + K d A d x F p x + A K T S M r',
  mixed: 'b d + S p $ + T d x + K d x + A d x K T S M r b',
  quick: 'b p + C $ p x M + S p + T d x + K d x T S M r b',
  idle: 'b d x b $'
};
Object.assign(plans,additional);
for(const n of [2,3,4,5]) for(const route of Object.keys(additional)){
  let seed = 919+n;
  const random = () => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
  let count=0,credit=0,points=0,returned=0;
  const runs=600;
  for(let i=0;i<runs;i++){
    const seat=i%n;
    const g=replay(n,random,Array.from({length:n},(_,j)=>j===seat?route:baseline[Math.floor(random()*baseline.length)]));
    const p=g.players[seat];
    points+=score(p);
    if(p.port==='melaka') returned++;
    if(g.result.success) count++;
    if(g.result.winners.includes(p.id)) credit+=1/g.result.winners.length;
  }
  console.log(JSON.stringify({n,route,runs,count,returned,mean:points/runs,share:count?credit/count:null}));
}
