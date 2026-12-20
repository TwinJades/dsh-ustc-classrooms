import { ClassroomInputError, UpstreamUnavailableError } from './domain.mjs';

const MAX_BODY_BYTES = 700 * 1024;

async function readJsonBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ClassroomInputError('请求为空');
  const parts = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new ClassroomInputError('请求内容过大');
      parts.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new ClassroomInputError('无法解析 JSON 请求');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
    || (parsed.data !== undefined && (typeof parsed.data !== 'object' || parsed.data === null || Array.isArray(parsed.data)))) {
    throw new ClassroomInputError('请求格式无效');
  }
  return parsed;
}

export function createClassroomsRouteHandler({ service }) {
  const operations = new Map([
    ['status', () => service.status()],
    ['query', (data) => service.query(data)],
    ['import-timetable', (data) => service.importTimetable(data)],
    ['clear-import', () => service.clearImport()]
  ]);

  return async function fetch(request) {
    const headers = { 'cache-control': 'no-store' };
    const type = String(request.headers.get('content-type') ?? '');
    if (type.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return Response.json({ error: '仅支持 JSON 请求' }, { status: 415, headers });
    }
    try {
      const body = await readJsonBody(request);
      const handler = operations.get(body.op);
      if (!handler) throw new ClassroomInputError('未知的空闲教室操作');
      const value = await handler(body.data ?? {});
      return Response.json({ value }, { headers });
    } catch (error) {
      if (error instanceof ClassroomInputError) {
        return Response.json({ error: error.message, code: error.code }, { status: 400, headers });
      }
      if (error instanceof UpstreamUnavailableError) {
        return Response.json({ error: error.message, code: error.code }, { status: 503, headers });
      }
      return Response.json({ error: '空闲教室服务异常，请稍后重试' }, { status: 500, headers });
    }
  };
}
