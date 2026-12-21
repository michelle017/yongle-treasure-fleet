import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, describe, scoreParts, buildCount } from '../public/game.js';
import { computerAction, choices, decisionSeat, tradeIdeas } from '../public/opponent.js';
import { exchangeCost } from '../public/exchange.js';
import { roleRules } from '../public/leaders.js';

function moored(version=10) {
  const g = createGame([{id:'a',name:'甲'},{id:'b',name:'乙'}],()=>0,version,'beginner');
  for (const p of g.players) Object.assign(p,{port:'sumatra',supplies:1});
  Object.assign(g.players[0],{role:4,builds:2});
  g.round=5;
  return g;
}
const fix = to=>({type:'repair',to});
const trade = (give,take)=>({type:'offer',to:'b',give,take});
const accept = g=>applyAction(g,'b',{type:'accept-offer'});

test('船匠可自修或援修一次，0 点，不扣除官厂和建厂奖',()=>{
  const g = moored();
  assert.deepEqual(choices(g,'a').filter(m=>m.action.type==='repair').map(m=>m.action.to),['a','b']);
  for(const id of ['a','b']) {
    const next=applyAction(g,'a',fix(id));
    assert.equal(next.ap,3);
    assert.equal(next.players[0].fame, Number(id==='b'));
    assert.equal(next.players.find(p=>p.id===id).supplies,3);
    assert.equal(next.players.find(p=>p.id!==id).supplies,1);
    assert.equal(scoreParts(next.players[0]).builds,2);
    assert.equal(buildCount(next),2);
    assert.throws(()=>applyAction(next,'a',fix('b')),/已修船/);
    assert.equal(next.log[0].repairBy,'a');
  }
});

test('修船要求本船建厂、同一外港、目标缺粮，旧版不能用',()=>{
  for (const [key,value] of [['role',0],['builds',0],['port','melaka'],['port','liujiagang']]) {
    const g=moored();
    g.players[0][key]=value;
    assert.throws(()=>applyAction(g,'a',fix('a')));
  }
  const g=moored();
  assert.throws(()=>applyAction(g,'b',fix('a')),/轮到/);
  assert.throws(()=>applyAction(g,'a',fix('x')),/同港/);
  g.players[1].supplies=2;
  assert.throws(()=>applyAction(g,'a',fix('b')),/补给/);
  g.players[1].port='ceylon';
  assert.throws(()=>applyAction(g,'a',fix('b')),/同港/);
  assert.throws(()=>applyAction(moored(9),'a',fix('a')),/新版/);
  assert.ok(!roleRules(moored(9))[4].includes('修船'));
});

test('互换按净交割免点，单向、同物抵消及纯承诺不能免点，旧版仍扣点',()=>{
  const cases=[
    [{gold:2},{supplies:1},0], [{gold:1},{gold:2,supplies:1},1],
    [{amount:1,good:'silk'},{amount:1,good:'tin'},0],
    [{gold:1},{},1], [{promise:'champa'},{},1],
    [{gold:1,amount:1,good:'silk'},{amount:1,good:'silk'},1]
  ];
  for(const [give,take,cost] of cases){
    const g=moored();
    g.mode='standard';
    g.players[1].cargo.tin=1;
    const proposed=applyAction(g,'a',trade(give,take));
    assert.equal(exchangeCost(g,proposed.offer),cost);
    const done=accept(proposed);
    assert.equal(done.ap,3-cost);
    assert.equal(done.offer,null);
    assert.throws(()=>applyAction(done,'a',trade(give,take)),/一次/);
  }
  const old=applyAction(moored(9),'a',trade({gold:1},{supplies:1}));
  assert.equal(accept(old).ap,2);
});

test('电脑按公开库存询价，等待对方决定，拒绝不重报，成交保留最后一个行动点',()=>{
  const g=moored();
  g.ap=1;
  g.players[0].role=1;
  g.players[1].supplies=6;
  const offer=computerAction(g);
  assert.equal(offer.type,'offer');
  const visible=structuredClone(g);
  delete visible.players[1].mission;
  assert.deepEqual(computerAction(visible),offer);
  assert.deepEqual(tradeIdeas(g)[0].action,offer);
  const next=applyAction(g,'a',offer);
  assert.equal(decisionSeat(next),'b');
  assert.equal(computerAction(next).type,'accept-offer');
  const done=accept(next);
  assert.equal(done.ap,1);
  assert.equal(done.players[0].supplies,2);
  assert.equal(done.players[1].gold,g.players[1].gold+1);
  assert.equal(decisionSeat(done),'a');
  const refused=applyAction(next,'b',{type:'decline-offer'});
  assert.equal(refused.ap,1);
  assert.notEqual(computerAction(refused).type,'offer');
  assert.equal(applyAction(refused,'a',{type:'end'}).offerMade,false);
});
