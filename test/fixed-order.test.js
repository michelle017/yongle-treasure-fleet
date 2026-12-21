import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, settlement } from '../public/game.js';
import { relation } from '../public/campaign.js';

const fresh = (n=2, version=6) => createGame(Array.from({length:n},(_,id)=>({id,name:'船'+id})),()=>0,version);
const act = (g,type,good) => applyAction(g,active(g).id,{type,good});
const quote = (g,type,good) => describe(g,{type,good});

for (const n of [2,3,4,5]) {
  test(n+' 人每轮按固定席位行动，第八轮末席行动完才结算', () => {
    let game = fresh(n);
    for (let round=1; round<=8; round++) for (let seat=0; seat<n; seat++) {
      assert.deepEqual([game.round, game.turn, game.ap], [round, seat, 3]);
      if (round === 1) game = applyAction(game, seat, {type:'sail',port:'melaka'});
      game = act(game,'end');
    }
    assert.equal(game.ap,0);
    assert.equal(game.court.verdicts.length,3);
  });
}

test('同轮邀约共享全额奖励和探索免礼，截止后不重开，未应邀的留至换期',()=>{
  let g=fresh(4);
  for (const p of g.players) {
    p.port='champa';
    p.cargo.tin=1;
  }
  const original=g.invited;
  g=act(g,'diplomacy');
  assert.equal(active(g).fame,7);
  assert.ok(relation(g,'champa').closing);
  g=act(g,'end');
  assert.equal(quote(g,'diplomacy').amount,7);
  g=act(g,'explore');
  assert.ok(quote(g,'pact').enabled);
  g=act(g,'pact');
  assert.equal(active(g).fame,7);
  g=act(g,'end');
  assert.equal(quote(g,'diplomacy').invitation,3);
  g=act(act(g,'end'),'end');
  assert.deepEqual(g.claimedInvitations,['champa']);
  assert.equal(relation(g,'ceylon').invited,true);
  g=act(act(g,'end'),'end');
  g=act(g,'explore');
  assert.equal(quote(g,'pact').enabled,false);
  g=act(act(g,'diplomacy'),'end');
  assert.equal(quote(g,'diplomacy').invitation,0);
  g=act(g,'end');
  assert.deepEqual(g.claimedInvitations,[]);
  assert.ok(g.invited.every((id,i)=>id!==original[i]));
});

test('同一友港再次受邀仍开放一整轮，第四约起只扣本船基础声望',()=>{
  let g=fresh();
  for(const p of g.players) {
    p.port='mogadishu';
    p.cargo.pearl=1;
    p.diplomacy=['melaka','champa','sumatra'];
  }
  g.round=5;
  g.invited=['mogadishu'];
  g.relations.mogadishu={allied:true,lastRound:3};
  for(let i=0;i<2;i++){
    assert.equal(quote(g,'diplomacy').amount,9);
    g=act(g,'diplomacy');
    assert.equal(quote(g,'resupply').amount,4);
    g=act(g,'end');
  }
  assert.deepEqual(g.claimedInvitations,['mogadishu']);
});

test('第三个友港轮末确认，古里全队免礼与友港补给下轮生效',()=>{
  let g=fresh();
  Object.assign(g.players[0],{port:'ceylon',cargo:{spice:1},diplomacy:['melaka','sumatra']});
  g.relations={melaka:{allied:true},sumatra:{allied:true}};
  g.players[1].port='calicut';
  g=act(g,'diplomacy');
  assert.equal(quote(g,'resupply').amount,3);
  g=act(g,'end');
  assert.equal(quote(g,'pact').enabled,false);
  g=act(g,'end');
  assert.equal(quote(g,'resupply').amount,4);
  g=act(g,'end');
  assert.equal(quote(g,'pact').enabled,true);
});

test('本船建设立即解锁免礼，官厂补给下一轮生效',()=>{
  let g=fresh();
  for(const p of g.players) p.port='melaka';
  g=act(act(g,'build'),'build');
  assert.ok(quote(g,'pact').enabled);
  g=act(g,'end');
  assert.equal(quote(g,'resupply').amount,3);
  g=act(g,'end');
  assert.equal(quote(g,'resupply').amount,4);
});

test('同船重复出售降价，换人恢复，旧版存档保留全桌降价与轮换',()=>{
  for(const version of [5,6]){
    let g=fresh(2,version);
    for(const p of g.players) p.port='melaka';
    g=act(g,'sell','silk');
    assert.equal(quote(g,'sell','silk').price,4);
    g=act(g,'end');
    assert.equal(quote(g,'sell','silk').price,version===6?6:5);
    g=act(g,'end');
    assert.equal(g.turn,version===6?0:1);
  }
});

test('总分、独家港、线索、实有金币依次裁决，完全相同共享胜利，未返航者除外',()=>{
  const g=fresh(3);
  g.court.verdicts=[{seals:2}];
  const [a,b,c]=g.players;
  for(const p of g.players) Object.assign(p,{mission:'gulf',reported:true,returned:true,gold:18});
  a.diplomacy=['melaka','ceylon','calicut'];
  b.diplomacy=['melaka','ceylon','calicut'];
  c.diplomacy=['champa','sumatra'];
  c.port='champa';
  c.fame=100;
  const winners=()=>settlement(g).winners;
  assert.deepEqual(winners(),[0,1]);
  assert.equal(settlement(g).winner,null);
  b.gold=20;
  assert.deepEqual(winners(),[1]);
  a.discoveries=['melaka'];
  assert.deepEqual(winners(),[0]);
  b.diplomacy.push('adan');
  assert.deepEqual(winners(),[1]);
  a.fame++;
  assert.deepEqual(winners(),[0]);
});
