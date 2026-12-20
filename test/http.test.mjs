import test from 'node:test';
import assert from 'node:assert/strict';
import { createClassroomsRouteHandler } from '../src/http.mjs';
import { ClassroomInputError, UpstreamUnavailableError } from '../src/domain.mjs';

function makeRequest(op, data, init = {}) {
  return new Request('http://localhost/api/ustc-classrooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, data }),
    ...init
  });
}

test('HTTP route dispatches status, query, import and clear-import with no-store JSON', async () => {
  const calls = [];
  const service = {
    status: () => ({ ok: 'status' }),
    query: (data) => { calls.push(['query', data]); return { ok: 'query', data }; },
    importTimetable: (data) => { calls.push(['import', data]); return { ok: 'import' }; },
    clearImport: () => ({ ok: 'clear' })
  };
  const fetch = createClassroomsRouteHandler({ service });

  for (const [op, data, expected] of [
    ['status', {}, { ok: 'status' }],
    ['query', { campus: '东区' }, { ok: 'query', data: { campus: '东区' } }],
    ['import-timetable', { text: '{}', fileName: 'a.json' }, { ok: 'import' }],
    ['clear-import', undefined, { ok: 'clear' }]
  ]) {
    const response = await fetch(makeRequest(op, data));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { value: expected });
  }
  assert.equal(calls.length, 2);
});

test('HTTP route enforces JSON content type, body size, shape and operation allowlist', async () => {
  const fetch = createClassroomsRouteHandler({ service: { status: () => ({}), query: () => ({}) } });

  const wrongType = await fetch(new Request('http://localhost/api/ustc-classrooms', {
    method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}'
  }));
  assert.equal(wrongType.status, 415);
  assert.match((await wrongType.json()).error, /仅支持 JSON/);

  const malformed = await fetch(new Request('http://localhost/api/ustc-classrooms', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad'
  }));
  assert.equal(malformed.status, 400);

  const arrayBody = await fetch(new Request('http://localhost/api/ustc-classrooms', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '[]'
  }));
  assert.equal(arrayBody.status, 400);

  const unknown = await fetch(makeRequest('drop-table', {}));
  assert.equal(unknown.status, 400);
  assert.match((await unknown.json()).error, /未知/);

  const huge = await fetch(makeRequest('query', { payload: 'x'.repeat(720 * 1024) }));
  assert.equal(huge.status, 400);
  assert.match((await huge.json()).error, /过大/);
});

test('HTTP route maps classroom input errors to 400 and upstream failures to 503', async () => {
  let next = null;
  const service = {
    query: () => {
      if (next === 'input') throw new ClassroomInputError('日期无效');
      if (next === 'upstream') throw new UpstreamUnavailableError('官方查询暂不可用', 'upstream_unavailable');
      throw new Error('secret internal detail');
    }
  };
  const fetch = createClassroomsRouteHandler({ service });

  next = 'input';
  const input = await fetch(makeRequest('query', {}));
  assert.equal(input.status, 400);
  assert.deepEqual(await input.json(), { error: '日期无效', code: 'invalid_input' });

  next = 'upstream';
  const upstream = await fetch(makeRequest('query', {}));
  assert.equal(upstream.status, 503);
  assert.deepEqual(await upstream.json(), { error: '官方查询暂不可用', code: 'upstream_unavailable' });

  next = 'internal';
  const internal = await fetch(makeRequest('query', {}));
  assert.equal(internal.status, 500);
  const body = await internal.json();
  assert.equal(body.error, '空闲教室服务异常，请稍后重试');
  assert.ok(!JSON.stringify(body).includes('secret'));
});
