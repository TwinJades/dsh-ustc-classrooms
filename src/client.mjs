import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CAMPUS,
  LOOKUP_URL,
  classroomDefaults,
  classroomsApi,
  formatDateLabel,
  formatShanghaiClock,
  importSummaryText,
  safeLookupUrl
} from './client-api.mjs';

const UI_REGISTRY_SYMBOL = Symbol.for('dsh-ustc-campus.ui.v1');
const STYLE_ID = 'ustc-classrooms-styles';
const h = React.createElement;

const STYLES = `
.ucl-card {
  background: var(--uc-theme-panel, var(--md-sys-color-surface-container-low, Canvas));
  color: var(--md-sys-color-on-surface, CanvasText);
  border: 1px solid var(--md-sys-color-outline-variant, GrayText);
  border-radius: var(--md-sys-shape-corner-large, 16px);
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  container-type: inline-size;
  font-family: var(--md-ref-typeface-plain, system-ui, sans-serif);
}
.ucl-card *, .ucl-card *::before, .ucl-card *::after { box-sizing: border-box; }
.ucl-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.ucl-title { margin: 0; font-size: 1.35rem; line-height: 1.3; font-weight: 600; letter-spacing: 0; }
.ucl-muted { color: var(--md-sys-color-on-surface-variant, GrayText); margin: 0; }
.ucl-small { color: var(--md-sys-color-on-surface-variant, GrayText); font-size: 0.875rem; line-height: 1.5; margin: 0; }
.ucl-link { color: var(--md-sys-color-primary, LinkText); font-weight: 500; text-decoration: none; }
.ucl-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.ucl-link:focus-visible, .ucl-btn:focus-visible, .ucl-input:focus-visible, .ucl-file:focus-visible,
.ucl-check:focus-visible, .ucl-table-wrap:focus-visible, summary:focus-visible {
  outline: 3px solid var(--md-sys-color-primary, Highlight);
  outline-offset: 2px;
}
.ucl-form { display: flex; flex-direction: column; gap: 12px; margin: 0; }
.ucl-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr)); gap: 12px; align-items: end; }
.ucl-grid--wide { grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); }
.ucl-field { display: flex; flex-direction: column; gap: 5px; min-inline-size: 0; }
.ucl-field label { font-size: 0.875rem; font-weight: 600; color: var(--md-sys-color-on-surface, CanvasText); }
.ucl-input {
  font: inherit;
  font-size: 1rem;
  line-height: 1.3;
  min-height: 48px;
  inline-size: 100%;
  padding: 8px 11px;
  border: 1px solid var(--md-sys-color-outline, GrayText);
  border-radius: var(--md-sys-shape-corner-small, 8px);
  background: var(--md-sys-color-surface-container-lowest, Canvas);
  color: var(--md-sys-color-on-surface, CanvasText);
  accent-color: var(--md-sys-color-primary, Highlight);
}
.ucl-input:user-invalid { border-color: var(--md-sys-color-error, Mark); }
.ucl-check-row { display: flex; align-items: flex-start; gap: 8px; min-height: 48px; padding-block: 4px; }
.ucl-check { inline-size: 20px; block-size: 20px; margin: 3px 0 0; accent-color: var(--md-sys-color-primary, Highlight); flex: 0 0 auto; }
.ucl-check-row label { font-size: 0.95rem; line-height: 1.45; cursor: pointer; }
.ucl-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.ucl-spacer { flex: 1 1 auto; }
.ucl-btn {
  font: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  min-height: 48px;
  padding: 8px 18px;
  border-radius: var(--md-sys-shape-corner-full, 999px);
  border: 1px solid transparent;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.ucl-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.ucl-btn--filled { background: var(--md-sys-color-primary, Highlight); color: var(--md-sys-color-on-primary, Canvas); }
.ucl-btn--tonal { background: var(--md-sys-color-secondary-container, Canvas); color: var(--md-sys-color-on-secondary-container, CanvasText); }
.ucl-btn--outlined { background: transparent; color: var(--md-sys-color-primary, LinkText); border-color: var(--md-sys-color-outline, GrayText); }
.ucl-btn--text { background: transparent; color: var(--md-sys-color-primary, LinkText); padding-inline: 12px; }
.ucl-btn--sm { min-height: 40px; padding: 6px 14px; font-size: 0.875rem; }
.ucl-badge {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 3px 10px;
  border-radius: var(--md-sys-shape-corner-full, 999px);
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
}
.ucl-badge--primary { background: var(--md-sys-color-primary-container, Canvas); color: var(--md-sys-color-on-primary-container, CanvasText); }
.ucl-badge--secondary { background: var(--md-sys-color-secondary-container, Canvas); color: var(--md-sys-color-on-secondary-container, CanvasText); }
.ucl-badge--tertiary { background: var(--md-sys-color-tertiary-container, Canvas); color: var(--md-sys-color-on-tertiary-container, CanvasText); }
.ucl-badge--success { background: var(--md-sys-color-success-container, Canvas); color: var(--md-sys-color-on-success-container, CanvasText); }
.ucl-badge--warning { background: var(--md-sys-color-warning-container, Canvas); color: var(--md-sys-color-on-warning-container, CanvasText); }
.ucl-badge--error { background: var(--md-sys-color-error-container, Canvas); color: var(--md-sys-color-on-error-container, CanvasText); }
.ucl-badge--neutral { background: var(--md-sys-color-surface-container-high, Canvas); color: var(--md-sys-color-on-surface-variant, CanvasText); }
.ucl-banner {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  padding: 10px 12px;
  border-radius: var(--md-sys-shape-corner-medium, 12px);
  font-size: 0.9rem;
  line-height: 1.5;
  margin: 0;
}
.ucl-banner-label { font-weight: 700; }
.ucl-banner--info { background: var(--md-sys-color-surface-container-high, Canvas); color: var(--md-sys-color-on-surface, CanvasText); }
.ucl-banner--warning { background: var(--md-sys-color-warning-container, Canvas); color: var(--md-sys-color-on-warning-container, CanvasText); }
.ucl-banner--error { background: var(--md-sys-color-error-container, Canvas); color: var(--md-sys-color-on-error-container, CanvasText); }
.ucl-notice { display: flex; flex-direction: column; gap: 8px; }
.ucl-result { display: flex; flex-direction: column; gap: 10px; }
.ucl-result-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.ucl-result-meta p { margin: 0; }
.ucl-table-wrap {
  overflow: auto;
  max-inline-size: 100%;
  max-block-size: min(540px, 72vh);
  border: 1px solid var(--md-sys-color-outline-variant, GrayText);
  border-radius: var(--md-sys-shape-corner-medium, 12px);
  container-type: inline-size;
  container-name: ucl-table;
  background: var(--md-sys-color-surface-container-lowest, Canvas);
}
.ucl-table { inline-size: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.93rem; }
.ucl-table caption { text-align: start; padding: 10px 12px; font-weight: 600; color: var(--md-sys-color-on-surface, CanvasText); border-bottom: 1px solid var(--md-sys-color-outline-variant, GrayText); }
.ucl-table th, .ucl-table td { padding: 10px 12px; text-align: start; border-bottom: 1px solid var(--md-sys-color-outline-variant, GrayText); vertical-align: top; }
.ucl-table thead { position: sticky; inset-block-start: 0; z-index: 2; background: var(--md-sys-color-surface-container-high, Canvas); }
.ucl-table thead th { font-size: 0.82rem; font-weight: 700; color: var(--md-sys-color-on-surface-variant, GrayText); white-space: nowrap; }
.ucl-table tbody th { font-weight: 700; white-space: nowrap; position: sticky; inset-inline-start: 0; z-index: 1; background: var(--md-sys-color-surface-container-lowest, Canvas); }
.ucl-table tbody tr:last-child th, .ucl-table tbody tr:last-child td { border-bottom: 0; }
.ucl-table .ucl-num { font-variant-numeric: tabular-nums; }
.ucl-import { border: 1px solid var(--md-sys-color-outline-variant, GrayText); border-radius: var(--md-sys-shape-corner-medium, 12px); padding: 10px 12px; }
.ucl-import > summary { cursor: pointer; font-weight: 600; min-height: 32px; display: flex; align-items: center; }
.ucl-import-body { display: flex; flex-direction: column; gap: 10px; padding-top: 10px; }
.ucl-import-row { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; }
.ucl-file { font: inherit; font-size: 0.9rem; max-inline-size: 100%; min-height: 48px; padding: 8px 0; color: var(--md-sys-color-on-surface, CanvasText); }
.ucl-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 0.8rem; line-height: 1.5; margin: 0; padding: 8px 10px; border-radius: var(--md-sys-shape-corner-small, 8px); background: var(--md-sys-color-surface-container-high, Canvas); color: var(--md-sys-color-on-surface, CanvasText); overflow-x: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.ucl-footnote { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
@container ucl-table (width < 640px) {
  .ucl-table, .ucl-table thead, .ucl-table tbody, .ucl-table tr, .ucl-table th, .ucl-table td { display: block; }
  .ucl-table { inline-size: 100%; }
  .ucl-table thead { display: none; }
  .ucl-table caption {
    display: block;
    inline-size: auto;
    border-bottom: 1px solid var(--md-sys-color-outline-variant, GrayText);
    overflow-wrap: anywhere;
  }
  .ucl-table tbody tr { margin-block-end: 12px; border: 1px solid var(--md-sys-color-outline-variant, GrayText); border-radius: var(--md-sys-shape-corner-medium, 12px); overflow: clip; }
  .ucl-table tbody tr:last-child { margin-block-end: 0; }
  .ucl-table tbody th { position: sticky; inset-block-start: 0; inset-inline-start: auto; z-index: 2; border-bottom: 1px solid var(--md-sys-color-outline-variant, GrayText); padding-block: 10px; }
  .ucl-table tbody td { display: flex; gap: 12px; justify-content: space-between; border-bottom: 1px solid var(--md-sys-color-outline-variant, GrayText); }
  .ucl-table tbody tr td:last-child { border-bottom: 0; }
  .ucl-table tbody td::before { content: attr(data-label) "："; color: var(--md-sys-color-on-surface-variant, GrayText); font-size: 0.82rem; font-weight: 600; flex: 0 0 auto; }
  .ucl-table tbody td > span { text-align: end; overflow-wrap: anywhere; }
}
`;

export function ensureStyles(doc = globalThis.document) {
  if (!doc?.head) return () => {};
  if (doc.getElementById(STYLE_ID)) return () => {};
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  doc.head.appendChild(style);
  return () => {
    try { style.remove(); } catch { /* ignore */ }
  };
}

function ActionButton({ kit, variant = 'tonal', size = 'sm', type = 'button', children, ...rest }) {
  const MdButton = kit?.MdButton;
  if (typeof MdButton === 'function') {
    return h(MdButton, { variant, size, type, ...rest }, children);
  }
  return h('button', { type, className: `ucl-btn ucl-btn--${variant} ucl-btn--${size}`, ...rest }, children);
}

function Badge({ kit, tone = 'neutral', children }) {
  const MdBadge = kit?.MdBadge;
  if (typeof MdBadge === 'function') return h(MdBadge, { tone }, children);
  return h('span', { className: `ucl-badge ucl-badge--${tone}` }, children);
}

function Banner({ kit, tone = 'info', children }) {
  const label = tone === 'error' ? '查询失败' : tone === 'warning' ? '注意' : '说明';
  const content = h(React.Fragment, null, h('strong', { className: 'ucl-banner-label' }, `${label}：`), h('span', null, children));
  const MdStatusBanner = kit?.MdStatusBanner;
  if (typeof MdStatusBanner === 'function') return h(MdStatusBanner, { tone }, content);
  return h('div', { className: `ucl-banner ucl-banner--${tone}`, role: tone === 'error' ? 'alert' : 'status' }, content);
}

function LookupLink({ kit, href, children }) {
  const url = safeLookupUrl(href || LOOKUP_URL);
  const SafeLink = kit?.SafeLink;
  if (typeof SafeLink === 'function') return h(SafeLink, { href: url }, children);
  return h('a', { className: 'ucl-link', href: url, target: '_blank', rel: 'noopener noreferrer' }, children);
}

function PersonalTimetableNote({ personalTimetable, excludePersonalConflicts }) {
  if (!personalTimetable) return null;
  const { status, conflictCount = 0, complete } = personalTimetable;
  let text;
  if (status === 'ok') {
    if (conflictCount > 0) {
      text = `个人课表：发现 ${conflictCount} 间空闲教室与你的课程冲突${excludePersonalConflicts ? '，已隐藏' : '，仍在列表中标注'}。`;
    } else {
      text = '个人课表：未发现与空闲教室的冲突。';
    }
    if (!complete) text += '（课表快照不完整，冲突检查可能不完整）';
  } else if (status === 'not_attached') {
    text = '个人课表：未连接科大校园工作台，未检查冲突（不影响公开查询）。';
  } else if (status === 'not_connected') {
    text = '个人课表：未登录学校账号，未检查冲突（不影响公开查询）。';
  } else if (status === 'unavailable') {
    text = '个人课表：读取失败，本次未检查冲突。';
  } else {
    text = '个人课表：未检查冲突。';
  }
  return h('p', { className: 'ucl-small' }, text);
}

function RoomTable({ result, title }) {
  const rows = result.rooms ?? [];
  if (rows.length === 0) return null;
  return h('div', { className: 'ucl-table-wrap', tabIndex: 0, role: 'region', 'aria-label': title },
    h('table', { className: 'ucl-table' },
      h('caption', null, title),
      h('thead', null,
        h('tr', null,
          h('th', { scope: 'col' }, '教室'),
          h('th', { scope: 'col' }, '教学楼'),
          h('th', { scope: 'col' }, '楼层'),
          h('th', { scope: 'col' }, '座位'),
          h('th', { scope: 'col' }, '类型'),
          h('th', { scope: 'col' }, '状态')
        )
      ),
      h('tbody', null, rows.map((room) => {
        const conflicts = Array.isArray(room.personalConflicts) ? room.personalConflicts : [];
        const statusText = conflicts.length
          ? `与个人课表冲突：${conflicts.map((item) => `${item.title} ${item.start}–${item.end}`).join('；')}`
          : result.source?.kind === 'import'
            ? '按导入记录推断空闲'
            : '按公开记录推断空闲';
        return h('tr', { key: room.code },
          h('th', { scope: 'row' }, room.name),
          h('td', { 'data-label': '教学楼' }, h('span', null, room.buildingName)),
          h('td', { 'data-label': '楼层' }, h('span', { className: 'ucl-num' }, `${room.floor} 层`)),
          h('td', { 'data-label': '座位' }, h('span', { className: 'ucl-num' }, room.seats)),
          h('td', { 'data-label': '类型' }, h('span', null, room.roomTypeName)),
          h('td', { 'data-label': '状态' }, h('span', null, statusText))
        );
      }))
    )
  );
}

function ResultView({ result, kit, buildings }) {
  const q = result.query ?? {};
  const buildingName = q.building
    ? buildings.find((building) => building.code === q.building)?.name ?? q.building
    : '';
  const scopeText = `${formatDateLabel(q.date)} ${q.startTime}–${q.endTime} · ${q.campus}${buildingName ? ` · ${buildingName}` : ''}`;
  const source = result.source ?? {};
  const sourceTone = source.kind === 'official' ? 'primary' : source.fallback ? 'warning' : 'neutral';
  const counts = result.counts ?? {};
  const unknownCount = Array.isArray(result.unknown) ? result.unknown.length : (counts.unknown ?? 0);
  const conflictCount = Array.isArray(result.conflicts) ? result.conflicts.length : (counts.conflicts ?? 0);
  const roomCount = Array.isArray(result.rooms) ? result.rooms.length : 0;
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const tableTitle = `${scopeText} · 推断空闲 ${roomCount} 间`;
  return h('section', { className: 'ucl-result', 'aria-label': '空闲教室查询结果', 'aria-busy': false },
    h('div', { className: 'ucl-result-meta', 'aria-live': 'polite' },
      h(Badge, { kit, tone: sourceTone }, source.label ?? '查询结果'),
      h('p', { className: 'ucl-small' }, scopeText),
      h('p', { className: 'ucl-small' },
        `推断空闲 ${roomCount} 间 · 已占用 ${counts.occupied ?? 0} 间 · 无法判断 ${unknownCount} 间`
      )
    ),
    h('div', { className: 'ucl-footnote' },
      h('span', { className: 'ucl-small' }, source.kind === 'import'
        ? `导入数据${result.complete ? '（有限覆盖）' : '（仅占用记录）'}${source.fileName ? `：${source.fileName}` : ''}`
        : '官方公开数据，按公开使用记录推断'),
      h('span', { className: 'ucl-small' }, `查询时间：${formatShanghaiClock(result.checkedAt)}（北京时间）`),
      h(LookupLink, { kit, href: result.officialLookupUrl }, '对照学校官方教室查询')
    ),
    warnings.map((warning, index) => h(Banner, { key: index, kit, tone: 'warning' }, warning)),
    h(PersonalTimetableNote, {
      personalTimetable: result.personalTimetable,
      excludePersonalConflicts: q.excludePersonalConflicts !== false
    }),
    roomCount > 0
      ? h(RoomTable, { result, title: tableTitle })
      : h(Banner, { kit, tone: unknownCount > 0 || !result.complete ? 'warning' : 'info' },
        unknownCount > 0
          ? `没有可确认空闲的教室；有 ${unknownCount} 间教室无法判断（记录时间异常或不在导入覆盖范围）。`
          : '该时段与筛选条件下没有推断空闲的教室。'),
    conflictCount > 0 && q.excludePersonalConflicts !== false
      ? h('p', { className: 'ucl-small' },
        `另有 ${conflictCount} 间推断空闲的教室与个人课表冲突，已按「避开个人课表冲突」隐藏；取消勾选可重新查询查看。`
      )
      : null,
    unknownCount > 0 && roomCount > 0
      ? h('p', { className: 'ucl-small' }, `另有 ${unknownCount} 间教室无法判断（公开记录时间异常或缺少覆盖），未列为空闲。`)
      : null
  );
}

export function ClassroomsCard({
  active = true,
  accountVersion,
  recoveryVersion,
  kit
}) {
  const uid = useId();
  const fileInputRef = useRef(null);
  const queryControllerRef = useRef(null);
  const importControllerRef = useRef(null);
  const querySeqRef = useRef(0);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [statusNonce, setStatusNonce] = useState(0);
  const [form, setForm] = useState(() => ({
    campus: DEFAULT_CAMPUS,
    building: '',
    minSeats: '',
    keyword: '',
    mode: 'auto',
    excludePersonalConflicts: true,
    ...classroomDefaults()
  }));
  const [busy, setBusy] = useState(false);
  const [queryError, setQueryError] = useState('');
  const [result, setResult] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [importNotice, setImportNotice] = useState('');

  const campuses = status?.catalog?.campuses ?? [];
  const currentCampus = useMemo(
    () => campuses.find((campus) => campus.campus === form.campus) ?? campuses[0] ?? null,
    [campuses, form.campus]
  );
  const buildings = currentCampus?.buildings ?? [];

  useEffect(() => {
    if (active === false) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    classroomsApi('status', {}, controller.signal).then((next) => {
      if (cancelled) return;
      setStatus(next);
      setStatusError('');
      setForm((prev) => {
        const options = next?.catalog?.campuses ?? [];
        const campus = options.some((item) => item.campus === prev.campus)
          ? prev.campus
          : options[0]?.campus ?? prev.campus;
        const availableBuildings = options.find((item) => item.campus === campus)?.buildings ?? [];
        const building = availableBuildings.some((item) => item.code === prev.building) ? prev.building : '';
        const mode = !next?.import?.present && prev.mode === 'import' ? 'auto' : prev.mode;
        return { ...prev, campus, building, mode };
      });
    }).catch((error) => {
      if (cancelled || error?.name === 'AbortError') return;
      setStatusError(error?.message || '读取空闲教室服务状态失败');
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active, accountVersion, recoveryVersion, statusNonce]);

  useEffect(() => {
    setResult(null);
    setQueryError('');
  }, [accountVersion, recoveryVersion]);

  useEffect(() => () => {
    querySeqRef.current += 1;
    queryControllerRef.current?.abort();
    importControllerRef.current?.abort();
  }, []);

  const updateField = useCallback((name, value) => {
    setForm((prev) => {
      if (name === 'campus') {
        return { ...prev, campus: value, building: '' };
      }
      return { ...prev, [name]: value };
    });
  }, []);

  const handleQuery = useCallback(async (event) => {
    event.preventDefault();
    if (busy) return;
    const seq = ++querySeqRef.current;
    queryControllerRef.current?.abort();
    const controller = new AbortController();
    queryControllerRef.current = controller;
    setBusy(true);
    setQueryError('');
    setResult(null);
    try {
      const payload = {
        campus: form.campus,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        mode: form.mode,
        excludePersonalConflicts: form.excludePersonalConflicts
      };
      if (form.building) payload.building = form.building;
      if (form.minSeats !== '') payload.minSeats = Number(form.minSeats);
      if (form.keyword.trim()) payload.keyword = form.keyword.trim();
      const value = await classroomsApi('query', payload, controller.signal);
      if (controller.signal.aborted || seq !== querySeqRef.current) return;
      setResult(value);
    } catch (error) {
      if (controller.signal.aborted || seq !== querySeqRef.current || error?.name === 'AbortError') return;
      setQueryError(error?.message || '查询空闲教室失败');
    } finally {
      if (seq === querySeqRef.current) setBusy(false);
    }
  }, [busy, form]);

  const handleFileChange = useCallback((event) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setImportError('');
    setImportNotice('');
  }, []);

  const handleImport = useCallback(async () => {
    if (!selectedFile || importBusy) return;
    if (selectedFile.size > 512 * 1024) {
      setImportError('课表文件不能超过 512 KB。');
      return;
    }
    importControllerRef.current?.abort();
    const controller = new AbortController();
    importControllerRef.current = controller;
    setImportBusy(true);
    setImportError('');
    setImportNotice('');
    try {
      const text = await selectedFile.text();
      const value = await classroomsApi('import-timetable', {
        text,
        fileName: selectedFile.name
      }, controller.signal);
      if (controller.signal.aborted) return;
      setStatus(value.status);
      const summary = value.imported;
      setImportNotice(summary.coverage.complete
        ? `已导入「${summary.fileName || '课表文件'}」：覆盖 ${summary.coverage.roomCount} 间教室、${summary.coverage.from} 至 ${summary.coverage.through}，共 ${summary.entryCount} 条记录。仅能判断这些教室，其他教室未知。`
        : `已导入「${summary.fileName || '课表文件'}」：仅含 ${summary.entryCount} 条占用记录，未声明完整覆盖，不能据此证明教室空闲。`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setResult(null);
      setQueryError('');
    } catch (error) {
      if (controller.signal.aborted || error?.name === 'AbortError') return;
      setImportError(error?.message || '导入课表文件失败');
    } finally {
      if (!controller.signal.aborted) setImportBusy(false);
    }
  }, [importBusy, selectedFile]);

  const handleClearImport = useCallback(async () => {
    if (importBusy) return;
    importControllerRef.current?.abort();
    const controller = new AbortController();
    importControllerRef.current = controller;
    setImportBusy(true);
    setImportError('');
    setImportNotice('');
    try {
      const value = await classroomsApi('clear-import', {}, controller.signal);
      if (controller.signal.aborted) return;
      setStatus(value.status);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setImportNotice('已清除本机导入的课表文件。');
      setResult(null);
      setQueryError('');
      setForm((prev) => ({ ...prev, mode: prev.mode === 'import' ? 'auto' : prev.mode }));
    } catch (error) {
      if (controller.signal.aborted || error?.name === 'AbortError') return;
      setImportError(error?.message || '清除导入课表失败');
    } finally {
      if (!controller.signal.aborted) setImportBusy(false);
    }
  }, [importBusy]);

  const importInfo = status?.import ?? { present: false };
  const importPresent = importInfo.present === true;
  const fileId = `ucl-file-${uid}`;
  const importHelpId = `ucl-import-help-${uid}`;
  const campusId = `ucl-campus-${uid}`;
  const dateId = `ucl-date-${uid}`;
  const startId = `ucl-start-${uid}`;
  const endId = `ucl-end-${uid}`;
  const buildingId = `ucl-building-${uid}`;
  const minSeatsId = `ucl-seats-${uid}`;
  const keywordId = `ucl-keyword-${uid}`;
  const modeId = `ucl-mode-${uid}`;
  const conflictId = `ucl-conflict-${uid}`;
  const formTitleId = `ucl-form-title-${uid}`;

  return h('section', { className: 'ucl-card', 'aria-labelledby': formTitleId },
    h('div', { className: 'ucl-head' },
      h('h2', { id: formTitleId, className: 'ucl-title' }, '空闲教室'),
      h(Badge, { kit, tone: 'neutral' }, '公开数据 · 无需登录')
    ),
    h('p', { className: 'ucl-muted' },
      '按校区与时间查询公开教室使用记录，并可选择避开校园工作台中的个人课表冲突。空闲结果由公开记录推断，不代表教室可预约或已获使用许可。'
    ),
    h('p', { className: 'ucl-small' },
      '官方数据来源：',
      h(LookupLink, { kit, href: status?.official?.lookupUrl || LOOKUP_URL }, '学校官方教室使用情况查询'),
      '。只读取公开数据与校园工作台只读课表，不读取或保存任何凭据。'
    ),
    statusError && !status
      ? h('div', { className: 'ucl-notice' },
        h(Banner, { kit, tone: 'error' }, statusError),
        h('div', { className: 'ucl-actions' },
          h(ActionButton, { kit, variant: 'tonal', onClick: () => setStatusNonce((value) => value + 1) }, '重试读取服务状态'),
          h(LookupLink, { kit, href: LOOKUP_URL }, '直接访问官方查询页')
        )
      )
      : null,
    !status && !statusError
      ? h('p', { className: 'ucl-muted' }, '正在读取空闲教室服务状态…')
      : null,
    status
      ? h(React.Fragment, null,
        statusError ? h(Banner, { kit, tone: 'warning' }, statusError) : null,
        status.importIssue ? h(Banner, { kit, tone: 'warning' }, status.importIssue) : null,
        h('search', null,
          h('form', { className: 'ucl-form', onSubmit: handleQuery, 'aria-labelledby': formTitleId },
            h('div', { className: 'ucl-grid' },
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: campusId }, '校区'),
                h('select', {
                  id: campusId, name: 'campus', className: 'ucl-input', required: true,
                  value: form.campus, onChange: (event) => updateField('campus', event.target.value)
                }, campuses.map((item) => h('option', { key: item.campus, value: item.campus }, item.campus)))
              ),
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: dateId }, '日期'),
                h('input', {
                  id: dateId, name: 'date', className: 'ucl-input', type: 'date', required: true,
                  value: form.date, onChange: (event) => updateField('date', event.target.value)
                })
              ),
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: startId }, '开始时间'),
                h('input', {
                  id: startId, name: 'startTime', className: 'ucl-input', type: 'time', required: true, step: 300,
                  value: form.startTime, onChange: (event) => updateField('startTime', event.target.value)
                })
              ),
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: endId }, '结束时间'),
                h('input', {
                  id: endId, name: 'endTime', className: 'ucl-input', type: 'time', required: true, step: 300,
                  value: form.endTime, onChange: (event) => updateField('endTime', event.target.value)
                })
              )
            ),
            h('div', { className: 'ucl-grid ucl-grid--wide' },
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: buildingId }, '教学楼'),
                h('select', {
                  id: buildingId, name: 'building', className: 'ucl-input',
                  value: form.building, onChange: (event) => updateField('building', event.target.value)
                },
                  h('option', { value: '' }, '全部教学楼'),
                  buildings.map((building) => h('option', { key: building.code, value: building.code }, building.name))
                )
              ),
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: minSeatsId }, '最少座位数'),
                h('input', {
                  id: minSeatsId, name: 'minSeats', className: 'ucl-input', type: 'number',
                  min: 0, max: 2000, step: 10, inputMode: 'numeric', placeholder: '不限',
                  value: form.minSeats, onChange: (event) => updateField('minSeats', event.target.value)
                })
              ),
              h('div', { className: 'ucl-field' },
                h('label', { htmlFor: keywordId }, '关键词（可选）'),
                h('input', {
                  id: keywordId, name: 'keyword', className: 'ucl-input', type: 'search', maxLength: 60,
                  placeholder: '如 3C、多媒体', autoComplete: 'off', spellCheck: false,
                  value: form.keyword, onChange: (event) => updateField('keyword', event.target.value)
                })
              ),
              importPresent
                ? h('div', { className: 'ucl-field' },
                  h('label', { htmlFor: modeId }, '数据来源'),
                  h('select', {
                    id: modeId, name: 'mode', className: 'ucl-input',
                    value: form.mode, onChange: (event) => updateField('mode', event.target.value)
                  },
                    h('option', { value: 'auto' }, '自动（官方优先）'),
                    h('option', { value: 'official' }, '仅官方实时'),
                    h('option', { value: 'import' }, '仅导入课表')
                  )
                )
                : null
            ),
            h('div', { className: 'ucl-check-row' },
              h('input', {
                id: conflictId, name: 'excludePersonalConflicts', className: 'ucl-check', type: 'checkbox',
                checked: form.excludePersonalConflicts,
                onChange: (event) => updateField('excludePersonalConflicts', event.target.checked)
              }),
              h('label', { htmlFor: conflictId }, '避开个人课表冲突（可选；需登录校园工作台学校账号，未连接时仍可查询公开数据）')
            ),
            h('div', { className: 'ucl-actions' },
              h(ActionButton, { kit, type: 'submit', variant: 'filled', size: 'sm', disabled: busy },
                busy ? '查询中…' : '查询空闲教室'
              ),
              h('span', { className: 'ucl-small' },
                status.school?.connected ? '学校账号已连接，将检查个人课表冲突。' : '学校账号未连接：仍可查询公开教室使用记录。'
              )
            )
          )
        ),
        queryError
          ? h('div', { className: 'ucl-notice' },
            h(Banner, { kit, tone: 'error' }, queryError),
            h('p', { className: 'ucl-small' },
              '没有把失败当作空闲；可核对条件后重试、导入课表文件，或直接查看',
              h(LookupLink, { kit, href: status.official?.lookupUrl }, '学校官方教室查询'),
              '。'
            )
          )
          : null,
        result ? h(ResultView, { result, kit, buildings }) : null,
        h('details', { className: 'ucl-import' },
          h('summary', null, '离线导入课表（官方查询不可用时的有限回退）'),
          h('div', { className: 'ucl-import-body' },
            h('p', { className: 'ucl-small', id: importHelpId },
              '当前：', importSummaryText(importInfo)
            ),
            h('p', { className: 'ucl-small' },
              '仅能判断覆盖率清单内的教室；未列入清单的教室状态未知，不代表空闲。导入文件只保存在本机校园工作台配置目录，不会上传到学校。'
            ),
            h('label', { htmlFor: fileId, className: 'ucl-small' }, '选择课表文件（.json / .csv，最大 512 KB）'),
            h('div', { className: 'ucl-import-row' },
              h('input', {
                id: fileId, ref: fileInputRef, className: 'ucl-file', type: 'file',
                accept: '.json,.csv,application/json,text/csv', 'aria-describedby': importHelpId,
                onChange: handleFileChange
              }),
              h(ActionButton, { kit, variant: 'tonal', onClick: handleImport, disabled: importBusy || !selectedFile },
                importBusy ? '处理中…' : '导入课表'
              ),
              importPresent
                ? h(ActionButton, { kit, variant: 'outlined', onClick: handleClearImport, disabled: importBusy }, '清除导入')
                : null
            ),
            selectedFile
              ? h('p', { className: 'ucl-small' }, `待导入：${selectedFile.name}（${Math.max(1, Math.ceil(selectedFile.size / 1024))} KB）`)
              : null,
            h('p', { className: 'ucl-small' },
              'JSON：version 为 1；coverage 含 from、through、rooms；entries 每项含 date、room、start、end、title。'
            ),
            h('pre', { className: 'ucl-code' },
              '{"version":1,"coverage":{"from":"2026-12-21","through":"2026-12-25","rooms":["1101","3C102"]},"entries":[{"date":"2026-12-21","room":"1101","start":"08:00","end":"09:35","title":"课程"}]}'
            ),
            h('p', { className: 'ucl-small' },
              'CSV：表头 date,room,start,end,title；可加注释行声明完整覆盖：# coverage-from=2026-12-21、# coverage-through=2026-12-25、# coverage-rooms=1101;3C102。没有覆盖声明的 CSV 仅用于识别占用，不能证明空闲。'
            ),
            importNotice ? h(Banner, { kit, tone: 'info' }, importNotice) : null,
            importError ? h(Banner, { kit, tone: 'error' }, importError) : null
          )
        )
      )
      : null
  );
}

function tryMount() {
  const ui = globalThis[UI_REGISTRY_SYMBOL];
  if (!ui || typeof ui.registerServiceCard !== 'function') return null;
  return ui.registerServiceCard({
    id: 'ustc-classrooms',
    pluginId: 'dsh-ustc-classrooms',
    title: '空闲教室',
    area: 'main',
    order: 56,
    Component: ClassroomsCard
  });
}

export const inject = [];

export function apply(ctx) {
  const mount = () => {
    const removeStyles = ensureStyles();
    let disposeCard = null;
    let timer = null;
    let attempts = 0;

    const attempt = () => {
      disposeCard = tryMount();
      return Boolean(disposeCard);
    };

    if (!attempt()) {
      timer = setInterval(() => {
        attempts += 1;
        if (attempt() || attempts >= 300) {
          clearInterval(timer);
          timer = null;
        }
      }, 100);
      timer.unref?.();
    }

    return () => {
      clearInterval(timer);
      try { disposeCard?.(); } catch { /* ignore UI cleanup failures */ }
      removeStyles();
    };
  };

  if (typeof ctx?.effect === 'function') {
    ctx.effect(mount);
  } else {
    return mount();
  }
}
