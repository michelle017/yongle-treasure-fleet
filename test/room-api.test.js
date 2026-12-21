import test from 'node:test';
import assert from 'node:assert/strict';
import { requestRoom } from '../public/room-api.js';

test('建房在读取正文时仍受超时控制，并显示中文提示', async (t) => {
  let expire;
  const timer = t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.equal(delay, 20000);
    expire = callback;
    return 42;
  });
  const clear = t.mock.method(globalThis, 'clearTimeout', (id) => assert.equal(id, 42));
  const fetch = t.mock.method(globalThis, 'fetch', async (path, { signal, method, body }) => {
    assert.equal(path, '/api/create');
    assert.equal(method, 'POST');
    assert.deepEqual(JSON.parse(body), { name: '船长' });
    return {
      ok: true,
      status: 201,
      async json() {
        assert.equal(signal.aborted, false);
        expire();
        signal.throwIfAborted();
      }
    };
  });
  await assert.rejects(requestRoom('create', { body: { name: '船长' } }), /服务器响应超时/);
  assert.equal(timer.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(clear.mock.callCount(), 1);
});

test('网关超时和房间校验失败各自显示对应的提示', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Gateway Timeout</html>', { status: 504 }));
  await assert.rejects(requestRoom('join', { body: { name: '船长' } }), /服务器响应超时/);

  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: '房间已满' }, { status: 409 }));
  await assert.rejects(
    requestRoom('join', { body: { name: '船长' } }),
    { message: '房间已满', status: 409 }
  );
});
