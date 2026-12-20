window.__ModuleLoader__.load({id:'dsh-ustc-classrooms',factory:require=>{const module={exports:{}};var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.mjs
var client_exports = {};
__export(client_exports, {
  ClassroomsCard: () => ClassroomsCard,
  apply: () => apply,
  ensureStyles: () => ensureStyles,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var import_react = __toESM(require("react"), 1);

// src/client-api.mjs
var DEFAULT_CAMPUS = "\u4E1C\u533A";
var LOOKUP_ORIGIN = "https://catalog.ustc.edu.cn";
var LOOKUP_URL = `${LOOKUP_ORIGIN}/query/classroom`;
var WEEKDAY_LABELS = Object.freeze(["\u5468\u65E5", "\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D"]);
var SH_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
function partsOf(ms) {
  return Object.fromEntries(SH_DATE_TIME.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
}
function shanghaiNow(now = Date.now()) {
  const parts = partsOf(now);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`
  };
}
function weekdayLabel(date) {
  const [year, month, day] = String(date).split("-").map(Number);
  if (!year || !month || !day) return "";
  return WEEKDAY_LABELS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
}
function formatDateLabel(date) {
  const weekday = weekdayLabel(date);
  return weekday ? `${date}\uFF08${weekday}\uFF09` : date;
}
function toMinutes(time) {
  const [hour, minute] = String(time).split(":").map(Number);
  return Number.isInteger(hour) && Number.isInteger(minute) ? hour * 60 + minute : null;
}
function toTime(minutes) {
  const bounded = Math.max(0, Math.min(23 * 60 + 59, Math.trunc(minutes)));
  return `${String(Math.floor(bounded / 60)).padStart(2, "0")}:${String(bounded % 60).padStart(2, "0")}`;
}
function classroomDefaults(now = Date.now()) {
  const current = shanghaiNow(now);
  const minutes = toMinutes(current.time) ?? 0;
  const start = minutes >= 23 * 60 + 55 ? "23:55" : toTime(Math.ceil(minutes / 5) * 5);
  let end = toTime(Math.min(23 * 60 + 59, (toMinutes(start) ?? 0) + 120));
  if (end <= start) end = "23:59";
  return { date: current.date, startTime: start, endTime: end };
}
function formatShanghaiClock(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "\u2014";
  const parts = partsOf(ms);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
function safeLookupUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.origin !== LOOKUP_ORIGIN) return LOOKUP_URL;
    return url.href;
  } catch {
    return LOOKUP_URL;
  }
}
function importSummaryText(info) {
  if (!info?.present) return "\u5C1A\u672A\u5BFC\u5165\u8BFE\u8868\u6587\u4EF6\u3002";
  const coverage = info.coverage ?? {};
  const range = `${coverage.from} \u81F3 ${coverage.through}`;
  const kind = coverage.complete ? "\u58F0\u660E\u5B8C\u6574\u8986\u76D6" : "\u4EC5\u5360\u7528\u8BB0\u5F55\uFF08\u65E0\u6CD5\u636E\u6B64\u8BC1\u660E\u7A7A\u95F2\uFF09";
  const fileName = info.fileName ? `\u300C${info.fileName}\u300D` : "";
  return `${fileName}${info.entryCount ?? 0} \u6761\u8BB0\u5F55 \xB7 ${coverage.roomCount ?? 0} \u95F4\u6559\u5BA4 \xB7 ${range} \xB7 ${kind}${info.importedAt ? ` \xB7 \u5BFC\u5165\u4E8E ${formatShanghaiClock(new Date(info.importedAt).toISOString())}` : ""}`;
}
async function classroomsApi(op, data = {}, signal) {
  const response = await fetch("/api/ustc-classrooms", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op, data }),
    signal
  });
  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object") {
    throw new Error(`\u7A7A\u95F2\u6559\u5BA4\u670D\u52A1\u672A\u8FD4\u56DE\u6709\u6548\u7ED3\u679C\uFF08HTTP ${response.status}\uFF09`);
  }
  if (!response.ok) {
    const error = new Error(typeof payload.error === "string" && payload.error ? payload.error : `\u7A7A\u95F2\u6559\u5BA4\u670D\u52A1\u5F02\u5E38\uFF08HTTP ${response.status}\uFF09`);
    error.code = payload.code;
    throw error;
  }
  return payload.value;
}

// src/client.mjs
var UI_REGISTRY_SYMBOL = Symbol.for("dsh-ustc-campus.ui.v1");
var STYLE_ID = "ustc-classrooms-styles";
var h = import_react.default.createElement;
var STYLES = `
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
  .ucl-table tbody td::before { content: attr(data-label) "\uFF1A"; color: var(--md-sys-color-on-surface-variant, GrayText); font-size: 0.82rem; font-weight: 600; flex: 0 0 auto; }
  .ucl-table tbody td > span { text-align: end; overflow-wrap: anywhere; }
}
`;
function ensureStyles(doc = globalThis.document) {
  if (!doc?.head) return () => {
  };
  if (doc.getElementById(STYLE_ID)) return () => {
  };
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = STYLES;
  doc.head.appendChild(style);
  return () => {
    try {
      style.remove();
    } catch {
    }
  };
}
function ActionButton({ kit, variant = "tonal", size = "sm", type = "button", children, ...rest }) {
  const MdButton = kit?.MdButton;
  if (typeof MdButton === "function") {
    return h(MdButton, { variant, size, type, ...rest }, children);
  }
  return h("button", { type, className: `ucl-btn ucl-btn--${variant} ucl-btn--${size}`, ...rest }, children);
}
function Badge({ kit, tone = "neutral", children }) {
  const MdBadge = kit?.MdBadge;
  if (typeof MdBadge === "function") return h(MdBadge, { tone }, children);
  return h("span", { className: `ucl-badge ucl-badge--${tone}` }, children);
}
function Banner({ kit, tone = "info", children }) {
  const label = tone === "error" ? "\u67E5\u8BE2\u5931\u8D25" : tone === "warning" ? "\u6CE8\u610F" : "\u8BF4\u660E";
  const content = h(import_react.default.Fragment, null, h("strong", { className: "ucl-banner-label" }, `${label}\uFF1A`), h("span", null, children));
  const MdStatusBanner = kit?.MdStatusBanner;
  if (typeof MdStatusBanner === "function") return h(MdStatusBanner, { tone }, content);
  return h("div", { className: `ucl-banner ucl-banner--${tone}`, role: tone === "error" ? "alert" : "status" }, content);
}
function LookupLink({ kit, href, children }) {
  const url = safeLookupUrl(href || LOOKUP_URL);
  const SafeLink = kit?.SafeLink;
  if (typeof SafeLink === "function") return h(SafeLink, { href: url }, children);
  return h("a", { className: "ucl-link", href: url, target: "_blank", rel: "noopener noreferrer" }, children);
}
function PersonalTimetableNote({ personalTimetable, excludePersonalConflicts }) {
  if (!personalTimetable) return null;
  const { status, conflictCount = 0, complete } = personalTimetable;
  let text;
  if (status === "ok") {
    if (conflictCount > 0) {
      text = `\u4E2A\u4EBA\u8BFE\u8868\uFF1A\u53D1\u73B0 ${conflictCount} \u95F4\u7A7A\u95F2\u6559\u5BA4\u4E0E\u4F60\u7684\u8BFE\u7A0B\u51B2\u7A81${excludePersonalConflicts ? "\uFF0C\u5DF2\u9690\u85CF" : "\uFF0C\u4ECD\u5728\u5217\u8868\u4E2D\u6807\u6CE8"}\u3002`;
    } else {
      text = "\u4E2A\u4EBA\u8BFE\u8868\uFF1A\u672A\u53D1\u73B0\u4E0E\u7A7A\u95F2\u6559\u5BA4\u7684\u51B2\u7A81\u3002";
    }
    if (!complete) text += "\uFF08\u8BFE\u8868\u5FEB\u7167\u4E0D\u5B8C\u6574\uFF0C\u51B2\u7A81\u68C0\u67E5\u53EF\u80FD\u4E0D\u5B8C\u6574\uFF09";
  } else if (status === "not_attached") {
    text = "\u4E2A\u4EBA\u8BFE\u8868\uFF1A\u672A\u8FDE\u63A5\u79D1\u5927\u6821\u56ED\u5DE5\u4F5C\u53F0\uFF0C\u672A\u68C0\u67E5\u51B2\u7A81\uFF08\u4E0D\u5F71\u54CD\u516C\u5F00\u67E5\u8BE2\uFF09\u3002";
  } else if (status === "not_connected") {
    text = "\u4E2A\u4EBA\u8BFE\u8868\uFF1A\u672A\u767B\u5F55\u5B66\u6821\u8D26\u53F7\uFF0C\u672A\u68C0\u67E5\u51B2\u7A81\uFF08\u4E0D\u5F71\u54CD\u516C\u5F00\u67E5\u8BE2\uFF09\u3002";
  } else if (status === "unavailable") {
    text = "\u4E2A\u4EBA\u8BFE\u8868\uFF1A\u8BFB\u53D6\u5931\u8D25\uFF0C\u672C\u6B21\u672A\u68C0\u67E5\u51B2\u7A81\u3002";
  } else {
    text = "\u4E2A\u4EBA\u8BFE\u8868\uFF1A\u672A\u68C0\u67E5\u51B2\u7A81\u3002";
  }
  return h("p", { className: "ucl-small" }, text);
}
function RoomTable({ result, title }) {
  const rows = result.rooms ?? [];
  if (rows.length === 0) return null;
  return h(
    "div",
    { className: "ucl-table-wrap", tabIndex: 0, role: "region", "aria-label": title },
    h(
      "table",
      { className: "ucl-table" },
      h("caption", null, title),
      h(
        "thead",
        null,
        h(
          "tr",
          null,
          h("th", { scope: "col" }, "\u6559\u5BA4"),
          h("th", { scope: "col" }, "\u6559\u5B66\u697C"),
          h("th", { scope: "col" }, "\u697C\u5C42"),
          h("th", { scope: "col" }, "\u5EA7\u4F4D"),
          h("th", { scope: "col" }, "\u7C7B\u578B"),
          h("th", { scope: "col" }, "\u72B6\u6001")
        )
      ),
      h("tbody", null, rows.map((room) => {
        const conflicts = Array.isArray(room.personalConflicts) ? room.personalConflicts : [];
        const statusText = conflicts.length ? `\u4E0E\u4E2A\u4EBA\u8BFE\u8868\u51B2\u7A81\uFF1A${conflicts.map((item) => `${item.title} ${item.start}\u2013${item.end}`).join("\uFF1B")}` : result.source?.kind === "import" ? "\u6309\u5BFC\u5165\u8BB0\u5F55\u63A8\u65AD\u7A7A\u95F2" : "\u6309\u516C\u5F00\u8BB0\u5F55\u63A8\u65AD\u7A7A\u95F2";
        return h(
          "tr",
          { key: room.code },
          h("th", { scope: "row" }, room.name),
          h("td", { "data-label": "\u6559\u5B66\u697C" }, h("span", null, room.buildingName)),
          h("td", { "data-label": "\u697C\u5C42" }, h("span", { className: "ucl-num" }, `${room.floor} \u5C42`)),
          h("td", { "data-label": "\u5EA7\u4F4D" }, h("span", { className: "ucl-num" }, room.seats)),
          h("td", { "data-label": "\u7C7B\u578B" }, h("span", null, room.roomTypeName)),
          h("td", { "data-label": "\u72B6\u6001" }, h("span", null, statusText))
        );
      }))
    )
  );
}
function ResultView({ result, kit, buildings }) {
  const q = result.query ?? {};
  const buildingName = q.building ? buildings.find((building) => building.code === q.building)?.name ?? q.building : "";
  const scopeText = `${formatDateLabel(q.date)} ${q.startTime}\u2013${q.endTime} \xB7 ${q.campus}${buildingName ? ` \xB7 ${buildingName}` : ""}`;
  const source = result.source ?? {};
  const sourceTone = source.kind === "official" ? "primary" : source.fallback ? "warning" : "neutral";
  const counts = result.counts ?? {};
  const unknownCount = Array.isArray(result.unknown) ? result.unknown.length : counts.unknown ?? 0;
  const conflictCount = Array.isArray(result.conflicts) ? result.conflicts.length : counts.conflicts ?? 0;
  const roomCount = Array.isArray(result.rooms) ? result.rooms.length : 0;
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const tableTitle = `${scopeText} \xB7 \u63A8\u65AD\u7A7A\u95F2 ${roomCount} \u95F4`;
  return h(
    "section",
    { className: "ucl-result", "aria-label": "\u7A7A\u95F2\u6559\u5BA4\u67E5\u8BE2\u7ED3\u679C", "aria-busy": false },
    h(
      "div",
      { className: "ucl-result-meta", "aria-live": "polite" },
      h(Badge, { kit, tone: sourceTone }, source.label ?? "\u67E5\u8BE2\u7ED3\u679C"),
      h("p", { className: "ucl-small" }, scopeText),
      h(
        "p",
        { className: "ucl-small" },
        `\u63A8\u65AD\u7A7A\u95F2 ${roomCount} \u95F4 \xB7 \u5DF2\u5360\u7528 ${counts.occupied ?? 0} \u95F4 \xB7 \u65E0\u6CD5\u5224\u65AD ${unknownCount} \u95F4`
      )
    ),
    h(
      "div",
      { className: "ucl-footnote" },
      h("span", { className: "ucl-small" }, source.kind === "import" ? `\u5BFC\u5165\u6570\u636E${result.complete ? "\uFF08\u6709\u9650\u8986\u76D6\uFF09" : "\uFF08\u4EC5\u5360\u7528\u8BB0\u5F55\uFF09"}${source.fileName ? `\uFF1A${source.fileName}` : ""}` : "\u5B98\u65B9\u516C\u5F00\u6570\u636E\uFF0C\u6309\u516C\u5F00\u4F7F\u7528\u8BB0\u5F55\u63A8\u65AD"),
      h("span", { className: "ucl-small" }, `\u67E5\u8BE2\u65F6\u95F4\uFF1A${formatShanghaiClock(result.checkedAt)}\uFF08\u5317\u4EAC\u65F6\u95F4\uFF09`),
      h(LookupLink, { kit, href: result.officialLookupUrl }, "\u5BF9\u7167\u5B66\u6821\u5B98\u65B9\u6559\u5BA4\u67E5\u8BE2")
    ),
    warnings.map((warning, index) => h(Banner, { key: index, kit, tone: "warning" }, warning)),
    h(PersonalTimetableNote, {
      personalTimetable: result.personalTimetable,
      excludePersonalConflicts: q.excludePersonalConflicts !== false
    }),
    roomCount > 0 ? h(RoomTable, { result, title: tableTitle }) : h(
      Banner,
      { kit, tone: unknownCount > 0 || !result.complete ? "warning" : "info" },
      unknownCount > 0 ? `\u6CA1\u6709\u53EF\u786E\u8BA4\u7A7A\u95F2\u7684\u6559\u5BA4\uFF1B\u6709 ${unknownCount} \u95F4\u6559\u5BA4\u65E0\u6CD5\u5224\u65AD\uFF08\u8BB0\u5F55\u65F6\u95F4\u5F02\u5E38\u6216\u4E0D\u5728\u5BFC\u5165\u8986\u76D6\u8303\u56F4\uFF09\u3002` : "\u8BE5\u65F6\u6BB5\u4E0E\u7B5B\u9009\u6761\u4EF6\u4E0B\u6CA1\u6709\u63A8\u65AD\u7A7A\u95F2\u7684\u6559\u5BA4\u3002"
    ),
    conflictCount > 0 && q.excludePersonalConflicts !== false ? h(
      "p",
      { className: "ucl-small" },
      `\u53E6\u6709 ${conflictCount} \u95F4\u63A8\u65AD\u7A7A\u95F2\u7684\u6559\u5BA4\u4E0E\u4E2A\u4EBA\u8BFE\u8868\u51B2\u7A81\uFF0C\u5DF2\u6309\u300C\u907F\u5F00\u4E2A\u4EBA\u8BFE\u8868\u51B2\u7A81\u300D\u9690\u85CF\uFF1B\u53D6\u6D88\u52FE\u9009\u53EF\u91CD\u65B0\u67E5\u8BE2\u67E5\u770B\u3002`
    ) : null,
    unknownCount > 0 && roomCount > 0 ? h("p", { className: "ucl-small" }, `\u53E6\u6709 ${unknownCount} \u95F4\u6559\u5BA4\u65E0\u6CD5\u5224\u65AD\uFF08\u516C\u5F00\u8BB0\u5F55\u65F6\u95F4\u5F02\u5E38\u6216\u7F3A\u5C11\u8986\u76D6\uFF09\uFF0C\u672A\u5217\u4E3A\u7A7A\u95F2\u3002`) : null
  );
}
function ClassroomsCard({
  active = true,
  accountVersion,
  recoveryVersion,
  kit
}) {
  const uid = (0, import_react.useId)();
  const fileInputRef = (0, import_react.useRef)(null);
  const queryControllerRef = (0, import_react.useRef)(null);
  const importControllerRef = (0, import_react.useRef)(null);
  const querySeqRef = (0, import_react.useRef)(0);
  const [status, setStatus] = (0, import_react.useState)(null);
  const [statusError, setStatusError] = (0, import_react.useState)("");
  const [statusNonce, setStatusNonce] = (0, import_react.useState)(0);
  const [form, setForm] = (0, import_react.useState)(() => ({
    campus: DEFAULT_CAMPUS,
    building: "",
    minSeats: "",
    keyword: "",
    mode: "auto",
    excludePersonalConflicts: true,
    ...classroomDefaults()
  }));
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [queryError, setQueryError] = (0, import_react.useState)("");
  const [result, setResult] = (0, import_react.useState)(null);
  const [selectedFile, setSelectedFile] = (0, import_react.useState)(null);
  const [importBusy, setImportBusy] = (0, import_react.useState)(false);
  const [importError, setImportError] = (0, import_react.useState)("");
  const [importNotice, setImportNotice] = (0, import_react.useState)("");
  const campuses = status?.catalog?.campuses ?? [];
  const currentCampus = (0, import_react.useMemo)(
    () => campuses.find((campus) => campus.campus === form.campus) ?? campuses[0] ?? null,
    [campuses, form.campus]
  );
  const buildings = currentCampus?.buildings ?? [];
  (0, import_react.useEffect)(() => {
    if (active === false) return void 0;
    let cancelled = false;
    const controller = new AbortController();
    classroomsApi("status", {}, controller.signal).then((next) => {
      if (cancelled) return;
      setStatus(next);
      setStatusError("");
      setForm((prev) => {
        const options = next?.catalog?.campuses ?? [];
        const campus = options.some((item) => item.campus === prev.campus) ? prev.campus : options[0]?.campus ?? prev.campus;
        const availableBuildings = options.find((item) => item.campus === campus)?.buildings ?? [];
        const building = availableBuildings.some((item) => item.code === prev.building) ? prev.building : "";
        const mode = !next?.import?.present && prev.mode === "import" ? "auto" : prev.mode;
        return { ...prev, campus, building, mode };
      });
    }).catch((error) => {
      if (cancelled || error?.name === "AbortError") return;
      setStatusError(error?.message || "\u8BFB\u53D6\u7A7A\u95F2\u6559\u5BA4\u670D\u52A1\u72B6\u6001\u5931\u8D25");
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active, accountVersion, recoveryVersion, statusNonce]);
  (0, import_react.useEffect)(() => {
    setResult(null);
    setQueryError("");
  }, [accountVersion, recoveryVersion]);
  (0, import_react.useEffect)(() => () => {
    querySeqRef.current += 1;
    queryControllerRef.current?.abort();
    importControllerRef.current?.abort();
  }, []);
  const updateField = (0, import_react.useCallback)((name, value) => {
    setForm((prev) => {
      if (name === "campus") {
        return { ...prev, campus: value, building: "" };
      }
      return { ...prev, [name]: value };
    });
  }, []);
  const handleQuery = (0, import_react.useCallback)(async (event) => {
    event.preventDefault();
    if (busy) return;
    const seq = ++querySeqRef.current;
    queryControllerRef.current?.abort();
    const controller = new AbortController();
    queryControllerRef.current = controller;
    setBusy(true);
    setQueryError("");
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
      if (form.minSeats !== "") payload.minSeats = Number(form.minSeats);
      if (form.keyword.trim()) payload.keyword = form.keyword.trim();
      const value = await classroomsApi("query", payload, controller.signal);
      if (controller.signal.aborted || seq !== querySeqRef.current) return;
      setResult(value);
    } catch (error) {
      if (controller.signal.aborted || seq !== querySeqRef.current || error?.name === "AbortError") return;
      setQueryError(error?.message || "\u67E5\u8BE2\u7A7A\u95F2\u6559\u5BA4\u5931\u8D25");
    } finally {
      if (seq === querySeqRef.current) setBusy(false);
    }
  }, [busy, form]);
  const handleFileChange = (0, import_react.useCallback)((event) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setImportError("");
    setImportNotice("");
  }, []);
  const handleImport = (0, import_react.useCallback)(async () => {
    if (!selectedFile || importBusy) return;
    if (selectedFile.size > 512 * 1024) {
      setImportError("\u8BFE\u8868\u6587\u4EF6\u4E0D\u80FD\u8D85\u8FC7 512 KB\u3002");
      return;
    }
    importControllerRef.current?.abort();
    const controller = new AbortController();
    importControllerRef.current = controller;
    setImportBusy(true);
    setImportError("");
    setImportNotice("");
    try {
      const text = await selectedFile.text();
      const value = await classroomsApi("import-timetable", {
        text,
        fileName: selectedFile.name
      }, controller.signal);
      if (controller.signal.aborted) return;
      setStatus(value.status);
      const summary = value.imported;
      setImportNotice(summary.coverage.complete ? `\u5DF2\u5BFC\u5165\u300C${summary.fileName || "\u8BFE\u8868\u6587\u4EF6"}\u300D\uFF1A\u8986\u76D6 ${summary.coverage.roomCount} \u95F4\u6559\u5BA4\u3001${summary.coverage.from} \u81F3 ${summary.coverage.through}\uFF0C\u5171 ${summary.entryCount} \u6761\u8BB0\u5F55\u3002\u4EC5\u80FD\u5224\u65AD\u8FD9\u4E9B\u6559\u5BA4\uFF0C\u5176\u4ED6\u6559\u5BA4\u672A\u77E5\u3002` : `\u5DF2\u5BFC\u5165\u300C${summary.fileName || "\u8BFE\u8868\u6587\u4EF6"}\u300D\uFF1A\u4EC5\u542B ${summary.entryCount} \u6761\u5360\u7528\u8BB0\u5F55\uFF0C\u672A\u58F0\u660E\u5B8C\u6574\u8986\u76D6\uFF0C\u4E0D\u80FD\u636E\u6B64\u8BC1\u660E\u6559\u5BA4\u7A7A\u95F2\u3002`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setResult(null);
      setQueryError("");
    } catch (error) {
      if (controller.signal.aborted || error?.name === "AbortError") return;
      setImportError(error?.message || "\u5BFC\u5165\u8BFE\u8868\u6587\u4EF6\u5931\u8D25");
    } finally {
      if (!controller.signal.aborted) setImportBusy(false);
    }
  }, [importBusy, selectedFile]);
  const handleClearImport = (0, import_react.useCallback)(async () => {
    if (importBusy) return;
    importControllerRef.current?.abort();
    const controller = new AbortController();
    importControllerRef.current = controller;
    setImportBusy(true);
    setImportError("");
    setImportNotice("");
    try {
      const value = await classroomsApi("clear-import", {}, controller.signal);
      if (controller.signal.aborted) return;
      setStatus(value.status);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setImportNotice("\u5DF2\u6E05\u9664\u672C\u673A\u5BFC\u5165\u7684\u8BFE\u8868\u6587\u4EF6\u3002");
      setResult(null);
      setQueryError("");
      setForm((prev) => ({ ...prev, mode: prev.mode === "import" ? "auto" : prev.mode }));
    } catch (error) {
      if (controller.signal.aborted || error?.name === "AbortError") return;
      setImportError(error?.message || "\u6E05\u9664\u5BFC\u5165\u8BFE\u8868\u5931\u8D25");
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
  return h(
    "section",
    { className: "ucl-card", "aria-labelledby": formTitleId },
    h(
      "div",
      { className: "ucl-head" },
      h("h2", { id: formTitleId, className: "ucl-title" }, "\u7A7A\u95F2\u6559\u5BA4"),
      h(Badge, { kit, tone: "neutral" }, "\u516C\u5F00\u6570\u636E \xB7 \u65E0\u9700\u767B\u5F55")
    ),
    h(
      "p",
      { className: "ucl-muted" },
      "\u6309\u6821\u533A\u4E0E\u65F6\u95F4\u67E5\u8BE2\u516C\u5F00\u6559\u5BA4\u4F7F\u7528\u8BB0\u5F55\uFF0C\u5E76\u53EF\u9009\u62E9\u907F\u5F00\u6821\u56ED\u5DE5\u4F5C\u53F0\u4E2D\u7684\u4E2A\u4EBA\u8BFE\u8868\u51B2\u7A81\u3002\u7A7A\u95F2\u7ED3\u679C\u7531\u516C\u5F00\u8BB0\u5F55\u63A8\u65AD\uFF0C\u4E0D\u4EE3\u8868\u6559\u5BA4\u53EF\u9884\u7EA6\u6216\u5DF2\u83B7\u4F7F\u7528\u8BB8\u53EF\u3002"
    ),
    h(
      "p",
      { className: "ucl-small" },
      "\u5B98\u65B9\u6570\u636E\u6765\u6E90\uFF1A",
      h(LookupLink, { kit, href: status?.official?.lookupUrl || LOOKUP_URL }, "\u5B66\u6821\u5B98\u65B9\u6559\u5BA4\u4F7F\u7528\u60C5\u51B5\u67E5\u8BE2"),
      "\u3002\u53EA\u8BFB\u53D6\u516C\u5F00\u6570\u636E\u4E0E\u6821\u56ED\u5DE5\u4F5C\u53F0\u53EA\u8BFB\u8BFE\u8868\uFF0C\u4E0D\u8BFB\u53D6\u6216\u4FDD\u5B58\u4EFB\u4F55\u51ED\u636E\u3002"
    ),
    statusError && !status ? h(
      "div",
      { className: "ucl-notice" },
      h(Banner, { kit, tone: "error" }, statusError),
      h(
        "div",
        { className: "ucl-actions" },
        h(ActionButton, { kit, variant: "tonal", onClick: () => setStatusNonce((value) => value + 1) }, "\u91CD\u8BD5\u8BFB\u53D6\u670D\u52A1\u72B6\u6001"),
        h(LookupLink, { kit, href: LOOKUP_URL }, "\u76F4\u63A5\u8BBF\u95EE\u5B98\u65B9\u67E5\u8BE2\u9875")
      )
    ) : null,
    !status && !statusError ? h("p", { className: "ucl-muted" }, "\u6B63\u5728\u8BFB\u53D6\u7A7A\u95F2\u6559\u5BA4\u670D\u52A1\u72B6\u6001\u2026") : null,
    status ? h(
      import_react.default.Fragment,
      null,
      statusError ? h(Banner, { kit, tone: "warning" }, statusError) : null,
      status.importIssue ? h(Banner, { kit, tone: "warning" }, status.importIssue) : null,
      h(
        "search",
        null,
        h(
          "form",
          { className: "ucl-form", onSubmit: handleQuery, "aria-labelledby": formTitleId },
          h(
            "div",
            { className: "ucl-grid" },
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: campusId }, "\u6821\u533A"),
              h("select", {
                id: campusId,
                name: "campus",
                className: "ucl-input",
                required: true,
                value: form.campus,
                onChange: (event) => updateField("campus", event.target.value)
              }, campuses.map((item) => h("option", { key: item.campus, value: item.campus }, item.campus)))
            ),
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: dateId }, "\u65E5\u671F"),
              h("input", {
                id: dateId,
                name: "date",
                className: "ucl-input",
                type: "date",
                required: true,
                value: form.date,
                onChange: (event) => updateField("date", event.target.value)
              })
            ),
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: startId }, "\u5F00\u59CB\u65F6\u95F4"),
              h("input", {
                id: startId,
                name: "startTime",
                className: "ucl-input",
                type: "time",
                required: true,
                step: 300,
                value: form.startTime,
                onChange: (event) => updateField("startTime", event.target.value)
              })
            ),
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: endId }, "\u7ED3\u675F\u65F6\u95F4"),
              h("input", {
                id: endId,
                name: "endTime",
                className: "ucl-input",
                type: "time",
                required: true,
                step: 300,
                value: form.endTime,
                onChange: (event) => updateField("endTime", event.target.value)
              })
            )
          ),
          h(
            "div",
            { className: "ucl-grid ucl-grid--wide" },
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: buildingId }, "\u6559\u5B66\u697C"),
              h(
                "select",
                {
                  id: buildingId,
                  name: "building",
                  className: "ucl-input",
                  value: form.building,
                  onChange: (event) => updateField("building", event.target.value)
                },
                h("option", { value: "" }, "\u5168\u90E8\u6559\u5B66\u697C"),
                buildings.map((building) => h("option", { key: building.code, value: building.code }, building.name))
              )
            ),
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: minSeatsId }, "\u6700\u5C11\u5EA7\u4F4D\u6570"),
              h("input", {
                id: minSeatsId,
                name: "minSeats",
                className: "ucl-input",
                type: "number",
                min: 0,
                max: 2e3,
                step: 10,
                inputMode: "numeric",
                placeholder: "\u4E0D\u9650",
                value: form.minSeats,
                onChange: (event) => updateField("minSeats", event.target.value)
              })
            ),
            h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: keywordId }, "\u5173\u952E\u8BCD\uFF08\u53EF\u9009\uFF09"),
              h("input", {
                id: keywordId,
                name: "keyword",
                className: "ucl-input",
                type: "search",
                maxLength: 60,
                placeholder: "\u5982 3C\u3001\u591A\u5A92\u4F53",
                autoComplete: "off",
                spellCheck: false,
                value: form.keyword,
                onChange: (event) => updateField("keyword", event.target.value)
              })
            ),
            importPresent ? h(
              "div",
              { className: "ucl-field" },
              h("label", { htmlFor: modeId }, "\u6570\u636E\u6765\u6E90"),
              h(
                "select",
                {
                  id: modeId,
                  name: "mode",
                  className: "ucl-input",
                  value: form.mode,
                  onChange: (event) => updateField("mode", event.target.value)
                },
                h("option", { value: "auto" }, "\u81EA\u52A8\uFF08\u5B98\u65B9\u4F18\u5148\uFF09"),
                h("option", { value: "official" }, "\u4EC5\u5B98\u65B9\u5B9E\u65F6"),
                h("option", { value: "import" }, "\u4EC5\u5BFC\u5165\u8BFE\u8868")
              )
            ) : null
          ),
          h(
            "div",
            { className: "ucl-check-row" },
            h("input", {
              id: conflictId,
              name: "excludePersonalConflicts",
              className: "ucl-check",
              type: "checkbox",
              checked: form.excludePersonalConflicts,
              onChange: (event) => updateField("excludePersonalConflicts", event.target.checked)
            }),
            h("label", { htmlFor: conflictId }, "\u907F\u5F00\u4E2A\u4EBA\u8BFE\u8868\u51B2\u7A81\uFF08\u53EF\u9009\uFF1B\u9700\u767B\u5F55\u6821\u56ED\u5DE5\u4F5C\u53F0\u5B66\u6821\u8D26\u53F7\uFF0C\u672A\u8FDE\u63A5\u65F6\u4ECD\u53EF\u67E5\u8BE2\u516C\u5F00\u6570\u636E\uFF09")
          ),
          h(
            "div",
            { className: "ucl-actions" },
            h(
              ActionButton,
              { kit, type: "submit", variant: "filled", size: "sm", disabled: busy },
              busy ? "\u67E5\u8BE2\u4E2D\u2026" : "\u67E5\u8BE2\u7A7A\u95F2\u6559\u5BA4"
            ),
            h(
              "span",
              { className: "ucl-small" },
              status.school?.connected ? "\u5B66\u6821\u8D26\u53F7\u5DF2\u8FDE\u63A5\uFF0C\u5C06\u68C0\u67E5\u4E2A\u4EBA\u8BFE\u8868\u51B2\u7A81\u3002" : "\u5B66\u6821\u8D26\u53F7\u672A\u8FDE\u63A5\uFF1A\u4ECD\u53EF\u67E5\u8BE2\u516C\u5F00\u6559\u5BA4\u4F7F\u7528\u8BB0\u5F55\u3002"
            )
          )
        )
      ),
      queryError ? h(
        "div",
        { className: "ucl-notice" },
        h(Banner, { kit, tone: "error" }, queryError),
        h(
          "p",
          { className: "ucl-small" },
          "\u6CA1\u6709\u628A\u5931\u8D25\u5F53\u4F5C\u7A7A\u95F2\uFF1B\u53EF\u6838\u5BF9\u6761\u4EF6\u540E\u91CD\u8BD5\u3001\u5BFC\u5165\u8BFE\u8868\u6587\u4EF6\uFF0C\u6216\u76F4\u63A5\u67E5\u770B",
          h(LookupLink, { kit, href: status.official?.lookupUrl }, "\u5B66\u6821\u5B98\u65B9\u6559\u5BA4\u67E5\u8BE2"),
          "\u3002"
        )
      ) : null,
      result ? h(ResultView, { result, kit, buildings }) : null,
      h(
        "details",
        { className: "ucl-import" },
        h("summary", null, "\u79BB\u7EBF\u5BFC\u5165\u8BFE\u8868\uFF08\u5B98\u65B9\u67E5\u8BE2\u4E0D\u53EF\u7528\u65F6\u7684\u6709\u9650\u56DE\u9000\uFF09"),
        h(
          "div",
          { className: "ucl-import-body" },
          h(
            "p",
            { className: "ucl-small", id: importHelpId },
            "\u5F53\u524D\uFF1A",
            importSummaryText(importInfo)
          ),
          h(
            "p",
            { className: "ucl-small" },
            "\u4EC5\u80FD\u5224\u65AD\u8986\u76D6\u7387\u6E05\u5355\u5185\u7684\u6559\u5BA4\uFF1B\u672A\u5217\u5165\u6E05\u5355\u7684\u6559\u5BA4\u72B6\u6001\u672A\u77E5\uFF0C\u4E0D\u4EE3\u8868\u7A7A\u95F2\u3002\u5BFC\u5165\u6587\u4EF6\u53EA\u4FDD\u5B58\u5728\u672C\u673A\u6821\u56ED\u5DE5\u4F5C\u53F0\u914D\u7F6E\u76EE\u5F55\uFF0C\u4E0D\u4F1A\u4E0A\u4F20\u5230\u5B66\u6821\u3002"
          ),
          h("label", { htmlFor: fileId, className: "ucl-small" }, "\u9009\u62E9\u8BFE\u8868\u6587\u4EF6\uFF08.json / .csv\uFF0C\u6700\u5927 512 KB\uFF09"),
          h(
            "div",
            { className: "ucl-import-row" },
            h("input", {
              id: fileId,
              ref: fileInputRef,
              className: "ucl-file",
              type: "file",
              accept: ".json,.csv,application/json,text/csv",
              "aria-describedby": importHelpId,
              onChange: handleFileChange
            }),
            h(
              ActionButton,
              { kit, variant: "tonal", onClick: handleImport, disabled: importBusy || !selectedFile },
              importBusy ? "\u5904\u7406\u4E2D\u2026" : "\u5BFC\u5165\u8BFE\u8868"
            ),
            importPresent ? h(ActionButton, { kit, variant: "outlined", onClick: handleClearImport, disabled: importBusy }, "\u6E05\u9664\u5BFC\u5165") : null
          ),
          selectedFile ? h("p", { className: "ucl-small" }, `\u5F85\u5BFC\u5165\uFF1A${selectedFile.name}\uFF08${Math.max(1, Math.ceil(selectedFile.size / 1024))} KB\uFF09`) : null,
          h(
            "p",
            { className: "ucl-small" },
            "JSON\uFF1Aversion \u4E3A 1\uFF1Bcoverage \u542B from\u3001through\u3001rooms\uFF1Bentries \u6BCF\u9879\u542B date\u3001room\u3001start\u3001end\u3001title\u3002"
          ),
          h(
            "pre",
            { className: "ucl-code" },
            '{"version":1,"coverage":{"from":"2026-12-21","through":"2026-12-25","rooms":["1101","3C102"]},"entries":[{"date":"2026-12-21","room":"1101","start":"08:00","end":"09:35","title":"\u8BFE\u7A0B"}]}'
          ),
          h(
            "p",
            { className: "ucl-small" },
            "CSV\uFF1A\u8868\u5934 date,room,start,end,title\uFF1B\u53EF\u52A0\u6CE8\u91CA\u884C\u58F0\u660E\u5B8C\u6574\u8986\u76D6\uFF1A# coverage-from=2026-12-21\u3001# coverage-through=2026-12-25\u3001# coverage-rooms=1101;3C102\u3002\u6CA1\u6709\u8986\u76D6\u58F0\u660E\u7684 CSV \u4EC5\u7528\u4E8E\u8BC6\u522B\u5360\u7528\uFF0C\u4E0D\u80FD\u8BC1\u660E\u7A7A\u95F2\u3002"
          ),
          importNotice ? h(Banner, { kit, tone: "info" }, importNotice) : null,
          importError ? h(Banner, { kit, tone: "error" }, importError) : null
        )
      )
    ) : null
  );
}
function tryMount() {
  const ui = globalThis[UI_REGISTRY_SYMBOL];
  if (!ui || typeof ui.registerServiceCard !== "function") return null;
  return ui.registerServiceCard({
    id: "ustc-classrooms",
    pluginId: "dsh-ustc-classrooms",
    title: "\u7A7A\u95F2\u6559\u5BA4",
    area: "main",
    order: 56,
    Component: ClassroomsCard
  });
}
var inject = [];
function apply(ctx) {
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
      try {
        disposeCard?.();
      } catch {
      }
      removeStyles();
    };
  };
  if (typeof ctx?.effect === "function") {
    ctx.effect(mount);
  } else {
    return mount();
  }
}

return module.exports;}});
