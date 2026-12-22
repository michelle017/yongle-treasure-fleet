import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, CURRENT_VERSION, currentEvent, describe,
  objectives, receiptGoal, returnPlan, scoreParts } from '../public/game.js';
import { choices, computerAction, decisionSeat, recommend, tradeIdeas } from '../public/opponent.js';
import { scoreActions } from '../public/recommend.js';

const members = [{id:'me',name:'我'}, {id:'bot',name:'青岚号'}];
const start = (mode='beginner') => createGame(members,()=>0,CURRENT_VERSION,mode);
const moves = g => choices(g,decisionSeat(g));
const best = g => recommend(g,moves(g))[0];
const sail = port => ({type:'sail',port});

test('首航推荐马六甲，抵港后改荐建厂，不改动局面或合法行动', () => {
  for (const mode of ['tutorial','beginner']) {
    const g = start(mode);
    const options = moves(g);
    const before = structuredClone([g,options]);
    const [first] = recommend(g,options);
    assert.deepEqual(first.action,sail('melaka'));
    assert.equal(first.score,50);
    assert.match(first.reason,/马六甲.*建/);
    assert.deepEqual(recommend(g,options.map(m=>m.action))[0],first);
    assert.deepEqual([g,options],before);
    const there = applyAction(g,'me',first.action);
    assert.equal(best(there).action.type,'build');
    assert.equal(best(there).score,80);
    assert.deepEqual(recommend(there,[]),[]);
  }
});

test('教学局偏航后从实际位置规划，已完成的任务不重复推荐', () => {
  const champa = applyAction(start('tutorial'),'me',sail('champa'));
  assert.deepEqual(best(champa).action,sail('melaka'));
  const melaka = applyAction(champa,'me',best(champa).action);
  assert.equal(best(melaka).action.type,'build');
  const arrived = applyAction(start('tutorial'),'me',sail('melaka'));
  const signed = applyAction(arrived,'me',{type:'diplomacy'});
  assert.equal(best(signed).action.type,'build');
});

test('第 7 轮从远港返航置顶，优先于应邀缔约，缺补给时先补给', () => {
  const g = start();
  g.round = 7;
  g.court.current = 'envoy';
  g.invited = ['calicut'];
  const p = active(g);
  Object.assign(p,{port:'calicut',cargo:{tin:1,spice:1},supplies:8});
  const treaty = scoreActions(g,moves(g)).find(m=>m.action.type==='diplomacy');
  assert.equal(treaty.score,50+30+20);
  assert.deepEqual(best(g).action,sail(returnPlan(g,p).route[1]));
  assert.match(best(g).reason,/返航/);
  p.supplies = 0;
  assert.equal(best(g).action.type,'resupply');
  assert.equal(best(g).score,40);
  assert.match(best(g).reason,/补给/);
});

test('出售或献出最后一件方物扣 100 并标危险，有备用方物时解除警告', () => {
  const g = start();
  g.round = 3;
  g.court.current = 'envoy';
  const p = active(g);
  p.port = 'ceylon';
  p.cargo = {spice:2};
  const before = scoreActions(g,moves(g));
  p.cargo.spice--;
  const after = scoreActions(g,moves(g));
  for (const type of ['sell','diplomacy']) {
    const safe = before.find(m=>m.action.type === type);
    const risky = after.find(m=>m.action.type === type);
    assert.equal(safe.danger,false);
    assert.equal(risky.score,safe.score-100);
    assert.ok(risky.danger);
    assert.match(risky.reason,/危险/);
    assert.ok(!recommend(g,moves(g)).some(m=>m.action.type === type));
    assert.equal(recommend(g,[risky.action])[0].danger,true);
  }
});

test('同港报价按答复船的货舱评估，保留最后一件复命方物', () => {
  const g = start();
  for (const ship of g.players) ship.port = 'melaka';
  g.players[1].cargo = {spice:1};
  const offered = applyAction(g,'me',{type:'offer',to:'bot',give:{gold:6},take:{good:'spice',amount:1}});
  assert.equal(decisionSeat(offered),'bot');
  assert.equal(best(offered).action.type,'decline-offer');
  assert.match(best(offered).reason,/最后一件/);
  const accept = scoreActions(offered,moves(offered)).find(m=>m.action.type==='accept-offer');
  assert.equal(accept.score,-100);
  assert.ok(accept.danger);
});

test('教学局从规则层关闭额外行动、变体、报价和随机事件', () => {
  const g = applyAction(start('tutorial'),'me',sail('melaka'));
  assert.deepEqual(g.events,[0,0,0]);
  assert.deepEqual(g.invited,[]);
  for (const key of ['demand','invitationSchedule','dispatchId','dispatchSchedule']) assert.ok(!(key in g));
  assert.ok(!active(g).mission && !active(g).missionChoices);
  assert.deepEqual(tradeIdeas(g),[]);
  assert.equal(receiptGoal(g),0);
  assert.equal(scoreParts({...active(g),discoveries:['champa','sumatra','ceylon']}).charts,0);
  for (const action of [{type:'offer'},{type:'accept-offer'},{type:'explore'},{type:'relief'},
    {type:'repair'},{type:'choose-mission'},{type:'build',variant:'granary'},{type:'buy'}]) {
    assert.equal(describe(g,action).enabled,false);
    assert.throws(()=>applyAction(g,'me',action),/教学局/);
  }
});

test('按推荐完成四轮教学，电脑不能代做任务，正式玩法版本和轮数不变', () => {
  let g = start('tutorial');
  const route = [];
  for (let n=0; !g.result && n<30; n++) {
    assert.equal(currentEvent(g).name,'风平浪静');
    assert.ok(g.round<=4);
    const id = decisionSeat(g);
    const action = id === 'me' ? best(g).action : computerAction(g);
    if (id === 'me') route.push([g.round, action.type, action.port || action.good].filter(Boolean).join(' '));
    g = applyAction(g,id,action);
  }
  assert.deepEqual(route,[
    '1 sail melaka','1 build','1 pact',
    '2 sail sumatra','2 sell silk','2 buy',
    '3 pact','3 sail melaka','3 sail liujiagang',
    '4 report spice','4 end'
  ]);
  assert.equal(g.round,4);
  assert.equal(g.result.success,true);
  assert.ok(objectives(g).every(task=>task.count===1));
  assert.deepEqual(recommend(g,moves(g)),[]);
  for (const p of g.players) {
    assert.equal(p.cargo.spice,undefined);
    assert.equal(p.reported,true);
    assert.deepEqual(p.markets,[]);
    assert.equal(scoreParts(p).charts,0);
    assert.equal(scoreParts(p).trade,0);
  }
  let missed = applyAction(start('tutorial'),'me',sail('champa'));
  for (let n=0; !missed.result && n<30; n++) {
    const id = decisionSeat(missed);
    missed = applyAction(missed,id,id==='me' ? {type:'end'} : computerAction(missed));
  }
  assert.equal(missed.round,4);
  assert.equal(missed.result.success,false);
  assert.ok(missed.players[1].reported);
  for (const mode of ['standard','beginner']) {
    let game = start(mode);
    assert.equal(game.version,13);
    assert.equal(game.events.length,7);
    assert.ok(!('lesson' in active(game)));
    for (let n=0; !game.result && n<90; n++) {
      game = applyAction(game,decisionSeat(game),computerAction(game));
    }
    assert.ok(game.result);
    assert.equal(game.round,8);
  }
});
