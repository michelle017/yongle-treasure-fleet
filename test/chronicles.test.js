import test from 'node:test';
import assert from 'node:assert/strict';
import {active,applyAction,createGame,describe,chapter,returnPlan,travel} from '../public/game.js';
import {choices,computerAction,decisionSeat} from '../public/opponent.js';
import {bulletins} from '../public/bulletins.js';

function at(port,round,version=11,mode='standard'){
  const g=createGame([{id:'a',name:'甲'},{id:'b',name:'乙'}],()=>0,version,mode);
  g.round=round;
  for(const p of g.players) {
    delete p.missionChoices;
    Object.assign(p,{port,mission:'market',role:4,supplies:4});
  }
  return g;
}
const play=(g,a)=>applyAction(g,active(g).id,a);
const end={type:'end'};
const store={type:'build',variant:'granary'};
const host={type:'pact',variant:'envoy'};
const sail={type:'sail',port:'melaka'};
const light={...sail,variant:'lighten',good:'silk'};

test('粮仓同价同点，计入建厂，补给封顶且错过首诏不可再选',()=>{
  const g=at('melaka',2);
  active(g).supplies=7;
  const r=play(g,store);
  assert.deepEqual([r.ap,active(r).gold,active(r).builds,active(r).fame,active(r).supplies],[2,7,1,1,8]);
  assert.equal(r.log[0].motion.type,'build');
  assert.ok(describe(r,{type:'pact'}).enabled);
  assert.equal(active(play(g,{type:'build'})).fame,2);
  assert.throws(()=>play(at('melaka',3),store),/前两轮/);
  assert.throws(()=>play(g,{type:'buy',variant:'granary'}),/选项/);
});
test('西部常规邀约可同时迎使，免礼与献礼同赏，同轮开放，截止后和临时邀约禁用',()=>{
  const g=at('adan',5);
  g.invited=['champa','ceylon','adan'];
  for(const p of g.players){p.discoveries=['adan'];p.cargo.gem=1;}
  const base=describe(g,{type:'pact'}).amount;
  const r=play(g,host);
  assert.deepEqual([r.ap,active(r).supplies,active(r).fame],[2,2,base+2]);
  assert.throws(()=>play(r,host),/已在此/);
  const next=play(r,end);
  const gift=play(next,{...host,type:'diplomacy'});
  assert.equal(active(gift).cargo.gem,undefined);
  assert.equal(active(gift).fame,base+3);
  assert.throws(()=>play(play(next,end),host),/常规邀约/);
  g.invited[2]='hormuz';g.letterInvitation='adan';
  assert.throws(()=>play(g,host),/常规邀约/);
  g.invited[2]='adan';g.letterInvitation=null;active(g).supplies=1;
  assert.throws(()=>play(g,host),/补给/);
});
test('换市后远洋首单同船仅一次，近海、换市前不触发',()=>{
  const g=at('calicut',5);
  g.demand=['sumatra','calicut'];active(g).cargo.tin=2;
  const sale={type:'sell',good:'tin'};
  const r=play(g,sale);
  assert.deepEqual([r.ap,active(r).fame,active(r).gold],[2,2,14]);
  assert.equal(active(play(r,sale)).fame,2);
  active(g).port='sumatra';
  assert.equal(describe(g,{...sale,good:'silk'}).fame,0);
  active(g).port='calicut';g.round=4;
  assert.equal(describe(g,sale).fame,0);
});
test('季风按船每轮首航一次，卸货无收入，额外航费与天气和刘家港保底分开算',()=>{
  const g=at('sumatra',7);g.event=2;
  assert.equal(describe(g,sail).route.cost,3);
  assert.equal(describe(g,light).route.cost,2);
  const r=play(g,light);
  assert.deepEqual([r.ap,active(r).supplies,active(r).cargo.silk,active(r).gold,active(r).markets.length],[2,2,1,8,0]);
  assert.equal(describe(r,{type:'sail',port:'liujiagang'}).route.cost,2);
  assert.throws(()=>play(r,{...light,port:'liujiagang'}),/首航/);
  assert.equal(describe(play(r,end),sail).route.cost,3);
  assert.throws(()=>play(g,{...light,good:'tin'}),/持/);
  active(g).supplies=1;
  assert.throws(()=>play(g,light),/不足/);
  g.event=1;active(g).port='melaka';
  assert.equal(describe(g,{...light,port:'liujiagang'}).route.cost,1);
  assert.equal(describe(g,{...sail,port:'liujiagang'}).route.cost,2);
});
test('估算跨轮季风加耗，标出最后一件方物，预告和电脑决策不偷看未来',()=>{
  const g=at('calicut',7);g.court.current='tribute';active(g).cargo={gem:1};
  const p=returnPlan(g,active(g));
  assert.equal(p.supplies,6);
  assert.ok(describe(g,{...light,good:'gem',port:'ceylon'}).lastTribute);
  assert.ok(bulletins({...g,round:6},g).some(n=>n.title.includes('季风突变')));
  assert.ok(choices(g,'a').some(m=>m.action.variant==='lighten'));
  const {events,invitationSchedule,nextDemand,pendingLetterPort,...visible}=g;
  assert.deepEqual(returnPlan(visible,active(g)),p);
  assert.deepEqual(computerAction(visible),computerAction(g));
});
test('旧版和新手局保留原规则',()=>{
  for(const [version,mode] of [[10,'standard'],[11,'beginner']]){
    const g=at('melaka',1,version,mode);
    assert.equal(chapter(g),null);
    assert.throws(()=>play(g,store));
    active(g).port='sumatra';g.round=7;
    assert.equal(travel(g,active(g),'melaka').cost,1);
    assert.throws(()=>play(g,light));
    assert.ok(choices(g,'a').every(m=>!m.action.variant));
  }
});
test('标准电脑从公开局面独立完成八轮，所有决策均合法',()=>{
  let seed=48;
  for(const n of [2,3,4,5]){
    let g=createGame(Array.from({length:n},(_,i)=>({id:String(i),name:'船'+i})),()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));
    let steps=0;
    while(!g.result){
      assert.ok(++steps<8*8*n);
      const id=decisionSeat(g);
      const {events,invitationSchedule,nextDemand,pendingLetterPort,...visible}=g;
      visible.players=g.players.map(({mission,missionChoices,...p})=>p.id===id?g.players.find(s=>s.id===id):p);
      const a=computerAction(visible);
      assert.deepEqual(a,computerAction(g));
      g=applyAction(g,id,a);
    }
    assert.equal(g.round,8);
  }
});
