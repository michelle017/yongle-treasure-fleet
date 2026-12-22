import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame } from '../public/game.js';
import { bulletins, edictProgress, edictTask } from '../public/bulletins.js';

const fresh = () => createGame([{id:'a',name:'甲'}, {id:'b',name:'乙'}],()=>0,7);
const act = (g,type) => applyAction(g,active(g).id,{type,port:'melaka'});
const atSea = () => {
  const g=fresh();
  for (const p of g.players) p.port='melaka';
  return g;
};

test('首次颁诏直接给出要求和期限，原样同步、普通航行不重复提醒',()=>{
  const g=fresh();
  const first=bulletins(null,g);
  assert.equal(first[0].target,'court');
  assert.match(first[0].detail,/第 2 轮末批复.*马六甲/);
  const letter=first.find(item=>item.target==='mission');
  assert.ok(letter.priority>0);
  assert.match(letter.detail,/右上角「密函」/);
  assert.doesNotMatch(letter.detail,/海峡互市|经纬海道/);
  assert.match(edictProgress(g),/缔约 0\/1.*官厂 0\/2/);
  assert.deepEqual(bulletins(g,structuredClone(g)),[]);
  assert.deepEqual(bulletins(g,act(g,'sail')),[]);
  assert.deepEqual(bulletins(g,null),[]);
});

test('第二轮只提醒未达成条件，批复、新诏、邀约、事件同批保留',()=>{
  let g=act(atSea(),'diplomacy');
  g=act(g,'end');
  const second=act(g,'end');
  const deadline=bulletins(g,second)[0];
  assert.match(deadline.title,/本轮截止/);
  assert.match(deadline.detail,/官厂建设还差 2 次/);
  assert.doesNotMatch(deadline.detail,/外交/);
  const third=act(act(second,'end'),'end');
  const news=bulletins(second,third);
  assert.match(news[0].title,/前诏未成.*勘察海道/);
  assert.ok(news.some(n=>n.round===2 && n.detail==='未获御印'));
  assert.ok(news.some(n=>n.target==='invitations'));
  assert.ok(news.some(n=>n.title.includes('风平浪静')));
});

test('达标一次，轮末解锁官厂和苏门答腊免礼，随后获得御印',()=>{
  const first=act(act(act(atSea(),'build'),'pact'),'end');
  const met=act(first,'build');
  assert.match(bulletins(first,met)[0].title,/已达标/);
  const second=act(met,'end');
  const news=bulletins(met,second);
  assert.ok(news.some(n=>n.detail.includes('苏门答腊')));
  assert.ok(news.some(n=>n.detail.includes('马六甲官厂启用')));
  assert.ok(!news.some(n=>n.target==='court'));
  const third=act(act(second,'end'),'end');
  assert.ok(bulletins(second,third).some(n=>n.detail.includes('御印 ×1')));
});

test('邀约仅在首次响应和轮末关闭各发一次提醒',()=>{
  const g=atSea();
  for(const p of g.players) {
    p.port=g.invited[0];
    p.discoveries.push(p.port);
  }
  const a=act(g,'pact');
  const b=act(act(a,'end'),'pact');
  const invites=(before,after)=>bulletins(before,after).filter(n=>n.target==='invitations');
  assert.match(invites(g,a)[0].title,/本轮末截止/);
  assert.equal(invites(a,b).length,0);
  assert.match(invites(b,act(b,'end'))[0].title,/已截止/);
});

test('密封使命只向本人提示进展，同屏、其他席位及公开快报不泄露使命',()=>{
  const g=atSea();
  Object.assign(g.players[0],{mission:'gulf',port:'hormuz',diplomacy:['hormuz']});
  const next=act(g,'explore');
  const messages=id=>bulletins(g,next,id).filter(n=>n.target==='mission');
  assert.deepEqual(messages(null),[]);
  assert.deepEqual(messages('b'),[]);
  assert.equal(messages('a').length,1);
  assert.doesNotMatch(JSON.stringify(messages('a')),/波斯湾|忽鲁谟斯|gulf/);
});

test('临时来信会单独提醒，只在首次开放时推送',()=>{
  const g = atSea();
  g.events[0] = 5;
  g.pendingLetterPort = 'sumatra';
  const second = act(act(g,'end'),'end');
  const item = bulletins(g,second).find(n=>n.target==='invitations');
  assert.match(item.title,/苏门答腊.*临时邀约/);
  assert.match(item.detail,/仅本轮.* 2 声望/);
  assert.deepEqual(bulletins(second,structuredClone(second)),[]);
});

test('交易提议通知接收方，答复后通知结果，外交承诺履约时提醒',()=>{
  const g=atSea();
  const offer=applyAction(g,'a',{type:'offer',to:'b',give:{promise:'melaka'},take:{gold:1}});
  assert.deepEqual(bulletins(g,offer,'a'),[]);
  assert.match(bulletins(g,offer,'b')[0].title,/等待答复/);
  const done=applyAction(offer,'b',{type:'accept-offer'});
  assert.match(bulletins(offer,done,'a')[0].detail,/达成交易/);
  assert.ok(bulletins(done,act(done,'diplomacy')).some(n=>n.title.includes('承诺已履行')));
});

test('低补给、季风转向、末轮返航和到港可复命分别提醒',()=>{
  const g=atSea();
  g.round=4;
  g.turn=1;
  active(g).supplies=2;
  const low=applyAction(g,'b',{type:'sail',port:'sumatra'});
  assert.match(bulletins(g,low,'b')[0].title,/补给偏低/);
  assert.deepEqual(bulletins(g,low,'a'),[]);
  const fifth=act(low,'end');
  assert.ok(bulletins(low,fifth).some(n=>n.detail.includes('季风转向，向东')));
  const late=atSea();
  late.round=7;
  late.turn=1;
  late.court.current='tribute';
  const last=act(late,'end');
  assert.ok(bulletins(late,last).some(n=>n.title.includes('最后一轮')));
  active(last).cargo.spice=1;
  assert.match(edictTask(last),/1 支船队在刘家港复命/);
  const home=applyAction(last,'a',{type:'sail',port:'liujiagang'});
  assert.ok(bulletins(last,home,'a').some(n=>n.title==='现在可以复命'));
  assert.ok(!bulletins(last,home,'b').some(n=>n.title==='现在可以复命'));
});
