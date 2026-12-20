import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficialClient, officialTimetableUrl } from '../src/official.mjs';
import { UpstreamUnavailableError } from '../src/domain.mjs';

function payloadWith(events) {
  return { timetable: { lessons: events, tmpLessons: [], roomOccupies: [], exams: [], makeupExams: [], tmpExams: [] } };
}

function jsonResponse(body, init = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init
  });
}

test('official API URL is the fixed public catalog endpoint', () => {
  assert.equal(officialTimetableUrl('2026-12-21'), 'https://catalog.ustc.edu.cn/api/teach/timetable-public-all/2026-12-21');
  assert.throws(() => officialTimetableUrl('2026-02-30'), TypeError);
});

test('official client fetches, parses, sends public headers, and caches per date', async () => {
  let calls = 0;
  let seenUrl = '';
  let seenOptions = null;
  const client = createOfficialClient({
    now: () => Date.parse('2026-12-21T01:00:00Z'),
    fetchImpl: async (url, options) => {
      calls += 1;
      seenUrl = url;
      seenOptions = options;
      return jsonResponse(payloadWith([
        { buildingCode: '3', classroomName: '3C102', courseName: '数学分析', start: '09:45', end: '11:20' },
        { buildingCode: null, classroomName: null, courseName: '线上', start: '09:00', end: '10:00' }
      ]));
    }
  });
  const first = await client.fetchDate('2026-12-21');
  assert.equal(seenUrl, 'https://catalog.ustc.edu.cn/api/teach/timetable-public-all/2026-12-21');
  assert.equal(seenOptions.method, 'GET');
  assert.equal(seenOptions.redirect, 'error');
  assert.equal(seenOptions.headers.accept, 'application/json');
  assert.equal(seenOptions.headers.referer, 'https://catalog.ustc.edu.cn/query/classroom');
  assert.equal(first.events.length, 1);
  assert.deepEqual(first.counts, { events: 1, unlocated: 1, invalidEvents: 0 });
  assert.equal(first.fetchedAt, '2026-12-21T01:00:00.000Z');

  const second = await client.fetchDate('2026-12-21');
  assert.equal(calls, 1, 'same date should use the in-memory cache');
  assert.equal(second, first);
});

test('official client fails closed on HTTP, content-type, JSON, payload and size errors', async () => {
  const cases = [
    {
      name: 'http status',
      fetchImpl: async () => new Response('nope', { status: 503, headers: { 'content-type': 'application/json' } }),
      code: 'http_status'
    },
    {
      name: 'non-json content type',
      fetchImpl: async () => new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
      code: 'invalid_response'
    },
    {
      name: 'bad json',
      fetchImpl: async () => jsonResponse('{not json'),
      code: 'invalid_response'
    },
    {
      name: 'empty shape',
      fetchImpl: async () => jsonResponse({ timetable: {} }),
      code: 'invalid_payload'
    },
    {
      name: 'network error',
      fetchImpl: async () => { throw new TypeError('fetch failed'); },
      code: 'network'
    }
  ];
  for (const item of cases) {
    const client = createOfficialClient({ fetchImpl: item.fetchImpl, now: () => Date.parse('2026-12-21T01:00:00Z') });
    await assert.rejects(
      () => client.fetchDate('2026-12-21'),
      (error) => error instanceof UpstreamUnavailableError && error.code === item.code,
      item.name
    );
  }

  const tooLarge = createOfficialClient({
    maxBytes: 32,
    fetchImpl: async () => jsonResponse(payloadWith([{ buildingCode: '3', classroomName: '3C102', start: '09:00', end: '10:00' }]))
  });
  await assert.rejects(() => tooLarge.fetchDate('2026-12-21'), (error) => error instanceof UpstreamUnavailableError && error.code === 'too_large');
});

test('official client abort timeout is reported as timeout and not cached', async () => {
  let calls = 0;
  const client = createOfficialClient({
    timeoutMs: 15,
    fetchImpl: (_url, options) => new Promise((_resolve, reject) => {
      calls += 1;
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })
  });
  await assert.rejects(
    () => client.fetchDate('2026-12-21'),
    (error) => error instanceof UpstreamUnavailableError && error.code === 'timeout'
  );
  assert.equal(calls, 1);
});
