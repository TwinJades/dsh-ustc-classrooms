import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, chmodSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ClassroomInputError,
  OFFICIAL_LOOKUP_URL,
  UpstreamUnavailableError
} from './domain.mjs';

const IPC_MAX_REQUEST_BYTES = 16 * 1024;
const IPC_CONNECTION_TIMEOUT_MS = 5_000;
const IPC_WORK_TIMEOUT_MS = 24_000;
const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url));
const SERVER_SCRIPT = join(PLUGIN_ROOT, 'mcp.mjs');

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('IPC timeout');
      error.code = 'IPC_TIMEOUT';
      reject(error);
    }, ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function tokenMatches(expected, received) {
  if (typeof received !== 'string' || Buffer.byteLength(received) !== Buffer.byteLength(expected)) return false;
  return timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(received, 'utf8'));
}

function compactRoom(room) {
  return {
    code: room.code,
    name: room.name,
    buildingCode: room.buildingCode,
    buildingName: room.buildingName,
    campus: room.campus,
    floor: room.floor,
    seats: room.seats,
    roomTypeName: room.roomTypeName,
    ...(Array.isArray(room.personalConflicts) && room.personalConflicts.length
      ? { personalConflictCount: room.personalConflicts.length }
      : {})
  };
}

export function toolResult(result, limit = 30) {
  if (!result || typeof result !== 'object') return null;
  const rooms = Array.isArray(result.rooms) ? result.rooms : [];
  const bounded = Math.max(1, Math.min(100, Number.isInteger(limit) ? limit : 30));
  return {
    state: result.state,
    timezone: result.timezone,
    query: result.query,
    source: result.source,
    complete: result.complete,
    inferred: result.inferred,
    coverage: result.coverage,
    counts: result.counts,
    rooms: rooms.slice(0, bounded).map(compactRoom),
    returned: Math.min(rooms.length, bounded),
    truncated: rooms.length > bounded,
    conflicts: (Array.isArray(result.conflicts) ? result.conflicts : []).slice(0, Math.min(bounded, 20)).map(compactRoom),
    personalTimetable: {
      status: result.personalTimetable?.status,
      complete: result.personalTimetable?.complete,
      conflictCount: result.personalTimetable?.conflictCount
    },
    warnings: Array.isArray(result.warnings) ? result.warnings : [],
    officialLookupUrl: result.officialLookupUrl ?? OFFICIAL_LOOKUP_URL,
    checkedAt: result.checkedAt
  };
}

export function createHostHandlers(ctx) {
  const service = ctx?.ustcClassrooms;
  if (!service) return {};
  const handled = async (fn) => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof ClassroomInputError || error instanceof UpstreamUnavailableError) {
        return { error: error.message, code: error.code, officialLookupUrl: OFFICIAL_LOOKUP_URL };
      }
      throw error;
    }
  };
  return {
    status: () => handled(() => service.status()),
    query: (args = {}) => handled(async () => {
      const result = await service.query({
        campus: args.campus,
        date: args.date,
        startTime: args.startTime,
        endTime: args.endTime,
        building: args.building,
        minSeats: args.minSeats,
        keyword: args.keyword,
        mode: args.mode,
        excludePersonalConflicts: args.excludePersonalConflicts
      });
      return toolResult(result, args.limit);
    })
  };
}

export async function createClassroomsPipe({ handlers } = {}) {
  const table = new Map(Object.entries(handlers ?? {}));
  if (table.size === 0) throw new TypeError('at least one handler is required');

  const token = randomBytes(32).toString('hex');
  let socketDir = null;
  let address;
  if (process.platform === 'win32') {
    address = `\\\\.\\pipe\\dsh-ustc-classrooms-${process.pid}-${randomUUID()}`;
  } else {
    socketDir = mkdtempSync(join(tmpdir(), 'dsh-ustc-classrooms-'));
    chmodSync(socketDir, 0o700);
    address = join(socketDir, 'classrooms.sock');
  }

  const sockets = new Set();
  let closed = false;
  const server = createServer({ allowHalfOpen: false }, (socket) => {
    sockets.add(socket);
    socket.setEncoding('utf8');
    let buffer = '';
    let handled = false;
    let processing = false;
    let timer = setTimeout(() => { sockets.delete(socket); socket.destroy(); }, IPC_CONNECTION_TIMEOUT_MS);
    timer.unref?.();

    const drop = () => {
      clearTimeout(timer);
      sockets.delete(socket);
      socket.destroy();
    };
    const reply = (payload) => {
      if (handled || socket.destroyed) return;
      handled = true;
      clearTimeout(timer);
      try { socket.end(`${JSON.stringify(payload)}\n`); } catch { drop(); }
    };

    socket.on('error', drop);
    socket.on('close', () => { clearTimeout(timer); sockets.delete(socket); });
    socket.on('data', async (chunk) => {
      if (handled || processing) return;
      buffer += chunk;
      if (Buffer.byteLength(buffer) > IPC_MAX_REQUEST_BYTES) return reply({ v: 1, ok: false, error: 'too-large' });
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;

      let request;
      try { request = JSON.parse(buffer.slice(0, newline)); } catch { request = null; }
      if (!request || request.v !== 1 || typeof request.op !== 'string' || !table.has(request.op)) {
        return reply({ v: 1, ok: false, error: 'bad-request' });
      }
      if (!tokenMatches(token, request.token)) return reply({ v: 1, ok: false, error: 'forbidden' });
      const args = request.args ?? {};
      if (!args || typeof args !== 'object' || Array.isArray(args)) return reply({ v: 1, ok: false, error: 'bad-request' });
      processing = true;
      clearTimeout(timer);
      try {
        timer = setTimeout(drop, IPC_WORK_TIMEOUT_MS + 1_000);
        timer.unref?.();
        const value = await withTimeout(Promise.resolve().then(() => table.get(request.op)({ ...args })), IPC_WORK_TIMEOUT_MS);
        if (!closed) reply({ v: 1, ok: true, result: value ?? null });
      } catch (error) {
        if (!closed) reply({ v: 1, ok: false, error: error?.code === 'IPC_TIMEOUT' ? 'timeout' : 'failed' });
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
    server.listen(address);
  });

  return {
    address,
    token,
    async close() {
      if (closed) return;
      closed = true;
      for (const socket of sockets) {
        try { socket.destroy(); } catch { /* ignore */ }
      }
      sockets.clear();
      await new Promise((resolve) => server.close(() => resolve()));
      if (socketDir) {
        try { rmSync(socketDir, { recursive: true, force: true }); } catch { /* ignore */ }
      }
    }
  };
}

function nodeRuntime() {
  if (process.versions.electron) {
    const resources = process.resourcesPath;
    if (typeof resources === 'string' && resources) {
      const bundled = join(resources, 'runtime', 'primary-runtime', 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node');
      if (existsSync(bundled)) return { command: bundled, env: {} };
    }
    return { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
  }
  return { command: process.execPath, env: {} };
}

export function buildMcpRegistration(pipe) {
  const runtime = nodeRuntime();
  return {
    transport: 'stdio',
    toolLoading: 'on-demand',
    command: runtime.command,
    args: [SERVER_SCRIPT],
    env: {
      ...runtime.env,
      CLASSROOMS_MCP_PIPE: pipe.address,
      CLASSROOMS_MCP_IPC_TOKEN: pipe.token
    },
    cwd: PLUGIN_ROOT
  };
}

export const inject = ['mcpManager', 'ustcClassrooms', 'profileContext'];

export async function apply(ctx) {
  const handlers = createHostHandlers(ctx);
  const pipe = await createClassroomsPipe({ handlers });
  ctx.effect(() => () => pipe.close());
  try {
    ctx.mcpManager.register('ustc_classrooms', buildMcpRegistration(pipe));
  } catch (error) {
    await pipe.close();
    throw error;
  }
}
