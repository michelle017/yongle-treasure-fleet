import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, settlement } from '../public/game.js';

const fresh = () => createGame([{ id: 'a', name: '甲' }, { id: 'b', name: '乙' }], () => 0, 4);
const act = (game, type, params = {}) => applyAction(game, active(game).id, { type, ...params });

test('公开邀约阶段换港，首约赏赐仅一次，关系影响同轮后续接待和补给', () => {
  let game = fresh();
  const first = game.invited;
  assert.equal(new Set(game.players.map(p => p.mission)).size, 2);
  game.players[0].port = game.players[1].port = first[0];
  game.players[0].discoveries = [first[0]];
  game.players[1].cargo.tin = 1;
  assert.equal(describe(game, {type:'pact'}).invitation, 3);
  game = act(game, 'pact');
  assert.deepEqual(game.claimedInvitations, [first[0]]);
  assert.equal(describe(game, {type:'resupply'}).amount, 4);
  game = act(game, 'end');
  assert.equal(describe(game, {type:'diplomacy'}).invitation, 0);
  assert.equal(describe(game, {type:'diplomacy'}).amount, 3);
  while (game.round < 3) game = act(game,'end');
  assert.ok(game.invited.every((id,index)=>id!==first[index]));
  assert.equal(game.claimedInvitations.length, 0);
  assert.equal(game.relations[first[0]].allied, true);
});

test('交换须对方确认，成功才花发起方行动点，资源及承诺原子转移',()=>{
  const game = fresh();
  const pending = act(game,'offer',{to:'b',give:{good:'silk',amount:1,promise:'champa'},take:{gold:2,supplies:1}});
  assert.equal(pending.ap,3);
  assert.deepEqual(pending.players, game.players);
  assert.throws(()=>act(pending,'sail',{port:'champa'}),/先处理/);
  assert.throws(()=>applyAction(pending,'a',{type:'accept-offer'}),/对应/);
  const after = applyAction(pending,'b',{type:'accept-offer'});
  assert.equal(after.ap,2);
  assert.equal(after.players[0].cargo.silk,1);
  assert.equal(after.players[1].cargo.silk,3);
  assert.equal(after.players[0].gold,game.players[0].gold+2);
  assert.equal(after.players[0].supplies,game.players[0].supplies+1);
  assert.deepEqual(after.promises,[{from:'a',to:'b',port:'champa'}]);
  assert.throws(()=>applyAction(after,'b',{type:'accept-offer'}),/结束/);
  assert.throws(()=>act(after,'offer',{to:'b',give:{gold:1},take:{}}),/一次/);
  assert.equal(act(pending,'cancel-offer').ap,3);
  assert.equal(applyAction(pending,'b',{type:'decline-offer'}).ap,3);
  game.players[1].cargo.gem=2;
  assert.throws(()=>act(game,'offer',{to:'b',give:{good:'silk',amount:1},take:{}}),/货舱/);
  game.players[1].port='champa';
  assert.throws(()=>act(game,'offer',{to:'b',give:{gold:1},take:{}}),/同一港口/);
});

test('密封使命只为终局返航的完成者加分', () => {
  const game = fresh();
  const player = game.players[0];
  player.mission = 'gulf';
  player.diplomacy=['hormuz'];
  player.discoveries=['hormuz'];
  assert.equal(settlement(game).ranking.find(p=>p.id===player.id).missionBonus,6);
  player.port='hormuz';
  assert.equal(settlement(game).ranking.find(p=>p.id===player.id).missionBonus,0);
});

test('交易能让三人局第二支船拿到方物并完成末诏', () => {
  const game = createGame(['a','b','c'].map(id => ({id,name:id})), () => 0, 4);
  game.round = 8;
  game.turn = 1;
  game.ap = 1;
  game.court = { current:'tribute', report:{playerId:'b',good:'spice'}, verdicts:[{id:'base',seals:1},{id:'envoy',seals:1}] };
  game.players[1].reported = true;
  game.players[1].cargo = {spice:1};
  game.players[1].diplomacy = ['melaka','sumatra','ceylon'];
  game.players[0].diplomacy = ['champa','calicut'];
  const without = act(game,'end');
  assert.equal(describe(without,{type:'report',good:'spice'}).enabled,false);
  assert.equal(act(act(without,'end'),'end').result.success,false);
  const offer = act(game,'offer',{to:'c',give:{good:'spice',amount:1},take:{}});
  const delivered = applyAction(offer,'c',{type:'accept-offer'});
  assert.equal(active(delivered).id,'c');
  assert.equal(delivered.ap,3);
  const reported = act(delivered,'report',{good:'spice'});
  assert.equal(act(act(reported,'end'),'end').result.success,true);
});


test('新版船队从刘家港出发，首航保留三点行动和全部补给', () => {
  const game = createGame([{id:'a',name:'甲'},{id:'b',name:'乙'}], () => 0);
  assert.deepEqual(game.players.map(p=>p.port), ['liujiagang','liujiagang']);
  assert.throws(()=>act(game,'build'),/先从刘家港启航/);
  assert.throws(()=>act(game,'sail',{port:'champa'}),/不可直达/);
  const arrived = act(game,'sail',{port:'melaka'});
  assert.equal(arrived.ap,3);
  assert.equal(active(arrived).supplies,active(game).supplies);
  assert.equal(active(arrived).port,'melaka');
  assert.equal(arrived.players[1].port,'liujiagang');
  assert.equal(arrived.sailed,false);
  assert.throws(()=>act(arrived,'sail',{port:'liujiagang'}),/不可直达/);
});
