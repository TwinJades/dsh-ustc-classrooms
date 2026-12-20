import { connect } from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const SERVER_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const IPC_MAX_BYTES = 1024 * 1024;
const OFFICIAL_LOOKUP_URL = 'https://catalog.ustc.edu.cn/query/classroom';

function requestHost(op, args = {}) {
  const pipe = process.env.CLASSROOMS_MCP_PIPE;
  const token = process.env.CLASSROOMS_MCP_IPC_TOKEN;
  if (!pipe || !token) return Promise.resolve({ ok: false, error: 'not-configured' });
  return new Promise((resolve) => {
    const socket = connect(pipe);
    let buffer = '';
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'timeout' }), 26_000);
    timer.unref?.();
    socket.setEncoding('utf8');
    socket.on('error', () => finish({ ok: false, error: 'unavailable' }));
    socket.on('connect', () => {
      socket.write(`${JSON.stringify({ v: 1, token, op, args })}\n`);
    });
    socket.on('data', (chunk) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > IPC_MAX_BYTES) return finish({ ok: false, error: 'too-large' });
      const index = buffer.indexOf('\n');
      if (index < 0) return;
      try {
        const response = JSON.parse(buffer.slice(0, index));
        finish(response?.ok ? { ok: true, value: response.result } : { ok: false, error: response?.error ?? 'failed' });
      } catch {
        finish({ ok: false, error: 'parse' });
      }
    });
    socket.on('end', () => finish({ ok: false, error: 'ended' }));
  });
}

function textResult(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function errorResult(message, extra = {}) {
  return {
    isError: true,
    content: [{
      type: 'text',
      text: JSON.stringify({ error: message, officialLookupUrl: extra.officialLookupUrl ?? OFFICIAL_LOOKUP_URL, ...extra }, null, 2)
    }]
  };
}

function replyText(reply) {
  if (reply.ok) {
    const value = reply.value;
    if (value?.error) return errorResult(value.error, value);
    return textResult(value);
  }
  if (reply.error === 'timeout') return errorResult('本机空闲教室服务响应超时，请稍后重试；官方查询页仍可直接访问。');
  return errorResult('本机空闲教室服务暂不可用（需要启用校园工作台中的「空闲教室」插件）。');
}

export function registerTools(server) {
  server.registerTool(
    'ustc_classrooms_find',
    {
      title: 'USTC 空闲教室查询',
      description:
        '按校区与时间段查询中国科大公开教室使用记录，返回“按公开记录推断空闲”的教室。'
        + '数据来自 catalog.ustc.edu.cn 公开查询接口，不需要登录、不读取凭据；'
        + '官方接口失败时仅在已导入课表且覆盖该日期时使用有限覆盖的导入数据，绝不把失败或无法判断当作空闲。'
        + '可选避开校园工作台个人课表冲突。结果不代表可预约或已获使用许可。',
      inputSchema: {
        campus: z.enum(['东区', '西区', '中区', '高新区', '太湖路园区']).describe('校区'),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('日期 YYYY-MM-DD（北京时间，默认今天）'),
        startTime: z.string().regex(/^\d{1,2}:\d{2}$/).optional().describe('开始时间 HH:MM（北京时间；今天默认当前时间）'),
        endTime: z.string().regex(/^\d{1,2}:\d{2}$/).optional().describe('结束时间 HH:MM（今天默认开始后 2 小时，其他日期默认 21:55）'),
        building: z.string().max(8).optional().describe('教学楼代码，如 1、3、12；须属于所选校区'),
        minSeats: z.number().int().min(0).max(2000).optional().describe('最少座位数'),
        keyword: z.string().max(60).optional().describe('关键词（教室号、楼名、教室类型）'),
        mode: z.enum(['auto', 'official', 'import']).optional().describe('数据来源模式，默认 auto（官方优先，失败时回退到导入课表）'),
        excludePersonalConflicts: z.boolean().optional().describe('是否从空闲结果中排除与个人课表冲突的教室，默认 true'),
        limit: z.number().int().min(1).max(100).optional().describe('返回教室数量上限，默认 30')
      },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true }
    },
    async (args) => {
      const reply = await requestHost('query', args);
      return replyText(reply);
    }
  );

  server.registerTool(
    'ustc_classrooms_status',
    {
      title: 'USTC 空闲教室数据状态',
      description: '查看官方查询地址、校园工作台只读课表连接状态与已导入课表的覆盖范围（不访问网络）。',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true }
    },
    async () => {
      const reply = await requestHost('status', {});
      return replyText(reply);
    }
  );
}

export async function startServer() {
  const server = new McpServer({ name: 'ustc_classrooms', version: SERVER_VERSION });
  registerTools(server);
  await server.connect(new StdioServerTransport());
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startServer().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
