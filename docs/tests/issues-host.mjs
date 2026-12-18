// Run the Issues panel under node: its own modules, with stand-ins for Herdr's. Elements accept
// any call and note which were made; the window, folder, layout and programs are the test's
// (`app`). No owner's app state or CLI is read.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const mod = new URL("../../packages/issues/mods/issues/", import.meta.url);
const app = globalThis.issuesApp = {};
export { app };

const element = globalThis.issuesElement = () => {
  const calls = new Set();
  app.drawn?.push(calls);
  const el = new Proxy(function () {}, {
    get: (_t, k) => k === Symbol.toPrimitive ? () => "" : (...a) => {
      calls.add(k);
      if (k === "child" && typeof a[0] === "string") app.texts?.push(a[0]);
      if (k === "when" && a[0]) a[1](el);
      return el;
    },
    apply: () => element(),
  });
  return el;
};

globalThis.localStorage = { data: new Map(), getItem(k) { return this.data.get(k) ?? null; }, setItem(k, v) { this.data.set(k, v); } };
export const stored = globalThis.localStorage;

const dir = mkdtempSync(join(tmpdir(), "issues-"));
writeFileSync(join(dir, "herdr.mjs"), `
const a = globalThis.issuesApp;
export const run = (...args) => { a.commands.push(args); }, openOverlay = spec => { a.commands.push(["overlay", spec]); };
export const spaces = () => [{ active: true, folder: a.folder, machine: a.machine, tabs: [{ id: "t1" }] }], panes = () => a.panes, focused = () => a.pane;
export const exec = (...args) => a.exec(...args);
export const shared = name => a.shared[name], layoutOptions = () => ({});
export const theme = () => new Proxy({}, { get: () => "#000000" }), props = () => null;
export const window = () => ({ visible: a.visible, active: a.active, platform: "macos" }), layout = () => a.layout;
export const nextCommand = () => new Promise(() => {}), checking = () => false;
`);
writeFileSync(join(dir, "kit.mjs"), `
export class View {}
const e = globalThis.issuesElement, a = globalThis.issuesApp;
export const div = e, svg = e, v_flex = e, h_flex = e, Popover = e(), Scrollbar = { vertical: () => { a.bars++; return e(); } }, TextView = e(), Input = e();
export const ScrollHandle = { new: e };
export const InputState = { new: ({ value = "" } = {}) => ({ value: () => value, set_value(v) { value = v; }, on() {}, focus() { a.focus = "search"; }, blur() { this.left = true; } }) };
`);
for (const name of ["data.js", "main.js"]) {
  writeFileSync(join(dir, name.replace(".js", ".mjs")), readFileSync(new URL(name, mod), "utf8")
    .replace('from "herdr"', 'from "./herdr.mjs"').replace(/from "gpui-(kit|base)"/g, 'from "./kit.mjs"').replace("./data.js", "./data.mjs"));
}
export const data = await import(pathToFileURL(join(dir, "data.mjs")));
const { default: Issues } = await import(pathToFileURL(join(dir, "main.mjs")));
rmSync(dir, { recursive: true, force: true });

export const settle = async () => { for (let k = 0; k < 6; k++) await new Promise(r => setTimeout(r, 0)); };

// The right panel's part of a layout, in the sheet.
export const tree = ({ hidden = false, active = "issues" } = {}) => ({ type: "row", children: [{ id: "sheet", type: "row", children: [
  { id: "panel", type: "column", hidden, children: [{ id: "panel-body", type: "stack", active, children: [
    { id: "files", type: "block" }, { id: "issues", type: "block", content: { mod: "issues" } }] }] }] }] });

// An issue as GitHub answers it, and one it waits on, blocks or belongs to, in `me/a` unless said otherwise.
export const related = (number, repo = "me/a", state = "OPEN") => ({ number, state, title: `t${number}`, url: `https://github.com/${repo}/issues/${number}`, repository: { nameWithOwner: repo } });
export const node = (number, { title = `t${number}`, names = [], ...more } = {}) => ({ number, title, url: `https://x/${number}`, body: "",
  createdAt: "2026-01-01", updatedAt: `2026-01-0${number}`, comments: { totalCount: 0 }, assignees: { nodes: [] },
  labels: { nodes: names.map(name => ({ name, color: "000000" })) }, blockedBy: { nodes: [] }, blocking: { nodes: [] }, ...more });

// A panel in a fresh window, whose folder `/a` is the repository `me/a` (on `app.host`), on this computer
// unless `app.machine` names another. A folder's git root is itself, or what `app.roots` says. `ran()` lists the programs
// run since it was last asked, `draw()` renders and `tick()` is the panel's timer.
export async function open({ kept = {}, ...state } = {}) {
  stored.data.clear();
  for (const [k, v] of Object.entries(kept)) stored.setItem(k, JSON.stringify(v));
  Object.assign(app, { folder: "/a", machine: null, host: "github.com", roots: {}, repos: {}, visible: true, active: true, layout: tree(), refs: "1", issues: [], labels: ["P1"], shared: {},
    commands: [], calls: [], texts: null, total: null, more: false, bars: 0, panes: [], pane: null, copied: undefined, focus: null, programs: [], urls: [], sleeping: null, drawn: null }, state);
  app.exec = async (cmd, args, { cwd, on } = {}) => {
    app.programs.push(`${cmd} ${args[0]}`); app.calls.push(Object.assign([...args], { cwd, on }));
    const out = args[0] === "rev-parse" ? app.roots[cwd] ?? cwd : args[0] === "for-each-ref" ? app.refs : args[0] === "repo" ? `https://${app.host}/${app.repos[cwd] ?? `me${cwd}`}`
      : JSON.stringify({ data: { repository: { nameWithOwner: ["owner=", "name="].map(k => args.find(a => a.startsWith(k))?.slice(k.length)).join("/"), labels: { nodes: app.labels.map(name => ({ name })) }, issues: { totalCount: app.total ?? app.issues.length, pageInfo: { hasNextPage: app.more, endCursor: "next" }, nodes: app.issues } } } });
    return { code: 0, stdout: out, stderr: "" };
  };
  const cx = { notify() {}, open_url(url) { app.urls.push(url); }, write_to_clipboard(text) { app.copied = text; }, stop_propagation() {},
    sleep: async () => { await app.sleeping?.(); }, spawn(f) { f(cx); },
    focus_handle: () => { const h = { focus() { app.focus = h; }, is_focused: () => app.focus === h }; return h; },
    timer: { every(_ms, f) { app.tick = () => f(cx); }, after(_ms, f) { app.later = () => f(cx); } } };
  const panel = new Issues();
  panel.init({}, cx);
  await settle();
  return { panel, cx, ran: () => app.programs.splice(0), draw: async () => { panel.render(cx); await settle(); }, tick: async () => { app.tick(); await settle(); } };
}
