import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSession, sessionCookie} from '../../_auth-session.js';
import {onRequestPost} from './analisis-latido.js';

test('heartbeat POST checks Origin and admin session, stores only the latest observation', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const kv = new Map();
  const env = {
    ACCESS: {get: async key => kv.get(key), put: async (key, value) => kv.set(key, value)},
    VIDEO_ANALYTICS_DB: {prepare(sql) {
      return {
        run: async () => sqlite.prepare(sql).run(),
        bind: (...args) => ({run: async () => sqlite.prepare(sql).run(...args)}),
      };
    }},
  };
  const email = 'admin@example.test';
  const cookie = sessionCookie(await createSession(env, {email})).split(';')[0];
  const permissions = role => kv.set('admira-tv:users:v3', JSON.stringify({
    v: 3, projects: [{id: 'admira-tv'}], users: [{email, status: 'active', roles: {'admira-tv': role}}],
  }));
  const origin = 'https://admira.tv';
  const now = Date.now();
  const observation = {state: 'analizando', startedAt: now - 60_000, observedAt: now - 1000};
  const post = (body, headers = {}) => onRequestPost({
    env, request: new Request(origin + '/videoanalytics/api/analisis-latido', {
      method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, ...headers},
      body: JSON.stringify(body),
    }),
  });
  assert.equal((await post(observation, {Origin: 'https://external.example.test'})).status, 403);
  assert.equal((await post(observation, {Cookie: ''})).status, 401);
  permissions('viewer');
  assert.equal((await post(observation)).status, 403);
  permissions('admin');
  assert.equal((await post({...observation, unexpected: true})).status, 400);
  assert.equal((await post(observation)).status, 200);
  assert.equal((await post({...observation, state: 'pausado', observedAt: now})).status, 200);
  assert.equal((await post(observation)).status, 200);
  const rows = sqlite.prepare('SELECT * FROM xtore_analysis_heartbeat').all();
  assert.deepEqual(rows.map(row => ({...row})), [{
    heartbeat_at: now, state: 'pausado', started_at: observation.startedAt,
  }]);
});
