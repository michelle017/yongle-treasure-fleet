import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, PORTS } from '../public/game.js';
import { choices, computerAction, shouldCoverChampa } from '../public/opponent.js';
import { progress } from '../public/court.js';

function deal(size = 2, version = 13, mode = 'standard') {
  const players = Array.from({length:size}, (_,i) => ({id:String(i),name:'船'+i}));
  const game = createGame(players, () => 0, version, mode);
  for (const p of game.players) {
    delete p.missionChoices;
    p.mission = 'provision';
  }
  return game;
}

test('八港献礼仅在新版标准局多 1 声望，免礼不变，预览与实际结算一致', () => {
  for (const [port,info] of Object.entries(PORTS).filter(([,p]) => p.gift)) {
    for (const [version,mode,gap] of [[12,'standard',1],[13,'beginner',1],[13,'standard',2]]) {
      const g = deal(2,version,mode);
      g.invited = [port];
      delete g.dispatchId;
      Object.assign(active(g),{port, discoveries:[port], cargo:{[info.gift]:1}});
      const gift = {type:'diplomacy'}, pact = {type:'pact'};
      const paid = describe(g,gift), free = describe(g,pact);
      const old = {...g,version:12};
      assert.equal(free.amount,describe(old,pact).amount);
      assert.equal(paid.amount,describe(old,gift).amount + gap - 1);
      assert.equal(paid.amount - free.amount,gap,port);
      const after = applyAction(g,active(g).id,gift);
      assert.equal(active(after).fame,paid.amount);
      assert.deepEqual(active(after).cargo,{});
      assert.equal(after.ap,2);
      assert.deepEqual(active(applyAction(g,active(g).id,pact)).cargo,active(g).cargo);
    }
  }
});

test('第四约献瓷迎使叠加邀约和国书，献礼只加一次', () => {
  const g = deal();
  Object.assign(g,{round:5,invited:['champa','ceylon','hormuz'],dispatchId:'porcelain'});
  Object.assign(active(g),{port:'hormuz',cargo:{porcelain:1},diplomacy:['melaka','sumatra','ceylon']});
  const action = {type:'diplomacy',variant:'envoy'};
  const after = active(applyAction(g,active(g).id,action));
  assert.equal(after.fame,4 + 1 - 1 + 3 + 2);
  assert.equal(after.gold,active(g).gold + 1 + 3);
  assert.equal(after.supplies,active(g).supplies - 2);
});

test('五人标准局前四船都在马六甲时末席电脑优先占城，两条航线仍可选', () => {
  for (const [size,version,mode,split] of [
    [5,13,'standard',true], [5,13,'beginner',false], [5,12,'standard',false],
    [2,13,'standard',false], [3,13,'standard',false], [4,13,'standard',false]
  ]) {
    const g = deal(size,version,mode);
    g.turn = size - 1;
    for (const p of g.players.slice(0,-1)) p.port = 'melaka';
    assert.equal(shouldCoverChampa(g),split);
    assert.equal(computerAction(g).port,split ? 'champa' : 'melaka');
    assert.deepEqual(choices(g,active(g).id).map(m => m.action.port).sort(),['champa','melaka']);
    assert.equal(progress(g)[1].goal,size);
    g.players[0].port = 'champa';
    assert.equal(computerAction(g).port,'melaka');
  }
});
