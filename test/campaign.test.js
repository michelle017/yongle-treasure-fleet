import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, currentEvent, describe, neighbors, objectives, settlement } from '../public/game.js';
import { drawLetterPort, invitationPorts } from '../public/campaign.js';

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
  assert.deepEqual(after.log[0].actionCost,{playerId:'a',pointsBefore:3,supplies:0});
  assert.equal(after.players[0].cargo.silk,1);
  assert.equal(after.players[1].cargo.silk,3);
  assert.equal(after.players[0].gold,game.players[0].gold+2);
  assert.equal(after.players[0].supplies,game.players[0].supplies+1);
  assert.deepEqual(after.promises,[{from:'a',to:'b',port:'champa'}]);
  assert.throws(()=>applyAction(after,'b',{type:'accept-offer'}),/结束/);
  assert.throws(()=>act(after,'offer',{to:'b',give:{gold:1},take:{}}),/一次/);
  assert.equal(act(pending,'cancel-offer').ap,3);
  assert.equal(applyAction(pending,'b',{type:'decline-offer'}).ap,3);
  assert.equal(applyAction(pending,'b',{type:'decline-offer'}).log[0].actionCost,undefined);
  game.players[1].cargo.gem=2;
  assert.throws(()=>act(game,'offer',{to:'b',give:{good:'silk',amount:1},take:{}}),/货舱/);
  game.players[1].port='champa';
  assert.throws(()=>act(game,'offer',{to:'b',give:{gold:1},take:{}}),/同一港口/);
});

test('二号船队用完末点后交回一号，新回合的三点与上一轮扣点分别记录', () => {
  let game = sail(voyage(), 'melaka');
  game = act(game, 'end');
  game = sail(game, 'melaka');
  assert.equal(game.ap, 2);
  assert.deepEqual(game.log[0].actionCost, { playerId: 'b', pointsBefore: 3, supplies: 1 });
  game = act(game, 'build');
  assert.equal(game.ap, 1);
  game = act(game, 'pact');
  assert.equal(active(game).id, 'a');
  assert.equal(game.round, 2);
  assert.equal(game.ap, 3);
  assert.equal(game.log[1].round, 1);
  assert.deepEqual(game.log[1].actionCost, { playerId: 'b', pointsBefore: 1, supplies: 0 });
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


const voyage = () => createGame([{id:'a',name:'甲'},{id:'b',name:'乙'}], () => 0, 7);
const sail = (g, port) => act(g, 'sail', { port });

test('首航和返航均扣行动点和补给，只有出过海的船算返航', () => {
  const game = voyage();
  assert.deepEqual(game.players.map(p=>p.port), ['liujiagang','liujiagang']);
  assert.equal(objectives(game).find(t=>t.key==='returned').count,0);
  assert.throws(()=>act(game,'build'),/先从刘家港启航/);
  assert.throws(()=>sail(game,'sumatra'),/不可直达/);
  const arrived = sail(game,'melaka');
  assert.equal(arrived.ap,2);
  assert.equal(active(arrived).supplies,active(game).supplies-1);
  assert.equal(arrived.sailed,true);
  assert.ok(neighbors('melaka',arrived).includes('liujiagang'));
  assert.equal(objectives(arrived).find(t=>t.key==='returned').count,0);
  const home = sail(arrived,'liujiagang');
  assert.equal(home.ap,1);
  assert.equal(active(home).supplies,active(arrived).supplies-2);
  assert.equal(objectives(home).find(t=>t.key==='returned').count,1);
  assert.throws(()=>act(home,'buy'),/不办理/);
  assert.equal(act(home,'end').turn,1);
  const away = sail(home,'melaka');
  assert.equal(away.turn,1);
  assert.equal(away.ap,3);
  assert.equal(objectives(away).find(t=>t.key==='returned').count,0);
});

test('新局可先去占城并由原路返刘家港，旧局仍仅直达马六甲', () => {
  const game = voyage();
  game.event = 1;
  assert.deepEqual(neighbors('liujiagang',game), ['melaka','champa']);
  const arrived = sail(game,'champa');
  assert.equal(arrived.ap,2);
  assert.equal(active(arrived).supplies,active(game).supplies-1);
  arrived.round = 6;
  const home = sail(arrived,'liujiagang');
  assert.equal(home.ap,1);
  assert.equal(active(home).supplies,active(arrived).supplies-1);
  assert.equal(active(home).returned,true);
  const old = createGame([{id:'a',name:'甲'},{id:'b',name:'乙'}], () => 0,6);
  assert.throws(()=>sail(old,'champa'),/不可直达/);
});

test('远方来信按轮次抽未展示的港口，第七轮才翻到不触发', () => {
  const {invitationSchedule: schedule} = voyage();
  for (const [round,port] of [[2,'sumatra'],[3,'ceylon'],[4,'ceylon'],[5,'adan'],[6,'adan'],[7,null],[8,null]]) {
    const events = new Array(7).fill(0);
    events[round-2] = 5;
    assert.equal(drawLetterPort(events,schedule,()=>0),port);
  }
});

test('来信只触发一次，临时和常规邀约可同时开放，两席同港同赏', () => {
  let game = voyage();
  game.events = [5,5,0,0,0,0,0];
  game.pendingLetterPort = 'sumatra';
  game.players.forEach(p=>Object.assign(p,{port:'sumatra',discoveries:['sumatra']}));
  game = act(act(game,'end'),'end');
  assert.equal(game.letterInvitation,'sumatra');
  assert.equal(game.pendingLetterPort,null);
  assert.match(currentEvent(game).text,/苏门答腊.*\+2/);
  assert.deepEqual(invitationPorts(game), [...game.invitationSchedule[0],'sumatra']);
  assert.equal(describe(game,{type:'pact'}).invitation,2);
  const regular = structuredClone(game);
  active(regular).port = 'champa';
  active(regular).discoveries.push('champa');
  const normalAward = describe({...regular,event:0,letterInvitation:null},{type:'pact'}).amount;
  assert.equal(describe(regular,{type:'pact'}).amount,normalAward);
  assert.equal(describe(regular,{type:'pact'}).invitation,3);
  game = act(game,'pact');
  game = act(game,'end');
  assert.equal(describe(game,{type:'pact'}).invitation,2);
  game = act(game,'pact');
  game = act(game,'end');
  assert.equal(game.round,3);
  assert.equal(game.letterInvitation,null);
  assert.deepEqual(game.invited,game.invitationSchedule[1]);
  assert.deepEqual(game.claimedInvitations,[]);
  assert.equal(currentEvent(game).text,'每次外交多获得 1 声望。');
});

test('售货与献礼提示最后一件复命方物，免礼和海图复命无需提示', () => {
  const game = voyage();
  Object.assign(active(game),{port:'ceylon',cargo:{spice:1,silk:2}});
  assert.equal(describe(game,{type:'diplomacy'}).lastTribute,true);
  assert.equal(describe(game,{type:'sell',good:'spice'}).lastTribute,true);
  assert.equal(describe(game,{type:'pact'}).lastTribute,false);
  assert.equal(describe(game,{type:'sell',good:'silk'}).lastTribute,false);
  active(game).cargo.pearl = 1;
  assert.equal(describe(game,{type:'diplomacy'}).lastTribute,false);
  delete active(game).cargo.pearl;
  game.round = 6;
  game.court.current = 'atlas';
  assert.equal(describe(game,{type:'diplomacy'}).lastTribute,false);
  game.court.current = 'tribute';
  assert.equal(describe(game,{type:'diplomacy'}).lastTribute,true);
  active(game).reported = true;
  assert.equal(describe(game,{type:'diplomacy'}).lastTribute,false);
});

test('母港航线减免有下限，补给不足不得返航，马六甲不能复命或获得返航奖励', () => {
  const game = voyage();
  game.event = 1;
  const arrived = sail(game,'melaka');
  const player = active(arrived);
  assert.equal(player.supplies,active(game).supplies-1);
  arrived.round = 7;
  arrived.court.current = 'tribute';
  player.cargo.spice = 1;
  player.mission = 'gulf';
  player.diplomacy = ['hormuz'];
  player.discoveries = ['hormuz'];
  assert.throws(()=>act(arrived,'report',{good:'spice'}),/返回刘家港/);
  assert.equal(settlement(arrived).ranking.find(p=>p.id==='a').missionBonus,0);
  player.supplies = 0;
  assert.throws(()=>sail(arrived,'liujiagang'),/补给不足/);
  player.supplies = 1;
  const home = sail(arrived,'liujiagang');
  assert.equal(active(home).supplies,0);
  assert.equal(settlement(home).ranking.find(p=>p.id==='a').missionBonus,6);
  const reported = act(home,'report',{good:'spice'});
  assert.equal(reported.players[0].reported,true);
  assert.equal(reported.turn,1);
  assert.match(reported.log[0].detail,/刘家港/);
});

test('双船从刘家港开航，建设通使后携方物回刘家港，八轮可正常获胜', () => {
  let game = voyage();
  const play = (...steps) => {
    for (const step of steps) {
      const [type,value] = step.split(' ');
      game = act(game, type, type === 'sail' ? {port:value} : {good:value});
    }
  };
  for (let i=0;i<2;i++) play('sail melaka','build','pact');
  play('buy','sail champa','diplomacy', 'sell silk','sail sumatra','diplomacy');
  play('sail melaka','sail sumatra','buy', 'buy','sail ceylon','diplomacy');
  play('sail ceylon','sail calicut','pact', 'buy','sail calicut','explore');
  for (let i=0;i<2;i++) play('resupply','sail ceylon','sail sumatra');
  assert.equal(game.court.current,'tribute');
  for (const item of ['spice','gem']) play('sail melaka','sail liujiagang','report '+item);
  play('end','end','end','end');
  assert.equal(game.ap,0);
  assert.equal(game.result.success,true);
  assert.ok(game.result.ranking.every(p => p.returned));
  assert.ok(game.players.every(p => p.reported && p.port==='liujiagang'));
});

test('四人八轮征途可在末轮返航复命，完整保留超过 96 条的日志', () => {
  let seed = 42;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const members = ['甲', '乙', '丙', '丁'].map(name => ({ id: name, name }));
  let game = createGame(members, random, 7);
  const rounds = [
    ['sail:melaka build pact', 'sail:melaka build pact', 'sail:melaka build pact', 'sail:melaka build pact'],
    ['sail:sumatra pact buy', 'buy sail:champa sell:tin', 'sail:sumatra pact explore', 'sail:sumatra pact buy'],
    ['sail:ceylon explore pact', 'pact explore buy', 'buy sail:ceylon explore', 'sail:ceylon diplomacy explore'],
    ['sail:calicut explore pact', 'sail:melaka sail:sumatra pact', 'pact sail:calicut explore', 'sail:calicut pact buy'],
    ['resupply sail:adan pact', 'explore buy sail:ceylon', 'pact sail:ceylon resupply', 'resupply sail:hormuz diplomacy'],
    ['explore buy sail:calicut', 'explore pact resupply', 'sail:sumatra sail:melaka sail:liujiagang', 'explore sail:calicut sail:ceylon'],
    ['sail:ceylon sail:sumatra resupply', 'sail:sumatra sail:melaka sail:liujiagang', 'report:spice end', 'sail:sumatra resupply sail:melaka'],
    ['sail:melaka sail:liujiagang report:spice', 'report:spice end', 'end', 'sail:liujiagang end']
  ];
  const steps = rounds.map(round => round.map(turn => turn.split(' ')));
  while (!game.result) {
    const [step, ...remaining] = steps[game.round - 1][game.turn];
    steps[game.round - 1][game.turn] = remaining;
    assert.ok(step, '每次换人都应与回合记录相符');
    const [type, target] = step.split(':');
    game = act(game, type, type === 'sail' ? { port: target } : { good: target });
  }
  assert.equal(game.round, 8);
  assert.equal(game.ap, 0);
  assert.equal(game.result.success, true);
  assert.deepEqual(game.result.tasks.map(task => task.count), [3, 7, 3, 3, 4]);
  assert.deepEqual(game.result.ranking.map(player => player.missionBonus), [6, 6, 6, 6]);
  assert.deepEqual(game.players.map(player => player.supplies), [2, 1, 1, 2]);
  assert.ok(game.log.length > 96);
  assert.equal(game.log.at(-1).title, '大明永乐 · 郑和使团集结');
  assert.match(game.log.at(-2).detail, /由刘家港驶抵马六甲，耗费 1 行动点、1 补给/);
});
