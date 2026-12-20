import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDINGS,
  CAMPUS_ORDER,
  ClassroomInputError,
  ROOMS,
  UpstreamUnavailableError,
  applyPersonalTimetable,
  buildImportedQuery,
  campusOptions,
  evaluateAvailability,
  matchPersonalRooms,
  normalizeTime,
  parseOfficialTimetable,
  shanghaiNow,
  validateQueryInput,
  weekdayLabel
} from '../src/domain.mjs';

const EAST_QUERY = {
  date: '2026-12-21',
  campus: '东区',
  building: '1',
  startTime: '09:00',
  endTime: '10:00',
  minSeats: 0,
  keyword: '',
  mode: 'auto',
  excludePersonalConflicts: true,
  includePersonalTimetable: false
};

test('catalog exposes only official online-query campuses, buildings and 257 rooms', () => {
  assert.deepEqual([...CAMPUS_ORDER], ['东区', '西区', '中区', '高新区', '太湖路园区']);
  assert.equal(ROOMS.length, 257);
  assert.equal(BUILDINGS.length, 16);
  const options = campusOptions();
  assert.equal(options.length, 5);
  assert.equal(options.find((item) => item.campus === '东区').buildings.map((b) => b.code).join(','), '1,2,5');
  assert.equal(options.find((item) => item.campus === '西区').buildings[0].code, '3');
  assert.ok(options.find((item) => item.campus === '高新区').buildings.some((b) => b.code === '12'));
  assert.ok(options.find((item) => item.campus === '太湖路园区').buildings.some((b) => b.code === '41'));
});

test('time and date helpers validate real calendar values and normalize official :0', () => {
  assert.equal(normalizeTime(':0'), '00:00');
  assert.equal(normalizeTime('9:45'), '09:45');
  assert.equal(normalizeTime('24:00'), '24:00');
  assert.equal(normalizeTime('24:01'), null);
  assert.equal(weekdayLabel('2026-12-21'), '周一');
  assert.deepEqual(shanghaiNow(Date.parse('2026-12-20T16:05:00.000Z')), { date: '2026-12-21', time: '00:05' });
});

test('query input defaults to Shanghai now and rejects invalid ranges', () => {
  const now = Date.parse('2026-12-21T01:02:00.000Z'); // 09:02 Beijing
  const query = validateQueryInput({ campus: '东区' }, now);
  assert.equal(query.date, '2026-12-21');
  assert.equal(query.startTime, '09:05');
  assert.equal(query.endTime, '11:05');
  assert.equal(query.mode, 'auto');
  assert.equal(query.excludePersonalConflicts, true);

  const otherDay = validateQueryInput({ campus: '东区', date: '2026-12-22' }, now);
  assert.equal(otherDay.startTime, '08:00');
  assert.equal(otherDay.endTime, '21:55');

  assert.throws(() => validateQueryInput({ campus: '火星' }, now), ClassroomInputError);
  assert.throws(() => validateQueryInput({ campus: '东区', date: '2026-02-30' }, now), ClassroomInputError);
  assert.throws(() => validateQueryInput({ campus: '东区', building: '3' }, now), /不属于该校区/);
  assert.throws(() => validateQueryInput({ campus: '东区', date: '2026-12-22', startTime: '10:00', endTime: '10:00' }, now), /结束时间须晚于开始时间/);
  assert.throws(() => validateQueryInput({ campus: '东区', building: '999' }, now), /不在官方/);
  assert.throws(() => validateQueryInput({ campus: '东区', minSeats: 1.5 }, now), /最少座位数/);
});

test('official payload parser keeps located records, isolates invalid rooms and counts unlocated rows', () => {
  const payload = {
    timetable: {
      lessons: [
        { buildingCode: '3', classroomName: '3C102', courseName: '数学分析', start: '9:45', end: '11:20' },
        { buildingCode: null, classroomName: null, courseName: '线上课程', start: '14:00', end: '15:00' }
      ],
      tmpLessons: [
        { buildingCode: '2', classroomName: '2207', courseName: '读书会', start: '14:00', end: '15:00' },
        { buildingCode: '2', classroomName: '2207', courseName: '时间异常', start: '待定', end: '15:00' },
        { buildingCode: '99', classroomName: 'UNKNOWN', courseName: '目录外', start: '09:00', end: '10:00' }
      ],
      roomOccupies: [
        { buildingCode: '12', classroomName: 'GT-B211', courseName: '维修中', start: ':0', end: '23:59' }
      ],
      exams: [
        {
          buildingCode: '3', classroomName: '3C203', start: '13:30', end: '15:30',
          lessons: [{ nameZh: '信息光学' }, { nameZh: '光学实验' }]
        }
      ],
      makeupExams: [],
      tmpExams: []
    }
  };
  const parsed = parseOfficialTimetable(payload);
  assert.equal(parsed.events.length, 4);
  assert.deepEqual(parsed.unusableRooms, ['2207']);
  assert.equal(parsed.counts.unlocated, 2);
  assert.equal(parsed.counts.invalidEvents, 1);
  const maintenance = parsed.events.find((event) => event.room === 'GT-B211');
  assert.equal(maintenance.start, '00:00');
  assert.equal(maintenance.end, '23:59');
  assert.equal(maintenance.category, '教室占用');
  assert.equal(parsed.events.find((event) => event.room === '3C203').title, '信息光学、光学实验');
  assert.ok(parsed.events.some((event) => event.room === '3C102' && event.start === '09:45'));
});

test('official parser fails closed on missing or unrecognizable timetable shapes', () => {
  assert.throws(() => parseOfficialTimetable(null), UpstreamUnavailableError);
  assert.throws(() => parseOfficialTimetable({ timetable: null }), UpstreamUnavailableError);
  assert.throws(() => parseOfficialTimetable({ timetable: {} }), UpstreamUnavailableError);
  assert.throws(() => parseOfficialTimetable({ timetable: { lessons: 'bad' } }), UpstreamUnavailableError);
});

test('availability uses half-open interval overlap and never marks unusable rooms free', () => {
  const events = [
    { room: '1101', building: '1', start: '09:00', end: '10:00', title: '课程', category: '上课' },
    { room: '1102', building: '1', start: '14:00', end: '15:00', title: '活动', category: '临时借用' }
  ];
  const query = validateQueryInput(EAST_QUERY, Date.parse('2026-12-21T01:00:00Z'));
  const inside = evaluateAvailability({ query, events });
  assert.deepEqual(inside.occupied.map((room) => room.code), ['1101']);
  assert.ok(inside.empty.some((room) => room.code === '1102'));
  assert.equal(inside.unknown.length, 0);

  const startsAtEnd = evaluateAvailability({
    query: validateQueryInput({ ...EAST_QUERY, startTime: '10:00', endTime: '11:00' }),
    events
  });
  assert.ok(startsAtEnd.empty.some((room) => room.code === '1101'));

  const endsAtStart = evaluateAvailability({
    query: validateQueryInput({ ...EAST_QUERY, startTime: '08:00', endTime: '09:00' }),
    events
  });
  assert.ok(endsAtStart.empty.some((room) => room.code === '1101'));

  const unusable = evaluateAvailability({ query, events, unusableRooms: ['1109'] });
  assert.ok(unusable.unknown.some((room) => room.code === '1109'));
  assert.ok(!unusable.empty.some((room) => room.code === '1109'));
});

test('personal timetable matching supports room codes, building prefixes and rejects near-matches', () => {
  const s3c102 = ROOMS.find((room) => room.code === '3C102');
  const r1101 = ROOMS.find((room) => room.code === '1101');
  assert.equal(matchPersonalRooms({ room: '3C102' })[0].code, s3c102.code);
  assert.equal(matchPersonalRooms({ room: '西区第三教学楼 3C102' })[0].code, s3c102.code);
  assert.equal(matchPersonalRooms({ room: '11012' }).length, 0);
  assert.equal(matchPersonalRooms({ room: '东区第一教学楼1101' })[0].code, r1101.code);
  assert.equal(matchPersonalRooms({ room: '' }).length, 0);
});

test('personal conflicts can be excluded or annotated without breaking the query', () => {
  const query = validateQueryInput({
    date: '2026-12-21', campus: '西区', building: '3',
    startTime: '09:40', endTime: '10:20', mode: 'official'
  }, Date.parse('2026-12-21T01:00:00Z'));
  const base = evaluateAvailability({ query, events: [] });
  const timetable = {
    status: 'ok',
    result: {
      state: 'ok',
      complete: true,
      entries: [
        { date: '2026-12-21', start: '09:45', end: '11:20', title: '数学分析', room: '3C102', building: '第三教学楼' },
        { date: '2026-12-21', start: '11:30', end: '12:15', title: '不重叠课程', room: '3C203' },
        { date: '2026-12-22', start: '09:45', end: '11:20', title: '明天课程', room: '3C203' },
        { date: '2026-12-21', start: '09:45', end: '10:30', title: '线上课', room: '线上平台' }
      ]
    }
  };
  const excluded = applyPersonalTimetable({ query, empty: base.empty, occupied: base.occupied, timetable });
  assert.equal(excluded.personalTimetable.status, 'ok');
  assert.equal(excluded.personalTimetable.complete, true);
  assert.equal(excluded.personalTimetable.conflictCount, 1);
  assert.equal(excluded.conflicts[0].code, '3C102');
  assert.equal(excluded.conflicts[0].personalConflicts[0].title, '数学分析');
  assert.ok(!excluded.empty.some((room) => room.code === '3C102'));
  assert.equal(excluded.personalTimetable.unmatchedCount, 1);
  assert.equal(excluded.personalTimetable.unmatched[0].title, '线上课');

  const annotated = applyPersonalTimetable({
    query: { ...query, excludePersonalConflicts: false },
    empty: base.empty,
    occupied: base.occupied,
    timetable
  });
  assert.equal(annotated.conflicts.length, 0);
  const kept = annotated.empty.find((room) => room.code === '3C102');
  assert.equal(kept.personalConflicts[0].title, '数学分析');
});

test('unavailable or absent schoolData never fails a query and reports its status', () => {
  const query = validateQueryInput({ ...EAST_QUERY, includePersonalTimetable: true }, Date.parse('2026-12-21T01:00:00Z'));
  const base = evaluateAvailability({ query, events: [] });
  for (const [timetable, expected] of [
    [{ status: 'not_attached' }, 'not_attached'],
    [{ status: 'not_connected' }, 'not_connected'],
    [{ status: 'ok', result: { state: 'unavailable' } }, 'unavailable'],
    [null, 'unavailable']
  ]) {
    const merged = applyPersonalTimetable({ query, empty: base.empty, occupied: base.occupied, timetable });
    assert.equal(merged.personalTimetable.status, expected);
    assert.equal(merged.empty.length, base.empty.length);
    assert.equal(merged.conflicts.length, 0);
  }
  const skipped = applyPersonalTimetable({ query: { ...query, includePersonalTimetable: false }, empty: base.empty, occupied: base.occupied, timetable: null });
  assert.equal(skipped.personalTimetable.status, 'not_requested');
});

test('import fallback marks non-covered rooms unknown even when the file has a complete coverage list', () => {
  const imported = {
    version: 1,
    fileName: 'test.json',
    source: 'unit',
    importedAt: Date.parse('2026-12-21T00:00:00Z'),
    coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101', '1201'], complete: true },
    entries: [{ date: '2026-12-21', room: '1101', start: '08:00', end: '09:00', title: '课程' }]
  };
  const query = validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '09:30', endTime: '10:00' });
  const result = buildImportedQuery({ importData: imported, query });
  assert.equal(result.total, 2);
  assert.deepEqual(result.occupied.map((room) => room.code), []);
  assert.deepEqual(result.empty.map((room) => room.code).sort(), ['1101', '1201']);
  assert.ok(result.warnings.some((warning) => warning.includes('仅覆盖 2 间')));

  const busy = buildImportedQuery({
    importData: imported,
    query: validateQueryInput({ date: '2026-12-21', campus: '东区', startTime: '08:30', endTime: '08:45' })
  });
  assert.deepEqual(busy.occupied.map((room) => room.code), ['1101']);
  assert.deepEqual(busy.empty.map((room) => room.code), ['1201']);
});
