import test from 'node:test';
import assert from 'node:assert/strict';
import { active, applyAction, createGame, describe, returnPlan, ROLES, scoreParts } from '../public/game.js';
import { BASIC_MISSIONS, MISSIONS } from '../public/campaign.js';
import { ROLE_TIPS } from '../public/leaders.js';
import { computerAction } from '../public/opponent.js';

function setup(role, mission, size = 4) {
  const game = createGame(Array.from({length:size}, (_,id) => ({id,name:String(id)})), () => 0, 8, 'beginner');
  Object.assign(active(game), {role,mission});
  return game;
}

function play(game, ...actions) {
  return actions.reduce((state, move) => applyAction(state, active(state).id,
    typeof move === 'string' ? {type:move} : move), game);
}

const sail = port => ({type:'sail',port});
const sell = good => ({type:'sell',good});

test('首航按密函和公开邀约选择，换座或同轮别人已应邀不影响决定', () => {
  for (const n of [2,3,4,5]) {
    for (let seat = 0; seat < n; seat++) {
      const game = setup(3,'atlas',n);
      game.turn = seat;
      Object.assign(active(game),{role:3,mission:'atlas'});
      game.invited = ['sumatra'];
      assert.deepEqual(computerAction(game), sail(n === 5 ? 'champa' : 'melaka'));
      game.invited = ['champa'];
      if (seat) game.relations.champa = {allied:false,lastRound:1};
      assert.deepEqual(computerAction(game), sail('champa'));
      game.invited = [];
      active(game).mission = 'pilots';
      assert.deepEqual(computerAction(game), sail('champa'));
      active(game).mission = 'provision';
      assert.deepEqual(computerAction(game), sail('melaka'));
    }
  }
});

test('末轮仅剩返航和复命行动点时，电脑请粮后仍能复命', () => {
  let game = setup(1,'market');
  Object.assign(game, {round:8,ap:2});
  game.court.current = 'tribute';
  Object.assign(active(game), {port:'melaka',supplies:0,cargo:{spice:1}});
  for (const type of ['relief','sail','report']) {
    const action = computerAction(game);
    assert.equal(action.type,type);
    game = play(game, action);
  }
  assert.equal(game.players[0].reported,true);
  assert.equal(scoreParts(game.players[0]).relief,-2);
});

test('手册各角色至少有一封新手密函，都指挥使的减耗和返航例子符合规则', () => {
  assert.equal(ROLE_TIPS.length, ROLES.length);
  for (const {missions} of ROLE_TIPS) {
    assert.ok(missions.every(id => MISSIONS[id]));
    assert.ok(missions.some(id => BASIC_MISSIONS.includes(id)));
  }
  const game = setup(0,'atlas');
  game.round = 3;
  active(game).port = 'melaka';
  assert.equal(describe(game,sail('sumatra')).route.cost,0);
  active(game).port = 'calicut';
  const plan = returnPlan(game,active(game));
  assert.equal(plan.legs + plan.report,5);
});

test('通事在占城首约得 7 声望，船匠直航连建两次共得 6 分', () => {
  let game = setup(2,'straits');
  game.invited = ['champa'];
  game = play(game, sail('champa'),'explore','pact');
  assert.equal(game.players[0].fame,8); // 1 exploration + 7 diplomacy
  game = setup(4,'provision');
  for (const type of ['sail','build','build']) {
    const action = computerAction(game);
    assert.equal(action.type,type);
    game = play(game,action);
  }
  const p = game.players[0];
  assert.equal(p.gold,6);
  assert.equal(p.fame + scoreParts(p).builds,6);
});

test('贸易官能沿途取得三张商票，记事官三港探索给 4 声望和 4 线索分', () => {
  function voyage(game, ...actions) {
    for (const action of actions) {
      while (game.turn !== 0) game = play(game, computerAction(game));
      game = play(game,action);
    }
    return game.players[0];
  }
  const trader = voyage(setup(1,'market'), sail('melaka'),'buy',sail('sumatra'),sell('silk'),'buy',
    sail('ceylon'),sell('spice'),sail('calicut'),sell('tin'));
  assert.equal(scoreParts(trader).trade,3);
  const scribe = voyage(setup(3,'atlas'), sail('melaka'),sail('sumatra'),'explore',sail('ceylon'),
    'explore',sail('calicut'),'explore');
  assert.ok(MISSIONS.atlas.done(scribe));
  assert.equal(scribe.fame,4);
  assert.equal(scoreParts(scribe).charts,4);
});
