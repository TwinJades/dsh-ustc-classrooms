export const DEFAULT_CAMPUS = '东区';
export const LOOKUP_ORIGIN = 'https://catalog.ustc.edu.cn';
export const LOOKUP_URL = `${LOOKUP_ORIGIN}/query/classroom`;
export const WEEKDAY_LABELS = Object.freeze(['周日', '周一', '周二', '周三', '周四', '周五', '周六']);

const SH_DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function partsOf(ms) {
  return Object.fromEntries(SH_DATE_TIME.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
}

export function shanghaiNow(now = Date.now()) {
  const parts = partsOf(now);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`
  };
}

export function weekdayLabel(date) {
  const [year, month, day] = String(date).split('-').map(Number);
  if (!year || !month || !day) return '';
  return WEEKDAY_LABELS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? '';
}

export function formatDateLabel(date) {
  const weekday = weekdayLabel(date);
  return weekday ? `${date}（${weekday}）` : date;
}

function toMinutes(time) {
  const [hour, minute] = String(time).split(':').map(Number);
  return Number.isInteger(hour) && Number.isInteger(minute) ? hour * 60 + minute : null;
}

function toTime(minutes) {
  const bounded = Math.max(0, Math.min(23 * 60 + 59, Math.trunc(minutes)));
  return `${String(Math.floor(bounded / 60)).padStart(2, '0')}:${String(bounded % 60).padStart(2, '0')}`;
}

/** Mirrors the server's default window so the prefilled form matches a parameterless query. */
export function classroomDefaults(now = Date.now()) {
  const current = shanghaiNow(now);
  const minutes = toMinutes(current.time) ?? 0;
  const start = minutes >= 23 * 60 + 55 ? '23:55' : toTime(Math.ceil(minutes / 5) * 5);
  let end = toTime(Math.min(23 * 60 + 59, (toMinutes(start) ?? 0) + 120));
  if (end <= start) end = '23:59';
  return { date: current.date, startTime: start, endTime: end };
}

export function formatShanghaiClock(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const parts = partsOf(ms);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export function safeLookupUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.origin !== LOOKUP_ORIGIN) return LOOKUP_URL;
    return url.href;
  } catch {
    return LOOKUP_URL;
  }
}

export function importSummaryText(info) {
  if (!info?.present) return '尚未导入课表文件。';
  const coverage = info.coverage ?? {};
  const range = `${coverage.from} 至 ${coverage.through}`;
  const kind = coverage.complete ? '声明完整覆盖' : '仅占用记录（无法据此证明空闲）';
  const fileName = info.fileName ? `「${info.fileName}」` : '';
  return `${fileName}${info.entryCount ?? 0} 条记录 · ${coverage.roomCount ?? 0} 间教室 · ${range} · ${kind}${info.importedAt ? ` · 导入于 ${formatShanghaiClock(new Date(info.importedAt).toISOString())}` : ''}`;
}

export async function classroomsApi(op, data = {}, signal) {
  const response = await fetch('/api/ustc-classrooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, data }),
    signal
  });
  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== 'object') {
    throw new Error(`空闲教室服务未返回有效结果（HTTP ${response.status}）`);
  }
  if (!response.ok) {
    const error = new Error(typeof payload.error === 'string' && payload.error
      ? payload.error
      : `空闲教室服务异常（HTTP ${response.status}）`);
    error.code = payload.code;
    throw error;
  }
  return payload.value;
}
