import test from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  buildMcpRegistration,
  createClassroomsPipe,
  createHostHandlers,
  toolResult
} from '../src/mcp-host.mjs';
import { ClassroomInputError } from '../src/domain.mjs';

const RESULT = {
  state: 'ok',
  timezone: 'Asia/Shanghai',
  query: { date: '2026-12-21', campus: '东区', startTime: '09:00', endTime: '10:00' },
  source: { kind: 'official', label: '官方', live: true, fallback: false },
  complete: false,
  inferred: true,
  coverage: { kind: 'official', roomCount: 257 },
  counts: { candidates: 8, empty: 2, occupied: 6, conflicts: 0, unknown: 0 },
  rooms: [
    { code: '1101', name: '1101', buildingCode: '1', buildingName: '第一教学楼', campus: '东区', floor: 1, seats: 208, roomTypeName: '多媒体教室' },
    { code: '1102', name: '1102', buildingCode: '1', buildingName: '第一教学楼', campus: '东区', floor: 1, seats: 192, roomTypeName: '多媒体教室', extra: 'not exposed' }
  ],
  conflicts: [],
  personalTimetable: { status: 'not_attached' },
  warnings: ['仅按公开记录推断'],
  officialLookupUrl: 'https://catalog.ustc.edu.cn/query/classroom',
  checkedAt: '2026-12-21T01:00:00.000Z'
};

test('toolResult limits rooms and strips internal fields', () => {
  const summary = toolResult(RESULT, 1);
  assert.equal(summary.rooms.length, 1);
  assert.equal(summary.returned, 1);
  assert.equal(summary.truncated, true);
  assert.equal(summary.rooms[0].code, '1101');
  assert.equal(summary.officialLookupUrl, 'https://catalog.ustc.edu.cn/query/classroom');
  const unclipped = toolResult(RESULT, 5);
  assert.equal(unclipped.rooms.length, 2);
  assert.equal('extra' in unclipped.rooms[1], false);
  assert.equal(toolResult(null), null);
  const privateClass = { title: '个人课程名称', location: '个人上课地点' };
  const safe = toolResult({ ...RESULT, rooms: [{ ...RESULT.rooms[0], personalConflicts: [privateClass] }],
    personalTimetable: { status: 'ok', unmatched: [privateClass] } });
  assert.equal(safe.rooms[0].personalConflictCount, 1);
  assert.doesNotMatch(JSON.stringify(safe), /个人课程名称|个人上课地点/);
});

test('host handlers map MCP args and surface input failures as explicit errors', async () => {
  const calls = [];
  const service = {
    status: () => ({ import: { present: false } }),
    query: async (args) => {
      calls.push(args);
      if (args.campus === '西区') throw new ClassroomInputError('所选教学楼不属于该校区');
      return RESULT;
    }
  };
  const handlers = createHostHandlers({ ustcClassrooms: service });
  const ok = await handlers.query({ campus: '东区', limit: 1, extra: 'ignored' });
  assert.equal(ok.rooms.length, 1);
  assert.equal(ok.truncated, true);
  assert.deepEqual(calls[0], {
    campus: '东区', date: undefined, startTime: undefined, endTime: undefined, building: undefined,
    minSeats: undefined, keyword: undefined, mode: undefined, excludePersonalConflicts: undefined
  });
  const failed = await handlers.query({ campus: '西区', building: '3' });
  assert.equal(failed.error, '所选教学楼不属于该校区');
  assert.equal(failed.code, 'invalid_input');
  assert.equal(failed.officialLookupUrl, 'https://catalog.ustc.edu.cn/query/classroom');
  assert.deepEqual(await handlers.status(), { import: { present: false } });
});

async function sendRaw(address, text) {
  return new Promise((resolve, reject) => {
    const socket = connect(address);
    let buffer = '';
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('raw IPC timeout')); }, 3000);
    socket.setEncoding('utf8');
    socket.on('error', (error) => { clearTimeout(timer); reject(error); });
    socket.on('connect', () => {
      socket.write(text);
    });
    socket.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.includes('\n')) {
        clearTimeout(timer);
        socket.destroy();
        resolve(JSON.parse(buffer.slice(0, buffer.indexOf('\n'))));
      }
    });
  });
}

test('IPC pipe enforces token, request shape, size and handlers', async () => {
  const pipe = await createClassroomsPipe({
    handlers: {
      query: async (args) => {
        if (args.fail) throw new Error('boom');
        return { echo: args.campus ?? null };
      }
    }
  });
  try {
    const badOp = await sendRaw(pipe.address, `${JSON.stringify({ v: 1, token: pipe.token, op: 'nope', args: {} })}\n`);
    assert.equal(badOp.ok, false);
    assert.equal(badOp.error, 'bad-request');

    const forbidden = await sendRaw(pipe.address, `${JSON.stringify({ v: 1, token: 'wrong', op: 'query', args: {} })}\n`);
    assert.equal(forbidden.error, 'forbidden');
    const unicode = await sendRaw(pipe.address, `${JSON.stringify({ v: 1, token: '界'.repeat(pipe.token.length), op: 'query', args: {} })}\n`);
    assert.equal(unicode.error, 'forbidden');

    const badArgs = await sendRaw(pipe.address, `${JSON.stringify({ v: 1, token: pipe.token, op: 'query', args: [] })}\n`);
    assert.equal(badArgs.error, 'bad-request');

    const good = await sendRaw(pipe.address, `${JSON.stringify({ v: 1, token: pipe.token, op: 'query', args: { campus: '东区' } })}\n`);
    assert.deepEqual(good, { v: 1, ok: true, result: { echo: '东区' } });

    const failed = await sendRaw(pipe.address, `${JSON.stringify({ v: 1, token: pipe.token, op: 'query', args: { fail: true } })}\n`);
    assert.equal(failed.ok, false);
    assert.equal(failed.error, 'failed');

    const tooLarge = await sendRaw(pipe.address, 'x'.repeat(17 * 1024));
    assert.equal(tooLarge.error, 'too-large');
  } finally {
    await pipe.close();
  }
});

test('MCP stdio server lists and calls classroom tools through authenticated IPC', async () => {
  let lastArgs = null;
  const pipe = await createClassroomsPipe({
    handlers: {
      status: () => ({ import: { present: false }, school: { attached: false, connected: false } }),
      query: (args) => {
        lastArgs = args;
        if (args.campus === '西区') return { error: '所选教学楼不属于该校区', code: 'invalid_input', officialLookupUrl: RESULT.officialLookupUrl };
        return toolResult(RESULT, args.limit);
      }
    }
  });
  const registration = buildMcpRegistration(pipe);
  const transport = new StdioClientTransport({
    command: registration.command,
    args: registration.args,
    env: { ...process.env, ...registration.env },
    cwd: registration.cwd,
    stderr: 'pipe'
  });
  const client = new Client({ name: 'classrooms-test', version: '0.0.0' });
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);
    assert.deepEqual(names.sort(), ['ustc_classrooms_find', 'ustc_classrooms_status']);
    const find = listed.tools.find((tool) => tool.name === 'ustc_classrooms_find');
    assert.deepEqual(find.inputSchema.required, ['campus']);
    assert.match(find.description, /绝不把失败或无法判断当作空闲/);

    const status = await client.callTool({ name: 'ustc_classrooms_status', arguments: {} });
    assert.equal(status.isError, undefined);
    assert.deepEqual(JSON.parse(status.content[0].text), { import: { present: false }, school: { attached: false, connected: false } });

    const found = await client.callTool({ name: 'ustc_classrooms_find', arguments: { campus: '东区', limit: 1 } });
    assert.equal(found.isError, undefined);
    const payload = JSON.parse(found.content[0].text);
    assert.equal(payload.rooms.length, 1);
    assert.equal(payload.truncated, true);
    assert.equal(lastArgs.limit, 1);

    const invalid = await client.callTool({ name: 'ustc_classrooms_find', arguments: { campus: '西区', building: '3' } });
    assert.equal(invalid.isError, true);
    const errorPayload = JSON.parse(invalid.content[0].text);
    assert.match(errorPayload.error, /不属于该校区/);
    assert.equal(errorPayload.officialLookupUrl, 'https://catalog.ustc.edu.cn/query/classroom');
  } finally {
    await client.close().catch(() => {});
    await pipe.close();
  }
});
