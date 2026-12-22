import test from 'node:test';
import assert from 'node:assert/strict';
import {active, applyAction, createGame, describe, objectives, settlement, scoreParts} from '../public/game.js';
import {roleRules, roleTip} from '../public/leaders.js';
import {bulletins} from '../public/bulletins.js';
import {computerAction} from '../public/opponent.js';

const deal = (size=2, mode='standard', version=9) =>
  createGame(Array.from({length:size}, (_,id)=>({id:String(id),name:'船'+id})), ()=>0, version, mode);
const tickets = game => objectives(game).find(t=>t.key === 'receipts');
const act = (game, type, params={}) => applyAction(game, active(game).id, {type,...params});

test('第九版通事首约只领一次两金，与邀约及港口回赠分开计算，旧房间保留声望', () => {
  for (const version of [8,9]) {
    let g = deal(2,'beginner',version);
    active(g).role = 2;
    g.invited = ['champa'];
    g = act(g,'sail',{port:'champa'});
    g = act(g,'explore');
    const offer = describe(g,{type:'pact'});
    assert.equal(offer.amount,version===9 ? 6 : 7);
    assert.equal(offer.gold,version===9 ? 2 : 0);
    assert.ok(roleRules(g)[2].includes(version===9 ? '2 金币':'1 声望'));
    assert.ok(roleTip(g,2).play.includes(offer.amount+' 声望'));
    g = act(g,'pact');
    assert.equal(g.players[0].gold,8+offer.gold);
    g.turn = 0;
    active(g).port = 'melaka';
    assert.equal(describe(g,{type:'diplomacy'}).gold,0);
  }
  const g = deal(2,'beginner');
  Object.assign(active(g),{port:'adan',cargo:{gem:1},role:2});
  assert.match(describe(g,{type:'diplomacy'}).detail,/\+3 金币/);
  assert.equal(act(g,'diplomacy').players[0].gold,11);
});

test('标准商票按船和港口计，同港不同船均可得票，马六甲不计',()=>{
  let g = deal();
  for (const p of g.players) {
    delete p.missionChoices;
    p.port = 'sumatra';
  }
  const sell = () => {g = act(g,'sell',{good:'silk'});};
  active(g).port = 'melaka';
  assert.equal(tickets(act(g,'sell',{good:'silk'})).count,0);
  active(g).port = 'sumatra';
  sell();
  sell();
  assert.equal(tickets(g).count,1);
  g = act(g,'end');
  sell();
  assert.equal(tickets(g).count,2);
});

test('标准局缺一张商票就共同失败，个人三港奖励照算，新手和第八版不查全队票数',()=>{
  for (let n=2;n<=5;n++) {
    assert.equal(tickets(deal(n)).goal,[2,3,5,6][n-2]);
    assert.equal(tickets(deal(n,'beginner')),undefined);
    assert.equal(tickets(deal(n,'standard',8)),undefined);
  }
  const g = deal(4);
  g.court.verdicts = [{seals:1},{seals:1}];
  for (const p of g.players) Object.assign(p,{returned:true,reported:true});
  const p = active(g);
  p.diplomacy = ['melaka','champa','sumatra','ceylon','calicut'];
  p.markets = ['champa','sumatra','ceylon','calicut'];
  assert.equal(settlement(g).success,false);
  g.players[1].markets = ['sumatra'];
  assert.equal(settlement(g).success,true);
  assert.equal(scoreParts(p).trade,3);
  assert.equal(p.markets.length,4);
});

test('第 3、6 轮缺票提醒，仅在标准局尚未达标时出现',()=>{
  for (const round of [3,6]) {
    const g = deal(4);
    g.round = round;
    const alerts = () => bulletins({...g,round:round-1},g).filter(a=>a.title.includes('张商票'));
    assert.match(alerts()[0].title,/5 张商票/);
    active(g).markets = ['champa','sumatra','ceylon','calicut','adan'];
    assert.equal(alerts().length,0);
  }
});

test('同一份常规邀约下，经纬海道可直航，海峡引航仍走占城',()=>{
  const g = deal(4,'beginner');
  g.invited = ['champa'];
  for (const [mission,port] of [['atlas','melaka'],['pilots','champa']]) {
    active(g).mission = mission;
    assert.deepEqual(computerAction(g),{type:'sail',port});
  }
});
