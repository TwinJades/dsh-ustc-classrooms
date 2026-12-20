import { BUILDINGS, CAMPUS_ORDER, ROOMS, ROOM_TYPES } from './rooms.mjs';

export const TIMEZONE = 'Asia/Shanghai';
export const OFFICIAL_ORIGIN = 'https://catalog.ustc.edu.cn';
export const OFFICIAL_LOOKUP_URL = `${OFFICIAL_ORIGIN}/query/classroom`;
export const MAX_IMPORT_ENTRIES = 5000;
export const MAX_IMPORT_TEXT_BYTES = 512 * 1024;
export const MAX_QUERY_WINDOW_MINUTES = 24 * 60;

export class ClassroomInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ClassroomInputError';
    this.code = 'invalid_input';
  }
}

export class UpstreamUnavailableError extends Error {
  constructor(message, code = 'upstream_unavailable') {
    super(message);
    this.name = 'UpstreamUnavailableError';
    this.code = code;
  }
}

const SH_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const BUILDING_BY_CODE = new Map(BUILDINGS.map((building) => [building.code, building]));
const BUILDING_ORDER = new Map(BUILDINGS.map((building, index) => [building.code, index]));
const ROOM_BY_CODE = new Map(ROOMS.map((room) => [room.code, room]));
const ROOM_BY_KEY = new Map(ROOMS.map((room) => [normalizeRoomKey(room.code), room]));
const ROOM_BY_NAME = new Map(ROOMS.map((room) => [room.name, room]));
const ROOMS_BY_CAMPUS = new Map(CAMPUS_ORDER.map((campus) => [campus, ROOMS.filter((room) => BUILDING_BY_CODE.get(room.building)?.campus === campus)]));

export function normalizeRoomKey(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s\-_·.()（）]/g, '');
}

function textValue(raw, max) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

export function shanghaiNow(now = Date.now()) {
  const ms = Number.isFinite(now) ? now : Date.now();
  const parts = Object.fromEntries(SH_FORMATTER.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`
  };
}

export function weekdayLabel(date) {
  const [year, month, day] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function isValidDate(value) {
  if (typeof value !== 'string') return false;
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
}

export function normalizeTime(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === ':0' || trimmed === ':00') return '00:00';
  const match = TIME_RE.exec(trimmed);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute > 59 || hour > 24) return null;
  if (hour === 24 && minute !== 0) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function timeToMinutes(value) {
  const normalized = normalizeTime(value);
  if (!normalized) return null;
  const [hour, minute] = normalized.split(':').map(Number);
  return hour * 60 + minute;
}

export function minutesToTime(minutes) {
  const bounded = Math.max(0, Math.min(24 * 60, Math.trunc(minutes)));
  return `${String(Math.floor(bounded / 60)).padStart(2, '0')}:${String(bounded % 60).padStart(2, '0')}`;
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

export function campusOptions() {
  return CAMPUS_ORDER.map((campus) => ({
    campus,
    buildings: BUILDINGS.filter((building) => building.campus === campus).map((building) => ({
      code: building.code,
      name: building.name,
      roomCount: building.roomCount
    }))
  }));
}

export function catalogStatus() {
  return {
    campuses: campusOptions(),
    roomCount: ROOMS.length,
    buildingCount: BUILDINGS.length,
    timezone: TIMEZONE,
    officialLookupUrl: OFFICIAL_LOOKUP_URL,
    roomTypes: ROOM_TYPES
  };
}

export function publicRoom(room) {
  const building = BUILDING_BY_CODE.get(room.building);
  return {
    code: room.code,
    name: room.name,
    buildingCode: room.building,
    buildingName: building?.name ?? room.building,
    campus: building?.campus ?? '',
    floor: room.floor,
    seats: room.seats,
    roomType: room.roomType,
    roomTypeName: room.typeName
  };
}

function compareRooms(left, right) {
  const buildingDiff = (BUILDING_ORDER.get(left.building) ?? 999) - (BUILDING_ORDER.get(right.building) ?? 999);
  if (buildingDiff !== 0) return buildingDiff;
  if (left.floor !== right.floor) return left.floor - right.floor;
  return left.code.localeCompare(right.code, 'zh-CN', { numeric: true });
}

export function validateQueryInput(raw = {}, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ClassroomInputError('查询参数格式无效');
  const current = shanghaiNow(now);
  const date = raw.date === undefined || raw.date === null || raw.date === '' ? current.date : raw.date;
  if (!isValidDate(date)) throw new ClassroomInputError('日期格式应为 YYYY-MM-DD，且在 2000–2100 年之间');

  const campus = CAMPUS_ORDER.includes(raw.campus) ? raw.campus : null;
  if (!campus) throw new ClassroomInputError(`校区须为：${CAMPUS_ORDER.join('、')}`);

  let building = '';
  if (raw.building !== undefined && raw.building !== null && raw.building !== '') {
    building = String(raw.building).trim();
    const info = BUILDING_BY_CODE.get(building);
    if (!info) throw new ClassroomInputError('教学楼不在官方公开查询目录中');
    if (info.campus !== campus) throw new ClassroomInputError('所选教学楼不属于该校区');
  }

  let startTime;
  let endTime;
  if (date === current.date) {
    const nowMinutes = timeToMinutes(current.time);
    startTime = raw.startTime === undefined || raw.startTime === null || raw.startTime === '' ? null : normalizeTime(String(raw.startTime));
    if (raw.startTime && !startTime) throw new ClassroomInputError('开始时间格式应为 HH:MM');
    if (!startTime) {
      if (nowMinutes >= 23 * 60 + 55) {
        startTime = '23:55';
      } else {
        startTime = minutesToTime(Math.ceil(nowMinutes / 5) * 5);
      }
    }
    endTime = raw.endTime === undefined || raw.endTime === null || raw.endTime === '' ? null : normalizeTime(String(raw.endTime));
    if (raw.endTime && !endTime) throw new ClassroomInputError('结束时间格式应为 HH:MM');
    if (!endTime) {
      endTime = minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(startTime) + 120));
      if (endTime <= startTime) endTime = '23:59';
    }
  } else {
    startTime = raw.startTime === undefined || raw.startTime === null || raw.startTime === '' ? '08:00' : normalizeTime(String(raw.startTime));
    if (!startTime) throw new ClassroomInputError('开始时间格式应为 HH:MM');
    endTime = raw.endTime === undefined || raw.endTime === null || raw.endTime === '' ? '21:55' : normalizeTime(String(raw.endTime));
    if (!endTime) throw new ClassroomInputError('结束时间格式应为 HH:MM');
  }

  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);
  if (startMinutes === null || endMinutes === null) throw new ClassroomInputError('时间格式应为 HH:MM');
  if (endMinutes <= startMinutes) throw new ClassroomInputError('结束时间须晚于开始时间');
  if (endMinutes - startMinutes > MAX_QUERY_WINDOW_MINUTES) throw new ClassroomInputError('查询时间范围不能超过 24 小时');

  let minSeats = 0;
  if (raw.minSeats !== undefined && raw.minSeats !== null && raw.minSeats !== '') {
    minSeats = Number(raw.minSeats);
    if (!Number.isInteger(minSeats) || minSeats < 0 || minSeats > 2000) {
      throw new ClassroomInputError('最少座位数须为 0–2000 的整数');
    }
  }
  const keyword = textValue(raw.keyword, 60);
  const mode = raw.mode === 'official' || raw.mode === 'import' ? raw.mode : 'auto';
  const excludePersonalConflicts = raw.excludePersonalConflicts !== false;
  const includePersonalTimetable = raw.includePersonalTimetable !== false;

  return {
    date,
    weekday: weekdayLabel(date),
    campus,
    building,
    startTime,
    endTime,
    startMinutes,
    endMinutes,
    minSeats,
    keyword,
    mode,
    excludePersonalConflicts,
    includePersonalTimetable
  };
}

export function candidateRooms(query, allowedCodes = null) {
  const allow = allowedCodes instanceof Set ? allowedCodes : allowedCodes ? new Set(allowedCodes) : null;
  const keyword = query.keyword.toLowerCase();
  return ROOMS.filter((room) => {
    if (allow && !allow.has(room.code)) return false;
    const building = BUILDING_BY_CODE.get(room.building);
    if (!building || building.campus !== query.campus) return false;
    if (query.building && room.building !== query.building) return false;
    if (room.seats < query.minSeats) return false;
    if (!keyword) return true;
    const haystack = `${room.code} ${room.name} ${building.name} ${room.typeName}`.toLowerCase();
    return haystack.includes(keyword);
  }).sort(compareRooms);
}

function eventTitle(item, section) {
  if (section === 'lessons' || section === 'tmpLessons' || section === 'roomOccupies') {
    return textValue(item.courseName ?? item.title ?? item.type ?? '', 120);
  }
  if (Array.isArray(item.lessons)) {
    return textValue(item.lessons.map((lesson) => lesson?.nameZh ?? lesson?.name ?? '').filter(Boolean).join('、'), 120);
  }
  return textValue(item.courseName ?? item.nameZh ?? item.name ?? '', 120);
}

function eventCategory(section) {
  switch (section) {
    case 'lessons': return '上课';
    case 'tmpLessons': return '临时借用';
    case 'roomOccupies': return '教室占用';
    case 'exams': return '考试';
    case 'makeupExams': return '补考';
    case 'tmpExams': return '临时考试';
    default: return '占用';
  }
}

/**
 * Convert the official public timetable JSON into room-local occupancy rows.
 * Unlocated records and malformed times are reported explicitly so callers
 * fail closed instead of treating an incomplete payload as "all rooms free".
 */
export function parseOfficialTimetable(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || !payload.timetable || typeof payload.timetable !== 'object' || Array.isArray(payload.timetable)) {
    throw new UpstreamUnavailableError('官方教室数据格式无法识别', 'invalid_payload');
  }
  const sections = ['lessons', 'tmpLessons', 'roomOccupies', 'exams', 'makeupExams', 'tmpExams'];
  const presentSections = sections.filter((section) => Array.isArray(payload.timetable[section]));
  if (presentSections.length === 0) {
    throw new UpstreamUnavailableError('官方教室数据缺少可识别的使用记录', 'invalid_payload');
  }
  const events = [];
  const seen = new Set();
  const unusableRooms = new Set();
  let unlocated = 0;
  let invalidEvents = 0;

  for (const section of presentSections) {
    const list = payload.timetable[section];
    const category = eventCategory(section);
    for (const item of list) {
      if (!item || typeof item !== 'object') {
        invalidEvents += 1;
        continue;
      }
      const rawCode = textValue(item.classroomName, 80);
      const room = rawCode ? (ROOM_BY_CODE.get(rawCode) ?? ROOM_BY_KEY.get(normalizeRoomKey(rawCode))) : null;
      if (!room || (item.buildingCode !== undefined && item.buildingCode !== null
        && String(item.buildingCode) !== room.building)) {
        // Missing, unknown, or mismatched-location records cannot be attributed to a room.
        unlocated += 1;
        continue;
      }
      const start = normalizeTime(item.start);
      const end = normalizeTime(item.end);
      if (!start || !end || timeToMinutes(end) <= timeToMinutes(start)) {
        // A malformed time on a known room makes that room's whole day uncertain.
        invalidEvents += 1;
        unusableRooms.add(room.code);
        continue;
      }
      const title = eventTitle(item, section) || category;
      const key = `${room.code}|${start}|${end}|${title}|${category}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push({
        room: room.code,
        building: room.building,
        start,
        end,
        title,
        category
      });
    }
  }

  return {
    events,
    unusableRooms: [...unusableRooms],
    counts: { events: events.length, unlocated, invalidEvents }
  };
}

/**
 * Evaluate room availability for a time window.
 * `canProveEmpty(room)` lets an imported source report unknown rooms instead of
 * silently treating missing records as empty.
 */
export function evaluateAvailability({ query, events, rooms = null, canProveEmpty = null, unusableRooms = [] }) {
  const candidates = rooms ?? candidateRooms(query);
  const unusable = unusableRooms instanceof Set ? unusableRooms : new Set(unusableRooms);
  const overlapping = new Map();
  for (const event of events) {
    const start = timeToMinutes(event.start);
    const end = timeToMinutes(event.end);
    if (start === null || end === null) continue;
    if (!overlaps(start, end, query.startMinutes, query.endMinutes)) continue;
    const list = overlapping.get(event.room);
    if (list) list.push(event);
    else overlapping.set(event.room, [event]);
  }

  const empty = [];
  const occupied = [];
  const unknown = [];
  for (const room of candidates) {
    const busy = overlapping.get(room.code) ?? [];
    const entry = publicRoom(room);
    if (busy.length) {
      entry.events = busy
        .slice()
        .sort((left, right) => left.start.localeCompare(right.start) || left.end.localeCompare(right.end))
        .map((event) => ({
          start: event.start,
          end: event.end,
          title: event.title,
          category: event.category
        }));
      occupied.push(entry);
    } else if (unusable.has(room.code) || (typeof canProveEmpty === 'function' && !canProveEmpty(room))) {
      unknown.push(entry);
    } else {
      empty.push(entry);
    }
  }
  return { empty, occupied, unknown, total: candidates.length };
}

function includesCodeToken(haystack, needle) {
  if (!needle) return false;
  let index = haystack.indexOf(needle);
  const isAlnum = (char) => /[0-9a-z]/.test(char);
  while (index >= 0) {
    const before = index > 0 ? haystack[index - 1] : '';
    const after = haystack[index + needle.length] ?? '';
    if ((!before || !isAlnum(before)) && (!after || !isAlnum(after))) return true;
    index = haystack.indexOf(needle, index + 1);
  }
  return false;
}

export function matchPersonalRooms(entry, rooms = ROOMS) {
  const roomText = normalizeRoomKey(entry?.room);
  const buildingText = normalizeRoomKey(entry?.building);
  if (!roomText) return [];
  const haystack = `${buildingText}${roomText}`;
  return rooms.filter((room) => {
    const codeKey = normalizeRoomKey(room.code);
    const nameKey = normalizeRoomKey(room.name);
    if (roomText === codeKey || roomText === nameKey) return true;
    // Names distinct from codes add context; identical numeric names rely on token boundaries.
    if (nameKey && nameKey !== codeKey && haystack.includes(nameKey)) return true;
    return includesCodeToken(haystack, codeKey);
  });
}

/**
 * Merge optional schoolData.timetable rows into the query as personal conflicts.
 * Failure to read the personal timetable never fails an empty-room lookup.
 */
export function applyPersonalTimetable({ query, empty, occupied, timetable }) {
  const base = {
    status: 'not_requested',
    complete: false,
    relevantClasses: 0,
    conflictCount: 0,
    unmatchedCount: 0,
    unmatched: []
  };
  if (!query.includePersonalTimetable) return { empty, conflicts: [], personalTimetable: base };
  if (timetable?.status && timetable.status !== 'ok') {
    return {
      empty,
      conflicts: [],
      personalTimetable: { ...base, status: timetable.status }
    };
  }
  const result = timetable?.result;
  if (!result || typeof result !== 'object' || result.state !== 'ok') {
    return {
      empty,
      conflicts: [],
      personalTimetable: { ...base, status: typeof result?.state === 'string' ? result.state : 'unavailable' }
    };
  }

  const entries = Array.isArray(result.entries) ? result.entries : [];
  const candidateCodes = new Set([...empty, ...occupied].map((room) => room.code));
  const conflictByRoom = new Map();
  const unmatched = [];
  let relevantClasses = 0;

  for (const entry of entries) {
    if (!entry || entry.date !== query.date) continue;
    const start = normalizeTime(entry.start);
    const end = normalizeTime(entry.end);
    if (!start || !end) continue;
    const startMinutes = timeToMinutes(start);
    const endMinutes = timeToMinutes(end);
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) continue;
    if (!overlaps(startMinutes, endMinutes, query.startMinutes, query.endMinutes)) continue;
    relevantClasses += 1;
    const matches = matchPersonalRooms(entry);
    if (!matches.length) {
      const location = textValue([entry.building, entry.room].filter(Boolean).join(' '), 80);
      if (location || unmatched.length < 5) {
        unmatched.push({
          title: textValue(entry.title, 80) || '个人课程',
          start,
          end,
          room: textValue(entry.room, 80),
          location
        });
      }
      continue;
    }
    const matchedCandidates = matches.filter((room) => candidateCodes.has(room.code));
    for (const room of matchedCandidates) {
      const list = conflictByRoom.get(room.code) ?? [];
      list.push({
        title: textValue(entry.title, 80) || '个人课程',
        start,
        end
      });
      conflictByRoom.set(room.code, list);
    }
  }

  const conflicted = [];
  const conflictFree = [];
  for (const room of empty) {
    const conflicts = conflictByRoom.get(room.code);
    if (conflicts?.length) {
      conflicted.push({ ...room, personalConflicts: conflicts });
    } else {
      conflictFree.push(room);
    }
  }

  const excluded = query.excludePersonalConflicts ? conflicted : [];
  const remaining = query.excludePersonalConflicts
    ? conflictFree
    : empty.map((room) => {
      const conflicts = conflictByRoom.get(room.code);
      return conflicts?.length ? { ...room, personalConflicts: conflicts } : room;
    });
  return {
    empty: remaining,
    conflicts: excluded,
    personalTimetable: {
      status: 'ok',
      complete: result.complete === true,
      relevantClasses,
      conflictCount: conflicted.length,
      unmatchedCount: unmatched.length,
      unmatched: unmatched.slice(0, 5)
    }
  };
}

function roomResolver(raw) {
  const value = textValue(raw, 80);
  if (!value) return null;
  return ROOM_BY_CODE.get(value) ?? ROOM_BY_NAME.get(value) ?? ROOM_BY_KEY.get(normalizeRoomKey(value)) ?? null;
}

function normalizeEntry(raw, { rowLabel = '记录' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ClassroomInputError(`${rowLabel}格式无效`);
  const date = String(raw.date ?? '').trim();
  if (!isValidDate(date)) throw new ClassroomInputError(`${rowLabel}的日期无效（应为 YYYY-MM-DD）`);
  const room = roomResolver(raw.room);
  if (!room) throw new ClassroomInputError(`${rowLabel}的教室不在官方教室目录中：${textValue(raw.room, 40) || '空'}`);
  const start = normalizeTime(String(raw.start ?? ''));
  const end = normalizeTime(String(raw.end ?? ''));
  if (!start || !end) throw new ClassroomInputError(`${rowLabel}的时间无效（应为 HH:MM）`);
  if (timeToMinutes(end) <= timeToMinutes(start)) throw new ClassroomInputError(`${rowLabel}的结束时间须晚于开始时间`);
  return {
    date,
    room: room.code,
    start,
    end,
    title: textValue(raw.title ?? raw.courseName ?? '', 120) || '导入占用'
  };
}

function uniqueCanonicalRooms(rawRooms) {
  if (!Array.isArray(rawRooms) || rawRooms.length === 0) {
    throw new ClassroomInputError('coverage.rooms 须为非空的教室编号数组');
  }
  const codes = [];
  const seen = new Set();
  for (const raw of rawRooms) {
    const room = roomResolver(raw);
    if (!room) throw new ClassroomInputError(`覆盖率清单中的教室不在官方目录中：${textValue(raw, 40) || '空'}`);
    if (!seen.has(room.code)) {
      seen.add(room.code);
      codes.push(room.code);
    }
  }
  return codes;
}

export function parseImportJson(text, { fileName = '', now = Date.now() } = {}) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ClassroomInputError('无法解析 JSON 课表文件');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ClassroomInputError('JSON 课表文件须为对象');
  }
  if (data.version !== undefined && data.version !== 1) {
    throw new ClassroomInputError('仅支持 version 1 的导入格式');
  }
  if (!Array.isArray(data.entries)) throw new ClassroomInputError('导入文件缺少 entries 数组');
  if (data.entries.length > MAX_IMPORT_ENTRIES) throw new ClassroomInputError(`导入记录不能超过 ${MAX_IMPORT_ENTRIES} 条`);

  const entries = data.entries.map((entry, index) => normalizeEntry(entry, { rowLabel: `第 ${index + 1} 条记录` }));
  let coverage;
  if (data.coverage !== undefined && data.coverage !== null) {
    if (typeof data.coverage !== 'object' || Array.isArray(data.coverage)) throw new ClassroomInputError('coverage 格式无效');
    if (data.coverage.complete === false) throw new ClassroomInputError('JSON 导入若声明 coverage，须为完整覆盖（complete 不能为 false）；仅含事件请移除 coverage');
    const from = String(data.coverage.from ?? '').trim();
    const through = String(data.coverage.through ?? '').trim();
    if (!isValidDate(from) || !isValidDate(through)) throw new ClassroomInputError('coverage.from / through 日期无效');
    if (through < from) throw new ClassroomInputError('coverage.through 不能早于 from');
    const rooms = uniqueCanonicalRooms(data.coverage.rooms);
    const roomSet = new Set(rooms);
    for (const entry of entries) {
      if (entry.date < from || entry.date > through) throw new ClassroomInputError(`记录日期 ${entry.date} 超出声明的覆盖范围`);
      if (!roomSet.has(entry.room)) throw new ClassroomInputError(`记录教室 ${entry.room} 不在 coverage.rooms 中`);
    }
    coverage = { from, through, rooms, complete: true };
  } else {
    if (entries.length === 0) throw new ClassroomInputError('未声明 coverage 时至少需要一条占用记录');
    const dates = entries.map((entry) => entry.date).sort();
    coverage = {
      from: dates[0],
      through: dates.at(-1),
      rooms: [...new Set(entries.map((entry) => entry.room))],
      complete: false
    };
  }

  return {
    version: 1,
    fileName: textValue(fileName, 120),
    source: textValue(data.source, 80),
    importedAt: now,
    coverage,
    entries
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (quoted) throw new ClassroomInputError('CSV 引号未闭合');
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseImportCsv(text, { fileName = '', now = Date.now() } = {}) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const metadata = {};
  const contentLines = [];
  for (const line of lines) {
    if (line.trimStart().startsWith('#')) {
      const match = /^#\s*([a-z-]+)\s*=\s*(.*)$/i.exec(line.trim());
      if (match) metadata[match[1].toLowerCase()] = match[2].trim();
    } else if (line.trim() !== '') {
      contentLines.push(line);
    }
  }
  if (contentLines.length === 0) throw new ClassroomInputError('CSV 课表文件为空');
  const rows = parseCsv(contentLines.join('\n'));
  const header = rows.shift().map((column) => column.trim().toLowerCase());
  const required = ['date', 'room', 'start', 'end'];
  const indexOf = Object.fromEntries(required.map((column) => [column, header.indexOf(column)]));
  for (const column of required) {
    if (indexOf[column] < 0) throw new ClassroomInputError(`CSV 缺少必需列：${column}`);
  }
  const titleIndex = header.findIndex((column) => column === 'title' || column === 'coursename');
  if (rows.length > MAX_IMPORT_ENTRIES) throw new ClassroomInputError(`导入记录不能超过 ${MAX_IMPORT_ENTRIES} 条`);

  const entries = rows.map((row, index) => {
    if (row.length <= Math.max(...Object.values(indexOf))) {
      throw new ClassroomInputError(`第 ${index + 2} 行 CSV 列数不足`);
    }
    const raw = {
      date: row[indexOf.date],
      room: row[indexOf.room],
      start: row[indexOf.start],
      end: row[indexOf.end],
      title: titleIndex >= 0 ? row[titleIndex] : ''
    };
    return normalizeEntry(raw, { rowLabel: `第 ${index + 2} 行` });
  });

  const declaredFrom = metadata['coverage-from'];
  const declaredThrough = metadata['coverage-through'];
  const declaredRooms = metadata['coverage-rooms'];
  let coverage;
  if (declaredFrom || declaredThrough || declaredRooms) {
    if (!declaredFrom || !declaredThrough || !declaredRooms) {
      throw new ClassroomInputError('CSV 覆盖声明须同时包含 # coverage-from、# coverage-through、# coverage-rooms');
    }
    if (!isValidDate(declaredFrom) || !isValidDate(declaredThrough)) throw new ClassroomInputError('CSV 覆盖声明日期无效');
    if (declaredThrough < declaredFrom) throw new ClassroomInputError('CSV coverage-through 不能早于 coverage-from');
    const rooms = uniqueCanonicalRooms(declaredRooms.split(/[;|,]/).map((item) => item.trim()).filter(Boolean));
    const roomSet = new Set(rooms);
    for (const entry of entries) {
      if (entry.date < declaredFrom || entry.date > declaredThrough) throw new ClassroomInputError(`记录日期 ${entry.date} 超出 CSV 声明的覆盖范围`);
      if (!roomSet.has(entry.room)) throw new ClassroomInputError(`记录教室 ${entry.room} 不在 CSV coverage-rooms 中`);
    }
    coverage = { from: declaredFrom, through: declaredThrough, rooms, complete: true };
  } else {
    if (entries.length === 0) throw new ClassroomInputError('未声明覆盖的 CSV 至少需要一条占用记录');
    const dates = entries.map((entry) => entry.date).sort();
    coverage = {
      from: dates[0],
      through: dates.at(-1),
      rooms: [...new Set(entries.map((entry) => entry.room))],
      complete: false
    };
  }

  return {
    version: 1,
    fileName: textValue(fileName, 120),
    source: textValue(metadata.source, 80),
    importedAt: now,
    coverage,
    entries
  };
}

export function parseTimetableImport(text, { fileName = '', now = Date.now() } = {}) {
  if (typeof text !== 'string') throw new ClassroomInputError('课表文件内容无效');
  if (Buffer.byteLength(text, 'utf8') > MAX_IMPORT_TEXT_BYTES) {
    throw new ClassroomInputError(`课表文件不能超过 ${Math.round(MAX_IMPORT_TEXT_BYTES / 1024)} KB`);
  }
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new ClassroomInputError('课表文件为空');
  const lowerName = String(fileName ?? '').toLowerCase();
  if (lowerName.endsWith('.json') || (!lowerName.endsWith('.csv') && /^[\[{]/.test(cleaned))) {
    return parseImportJson(cleaned, { fileName, now });
  }
  return parseImportCsv(text, { fileName, now });
}

export function summarizeImport(imported) {
  if (!imported) return { present: false };
  return {
    present: true,
    fileName: imported.fileName,
    source: imported.source,
    importedAt: imported.importedAt,
    entryCount: imported.entries.length,
    coverage: {
      from: imported.coverage.from,
      through: imported.coverage.through,
      roomCount: imported.coverage.rooms.length,
      complete: imported.coverage.complete
    }
  };
}

export function buildImportedQuery({ importData, query }) {
  if (!importData) {
    throw new UpstreamUnavailableError('尚未导入课表文件，无法使用导入数据查询。', 'no_import');
  }
  const { coverage } = importData;
  if (query.date < coverage.from || query.date > coverage.through) {
    throw new ClassroomInputError(`导入课表不覆盖 ${query.date}（覆盖范围：${coverage.from} 至 ${coverage.through}）`);
  }
  const allowed = new Set(coverage.rooms);
  const candidates = candidateRooms(query, allowed);
  const events = importData.entries
    .filter((entry) => entry.date === query.date)
    .map((entry) => ({
      room: entry.room,
      building: ROOM_BY_CODE.get(entry.room)?.building ?? '',
      start: entry.start,
      end: entry.end,
      title: entry.title,
      category: '导入课表'
    }));
  const complete = coverage.complete === true;
  const result = evaluateAvailability({
    query,
    events,
    rooms: candidates,
    canProveEmpty: complete ? () => true : () => false
  });
  const warnings = [
    `导入课表仅覆盖 ${coverage.rooms.length} 间指定教室与 ${coverage.from} 至 ${coverage.through} 的声明范围；其他教室状态未知，不代表空闲。`
  ];
  if (!complete) {
    warnings.push('该导入文件未声明完整覆盖率，只能用来识别已记录的占用，不能证明任何教室空闲。');
  }
  return {
    ...result,
    warnings,
    coverage: {
      kind: 'import',
      from: coverage.from,
      through: coverage.through,
      roomCount: coverage.rooms.length,
      complete,
      caveat: `仅能判断覆盖率清单内的 ${coverage.rooms.length} 间教室；未列入的教室状态未知。`
    }
  };
}

export function officialCoverage() {
  return {
    kind: 'official',
    from: null,
    through: null,
    roomCount: ROOMS.length,
    buildingCount: BUILDINGS.length,
    complete: true,
    caveat: `官方公开查询仅覆盖页面列出的 ${BUILDINGS.length} 栋教学楼与 ${ROOMS.length} 间教室；其他教室不在结果中。`
  };
}

export { BUILDINGS, CAMPUS_ORDER, ROOMS };
