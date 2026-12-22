import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, objectives, settlement, travel } from '../public/game.js';
import { LEADERS } from '../public/leaders.js';
import { progress } from '../public/court.js';
import { replay } from '../scripts/balance.js';

const fresh = (n=2, random=()=>0) => createGame(Array.from({length:n},(_,i)=>({id:String(i),name:'船'+i})), random, 3);
const step = (g,type,good) => applyAction(g,active(g).id,{type,good});
for(const n of [2,3,4,5]) {
  test('V3 轮换先手、阶段末结算及完整合作通关 · '+n+' 人',()=>{
    let g=fresh(n);
    assert.equal(objectives(g).find(t=>t.key==='ports').goal,[4,5,5,6][n-2]);
    assert.equal(objectives(g).find(t=>t.key==='reports').goal,[1,2,2,3][n-2]);
    for(let r=1;r<=8;r++){
      for(let i=0;i<n;i++){
        assert.equal(g.turn,(r-1+i)%n);
        assert.equal(g.round,r);
        assert.equal(g.ap,3);
        assert.equal(g.court.verdicts.length,Number(r>2)+Number(r>5));
        g=step(g,'end');
      }
    }
    assert.equal(g.result.success,false);
    assert.equal(g.court.verdicts.length,3);
    const game=replay(n,()=>0,['near','gulf','central','market','near'].slice(0,n));
    assert.equal(game.result.success,true);
    assert.ok(game.result.winners.length);
  });
}

test('两人局也能抽到船匠和其他角色，角色不可重复',()=>{
  const roles = [0,1,2,3,4].map(i=>fresh(2,()=>i/5).players[0].role);
  assert.deepEqual(roles,[0,1,2,3,4]);
  assert.equal(new Set(fresh(5,()=>.85).players.map(p=>p.role)).size,5);
});

test('八港条件、免礼声望、共同解锁与每船每港一次',()=>{
  const cases = {
    melaka: [1,p=>p.builds++],
    champa: [3,p=>p.markets.push('champa')],
    sumatra: [2,(_,other)=>other.diplomacy.push('melaka')],
    ceylon: [3,p=>p.discoveries.push('ceylon')],
    calicut: [3,(_,other)=>other.diplomacy.push('melaka','sumatra','ceylon')],
    hormuz: [3,p=>p.markets.push('sumatra','champa')],
    adan: [3,p=>p.discoveries.push('champa','sumatra')],
    mogadishu: [5,(_,other)=>other.diplomacy.push('adan')]
  };
  assert.equal(Object.keys(cases).length,Object.keys(LEADERS).length);
  for(const [port,[points,prepare]] of Object.entries(cases)) {
    const g=fresh();
    const p=active(g);
    p.port=port;
    assert.throws(()=>step(g,'pact'),new RegExp(LEADERS[port].need));
    prepare(p,g.players[1]);
    const result=step(g,'pact');
    assert.equal(active(result).fame,points);
    assert.equal(active(result).gold,p.gold+Number(['adan','hormuz'].includes(port)));
    assert.deepEqual(active(result).cargo,p.cargo);
    assert.deepEqual(active(result).diplomacy,[port]);
    assert.equal(result.ap,2);
    assert.equal(result.log[0].motion.type,'diplomacy');
    assert.throws(()=>step(result,'diplomacy'),/已在此/);
  }
  assert.throws(()=>step(step(fresh(),'diplomacy'),'pact'),/已在此/);
});
test('售货记号按外港去重，旧版不能用免礼',()=>{
  let g=fresh();
  active(g).port='champa';
  g=step(step(g,'sell','silk'),'sell','silk');
  assert.deepEqual(active(g).markets,['champa']);
  assert.equal(active(g).fame,0);
  assert.ok(describe(g,{type:'pact'}).enabled);
  delete g.version;
  assert.throws(()=>step(g,'pact'),/未启用/);
});
test('复命分船结算，三人须两船分别交货，不能重复得分',()=>{
  let g=fresh(3);
  g.round=8;
  g.turn=1;
  g.court={current:'tribute',report:null,verdicts:[{id:'base',seals:1},{id:'envoy',seals:1}]};
  for(const p of g.players) { p.cargo.spice=1; p.gold=8; }
  g.players[1].diplomacy=['melaka','sumatra','champa'];
  g.players[2].diplomacy=['calicut','ceylon'];
  g=step(g,'report','spice');
  assert.equal(active(g).fame,4);
  assert.throws(()=>step(g,'report','spice'),/已复命/);
  assert.equal(progress(g)[0].count,1);
  g=step(g,'end');
  assert.equal(step(step(g,'end'),'end').result.success,false);
  g=step(g,'report','spice');
  assert.equal(progress(g)[0].count,2);
  const end=step(step(g,'end'),'end');
  assert.equal(end.result.success,true);
  assert.equal(end.court.verdicts[2].seals,1);
  assert.deepEqual(end.result.winners,['1']);
  end.players[0].diplomacy=['champa'];
  assert.deepEqual(settlement(end).winners,['1','2']);
});
test('专长与建设上限按实际使用次数结算',()=>{
  let g=fresh(5);
  assert.equal(travel(g,active(g),'sumatra').cost,0);
  g.round=5;
  assert.equal(travel(g,active(g),'champa').cost,1);
  g.turn=2;
  g=step(g,'diplomacy');
  active(g).port='sumatra';
  assert.equal(describe(g,{type:'diplomacy'}).amount,3);
  g.turn=3;
  g=step(g,'explore');
  assert.equal(active(g).fame,2);
  active(g).port='sumatra';
  assert.equal(describe(g,{type:'explore'}).amount,1);
  g.turn=4;
  g.ap=3;
  g=step(step(g,'build'),'build');
  assert.equal(active(g).gold,6);
  assert.throws(()=>step(g,'build'),/上限/);
});

test('都指挥使与贸易官开局资源不同，第三处外港的售货奖只发一次',()=>{
  const g=fresh();
  const p=active(g);
  assert.deepEqual(g.players.map(x=>[x.gold,x.supplies]),[[8,6],[9,5]]);
  p.port='champa';
  p.markets=['sumatra','ceylon'];
  const first=step(g,'sell','silk');
  assert.equal(active(first).gold,12);
  assert.equal(active(step(first,'sell','silk')).gold,14);
  active(first).port='calicut';
  assert.equal(active(step(first,'sell','silk')).gold,15);
});
