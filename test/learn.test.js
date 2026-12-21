import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, currentEvent, describe, scoreParts } from '../public/game.js';
import { BASIC_MISSIONS, MISSION_GUIDES, MISSIONS, stageOf } from '../public/campaign.js';
import { lesson } from '../public/bulletins.js';

const members = Array.from({length:5}, (_,i) => ({id:String(i), name:'船队'+i}));
const start = (n=2, mode='beginner') => createGame(members.slice(0,n), () => .9, 8, mode);
const act = (game,type,options) => applyAction(game,active(game).id,{type,...options});
const sail = (game,port='melaka') => act(game,'sail',{port});

test('新手一船一封基础密函，无需选择，保留八版计分与正常首航消耗', () => {
  assert.deepEqual(Object.keys(MISSION_GUIDES).sort(),Object.keys(MISSIONS).sort());
  assert.equal(BASIC_MISSIONS.length,6);
  for (let n=2;n<=5;n++) {
    const g = start(n);
    assert.equal(new Set(g.players.map(p=>p.mission)).size,n);
    assert.ok(g.players.every(p=>BASIC_MISSIONS.includes(p.mission) && !p.missionChoices));
    assert.throws(()=>act(g,'choose-mission',{mission:g.players[0].mission}));
    assert.ok(!g.demand && !g.nextDemand);
    assert.equal(g.invited.length,3);
    for (const port of ['melaka','champa']) {
      const next = sail(g,port);
      assert.equal(next.ap,2);
      assert.equal(active(next).supplies,active(g).supplies-1);
    }
    const stats = {gold:30,discoveries:Array(5),markets:Array(3),builds:2};
    assert.deepEqual(scoreParts({...active(g),...stats}),scoreParts({...active(start(n,'standard')),...stats}));
  }
});

test('新手固定三诏，失期不得赏，远方来信只加外交声望，第五轮不换市', () => {
  let g = start();
  g = act(sail(g),'end');
  g = act(sail(g),'end');
  assert.equal(g.letterInvitation,null);
  assert.match(currentEvent(g).text,/1 声望/);
  assert.equal(describe(g,{type:'diplomacy'}).amount,describe({...g,event:0},{type:'diplomacy'}).amount + 1);
  while (!g.result) {
    assert.equal(g.court.current,['base','envoy','tribute'][stageOf(g.round)]);
    assert.equal(g.demand,undefined);
    assert.equal(g.letterInvitation,null);
    g = act(g,'end');
  }
  assert.deepEqual(g.court.verdicts.map(v=>v.seals),[0,0,0]);
});

test('新手可交换实物，双方均不能承诺，只有成交发起人扣点', () => {
  const g = sail(act(sail(start()),'end'));
  for (const key of ['give','take']) {
    assert.throws(()=>act(g,'offer',{to:'0',give:{},take:{},[key]:{promise:'melaka'}}),/外交承诺/);
  }
  const offer = act(g,'offer',{to:'0',give:{gold:1},take:{}});
  assert.equal(offer.ap,2);
  const trade = applyAction(offer,'0',{type:'accept-offer'});
  assert.equal(trade.ap,1);
  assert.equal(trade.players[0].gold,g.players[0].gold+1);
});

test('教学按实际动作触发，联机不代其他人教学，已读主题不重复', () => {
  const g = start();
  const port = sail(g);
  const bought = act(port,'buy');
  const seen = new Set();
  assert.equal(lesson(g,port,'0',seen).tutorial,'factory');
  assert.equal(lesson(g,port,'1',seen),undefined);
  assert.equal(lesson(port,bought,null,seen).tutorial,'buy');
  seen.add('buy');
  assert.equal(lesson(port,bought,null,seen),undefined);
  assert.match(lesson({...g,round:2},{...g,round:3},null,seen).detail,/还差 4 个不同缔约港/);
  assert.equal(lesson({...g,round:4},{...g,round:5},null,seen).tutorial,'wind');
  assert.equal(lesson({...g,round:5},{...g,round:6},null,seen).tutorial,'report');
});

test('旧八版存档缺少模式，仍按标准诏令分支推进', () => {
  let g = start(2,'standard');
  delete g.mode;
  for (let seat=0;seat<2;seat++) {
    g = act(g,'choose-mission',{mission:active(g).missionChoices[0]});
    g = act(sail(g),'end');
  }
  g = act(act(g,'end'),'end');
  assert.equal(g.court.current,'survey');
  assert.equal(g.demand.length,2);
});
