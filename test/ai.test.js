import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server.js';
import { active, applyAction, createGame } from '../public/game.js';
import { computerAction, decisionSeat } from '../public/opponent.js';

test('两种模式，2–5 艘电脑船均能独立完成八轮，不依赖未来牌序与其他密函', () => {
  let seed = 37;
  const random = () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 2**32);
  for (const mode of ['beginner','standard']) {
    for (const n of [2,3,4,5]) {
      let wins = 0;
      for (let i=0;i<10;i++) {
        let game = createGame(Array.from({length:n},(_,id)=>({id:String(id),name:'船'+id})),random,8,mode);
        let steps = 0;
        while (!game.result) {
          assert.ok(++steps <= 8*5*n);
          const current = active(game);
          const {events,invitationSchedule,nextDemand,pendingLetterPort,...visible} = game;
          visible.players = game.players.map(({mission,missionChoices,...p}) => p.id === current.id ? current : p);
          const action = computerAction(visible);
          assert.deepEqual(action,computerAction(game));
          game = applyAction(game,current.id,action);
          game.log = [];
        }
        wins += Number(game.result.success);
        assert.equal(game.round,8);
        assert.equal(decisionSeat(game),null);
        assert.ok(game.players.every(p=>p.mission && p.returned));
      }
      assert.ok(wins >= 7,mode+' '+n+' 人未能稳定完成共同目标');
    }
  }
});

test('电脑处理同港交易时不拿最后一件方物交换', () => {
  const game = createGame([{id:'0'},{id:'1'}],Math.random,8,'beginner');
  for (const p of game.players) p.port='melaka';
  game.players[1].cargo.spice=1;
  for (const good of ['spice','silk']) {
    const offer = applyAction(game,'0',{type:'offer',to:'1',give:{gold:5},take:{amount:1,good}});
    const answer = computerAction(offer);
    assert.equal(answer.type,good === 'spice' ? 'decline-offer':'accept-offer');
    assert.equal(applyAction(offer,decisionSeat(offer),answer).ap,good === 'spice' ? 3:2);
  }
});

test('Streamable HTTP 客户端与真人同局，隔离密函、座次、版本与交易回复',async t => {
  const dataDir = await mkdtemp(join(tmpdir(),'yongle-mcp-'));
  const server = createApp({dataDir});
  await once(server.listen(0,'127.0.0.1'),'listening');
  const origin = 'http://127.0.0.1:'+server.address().port;
  const client = new Client({name:'guest-fleet',version:'1'});
  t.after(async()=>{
    await client.close();
    server.closeAllConnections();
    await new Promise(done => server.close(done));
    await rm(dataDir,{force:true,recursive:true});
  });
  let code='',token='';
  async function post(endpoint,body,status=200,credential=token) {
    const result = await fetch(origin+'/api/'+endpoint+'?code='+code,{
      method:'POST',headers:{'content-type':'application/json','x-player-token':credential},body:JSON.stringify(body)
    });
    const data = await result.json();
    assert.equal(result.status,status,JSON.stringify(data));
    return data;
  }
  const host = await post('create',{name:'提督'},201);
  ({code,token}=host);
  const ai = await post('add-ai',{revision:host.revision});
  const url = new URL('/mcp',origin);
  const auth = {Authorization:'Bearer '+ai.bearer};
  assert.equal((await fetch(url,{method:'POST',body:'{}'})).status,401);
  assert.equal((await fetch(url,{method:'POST',body:'{}',headers:{...auth,origin:'https://untrusted.example'}})).status,403);
  await post('action',{},401,ai.bearer.split('.')[1]);
  await post('start',{},409);
  await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:auth}}));
  const tools = await client.listTools();
  assert.equal(tools.tools.length,4);
  const call = async (name,args={},bad=false) => {
    const result = await client.callTool({name,arguments:args});
    assert.equal(!!result.isError,bad,result.content[0].text.slice(0,150));
    return bad ? null : JSON.parse(result.content[0].text);
  };
  const play = (revision,action,bad) => call('play_action',{revision,action},bad);
  const human = (revision,action) => post('action',{revision,action});
  const waiting = await call('fleet_state');
  assert.equal(waiting.status,'waiting_for_host');
  assert.deepEqual(waiting.recommendations,[]);
  assert.ok((await call('fleet_rules')).ports.liujiagang);
  const start = await post('start',{mode:'standard'});
  assert.ok(!JSON.stringify(start).includes(ai.bearer.split('.')[1]));
  assert.ok(!start.game.players[1].missionChoices);
  const state = await call('fleet_state');
  assert.equal(state.version,13);
  assert.ok(state.dispatch.text);
  assert.equal(state.dispatch.port,start.game.invited[0]);
  assert.ok(!Object.hasOwn(start.game,'dispatchSchedule'));
  assert.equal(state.goals.find(g=>g.key==='receipts').goal,2);
  const rules = await call('fleet_rules');
  assert.match(rules.diplomacy,/献礼比免礼多 2/);
  assert.match(rules.dispatch,/国书/);
  assert.match(rules.chapters,/granary/);
  assert.equal(state.chapter.name,'满剌加建厂');
  assert.match(rules.receipts,/至少 2 张/);
  assert.match(rules.roles[2],/2 金币/);
  assert.match(rules.repair,/船匠/);
  assert.match(rules.trade,/互|双方/);
  assert.ok(!state.players[0].missionChoices);
  assert.equal(state.letters.length,2);
  assert.equal(state.legal.length,0);
  assert.deepEqual(state.recommendations,[]);
  await play(start.revision,{type:'sail',port:'melaka'},true);
  await post('assist-ai',{revision:start.revision},409);
  const wait = call('wait_turn',{seconds:5});
  const picked = await human(start.revision,{type:'choose-mission',mission:start.game.players[0].missionChoices[0]});
  const sailed = await human(picked.revision,{type:'sail',port:'melaka'});
  await human(sailed.revision,{type:'end'});
  let turn = await wait;
  assert.equal(turn.status,'your_turn');
  assert.equal(turn.legal.length,2);
  assert.ok(!turn.players[0].mission);
  await play(turn.revision-1,turn.legal[0].action,true);
  turn = await play(turn.revision,turn.legal[0].action);
  const {recommendations,legal} = await call('fleet_state');
  assert.deepEqual(recommendations[0].action,{type:'sail',port:'melaka'});
  assert.match(recommendations[0].reason,/马六甲/);
  assert.ok(legal.some(m => m.action.port === recommendations[0].action.port));
  turn = await play(turn.revision,{type:'sail',port:'melaka'});
  assert.equal(turn.ap,2);
  turn = await play(turn.revision,{type:'offer',to:host.viewerId,give:{gold:1},take:{}});
  assert.equal(turn.status,'waiting');
  await play(turn.revision,{type:'accept-offer'},true);
  const traded = await human(turn.revision,{type:'accept-offer'});
  assert.equal(traded.game.ap,1);
  const next = await post('assist-ai',{revision:traded.revision});
  assert.equal(next.game.round,2);
  assert.ok(!next.game.players[1].mission);
  // Use only legal actions returned by MCP and alternate with the HTTP player.
  let revision = next.revision;
  for (let round=2;round<=8;round++) {
    const humanEnd = await human(revision,{type:'end'});
    assert.equal(humanEnd.game.turn,1);
    turn = await call('fleet_state');
    assert.equal(turn.round,round);
    assert.equal(turn.status,'your_turn');
    if(round===2) {
      const granary=turn.legal.find(m=>m.action.variant==='granary');
      const ship=turn.players[1];
      turn=await play(turn.revision,granary.action);
      assert.equal(turn.ap,2);
      assert.equal(turn.players[1].builds,ship.builds+1);
      assert.equal(turn.players[1].fame,ship.fame+1);
    }
    const end = turn.legal.find(m => m.action.type === 'end');
    turn = await play(turn.revision,end.action);
    revision = turn.revision;
  }
  assert.equal(turn.status,'finished');
  assert.equal(turn.legal.length,0);
  assert.deepEqual(turn.recommendations,[]);
  assert.equal(turn.result.ranking.length,2);
  assert.ok(turn.players.every(p => p.mission));
  const lobby = await post('rematch',{});
  await post('remove-ai',{id:state.viewerId,revision:lobby.revision});
  const revoked = await fetch(url,{method:'POST',headers:auth,body:'{}'});
  assert.equal(revoked.status,401);
});
