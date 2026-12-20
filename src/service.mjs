import {
  ClassroomInputError,
  OFFICIAL_ORIGIN,
  OFFICIAL_LOOKUP_URL,
  UpstreamUnavailableError,
  applyPersonalTimetable,
  buildImportedQuery,
  catalogStatus,
  evaluateAvailability,
  officialCoverage,
  parseTimetableImport,
  summarizeImport,
  validateQueryInput
} from './domain.mjs';

const OFFICIAL_ERROR_TEXT = Object.freeze({
  timeout: '请求超时',
  network: '网络连接失败',
  http_status: '官方服务返回错误',
  invalid_response: '返回内容异常',
  invalid_payload: '返回格式异常',
  too_large: '返回内容过大'
});

function describeOfficialFailure(error) {
  const code = typeof error?.code === 'string' ? error.code : 'upstream_unavailable';
  return {
    code,
    message: OFFICIAL_ERROR_TEXT[code] ? `官方查询暂不可用：${OFFICIAL_ERROR_TEXT[code]}` : '官方查询暂不可用'
  };
}

export function createClassroomService({
  store,
  official,
  school = null,
  version = '0.1.0',
  now = Date.now
} = {}) {
  if (!store) throw new TypeError('store is required');
  if (!official || typeof official.fetchDate !== 'function') throw new TypeError('official client is required');

  function schoolInfo() {
    if (!school) return { attached: false, connected: false };
    let attached = false;
    let connected = false;
    try { attached = Boolean(school.attached?.()); } catch { attached = false; }
    if (attached) {
      try { connected = Boolean(school.connected?.()); } catch { connected = false; }
    }
    return { attached, connected };
  }

  async function readPersonalTimetable(query) {
    if (!query.includePersonalTimetable) return { status: 'not_requested' };
    const info = schoolInfo();
    if (!info.attached) return { status: 'not_attached' };
    if (!info.connected) return { status: 'not_connected' };
    try {
      const result = await school.timetable({ from: query.date, through: query.date });
      return { status: 'ok', result };
    } catch {
      return { status: 'unavailable' };
    }
  }

  function status() {
    const imported = store.get();
    return {
      version,
      timezone: 'Asia/Shanghai',
      catalog: catalogStatus(),
      import: summarizeImport(imported),
      importIssue: store.issue?.() ?? null,
      school: schoolInfo(),
      official: {
        lookupUrl: OFFICIAL_LOOKUP_URL,
        endpointTemplate: `${OFFICIAL_ORIGIN}/api/teach/timetable-public-all/{date}`,
        realtime: false,
        note: '使用学校公开教室查询页的数据接口，不需要登录，也不读取或保存任何凭据。'
      }
    };
  }

  function buildWarnings({ query, sourceKind, evaluation, counts, personalTimetable, importWarnings = [] }) {
    const warnings = [...importWarnings];
    if (sourceKind === 'official') {
      warnings.push('空闲结果依据公开使用记录推断，不代表教室可预约或已获使用许可；部分公开查询数据可能次日更新。');
      if (counts.unlocated > 0) {
        warnings.push(`${counts.unlocated} 条公开使用记录未定位到目录教室，结果仅按可定位记录推断，可能不完整。`);
      }
      if (counts.invalidEvents > 0) {
        warnings.push(`${counts.invalidEvents} 条公开记录时间异常，涉及教室已标为“无法判断”，未计入空闲。`);
      }
      if (evaluation.unknown.length > 0) {
        warnings.push(`有 ${evaluation.unknown.length} 间教室因记录异常标为“无法判断”。`);
      }
    }
    if (query.includePersonalTimetable) {
      if (personalTimetable.status === 'not_attached') {
        warnings.push('未连接科大校园工作台的只读课表；本次未检查个人课表冲突。');
      } else if (personalTimetable.status === 'not_connected') {
        warnings.push('未登录学校账号或未连接校园工作台会话；本次未检查个人课表冲突。');
      } else if (personalTimetable.status === 'unavailable') {
        warnings.push('读取个人课表失败；本次未检查个人课表冲突。');
      } else if (personalTimetable.status === 'ok') {
        if (!personalTimetable.complete) warnings.push('个人课表快照不完整，冲突检查可能不完整。');
        if (personalTimetable.unmatchedCount > 0) {
          warnings.push(`有 ${personalTimetable.unmatchedCount} 门个人课程未能定位到目录教室，未计入冲突。`);
        }
      }
    }
    return warnings;
  }

  async function query(rawInput = {}) {
    const query = validateQueryInput(rawInput, now());
    let liveData = null;
    let liveFailure = null;

    if (query.mode !== 'import') {
      try {
        liveData = await official.fetchDate(query.date);
      } catch (error) {
        liveFailure = describeOfficialFailure(error);
        if (query.mode === 'official') {
          throw new UpstreamUnavailableError(liveFailure.message, liveFailure.code);
        }
      }
    }

    let sourceKind;
    let evaluation;
    let coverage;
    let source;
    let counts = null;
    let occupancyComplete;
    let importWarnings = [];

    if (liveData) {
      sourceKind = 'official';
      evaluation = evaluateAvailability({
        query,
        events: liveData.events,
        unusableRooms: liveData.unusableRooms
      });
      coverage = officialCoverage();
      counts = liveData.counts;
      occupancyComplete = counts.unlocated === 0 && counts.invalidEvents === 0;
      source = {
        kind: 'official',
        label: '官方公开查询 · 按公开记录推断',
        live: true,
        fetchedAt: liveData.fetchedAt,
        endpoint: liveData.sourceUrl,
        lookupUrl: OFFICIAL_LOOKUP_URL,
        fallback: false,
        liveError: null
      };
    } else {
      sourceKind = 'import';
      const imported = store.get();
      if (!imported) {
        const prefix = liveFailure ? `${liveFailure.message}；` : '';
        throw new UpstreamUnavailableError(`${prefix}尚未导入课表文件，无法给出空闲结果。`, liveFailure?.code ?? 'no_import');
      }
      try {
        const importedResult = buildImportedQuery({ importData: imported, query });
        evaluation = {
          empty: importedResult.empty,
          occupied: importedResult.occupied,
          unknown: importedResult.unknown,
          total: importedResult.total
        };
        coverage = importedResult.coverage;
        importWarnings = importedResult.warnings;
        occupancyComplete = coverage.complete === true;
      } catch (error) {
        if (error instanceof ClassroomInputError) {
          if (query.mode === 'import') throw error;
          throw new UpstreamUnavailableError(`${liveFailure?.message ?? '官方查询暂不可用'}；${error.message}`, 'import_coverage');
        }
        throw error;
      }
      source = {
        kind: 'import',
        label: coverage.complete ? '导入课表 · 有限覆盖' : '导入课表 · 仅占用记录',
        live: false,
        fetchedAt: new Date(imported.importedAt).toISOString(),
        fileName: imported.fileName,
        lookupUrl: OFFICIAL_LOOKUP_URL,
        fallback: Boolean(liveFailure),
        liveError: liveFailure?.message ?? null
      };
      counts = {
        events: imported.entries.filter((entry) => entry.date === query.date).length,
        importedEntries: imported.entries.length
      };
    }

    const timetable = await readPersonalTimetable(query);
    const personal = applyPersonalTimetable({
      query,
      empty: evaluation.empty,
      occupied: evaluation.occupied,
      timetable
    });
    const empty = personal.empty;
    const conflicts = personal.conflicts;
    const personalTimetable = personal.personalTimetable;
    const warnings = buildWarnings({
      query,
      sourceKind,
      evaluation,
      counts: counts ?? { unlocated: 0, invalidEvents: 0 },
      personalTimetable,
      importWarnings
    });
    if (sourceKind === 'import' && liveFailure) {
      warnings.unshift(`${liveFailure.message}，已改用导入课表。`);
    }

    return {
      state: 'ok',
      source,
      query: {
        date: query.date,
        weekday: query.weekday,
        campus: query.campus,
        building: query.building,
        startTime: query.startTime,
        endTime: query.endTime,
        minSeats: query.minSeats,
        keyword: query.keyword,
        excludePersonalConflicts: query.excludePersonalConflicts,
        mode: query.mode
      },
      rooms: empty,
      occupied: evaluation.occupied,
      conflicts,
      unknown: evaluation.unknown,
      counts: {
        candidates: evaluation.total,
        empty: empty.length,
        occupied: evaluation.occupied.length,
        conflicts: conflicts.length,
        unknown: evaluation.unknown.length,
        excludedByPersonalTimetable: conflicts.length
      },
      complete: occupancyComplete,
      inferred: sourceKind === 'official',
      coverage,
      personalTimetable,
      warnings,
      officialLookupUrl: OFFICIAL_LOOKUP_URL,
      timezone: 'Asia/Shanghai',
      checkedAt: new Date(now()).toISOString()
    };
  }

  function importTimetable(data = {}) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ClassroomInputError('导入请求格式无效');
    if (typeof data.text !== 'string') throw new ClassroomInputError('缺少课表文件内容');
    const fileName = typeof data.fileName === 'string' ? data.fileName.slice(0, 120) : '';
    const imported = parseTimetableImport(data.text, { fileName, now: now() });
    store.set(imported);
    return {
      status: status(),
      imported: summarizeImport(imported)
    };
  }

  function clearImport() {
    store.clear();
    return { status: status() };
  }

  return { status, query, importTimetable, clearImport };
}

export { ClassroomInputError, UpstreamUnavailableError };
