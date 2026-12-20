import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  ClassroomInputError,
  UpstreamUnavailableError
} from '../src/domain.mjs';
import { createImportStore } from '../src/store.mjs';
import { createClassroomService } from '../src/service.mjs';

const NOW = Date.parse('2026-12-21T01:00:00.000Z'); // 09:00 Beijing

const IMPORT_JSON = JSON.stringify({
  version: 1,
  source: '测试导入',
  coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101', '1201'] },
  entries: [{ date: '2026-12-21', room: '1101', start: '08:00', end: '09:30', title: '导入课程' }]
});

function fakeOfficial(resultOrError) {
  let calls = 0;
  return {
    calls: () => calls,
    async fetchDate(date) {
      calls += 1;
      if (resultOrError instanceof Error) throw resultOrError;
      const result = typeof resultOrError === 'function' ? resultOrError(date) : resultOrError;
      return {
        date,
        events: result.events ?? [],
        unusableRooms: result.unusableRooms ?? [],
        counts: result.counts ?? { events: (result.events ?? []).length, unlocated: 0, invalidEvents: 0 },
        fetchedAt: '2026-12-21T01:00:00.000Z',
        sourceUrl: `https://catalog.ustc.edu.cn/api/teach/timetable-public-all/${date}`
      };
    }
  };
}

function setup({ official, school = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-classrooms-service-'));
  const store = createImportStore({ dir });
  const service = createClassroomService({ store, official: official ?? fakeOfficial({ events: [] }), school, version: '9.9.9', now: () => NOW });
  return { dir, store, service, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

const QUERY = { campus: '东区', building: '1', date: '2026-12-21', startTime: '08:30', endTime: '10:00' };

test('status reports catalog, import and school bridge state without network access', () => {
  const official = fakeOfficial(new Error('should not be called'));
  const { service, cleanup } = setup({
    official,
    school: { attached: () => true, connected: () => false, timetable: () => { throw new Error('no'); } }
  });
  try {
    const status = service.status();
    assert.equal(status.version, '9.9.9');
    assert.equal(status.catalog.roomCount, 257);
    assert.equal(status.catalog.campuses.length, 5);
    assert.deepEqual(status.import, { present: false });
    assert.deepEqual(status.school, { attached: true, connected: false });
    assert.equal(status.official.lookupUrl, 'https://catalog.ustc.edu.cn/query/classroom');
    assert.equal(status.official.endpointTemplate, 'https://catalog.ustc.edu.cn/api/teach/timetable-public-all/{date}');
    assert.equal(official.calls(), 0);
  } finally {
    cleanup();
  }
});

test('query returns inferred empty rooms from official events and includes clear caveats', async () => {
  const official = fakeOfficial({
    events: [{ room: '1101', building: '1', start: '08:00', end: '09:00', title: '课程', category: '上课' }],
    counts: { events: 1, unlocated: 2, invalidEvents: 0 }
  });
  const { service, cleanup } = setup({ official });
  try {
    const result = await service.query(QUERY);
    assert.equal(result.state, 'ok');
    assert.equal(result.source.kind, 'official');
    assert.equal(result.source.live, true);
    assert.equal(result.complete, false, 'unlocated records lower completeness');
    assert.equal(result.inferred, true);
    assert.deepEqual(result.occupied.map((room) => room.code), ['1101']);
    assert.ok(result.rooms.some((room) => room.code === '1102'));
    assert.ok(!result.rooms.some((room) => room.code === '1101'));
    assert.equal(result.personalTimetable.status, 'not_attached');
    assert.ok(result.warnings.some((line) => line.includes('未定位到目录教室')));
    assert.ok(result.warnings.some((line) => line.includes('不代表教室可预约')));
    assert.ok(result.warnings.some((line) => line.includes('未连接科大校园工作台')));
    assert.equal(result.officialLookupUrl, 'https://catalog.ustc.edu.cn/query/classroom');
  } finally {
    cleanup();
  }
});

test('unusable-room payload rows are unknown and never returned as empty', async () => {
  const official = fakeOfficial({
    events: [],
    unusableRooms: ['1101'],
    counts: { events: 0, unlocated: 0, invalidEvents: 1 }
  });
  const { service, cleanup } = setup({ official });
  try {
    const result = await service.query(QUERY);
    assert.ok(result.unknown.some((room) => room.code === '1101'));
    assert.ok(!result.rooms.some((room) => room.code === '1101'));
    assert.equal(result.complete, false);
    assert.ok(result.warnings.some((line) => line.includes('无法判断')));
  } finally {
    cleanup();
  }
});

test('personal timetable conflicts are excluded by default, optional, and read failures are non-fatal', async () => {
  let entries = [{
    date: '2026-12-21', start: '08:45', end: '10:00', title: '我的课程', room: '1102', building: '第一教学楼'
  }];
  let state = 'ok';
  const school = {
    attached: () => true,
    connected: () => true,
    timetable: async () => {
      if (state === 'throw') throw new Error('upstream failed');
      return { state: 'ok', complete: true, entries };
    }
  };
  const { service, cleanup } = setup({ official: fakeOfficial({ events: [] }), school });
  try {
    const excluded = await service.query({ ...QUERY, campus: '东区', building: '1', excludePersonalConflicts: true });
    assert.equal(excluded.personalTimetable.status, 'ok');
    assert.equal(excluded.personalTimetable.conflictCount, 1);
    assert.deepEqual(excluded.conflicts.map((room) => room.code), ['1102']);
    assert.ok(!excluded.rooms.some((room) => room.code === '1102'));
    assert.ok(excluded.rooms.some((room) => room.code === '1101'));
    assert.equal(excluded.counts.excludedByPersonalTimetable, 1);

    const kept = await service.query({ ...QUERY, excludePersonalConflicts: false });
    const conflicted = kept.rooms.find((room) => room.code === '1102');
    assert.ok(conflicted);
    assert.equal(conflicted.personalConflicts[0].title, '我的课程');
    assert.equal(kept.conflicts.length, 0);

    state = 'throw';
    const degraded = await service.query(QUERY);
    assert.equal(degraded.state, 'ok');
    assert.equal(degraded.personalTimetable.status, 'unavailable');
    assert.ok(degraded.rooms.some((room) => room.code === '1102'));
    assert.ok(degraded.warnings.some((line) => line.includes('读取个人课表失败')));
  } finally {
    cleanup();
  }
});

test('official failure never returns empty rooms; existing import is used only when it covers the date', async () => {
  const official = fakeOfficial(new UpstreamUnavailableError('官方查询网络请求失败', 'network'));
  const { service, cleanup } = setup({ official });
  try {
    await assert.rejects(() => service.query(QUERY), (error) => error instanceof UpstreamUnavailableError && error.code === 'network');
    const imported = service.importTimetable({ text: IMPORT_JSON, fileName: 'rooms.json' });
    assert.equal(imported.status.import.present, true);

    official.fetchDate = async () => { throw new UpstreamUnavailableError('官方查询网络请求失败', 'network'); };
    const fallback = await service.query(QUERY);
    assert.equal(fallback.source.kind, 'import');
    assert.equal(fallback.source.fallback, true);
    assert.match(fallback.source.liveError, /官方查询暂不可用/);
    assert.deepEqual(fallback.occupied.map((room) => room.code), ['1101']);
    assert.deepEqual(fallback.rooms.map((room) => room.code), ['1201']);
    assert.equal(fallback.complete, true);
    assert.ok(fallback.warnings.some((line) => line.includes('已改用导入课表')));
    assert.ok(fallback.warnings.some((line) => line.includes('仅覆盖 2 间')));

    await assert.rejects(
      () => service.query({ ...QUERY, date: '2026-12-22' }),
      (error) => error instanceof UpstreamUnavailableError && /不覆盖 2026-12-22/.test(error.message)
    );
    assert.equal(fallback.counts.candidates, 2);
  } finally {
    cleanup();
  }
});

test('explicit official mode does not silently fall back, and explicit import mode does not fetch upstream', async () => {
  let shouldFail = false;
  let calls = 0;
  const official = {
    async fetchDate(date) {
      calls += 1;
      if (shouldFail) throw new UpstreamUnavailableError('官方查询请求超时', 'timeout');
      return { date, events: [], unusableRooms: [], counts: { events: 0, unlocated: 0, invalidEvents: 0 }, fetchedAt: '2026-12-21T01:00:00.000Z', sourceUrl: 'x' };
    }
  };
  const { service, cleanup } = setup({ official });
  try {
    service.importTimetable({ text: IMPORT_JSON, fileName: 'rooms.json' });
    shouldFail = true;
    await assert.rejects(() => service.query({ ...QUERY, mode: 'official' }), (error) => error instanceof UpstreamUnavailableError && error.code === 'timeout');
    const before = calls;
    const importedOnly = await service.query({ ...QUERY, mode: 'import' });
    assert.equal(calls, before, 'import mode must not call official endpoint');
    assert.equal(importedOnly.source.kind, 'import');
    assert.equal(importedOnly.source.fallback, false);

    service.clearImport();
    assert.equal(service.status().import.present, false);
    await assert.rejects(() => service.query({ ...QUERY, mode: 'import' }), (error) => error instanceof UpstreamUnavailableError && /尚未导入课表/.test(error.message));
  } finally {
    cleanup();
  }
});

test('import validation errors are surfaced as input errors and imports persist in the store', () => {
  const { service, dir, cleanup } = setup();
  try {
    assert.throws(() => service.importTimetable({ text: '{}', fileName: 'bad.json' }), ClassroomInputError);
    service.importTimetable({ text: IMPORT_JSON, fileName: 'rooms.json' });
    const second = createClassroomService({
      store: createImportStore({ dir }),
      official: fakeOfficial({ events: [] }),
      now: () => NOW
    });
    assert.equal(second.status().import.fileName, 'rooms.json');
    assert.equal(second.status().import.coverage.roomCount, 2);
  } finally {
    cleanup();
  }
});
