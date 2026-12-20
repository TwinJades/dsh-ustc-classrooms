import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const STORE_FILE = 'timetable-import.json';

function usableImport(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (value.version !== 1 || !value.coverage || typeof value.coverage !== 'object') return false;
  if (typeof value.coverage.from !== 'string' || typeof value.coverage.through !== 'string') return false;
  if (!Array.isArray(value.coverage.rooms) || typeof value.coverage.complete !== 'boolean') return false;
  return Array.isArray(value.entries);
}

/** Local-only storage for the user's imported timetable file; no credentials or account data. */
export function createImportStore({ dir }) {
  const file = join(dir, STORE_FILE);
  let current = null;
  let issue = null;

  try {
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (usableImport(parsed)) current = parsed;
      else issue = '本地导入课表格式无法识别，已忽略；可重新导入覆盖。';
    }
  } catch {
    issue = '本地导入课表无法读取，已忽略；可重新导入覆盖。';
  }

  function persist(next) {
    mkdirSync(dir, { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 });
      renameSync(temporary, file);
    } catch (error) {
      try { rmSync(temporary, { force: true }); } catch { /* ignore cleanup failure */ }
      throw error;
    }
    current = next;
    issue = null;
  }

  return {
    get: () => current,
    issue: () => issue,
    set(imported) {
      if (!usableImport(imported)) throw new TypeError('导入课表数据无效');
      persist(imported);
    },
    clear() {
      try { rmSync(file, { force: true }); } catch { /* keep in-memory clear below */ }
      current = null;
      issue = null;
    }
  };
}
