// Stronger itineraries including early financing and return cargo.
// Same six destinations with more deliberate use of the last silk and of the final 3 AP.
import {plans,replay} from './balance.js';
import {score} from '../public/game.js';
const alternatives = {
  straits:'b d + C d x M S p $ + T d x + S x M b r x',
  india:'b d + S p $ + T d x + K d x + T S x M r b',
  trade:'b p + S $ p + T $ x p + K $ d x + T S M r b',
  persia:'b d + S $ + T d x K d + H d x + K x T S M r b',
  mixed:'b d + S $ + T d x + K d x + A d x K T S M r b',
  eastAfrica:'b d S $ + T d + K A d F p + x A x K x T S M r',
};
Object.assign(plans,alternatives);
const names=Object.keys(alternatives);
for (const n of [2,3,4,5]){
  let seed=2009+n;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const counts={};let success=0;
  const runs=Number(process.argv[2]||1000);
  for(let i=0;i<runs;i++){
    const routes=Array.from({length:n},()=>names[Math.floor(random()*names.length)]);
    const g=replay(n,random,routes);
    success+=Number(g.result.success);
    for(const p of g.players) for(const k of [p.name,'role'+p.role]){
      const row=counts[k]??={count:0,eligible:0,wins:0,sum:0};
      row.count++;
      row.sum+=score(p);
      if(g.result.success)row.eligible++;
      if(g.result.winners.includes(p.id))row.wins+=1/g.result.winners.length;
    }
  }
  console.log(JSON.stringify({n,runs,success,counts}));
}
