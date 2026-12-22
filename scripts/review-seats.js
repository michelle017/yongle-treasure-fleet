// Reuse the original 800 deals. Rotate intact fleets, including both sealed
// choices, while holding every public deck fixed. A tie divides one win.
import {active, applyAction, createGame, CURRENT_VERSION, ROLES} from '../public/game.js';
import {computerAction, decisionSeat} from '../public/opponent.js';

// node scripts/review-seats.js [seed] [version] [--rotate-only] [--v8-policy]
// Control: keep V8 decisions and letter choices but settle under the requested rules.
const oldPolicy = process.argv.includes('--v8-policy');
const version = Number(process.argv[3] ?? CURRENT_VERSION);
if (!Number.isInteger(version) || version < 8 || version > CURRENT_VERSION) throw new Error(`请选择 8–${CURRENT_VERSION} 版`);
const rotateOnly = process.argv.includes('--rotate-only');
let seed = Number(process.argv[2] ?? 1);
if (!Number.isSafeInteger(seed)) throw new Error('随机种子须为整数');
const random = () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 2**32);
const stats = () => ({games:0, success:0, ties:0, split:0, returned:0, captains:0, missions:0, seats:{}, roles:{}, starts:{}});
function row(bucket, key, score, win, champa) {
  const r = bucket[key] ??= {count:0,score:0,wins:0,champa:0};
  r.count++;
  r.score += score;
  r.wins += win;
  r.champa += Number(champa);
}
function play(initial, offset, fixed = {}) {
  let g = structuredClone(initial);
  g.players = g.players.slice(offset).concat(g.players.slice(0,offset));
  const first = {};
  while (!g.result) {
    const p = active(g);
    const action = computerAction(oldPolicy ? {...g,version:8} : g);
    if (action.type === 'sail' && !first[p.id]) {
      action.port = fixed[p.id] ?? action.port;
      first[p.id] = action.port;
    }
    g = applyAction(g,decisionSeat(g),action);
    g.log = [];
  }
  return {g,first};
}
function record(data,{g,first}) {
  const {success,winners,ranking} = g.result;
  data.games++;
  data.split += Number(new Set(Object.values(first)).size > 1);
  data.captains += ranking.length;
  data.returned += ranking.filter(p=>p.returned).length;
  data.missions += ranking.filter(p=>p.missionBonus).length;
  if (!success) return;
  data.success++;
  data.ties += Number(winners.length>1);
  for (const {id,score,order} of ranking) {
    const win = winners.includes(id) ? 1/winners.length : 0;
    const champa = first[id] === 'champa';
    row(data.seats,order+1,score,win,champa);
    row(data.roles,ROLES[g.players[order].role].name,score,win,champa);
    row(data.starts,first[id],score,win,champa);
  }
}
function report(data) {
  const pct = (w,n) => +(100*w/n).toFixed(1);
  const summarize = obj => Object.fromEntries(Object.entries(obj).map(([key,r])=>[key,{
    n:r.count, wins:r.wins, win:pct(r.wins,r.count), points:+(r.score/r.count).toFixed(2), champa:pct(r.champa,r.count)
  }]));
  return {...data,seats:summarize(data.seats),roles:summarize(data.roles),starts:summarize(data.starts)};
}
const totals = [stats(),stats(),stats()];
const sizes = new Map();
const paired = {pairs:0, both:0, champa:0, melaka:0, diff:0, winDiff:0};
// Only change one four-player opening. Exclude letters requiring Champa
// because this bot cannot plan a detour back to Champa later.
function compareOpening(initial,base) {
  for (const p of base.g.players) {
    if (['straits','pilots'].includes(p.mission)) continue;
    const other = base.first[p.id] === 'champa' ? 'melaka' : 'champa';
    const alt = play(initial,0,{...base.first,[p.id]:other});
    const [c,m] = other === 'champa' ? [alt.g.result,base.g.result] : [base.g.result,alt.g.result];
    paired.pairs++;
    paired.champa += Number(c.success);
    paired.melaka += Number(m.success);
    if (!c.success || !m.success) continue;
    paired.both++;
    const score = result => result.ranking.find(r=>r.id === p.id).score;
    const share = result => result.winners.includes(p.id) ? 1/result.winners.length : 0;
    paired.diff += score(c) - score(m);
    paired.winDiff += share(c) - share(m);
  }
}
for (const mode of ['beginner','standard']) for (const n of [2,3,4,5]) {
  if (!sizes.has(n)) sizes.set(n,totals.map(stats));
  const aggregate = sizes.get(n);
  const bySize = totals.map(stats);
  const members = Array.from({length:n},(_,id)=>({id:String(id),name:'船'+id}));
  for (let i=0;i<100;i++) {
    const initial = createGame(members,random,version,mode);
    const base = play(initial,0);
    if (n===4) compareOpening(initial,base);
    for (const data of [totals[0],bySize[0],aggregate[0]]) record(data,base);
    for (let offset=0;offset<n;offset++) {
      const normal = offset ? play(initial,offset) : base;
      for (const data of [totals[1],bySize[1],aggregate[1]]) record(data,normal);
      if (!rotateOnly) {
        const fixed = offset ? play(initial,offset,base.first) : base;
        for (const data of [totals[2],bySize[2],aggregate[2]]) record(data,fixed);
      }
    }
  }
  console.log(mode,n,JSON.stringify(bySize.filter(d => d.games).map(report)));
}
for (const [n,rows] of sizes) console.log('size',n,JSON.stringify(rows.filter(d => d.games).map(report)));
console.log('all',JSON.stringify(totals.filter(d => d.games).map(report)));
console.log('paired',JSON.stringify({...paired, diff:paired.diff/paired.both,winDiff:100*paired.winDiff/paired.both}));
