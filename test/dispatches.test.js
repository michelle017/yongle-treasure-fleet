import test from 'node:test';
import assert from 'node:assert/strict';
import {active,applyAction,createGame,describe,PORTS} from '../public/game.js';
import {DISPATCHES,currentDispatch,dealDispatches} from '../public/dispatches.js';
import {INVITATION_REGIONS,INVITATION_ROUNDS} from '../public/campaign.js';
import {bulletins} from '../public/bulletins.js';
import {computerAction,tradeIdeas} from '../public/opponent.js';

const members=[{id:'a',name:'甲'},{id:'b',name:'乙'}];
const game=(v=12,mode='standard')=>createGame(members,()=>0.01,v,mode);
const play=(g,a)=>applyAction(g,active(g).id,a);
const end={type:'end'};
const pact={type:'pact'};
function ready(id) {
  const g=game(),card=DISPATCHES[id],port=card.port;
  const phase=INVITATION_REGIONS.findIndex(region=>region.includes(port));
  g.round=INVITATION_ROUNDS[phase];
  g.dispatchId=id;
  g.invited=[...g.invitationSchedule[phase]];
  g.invited[phase]=port;
  g.relations={melaka:{allied:true},adan:{allied:true},champa:{allied:true}};
  for(const p of g.players){
    delete p.missionChoices;
    Object.assign(p,{port,role:1,mission:'market',supplies:4,markets:[port,'ceylon','champa'].filter((x,i,a)=>a.indexOf(x)===i),
      discoveries:[port,'ceylon','champa'].filter((x,i,a)=>a.indexOf(x)===i),cargo:{[PORTS[port].gift]:1}});
  }
  return g;
}

test('每位君主两封，按原常规邀约匹配，不扰动任何旧牌序或密函',()=>{
  assert.equal(Object.keys(DISPATCHES).length,16);
  const cards=Object.values(DISPATCHES);
  for(const port of Object.keys(PORTS).filter(id=>id!=='liujiagang'))assert.equal(cards.filter(c=>c.signer===port).length,2);
  for(const v of [0,.33,.6,.99]){
    const schedule=INVITATION_REGIONS.map((_,i)=>INVITATION_REGIONS.map(group=>group[Math.floor(v*group.length)]));
    const ids=dealDispatches(schedule,()=>v).dispatchSchedule;
    ids.forEach((id,i)=>assert.equal(DISPATCHES[id].port,schedule[i][i]));
    let seed=1;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
    const before=createGame(members,random,11);
    seed=1;
    const after=createGame(members,random,12);
    for(const key of ['events','players','demand','nextDemand','invitationSchedule','pendingLetterPort'])
      assert.deepEqual(after[key],before[key]);
  }
  for(const g of [game(11),game(12,'beginner')]){
    assert.equal(currentDispatch(g),null);
    assert.ok(!Object.hasOwn(g,'dispatchSchedule'));
  }
});
test('十六封国书按原行动结算，只有额外奖，落印、行动点与普通应邀一致',()=>{
  for(const [id,card] of Object.entries(DISPATCHES)){
    const g=ready(id);
    const a=card.condition==='gift'?{type:'diplomacy'}:card.condition==='envoy'?{...pact,variant:'envoy'}:pact;
    const r=play(g,a),base=play({...g,version:11},a);
    assert.equal(r.ap,2);
    assert.equal(describe(g,a).prize.id,id);
    for(const k of ['supplies','gold','fame'])assert.equal(active(r)[k]-active(base)[k],card.prize===k?card.value:0,id);
    assert.deepEqual(active(r).diplomacy,[card.port]);
    assert.deepEqual(active(r).discoveries,active(g).discoveries);
    assert.ok(r.log[0].detail.includes(card.title));
    assert.throws(()=>play(r,a),/已在此/);
    assert.deepEqual(active(play({...r,turn:1},a)).fame,active(r).fame);
  }
});
test('国书不阻止普通缔约，同轮同赏、轮末截止，临时来信不能重复领奖',()=>{
  const g=ready('fair');
  active(g).markets=[];
  assert.equal(describe(g,pact).prize,undefined);
  const first=play(g,pact);
  assert.equal(active(first).gold,active(g).gold);
  assert.ok(currentDispatch(first));
  const next=play(first,end);
  assert.equal(describe(next,pact).prize.gold,2);
  const closed=play(next,end);
  assert.equal(currentDispatch(closed),null);
  const tmp=ready('fair');
  tmp.invited[0]='sumatra';tmp.letterInvitation='champa';
  assert.equal(describe(tmp,pact).invitation,2);
  assert.equal(describe(tmp,pact).prize,undefined);
});
test('轮初友港、迎使先支付、饱和上限、献礼和线索要求',()=>{
  const g=ready('depot');
  g.relations.melaka.allied=false;
  assert.equal(describe(g,pact).prize,undefined);
  const r=ready('councils');
  r.relations.adan.allied=false;
  assert.equal(describe(r,pact).prize,undefined);
  const s=ready('escort');
  active(s).supplies=8;
  assert.equal(describe(s,pact).prize.supplies,0);
  assert.equal(active(play(s,{...pact,variant:'envoy'})).supplies,8);
  active(s).supplies=1;
  assert.throws(()=>play(s,{...pact,variant:'envoy'}),/补给/);
  assert.equal(describe(ready('porcelain'),pact).prize,undefined);
  assert.equal(describe(ready('passage'),pact).prize,undefined);
  const charts=ready('atlas');
  active(charts).discoveries=['melaka','adan'];
  assert.equal(describe(charts,pact).prize,undefined);
});
test('第 1、3、5 轮只公开本期国书，接收提示，电脑不看未发的国书',()=>{
  let g=game();
  for(let round=1;round<=5;round++){
    const i=INVITATION_ROUNDS.findLastIndex(x=>round>=x);
    assert.equal(currentDispatch(g).port,g.invited[i]);
    assert.equal(currentDispatch(g).port,INVITATION_REGIONS[i].find(p=>g.invited.includes(p)));
    const {events,invitationSchedule,dispatchSchedule,pendingLetterPort,nextDemand,...visible}=g;
    assert.deepEqual(computerAction(visible),computerAction(g));
    const before=g;
    for(let seat=0;seat<2;seat++){
      if(active(g).missionChoices)g=play(g,computerAction(g));
      if(active(g).port==='liujiagang')g=play(g,{type:'sail',port:'melaka'});
      g=play(g,end);
    }
    const news=bulletins(before,g).filter(n=>n.title.includes('国书'));
    assert.equal(news.length,Number([3,5].includes(g.round)));
  }
});
test('需要礼品时可向同港船报价，保护双方的最后一件方物',()=>{
  const g=ready('spices');
  assert.ok(!tradeIdeas(g).some(i=>i.reason==='备国书礼品'));
  g.players[1].cargo.spice=2;
  const idea=tradeIdeas(g).find(i=>i.reason==='备国书礼品');
  assert.equal(idea.action.take.good,'spice');
  assert.equal(idea.action.give.gold,4);
});
