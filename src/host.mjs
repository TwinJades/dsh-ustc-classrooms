import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createImportStore } from './store.mjs';
import { createOfficialClient } from './official.mjs';
import { createClassroomService } from './service.mjs';
import { createClassroomsRouteHandler } from './http.mjs';

const PACKAGE_VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
).version;

export const inject = ['profileContext'];

export function apply(ctx) {
  const dir = join(ctx.profileContext.dir, 'ustc-classrooms');
  const store = createImportStore({ dir });
  let campusExt = null;

  const schoolBridge = {
    attached: () => Boolean(campusExt?.schoolData?.timetable),
    connected: () => {
      try {
        return campusExt?.account?.status?.()?.state === 'connected';
      } catch {
        return false;
      }
    },
    timetable: (range) => campusExt.schoolData.timetable(range)
  };

  const service = createClassroomService({
    store,
    official: createOfficialClient(),
    school: schoolBridge,
    version: PACKAGE_VERSION
  });

  ctx.provide('ustcClassrooms', {
    status: () => service.status(),
    query: (data) => service.query(data),
    importTimetable: (data) => service.importTimetable(data),
    clearImport: () => service.clearImport()
  });

  ctx.inject(['ustcCampusExt'], (scope) => {
    const ext = scope.ustcCampusExt;
    campusExt = ext;
    const reg = ext.registerPlugin({
      id: 'dsh-ustc-classrooms',
      name: '空闲教室',
      version: PACKAGE_VERSION,
      api: '^1',
      description: '按校区与时间查询 USTC 公开教室使用记录，并可选避开校园工作台个人课表冲突；支持离线课表导入。',
      repository: 'https://github.com/TwinJades/dsh-ustc-classrooms',
      capabilities: ['service-card', 'school-data', 'mcp']
    }, () => {});
    return () => {
      if (campusExt === ext) campusExt = null;
      try { reg?.dispose?.(); } catch { /* plugin disposal errors must not break host */ }
    };
  });

  ctx.inject(['connection'], (scope) => scope.connection.fetch.register({
    path: '/api/ustc-classrooms',
    methods: ['POST'],
    requestBody: 'streaming',
    fetch: createClassroomsRouteHandler({ service })
  }));
}
