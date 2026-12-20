import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  ClassroomInputError,
  MAX_IMPORT_TEXT_BYTES,
  buildImportedQuery,
  parseTimetableImport,
  summarizeImport,
  validateQueryInput
} from '../src/domain.mjs';
import { createImportStore } from '../src/store.mjs';

const COMPLETE_JSON = JSON.stringify({
  version: 1,
  source: '院系课表导出',
  coverage: { from: '2026-12-21', through: '2026-12-22', rooms: ['1101', '1201'] },
  entries: [
    { date: '2026-12-21', room: '1101', start: '08:00', end: '09:35', title: '高等数学' },
    { date: '2026-12-22', room: '1201', start: '14:00', end: '15:35' }
  ]
});

const COMPLETE_CSV = [
  '# source=教务导出',
  '# coverage-from=2026-12-21',
  '# coverage-through=2026-12-21',
  '# coverage-rooms=1101;1201',
  'date,room,start,end,title',
  '2026-12-21,1101,08:00,09:35,"高等数学, A班"'
].join('\n');

test('JSON import with declared complete coverage is parsed and queried with explicit limits', () => {
  const imported = parseTimetableImport(COMPLETE_JSON, { fileName: 'rooms.json', now: 123 });
  assert.equal(imported.version, 1);
  assert.equal(imported.fileName, 'rooms.json');
  assert.equal(imported.importedAt, 123);
  assert.deepEqual(imported.coverage, { from: '2026-12-21', through: '2026-12-22', rooms: ['1101', '1201'], complete: true });
  assert.equal(imported.entries.length, 2);

  const summary = summarizeImport(imported);
  assert.equal(summary.present, true);
  assert.equal(summary.entryCount, 2);
  assert.equal(summary.coverage.roomCount, 2);
  assert.equal(summary.coverage.complete, true);

  const morning = buildImportedQuery({
    importData: imported,
    query: validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '08:30', endTime: '10:00' })
  });
  assert.equal(morning.total, 2, 'only coverage rooms are evaluated');
  assert.deepEqual(morning.occupied.map((room) => room.code), ['1101']);
  assert.deepEqual(morning.empty.map((room) => room.code), ['1201']);
  assert.equal(morning.coverage.kind, 'import');
  assert.equal(morning.coverage.complete, true);
  assert.ok(morning.warnings.some((line) => line.includes('其他教室状态未知')));

  const later = buildImportedQuery({
    importData: imported,
    query: validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '10:00', endTime: '11:00' })
  });
  assert.deepEqual(later.empty.map((room) => room.code), ['1101', '1201']);
});

test('CSV with comment coverage metadata produces complete coverage; without metadata it cannot prove empty', () => {
  const complete = parseTimetableImport(COMPLETE_CSV, { fileName: 'rooms.csv', now: 456 });
  assert.equal(complete.source, '教务导出');
  assert.deepEqual(complete.coverage, { from: '2026-12-21', through: '2026-12-21', rooms: ['1101', '1201'], complete: true });
  assert.equal(complete.entries[0].title, '高等数学, A班');
  const result = buildImportedQuery({
    importData: complete,
    query: validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '10:00', endTime: '11:00' })
  });
  assert.deepEqual(result.empty.map((room) => room.code), ['1101', '1201']);

  const eventOnlyCsv = [
    'date,room,start,end,title',
    '2026-12-21,1101,08:00,09:00,活动'
  ].join('\n');
  const partial = parseTimetableImport(eventOnlyCsv, { fileName: 'partial.csv', now: 789 });
  assert.equal(partial.coverage.complete, false);
  assert.deepEqual(partial.coverage.rooms, ['1101']);
  const partialResult = buildImportedQuery({
    importData: partial,
    query: validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '10:00', endTime: '11:00' })
  });
  assert.deepEqual(partialResult.empty, []);
  assert.deepEqual(partialResult.occupied, []);
  assert.deepEqual(partialResult.unknown.map((room) => room.code), ['1101']);
  assert.ok(partialResult.warnings.some((line) => line.includes('不能证明任何教室空闲')));
  assert.equal(partialResult.coverage.complete, false);
});

test('JSON without coverage is accepted only as event-only data and never reports empty rooms', () => {
  const imported = parseTimetableImport(JSON.stringify({
    entries: [{ date: '2026-12-21', room: '1101', start: '08:00', end: '09:00' }]
  }), { fileName: 'events.json' });
  assert.equal(imported.coverage.complete, false);
  assert.deepEqual(imported.coverage.rooms, ['1101']);
  const result = buildImportedQuery({
    importData: imported,
    query: validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '10:00', endTime: '11:00' })
  });
  assert.equal(result.empty.length, 0);
  assert.equal(result.unknown.length, 1);
  assert.equal(result.unknown[0].code, '1101');
});

test('import query rejects dates outside declared coverage and invalid files with actionable errors', () => {
  const imported = parseTimetableImport(COMPLETE_JSON, { fileName: 'rooms.json' });
  assert.throws(
    () => buildImportedQuery({
      importData: imported,
      query: validateQueryInput({ date: '2026-12-23', campus: '东区', startTime: '08:00', endTime: '09:00' })
    }),
    /导入课表不覆盖 2026-12-23/
  );

  const invalidCases = [
    ['empty', '   ', /为空/],
    ['bad json', '{bad', /无法解析 JSON/],
    ['wrong version', JSON.stringify({ version: 2, entries: [] }), /version 1/],
    ['missing entries', JSON.stringify({ coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101'] } }), /entries/],
    ['unknown room', JSON.stringify({
      coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['NOPE'] }, entries: []
    }), /不在官方目录/],
    ['coverage complete false', JSON.stringify({
      coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101'], complete: false }, entries: []
    }), /完整覆盖/],
    ['entry outside date coverage', JSON.stringify({
      coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101'] },
      entries: [{ date: '2026-12-22', room: '1101', start: '08:00', end: '09:00' }]
    }), /超出声明的覆盖范围/],
    ['entry outside room coverage', JSON.stringify({
      coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101'] },
      entries: [{ date: '2026-12-21', room: '1201', start: '08:00', end: '09:00' }]
    }), /不在 coverage.rooms/],
    ['bad entry time', JSON.stringify({
      coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101'] },
      entries: [{ date: '2026-12-21', room: '1101', start: '10:00', end: '09:00' }]
    }), /结束时间须晚于开始时间/],
    ['coverage through before from', JSON.stringify({
      coverage: { from: '2026-12-22', through: '2026-12-21', rooms: ['1101'] }, entries: []
    }), /不能早于/],
    ['event-only empty', JSON.stringify({ entries: [] }), /至少需要一条/]
  ];
  for (const [name, text, pattern] of invalidCases) {
    assert.throws(() => parseTimetableImport(text, { fileName: 'bad.json' }), (error) => error instanceof ClassroomInputError && pattern.test(error.message), name);
  }

  assert.throws(() => parseTimetableImport('date,room,start\n2026-12-21,1101,08:00', { fileName: 'bad.csv' }), /缺少必需列/);
  assert.throws(() => parseTimetableImport('date,room,start,end,title\n2026-12-21,1101,08:00,09:00,"unterminated', { fileName: 'bad.csv' }), /引号未闭合/);
  assert.throws(() => parseTimetableImport('x'.repeat(MAX_IMPORT_TEXT_BYTES + 1), { fileName: 'big.json' }), /不能超过 512 KB/);
});

test('import store persists atomically, survives reload, clears and ignores corrupt files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-classrooms-store-'));
  try {
    const store = createImportStore({ dir });
    assert.equal(store.get(), null);
    assert.equal(store.issue(), null);
    const imported = parseTimetableImport(COMPLETE_JSON, { fileName: 'rooms.json', now: 1000 });
    store.set(imported);
    const onDisk = JSON.parse(readFileSync(join(dir, 'timetable-import.json'), 'utf8'));
    assert.equal(onDisk.entries.length, 2);
    assert.equal(store.get().fileName, 'rooms.json');

    const reloaded = createImportStore({ dir });
    assert.equal(reloaded.get().fileName, 'rooms.json');
    assert.equal(reloaded.get().coverage.complete, true);
    reloaded.clear();
    assert.equal(reloaded.get(), null);
    assert.equal(existsSync(join(dir, 'timetable-import.json')), false);

    writeFileSync(join(dir, 'timetable-import.json'), '{corrupt json', 'utf8');
    const corrupt = createImportStore({ dir });
    assert.equal(corrupt.get(), null);
    assert.match(corrupt.issue(), /无法读取/);
    corrupt.set(imported);
    assert.equal(corrupt.get().fileName, 'rooms.json');
    assert.equal(corrupt.issue(), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
