import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { apply } from '../src/host.mjs';
import { parseTimetableImport } from '../src/domain.mjs';

test('host entry wires route, service, campus ext manifest, readonly schoolData bridge and disposal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-classrooms-host-'));
  const provided = new Map();
  const routes = [];
  const manifests = [];
  const disposers = [];
  const ext = {
    schoolData: { timetable: async () => ({ state: 'ok', complete: true, entries: [] }) },
    account: { status: () => ({ state: 'connected', accountEpoch: 1 }) },
    registerPlugin(manifest) {
      manifests.push(manifest);
      return { dispose() { manifests.push('disposed'); } };
    }
  };
  const ctx = {
    profileContext: { dir },
    provide(name, value) { provided.set(name, value); },
    inject(names, callback) {
      if (names.includes('ustcCampusExt')) {
        const dispose = callback({ ustcCampusExt: ext });
        if (typeof dispose === 'function') disposers.push(dispose);
      }
      if (names.includes('connection')) {
        const dispose = callback({
          connection: {
            fetch: {
              register(spec) {
                routes.push(spec);
                return () => {};
              }
            }
          }
        });
        if (typeof dispose === 'function') disposers.push(dispose);
      }
    }
  };
  try {
    apply(ctx);
    const service = provided.get('ustcClassrooms');
    assert.ok(service);
    assert.equal(typeof service.status, 'function');
    assert.equal(typeof service.query, 'function');
    assert.equal(typeof service.importTimetable, 'function');
    assert.equal(typeof service.clearImport, 'function');
    assert.equal(manifests.length, 1);
    assert.equal(manifests[0].id, 'dsh-ustc-classrooms');
    assert.equal(manifests[0].name, '空闲教室');
    assert.equal(manifests[0].api, '^1');
    assert.equal(manifests[0].repository, 'https://github.com/TwinJades/dsh-ustc-classrooms');
    assert.deepEqual(manifests[0].capabilities, ['service-card', 'school-data', 'mcp']);
    assert.equal(routes.length, 1);
    assert.equal(routes[0].path, '/api/ustc-classrooms');
    assert.deepEqual(routes[0].methods, ['POST']);
    assert.equal(routes[0].requestBody, 'streaming');
    assert.equal(typeof routes[0].fetch, 'function');

    const request = (op, data, signal) => routes[0].fetch(new Request('http://localhost/api/ustc-classrooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op, data }),
      signal
    }));

    const statusResponse = await request('status', {});
    assert.equal(statusResponse.status, 200);
    const status = (await statusResponse.json()).value;
    assert.deepEqual(status.school, { attached: true, connected: true });
    assert.equal(status.official.lookupUrl, 'https://catalog.ustc.edu.cn/query/classroom');
    assert.equal(status.catalog.roomCount, 257);

    const imported = parseTimetableImport(JSON.stringify({
      version: 1,
      coverage: { from: '2026-12-21', through: '2026-12-21', rooms: ['1101'] },
      entries: [{ date: '2026-12-21', room: '1101', start: '08:00', end: '09:00' }]
    }), { fileName: 'host-test.json' });
    const importResponse = await request('import-timetable', { text: JSON.stringify(imported), fileName: 'host-test.json' });
    assert.equal(importResponse.status, 200);
    const importValue = (await importResponse.json()).value;
    assert.equal(importValue.status.import.present, true);
    assert.equal(importValue.imported.fileName, 'host-test.json');

    const clearResponse = await request('clear-import', {});
    assert.equal(clearResponse.status, 200);
    assert.equal((await clearResponse.json()).value.status.import.present, false);

    for (const dispose of disposers) dispose();
    const afterDispose = service.status();
    assert.deepEqual(afterDispose.school, { attached: false, connected: false });
    assert.equal(manifests.at(-1), 'disposed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
