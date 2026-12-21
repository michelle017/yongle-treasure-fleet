import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';

test('联机身份、版本冲突、房间持久化和新一局', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'seven-seas-test-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  let app;
  let origin;
  async function listen() {
    app = createApp({ dataDir, random: () => 0 });
    await once(app.listen(0, '127.0.0.1'), 'listening');
    origin = 'http://127.0.0.1:' + app.address().port;
  }
  async function stop() {
    if (app?.listening) await new Promise((resolve, reject) => app.close((err) => err ? reject(err) : resolve()));
  }
  t.after(stop);
  await listen();

  async function api(endpoint, { body, token, code, status = 200 } = {}) {
    const result = await fetch(origin + '/api/' + endpoint + (code ? '?code=' + code : ''), {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-Player-Token': token } : {}) },
      body: body && JSON.stringify(body)
    });
    const data = await result.json();
    assert.equal(result.status, status, JSON.stringify(data));
    return data;
  }

  const host = await api('create', { body: { name: '舰队甲' }, status: 201 });
  const { code } = host;
  assert.match(code, /^[A-Z2-9]{6}$/);
  const hostRoom = { code, token: host.token };
  await api('state', { code, status: 401 });
  await api('state', { code: '000000', status: 404 });
  await api('start', { ...hostRoom, body: {}, status: 409 });
  await api('join', { code, body: { name: '舰队甲' }, status: 409 });
  const guests = [];
  for (const name of ['乙', '丙', '丁', '戊']) {
    guests.push(await api('join', { code, body: { name: '舰队' + name }, status: 201 }));
  }
  await api('join', { code, body: { name: '第六位' }, status: 409 });
  await api('start', { code, token: guests[0].token, body: {}, status: 403 });
  let snapshot = await api('start', { ...hostRoom, body: {} });
  assert.equal(snapshot.game.players.length, 5);
  assert.ok(!Object.hasOwn(snapshot.game, 'events'));
  assert.ok(!Object.hasOwn(snapshot.game, 'invitationSchedule'));
  assert.ok(snapshot.game.players[0].mission);
  assert.ok(snapshot.game.players.slice(1).every(player => !Object.hasOwn(player, 'mission')));
  const guestSnapshot = await api('state', {code,token:guests[0].token});
  assert.ok(guestSnapshot.game.players[1].mission);
  assert.ok(!Object.hasOwn(guestSnapshot.game.players[0], 'mission'));
  assert.ok(!JSON.stringify(snapshot).includes(guests[0].token));
  await api('join', { code, body: { name: '新人' }, status: 409 });

  assert.ok(snapshot.game.players.every(player => player.port === 'liujiagang'));
  const stocks = snapshot.game.players[0].supplies;
  snapshot = await api('action', { ...hostRoom, body: { revision: snapshot.revision, action: {type:'sail',port:'melaka'} } });
  assert.equal(snapshot.game.ap,2);
  assert.equal(snapshot.game.players[0].supplies, stocks - 1);
  const revision = snapshot.revision;
  const action = { type: 'buy' };
  await api('action', { code, token: guests[0].token, body: { revision, action }, status: 422 });
  const concurrent = await Promise.all([0, 1].map(() => fetch(origin + '/api/action?code=' + code, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Player-Token': host.token },
    body: JSON.stringify({ revision, action })
  })));
  assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 409]);
  const synced = await api('state', { code, token: guests[0].token });
  assert.equal(synced.game.version, 5);
  assert.equal(synced.game.players[0].gold, snapshot.game.players[0].gold - 1);
  assert.equal(synced.game.ap, 1);
  assert.equal(synced.game.motionSequence, 1);
  assert.deepEqual(synced.game.log[0].motion, {
    sequence: 1, type: 'buy', playerId: host.viewerId, port: 'melaka', label: '买入锡'
  });

  await stop();
  await listen();
  snapshot = await api('state', hostRoom);
  assert.equal(synced.revision, snapshot.revision);
  assert.equal(synced.game.players[0].gold, snapshot.game.players[0].gold);
  await api('action', { ...hostRoom, body: { revision: snapshot.revision, action: { type: 'diplomacy' } } });
  snapshot = await api('state', { code, token: guests[0].token });
  assert.deepEqual(snapshot.game.players[0].diplomacy, ['melaka']);
  assert.equal(snapshot.game.players[0].cargo.silk, 1);
  assert.equal(snapshot.game.turn, 1);
  assert.equal(snapshot.game.ap, 3);
  const guestAuth = {code,token:guests[0].token};
  snapshot = await api('action', { ...guestAuth, body: { revision: snapshot.revision, action: {type:'sail',port:'melaka'} } });
  const offer = await api('action', { ...guestAuth, body: { revision: snapshot.revision, action: {
    type: 'offer', to: host.viewerId, give: { gold: 1, promise: 'champa' }, take: { good: 'silk', amount: 1 }
  } } });
  await api('action', { ...guestAuth, body: { revision: offer.revision, action: {type:'accept-offer'} }, status:422 });
  const replies = await Promise.all(['accept-offer','decline-offer'].map(type => fetch(origin + '/api/action?code=' + code, {
    method:'POST', headers:{'Content-Type':'application/json','X-Player-Token':host.token},
    body:JSON.stringify({revision:offer.revision, action:{type}})
  })));
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  snapshot = await api('state', hostRoom);
  assert.equal(snapshot.game.offer,null);
  assert.equal(snapshot.game.ap, replies[0].status === 200 ? 1 : 2);
  const tokens = Object.fromEntries([host, ...guests].map((member) => [member.viewerId, member.token]));
  while (!snapshot.game.result) {
    snapshot = await api('action', {
      code, token: tokens[snapshot.game.players[snapshot.game.turn].id],
      body: { revision: snapshot.revision, action: snapshot.game.players[snapshot.game.turn].port === 'liujiagang' ? {type:'sail',port:'melaka'} : { type: 'end' } }
    });
  }
  assert.equal(snapshot.game.result.success, false);
  assert.ok(snapshot.game.players.every(player => player.mission));
  await api('rematch', { code, token: guests[0].token, body: {}, status: 403 });
  snapshot = await api('rematch', { ...hostRoom, body: {} });
  assert.equal(snapshot.game, null);
  assert.equal(snapshot.members.length, 5);
  snapshot = await api('start', { ...hostRoom, body: {} });
  assert.equal(snapshot.game.round, 1);
  assert.equal(snapshot.game.ap, 3);
});
