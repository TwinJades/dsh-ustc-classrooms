import {
  OFFICIAL_LOOKUP_URL,
  OFFICIAL_ORIGIN,
  UpstreamUnavailableError,
  isValidDate,
  parseOfficialTimetable
} from './domain.mjs';

const API_PREFIX = '/api/teach/timetable-public-all/';
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_CACHE_TTL_MS = 120_000;
const DEFAULT_MAX_BYTES = 3 * 1024 * 1024;

export function officialTimetableUrl(date) {
  if (!isValidDate(date)) throw new TypeError('date must be YYYY-MM-DD');
  return `${OFFICIAL_ORIGIN}${API_PREFIX}${date}`;
}

async function readLimitedText(response, maxBytes) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new UpstreamUnavailableError('官方返回内容过大', 'too_large');
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new UpstreamUnavailableError('官方返回内容过大', 'too_large');
    }
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new UpstreamUnavailableError('官方返回内容过大', 'too_large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
}

function classifyFetchError(error, timedOut) {
  if (error instanceof UpstreamUnavailableError) return error;
  if (timedOut) return new UpstreamUnavailableError('官方查询请求超时', 'timeout');
  return new UpstreamUnavailableError('官方查询网络请求失败', 'network');
}

export function createOfficialClient({
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  maxBytes = DEFAULT_MAX_BYTES,
  now = Date.now
} = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl is required');
  const cache = new Map();

  async function fetchDate(date) {
    if (!isValidDate(date)) throw new TypeError('date must be YYYY-MM-DD');
    const cached = cache.get(date);
    const current = now();
    if (cached && cached.expiresAt > current) return cached.value;

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    timer.unref?.();

    let payload;
    try {
      const response = await fetchImpl(officialTimetableUrl(date), {
        method: 'GET',
        headers: {
          accept: 'application/json',
          referer: OFFICIAL_LOOKUP_URL,
          'user-agent': 'dsh-ustc-classrooms (public classroom lookup)'
        },
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal
      });
      if (!response || typeof response !== 'object') {
        throw new UpstreamUnavailableError('官方查询未返回有效响应', 'invalid_response');
      }
      if (response.status !== 200) {
        // Drain nothing from an error body; only the status is needed.
        try { await response.body?.cancel?.(); } catch { /* ignore */ }
        throw new UpstreamUnavailableError(`官方查询返回 HTTP ${response.status}`, 'http_status');
      }
      const contentType = String(response.headers?.get?.('content-type') ?? '').toLowerCase();
      if (contentType && !contentType.includes('json')) {
        try { await response.body?.cancel?.(); } catch { /* ignore */ }
        throw new UpstreamUnavailableError('官方查询返回了非 JSON 内容', 'invalid_response');
      }
      const text = await readLimitedText(response, maxBytes);
      try {
        payload = JSON.parse(text);
      } catch {
        throw new UpstreamUnavailableError('官方查询返回无法解析的 JSON', 'invalid_response');
      }
    } catch (error) {
      throw classifyFetchError(error, timedOut);
    } finally {
      clearTimeout(timer);
    }

    const parsed = parseOfficialTimetable(payload);
    const value = {
      date,
      events: parsed.events,
      unusableRooms: parsed.unusableRooms,
      counts: parsed.counts,
      fetchedAt: new Date(current).toISOString(),
      sourceUrl: officialTimetableUrl(date)
    };
    if (cacheTtlMs > 0) {
      for (const [key, entry] of cache) {
        if (entry.expiresAt <= current) cache.delete(key);
      }
      cache.set(date, { expiresAt: current + cacheTtlMs, value });
    }
    return value;
  }

  return { fetchDate };
}
