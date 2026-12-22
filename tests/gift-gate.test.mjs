import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { giftGate } from '../server/gate.js';

test('gift gate blocks photos until PIN verification, throttles errors and expires sessions', async t => {
  const root = mkdtempSync(join(tmpdir(), 'gift-test-'));
  mkdirSync(join(root, 'server'));
  mkdirSync(join(root, 'src/memories'), { recursive: true });
  writeFileSync(join(root, 'server/login.html'), 'login<!--message-->');
  writeFileSync(join(root, 'src/memories/01.jpg'), 'private photo');
  let clock = Date.now();
  const app = express();
  app.use(giftGate('0321', { root, now: () => clock }));
  app.get('/', (req, res) => res.send('gift'));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
  });
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const login = pin => fetch(base + '/?s=example', {
    method: 'POST', body: new URLSearchParams({ pin }), redirect: 'manual',
  });
  const path = base + '/api/memories/01.jpg';
  assert.equal(await (await fetch(base)).text(), 'login');
  assert.equal((await fetch(path)).status, 401);
  assert.equal((await fetch(base + '/api/memories')).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await login('1111')).status, 401);
  assert.equal((await login('0321')).status, 429);
  clock += 300001;
  const result = await login('0321');
  assert.equal(result.status, 303);
  assert.equal(result.headers.get('location'), '/?s=example');
  const cookie = result.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  const headers = { cookie: cookie.split(';')[0] };
  assert.equal(await (await fetch(base, { headers })).text(), 'gift');
  const img = await fetch(path, { headers });
  assert.match(img.headers.get('cache-control'), /no-store/);
  assert.equal(await img.text(), 'private photo');
  clock += 8 * 3600000;
  assert.equal((await fetch(path, { headers })).status, 401);
});

test('missing PIN configuration does not expose the gift', () => {
  assert.throws(() => giftGate(undefined), /GIFT_PIN/);
});
