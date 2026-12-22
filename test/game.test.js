import test from 'node:test';
import assert from 'node:assert/strict';
import { sealCount } from '../public/court.js';
import { active, applyAction, cargoCount, createGame, describe, objectives, settlement, travel } from '../public/game.js';

const roster = (size) => Array.from({ length: size }, (_, index) => ({ id: String(index), name: '船队 ' + index }));
// Regression coverage for persisted V2 rooms. V3 has its own complete-voyage scenarios.
const fresh = (size = 2) => createGame(roster(size), () => 0, 2);

function run(game, ...actions) {
  for (const action of actions) game = applyAction(game, active(game).id, action);
  return game;
}

const action = (type, params) => ({ type, ...params });
const end = action('end');
const diplomacy = action('diplomacy');
const build = action('build');
const sail = (port) => action('sail', { port });

test('港口动作可在快照中按序播放，并兼容旧房间存档', () => {
  const old = fresh();
  delete old.motionSequence;
  assert.throws(() => applyAction(old, '1', build), /尚未轮到/);
  const game = run(old, action('buy'), action('sell', { good: 'silk' }), diplomacy, build);
  assert.equal(game.motionSequence, 4);
  assert.deepEqual(game.log.slice(0, 4).map(({ motion }) => [
    motion.sequence, motion.type, motion.playerId, motion.port, motion.level
  ]), [
    [4, 'build', '1', 'melaka', 1],
    [3, 'diplomacy', '0', 'melaka', undefined],
    [2, 'sell', '0', 'melaka', undefined],
    [1, 'buy', '0', 'melaka', undefined]
  ]);
  assert.equal(old.motionSequence, undefined);
});

for (const size of [2, 3, 4, 5]) {
  test(`${size} 人完整航程可以共同成功，且资源在区间内`, () => {
    let game = fresh(size);
    game = run(game, diplomacy, action('buy'), sail('champa'));
    for (let i = 1; i < size; i++) game = run(game, diplomacy, build, end);
    game = run(game, diplomacy, sail('melaka'), sail('sumatra'));
    for (let i = 1; i < size; i++) game = run(game, build, end);
    assert.equal(game.court.current, 'envoy');
    assert.equal(game.players[1].supplies, 7);
    game = run(game, diplomacy, action('buy'), sail('ceylon'));
    for (let i = 1; i < size; i++) game = run(game, end);
    game = run(game, diplomacy, action('buy'), sail('sumatra'));
    for (let i = 1; i < size; i++) game = run(game, end);
    game = run(game, sail('melaka'), end);
    const beforeReward = game.players[0].gold;
    for (let i = 1; i < size; i++) game = run(game, end);
    assert.equal(game.players[0].gold, beforeReward + 2);
    assert.equal(game.court.current, 'tribute');
    assert.throws(() => run(game, action('report', { good: 'silk' })), /缺少/);
    game = run(game, action('report', { good: 'gem' }));
    assert.equal(game.ap, 2);
    assert.equal(game.players[0].cargo.gem, undefined);
    assert.throws(() => run(game, action('report')), /已复命/);
    while (!game.result) {
      game = run(game, end);
      assert.ok(game.round <= 8);
      for (const player of game.players) {
        assert.ok(player.gold >= 0);
        assert.ok(player.supplies >= 0 && player.supplies <= 8);
        assert.ok(cargoCount(player) <= 4);
      }
    }
    assert.equal(game.round, 8);
    assert.equal(game.ap, 0);
    assert.equal(game.result.success, true);
    assert.equal(game.result.winner, '0');
    assert.equal(objectives(game)[1].count, 4);
    assert.equal(sealCount(game.court), 3);
  });
}

test('旧版房间保留四项共同目标分别可以使航程失败，未返航的最高分玩家无法获胜', () => {
  const game = fresh(3);
  delete game.court;
  const [a, b, c] = game.players;
  a.diplomacy = ['melaka', 'champa', 'sumatra'];
  b.diplomacy = ['melaka'];
  a.builds = 3;
  a.fame = 40;
  a.port = 'sumatra';
  c.fame = b.fame;
  assert.equal(settlement(game).winner, b.id);
  for (const fail of [
    (state) => { state.players[1].diplomacy = []; },
    (state) => { state.players[0].diplomacy = ['melaka', 'champa']; state.players[2].diplomacy = ['champa']; },
    (state) => { state.players[0].builds = 2; },
    (state) => { state.players[1].port = 'champa'; }
  ]) {
    const copy = structuredClone(game);
    fail(copy);
    const result = settlement(copy);
    assert.equal(result.success, false);
    assert.equal(result.winner, null);
    assert.equal(result.tasks.filter(({ count, goal }) => count < goal).length, 1);
  }
});

test('六种事件各自修改正确行动，并受补给与市场上下限约束', () => {
  const game = fresh();
  const [captain, merchant] = game.players;
  assert.deepEqual(travel(game, captain, 'sumatra'), { favorable: true, cost: 0 });
  assert.deepEqual(travel(game, captain, 'champa'), { favorable: false, cost: 1 });
  game.event = 1;
  game.sailed = true;
  assert.equal(travel(game, captain, 'sumatra').cost, 0);
  game.event = 2;
  assert.equal(travel(game, captain, 'sumatra').cost, 2);
  game.round = 5;
  assert.equal(travel(game, captain, 'champa').cost, 2);
  game.event = 3;
  game.turn = 1;
  game.market = { melaka: { silk: 20 } };
  assert.equal(describe(game, action('sell', { good: 'silk' })).detail, '+3 金币');
  assert.equal(merchant.role, 1);
  game.event = 4;
  game.players[0].builds = 2;
  merchant.supplies = 6;
  assert.equal(describe(game, action('resupply')).amount, 5);
  assert.equal(run(game, action('resupply')).players[1].supplies, 8);
  game.event = 5;
  assert.equal(describe(game, diplomacy).amount, 3);
});

test('资金、货舱、航线、重复任务和行动顺序由规则校验', () => {
  let game = fresh();
  assert.throws(() => applyAction(game, '1', action('buy')), /尚未轮到/);
  assert.throws(() => run(game, sail('calicut')), /不可直达/);
  game = run(game, action('buy'), action('buy'));
  assert.throws(() => run(game, action('buy')), /已满/);
  assert.throws(() => run(game, action('sell', { good: 'tin' })), /不可出售/);
  game = run(game, diplomacy, end);
  assert.throws(() => run(game, diplomacy), /已在此外交/);
  game = run(game, action('explore'));
  assert.throws(() => run(game, action('explore')), /已在此探索/);
  game.players[0].gold = 0;
  assert.throws(() => run(game, build), /金币不足/);
  game.players[0].supplies = 0;
  game.sailed = true;
  assert.throws(() => run(game, sail('champa')), /补给不足/);
});

test('卖价对同港所有玩家递减，下轮恢复并可完成探索加分', () => {
  let game = fresh();
  game = run(game, action('sell', { good: 'silk' }), end);
  assert.equal(describe(game, action('sell', { good: 'silk' })).detail, '+5 金币');
  game = run(game, action('sell', { good: 'silk' }), end);
  assert.equal(describe(game, action('sell', { good: 'silk' })).detail, '+5 金币');
  const player = game.players[0];
  player.gold = 50;
  player.fame = 5;
  player.discoveries = ['melaka', 'sumatra', 'champa'];
  assert.equal(settlement(game).ranking[0].score, 15);
});

function until(game, round) {
  while (!game.result && game.round < round) game = run(game, end);
  return game;
}

test('首诏未成时改查海图，跨船去重，第二诏成功可改走方物路线', () => {
  const game = fresh();
  game.players[0].discoveries = ['melaka', 'sumatra', 'ceylon'];
  game.players[1].discoveries = ['sumatra', 'melaka'];
  const survey = until(game, 3);
  assert.equal(survey.court.current, 'survey');
  assert.equal(until(survey, 6).court.current, 'amends');
  survey.players[1].discoveries.push('champa');
  const report = until(survey, 6);
  assert.equal(report.court.current, 'tribute');
  assert.equal(sealCount(report.court), 1);
  report.players[0].cargo.spice = 1;
  report.players[0].port = 'sumatra';
  assert.throws(() => run(report, action('report', { good: 'spice' })), /返回/);
  report.players[0].port = 'melaka';
  report.players[0].diplomacy = ['champa','sumatra','ceylon'];
  const ending = until(report, 8);
  ending.turn = 1;
  ending.ap = 1;
  ending.players[1].cargo.spice = 1;
  assert.equal(run(ending, end).result.success, false);
  const last = run(ending, action('report', { good: 'spice' }));
  assert.equal(last.result.success, true);
  assert.equal(sealCount(last.court), 2);
});

test('仅首诏成功，海图需同一船队亲历两处外港且不消耗线索', () => {
  const game = until(run(fresh(), diplomacy, build, build), 6);
  assert.equal(game.court.current, 'atlas');
  game.players[0].discoveries = ['melaka','champa'];
  game.players[1].discoveries = ['sumatra'];
  assert.throws(() => run(game, action('report')), /亲自探索/);
  game.players[0].discoveries.push('sumatra');
  const result = run(game, action('report', { good: 'silk' }));
  assert.deepEqual(result.players[0].cargo, game.players[0].cargo);
  assert.deepEqual(result.players[0].discoveries, game.players[0].discoveries);
  assert.equal(result.players[0].fame, game.players[0].fame + 3);
  assert.equal(until(result, 9).result.success, false); // Missing three diplomatic ports.
});

test('两次失期可图物并呈得两印，仍须过半返航', () => {
  const game = until(fresh(), 6);
  assert.equal(game.court.current, 'amends');
  game.players[0].discoveries = ['sumatra', 'ceylon'];
  game.players[0].diplomacy = ['melaka','sumatra','ceylon'];
  assert.throws(() => run(game, action('report', { good: 'gem' })), /缺少/);
  game.players[0].cargo.gem = 1;
  const report = run(game, action('report', { good: 'gem' }));
  const final = until(report, 9);
  assert.equal(final.result.success, true);
  assert.equal(sealCount(final.court), 2);
  report.players[1].port = 'champa';
  assert.equal(until(report, 9).result.success, false);
});

test('请粮只在缺粮时每船一次，扣分不耗行动点，不能提前复命', () => {
  const game = fresh();
  assert.throws(() => run(game, action('report')), /第六轮/);
  assert.throws(() => run(game, action('relief')), /补给降至/);
  game.players[0].supplies = 1;
  const aided = run(game, action('relief'));
  assert.equal(aided.players[0].supplies, 4);
  assert.equal(aided.ap, 3);
  assert.equal(settlement(aided).ranking.find(p => p.id === '0').score, 0);
  aided.players[0].supplies = 0;
  assert.throws(() => run(aided, action('relief')), /已请过/);
});
