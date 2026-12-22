import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, homewardRoute, returnPlan, score, scoreParts } from '../public/game.js';
import { DEMAND_DECKS, MISSIONS, missionDone } from '../public/campaign.js';
import { bulletins } from '../public/bulletins.js';

const fresh = (size=2) => createGame(Array.from({length:size},(_,id)=>({id,name:String(id)})),()=>0,8);
const act = (g,type,params={}) => applyAction(g,active(g).id,{type,...params});
const pick = g => act(g,'choose-mission',{mission:active(g).missionChoices[1]});

test('每船独得两封，私选免费、不可重选，未选前不能出航', () => {
  const g = fresh(5);
  assert.equal(g.version,8);
  assert.equal(Object.keys(MISSIONS).length,12);
  assert.equal(new Set(g.players.flatMap(p=>p.missionChoices)).size,10);
  assert.throws(()=>act(g,'sail',{port:'champa'}),/密函/);
  assert.throws(()=>act(g,'choose-mission',{mission:g.players[1].missionChoices[0]}),/本船/);
  const next = pick(g);
  assert.equal(active(next).mission,active(g).missionChoices[1]);
  assert.equal(next.ap,3);
  assert.deepEqual(next.log,g.log);
  assert.throws(()=>act(next,'choose-mission',{mission:active(g).missionChoices[0]}),/本船/);
  assert.equal(act(next,'sail',{port:'champa'}).ap,2);
});

test('两期求购分区无放回，首单按船计算，叠加角色、事件及本回合压价',()=>{
  let g = fresh();
  for (const [i,deck] of DEMAND_DECKS.entries()) {
    assert.ok(deck.includes(g.demand[i]) && deck.includes(g.nextDemand[i]));
    assert.notEqual(g.demand[i],g.nextDemand[i]);
  }
  g.demand = ['melaka','adan'];
  g.event = 3;
  for(let i=0;i<2;i++) {
    g = act(pick(g),'sail',{port:'melaka'});
    const offer = {type:'sell',good:'silk'};
    assert.equal(describe(g,offer).price,8+i);
    g = act(g,'sell',offer);
    assert.equal(describe(g,offer).price,5+i);
    assert.deepEqual(active(g).demandSales,['melaka']);
    g = act(g,'end');
  }
  assert.equal(describe(g,{type:'sell',good:'silk'}).demand,0);
  while(g.round<4 || g.turn!==1) g=act(g,'end');
  const changed = act(g,'end');
  assert.deepEqual(changed.demand,g.nextDemand);
  assert.ok(!changed.nextDemand);
  assert.ok(bulletins(g,changed).some(n=>n.title.startsWith('商会换市')));
  assert.deepEqual(bulletins(changed,structuredClone(changed)),[]);
});

test('返航段数、剩余点数与风向跨轮正确，不提前读取未来事件',()=>{
  const g = fresh();
  const ports = {champa:1,melaka:1,sumatra:2,ceylon:3,calicut:4,hormuz:5,adan:5,mogadishu:6};
  for(const [port,legs] of Object.entries(ports)) assert.equal(homewardRoute(g,port).length-1,legs);
  const p = active(g);
  p.port = 'calicut';
  g.round = 4;
  g.ap = 1;
  g.event = 2;
  g.sailed = true;
  const plan = returnPlan(g,p);
  assert.deepEqual(plan.route,['calicut','ceylon','sumatra','melaka','liujiagang']);
  assert.equal(plan.supplies,6);
  g.events.fill(2);
  assert.deepEqual(returnPlan(g,p),plan);
  g.round=7;
  g.event=0;
  g.ap=3;
  assert.equal(returnPlan(g,p).spare,1);
  g.turn=1;
  assert.equal(returnPlan(g,p).spare,-2);
  p.reported=true;
  assert.equal(returnPlan(g,p).spare,-1);
});

test('第八版计分阈值各算一次，旧房间保持原有上限和奖励',()=>{
  const p=active(fresh());
  Object.assign(p,{gold:33,fame:3,discoveries:['champa','sumatra','ceylon','calicut','adan'],
    markets:['champa','sumatra','ceylon'],builds:2,relief:true});
  assert.deepEqual(scoreParts(p),{fame:3,gold:8,charts:7,trade:3,builds:2,relief:-2});
  assert.equal(score(p),21);
  p.discoveries.pop();
  assert.equal(score(p),18);
  const old = createGame([{id:0,name:'甲'},{id:1,name:'乙'}],()=>0,7);
  const {demandSales, ...original} = p;
  assert.equal(score({...active(old), ...original}),11);
});

test('六封新增密函按港口、建厂、复命条件判定，跨港不能冒充同港',()=>{
  const p=active(fresh());
  const done = mission=>missionDone({...p,mission});
  Object.assign(p,{builds:1,markets:['champa','calicut','adan'],discoveries:['champa','sumatra','ceylon'],
    diplomacy:['melaka','sumatra','ceylon','hormuz']});
  for (const key of ['emporium','provision','passage','survey','pilots','embassy']) assert.equal(done(key),false,key);
  p.builds++;
  p.reported=true;
  p.discoveries.push('calicut');
  p.diplomacy.push('calicut','adan');
  for (const key of ['emporium','provision','passage','survey','pilots','embassy']) assert.equal(done(key),true,key);
});
