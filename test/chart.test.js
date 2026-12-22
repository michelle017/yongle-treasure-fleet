import test from 'node:test';
import assert from 'node:assert/strict';
import { mooring, routeState, sites, tracks } from '../public/sea-chart.js';

test('占城停泊区容纳一至五艘船，船心避开航线和其他船位', () => {
  const lanes = tracks.flatMap(({curve}) => curve.getPoints(240));
  for (let count = 1; count <= 5; count++) {
    const boats = Array.from({length: count}, (_, seat) => mooring('champa', seat, count));
    for (const [i, boat] of boats.entries()) {
      const clearance = count === 1 ? 0.86 : 0.65;
      assert.ok(lanes.every(p => boat.distanceTo(p) > clearance), count+' 艘同港时第 '+(i+1)+' 艘靠航线太近');
      assert.ok(boats.slice(0,i).every(p => p.distanceTo(boat) > 0.99));
      assert.ok(boat.distanceTo(sites.champa.socket) < boat.distanceTo(sites.melaka.socket));
    }
  }
});

test('相邻航线默认更亮，点选后着重标出该航段，旧存档沿用原航线', () => {
  const game = {version:8, players:[{port:'liujiagang'}], turn:0};
  const states = selected => tracks.map(route => routeState(game, selected, route));
  assert.deepEqual(tracks.filter((_,i) => states(null)[i].near).map(t => t.to), ['melaka','champa']);
  assert.equal(new Set(states(null).map(s => s.color)).size, 2);
  assert.ok(states(null).every(s => s.visible && !s.lit));
  for (const port of ['champa','melaka']) {
    const chosen = states(port);
    assert.deepEqual(tracks.filter((_,i) => chosen[i].lit).map(t => t.to), [port]);
  }
  for (const [version, ports] of [[6,['melaka']], [4,[]]]) {
    game.version = version;
    const routes = tracks.filter(t => t.from === 'liujiagang' && routeState(game, null, t).visible);
    assert.deepEqual(routes.map(t => t.to), ports);
  }
});
