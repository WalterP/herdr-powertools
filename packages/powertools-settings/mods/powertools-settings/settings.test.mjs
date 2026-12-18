import test from "node:test";
import assert from "node:assert/strict";
import * as apps from "./apps.js";
import * as registry from "./usage-agents.js";
import * as rules from "./model-rules.js";
import { config } from "./app-config.js";
import { view, events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const custom = { id: "studio", label: "Studio", targets: ["file"], extensions: [".js"],
  launch: { linux: { command: "studio", args: ["{path}"] }, macos: { bundle: "app.studio" } } };

test("Agent Usage renders inside the existing dialog with the saved preferences and no new overlay", async () => {
  const state = {
    "agent-usage.codex": false, "agent-usage.collectDevcontainers": false,
    "agent-usage.modelRules": { "local-*": "other" },
    "agent-usage.modelPrices": { "local-chat": { in: 1.5, out: 3 } },
    "agent-usage.models": [{ agent: "claude", model: "local-chat", auto: true }],
  };
  const initial = JSON.stringify(state);
  const clicks = new Map(), paths = [];
  const node = () => {
    let key;
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "id") key = a;
      if (method === "on_click") clicks.set(key, a);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const h = {
    ...rules, ...registry, seenList: rules.seen, apps, shared: key => state[key], checking: () => false,
    theme: () => ({}), settings: () => ({}), window: () => null, appHome: () => "/demo",
    props: () => ({ overlay: "o1", section: "usage", tab: "models", agent: "claude", model: "local-chat" }),
    div: node, h_flex: node, v_flex: node, icon: node, button: node, caption: node, segmented: node, input: node, row: node, section: node,
    InputState: { new: ({ value }) => ({ on() {}, focus() {}, value: () => value, set_value: v => { value = v; } }) },
    readTextFile: async path => { paths.push(path); return path.endsWith("mod.json") ? "{}" : null; },
  };
  const { ModelSettings } = functionsFrom(new URL("./settings-models.js", import.meta.url), { ...h }, ["ModelSettings"]);
  const { UsageSettings } = functionsFrom(new URL("./settings.js", import.meta.url), { ...h, ModelSettings }, ["UsageSettings"]);
  const mod = view(new URL("./main.js", import.meta.url), { ...h, UsageSettings });
  const { cx, settle } = events();
  cx.focus_handle = () => ({ focus() {} });
  mod.init({}, cx);
  await settle();
  assert.equal(mod.section, "usage");
  assert.equal(mod.usage.tab, "models");
  assert.equal(mod.usage.models.price.in.value(), "1.5");
  assert.equal(mod.usage.models.price.out.value(), "3");
  assert.equal(mod.usage.helpers.claude, false); // Old installed mod without helpers.
  assert.ok(paths.includes("/demo/mods/agent-usage/mod.json"));
  assert.equal(mod.usage.helpers.simple, false);
  assert.equal(mod.usage.helpers.forecast, false);
  assert.ok(paths.includes("/demo/mods/agent-usage/forecast-schedule.js"));
  assert.ok(paths.includes("/demo/mods/agent-usage/compact.js"));
  mod.render();
  mod.usage.models.price.in.set_value("2");
  clicks.get("section-quick")({}, cx);
  assert.equal(mod.section, "quick");
  clicks.get("section-usage")({}, cx);
  assert.equal(mod.section, "usage");
  assert.equal(mod.usage.models.price.in.value(), "2");
  assert.equal(JSON.stringify(state), initial);
});

test("Settings without Agent Usage falls back to External Apps on an old section link", async () => {
  const mod = view(new URL("./main.js", import.meta.url), { appHome: () => "/demo", readTextFile: async () => null });
  const { cx, settle } = events();
  mod.section = "usage";
  mod.usage = {};
  mod.findUsage(cx);
  await settle();
  assert.equal(mod.hasUsage, false);
  assert.equal(mod.section, "apps");
});

test("the menus read the order saved by settings and skip disabled launchers", () => {
  const old = apps.readApps(JSON.stringify({ apps: [custom, "vscode"], keep: 42 }));
  let updated = apps.move(old, 1, -1);
  assert.deepEqual(config(JSON.stringify(updated)).map(a => a.id), ["vscode", "studio"]);
  updated = apps.toggle(updated, custom, false);
  assert.deepEqual(config(JSON.stringify(updated)).map(a => a.id), ["vscode"]);
  const reopened = apps.readApps(JSON.stringify(updated));
  assert.deepEqual(apps.inactive(reopened), [custom, "obsidian", "textedit"]);
  assert.deepEqual(apps.toggle(reopened, custom, true).apps, ["vscode", custom]);
  assert.equal(reopened.keep, 42);
  assert.deepEqual(old.apps, [custom, "vscode"]);
  assert.deepEqual(apps.readApps(null).apps, ["vscode", "obsidian", "textedit"]);
  assert.deepEqual(apps.readApps('{"apps":[]}').apps, []);
});

test("editing the local launcher preserves other platforms and literal argument boundaries", () => {
  const entry = apps.launcher(custom, "macos", { id: "studio", label: "Studio 2", folder: true, file: true,
    extensions: ".js, .md", bundle: false, program: "studio", args: "--project\n{repo}\none argument", at: "{path}:{line}:{column}" });
  assert.deepEqual(entry.launch.linux, custom.launch.linux);
  assert.deepEqual(entry.launch.macos, { command: "studio", args: ["--project", "{repo}", "one argument"], at: ["{path}:{line}:{column}"] });
  const doc = apps.saveLauncher({ apps: [], disabledApps: [custom] }, custom, entry);
  assert.deepEqual(apps.readApps(JSON.stringify(doc)).disabledApps, [entry]);
  assert.deepEqual(doc.apps, []);
  assert.throws(() => apps.readApps(JSON.stringify(apps.saveLauncher(doc, null, entry))), /unique/);
  assert.throws(() => apps.readApps('{"apps":42}'));
  assert.throws(() => apps.readApps('{"apps":["default"]}'));
});

test("conflicting edits and invalid files survive a settings save", async () => {
  let file = null;
  const mod = view(new URL("./main.js", import.meta.url), { apps, appHome: () => "/demo",
    readTextFile: async () => file,
    writeTextFile: async (_path, text, expected) => {
      if (file !== expected) throw Error("File changed");
      file = text;
    } });
  const { cx, settle } = events();
  mod.load(cx); await settle();
  mod.save(cx, { ...mod.doc, apps: ["vscode"] }); await settle();
  assert.deepEqual(JSON.parse(file).apps, ["vscode"]);
  file = '{"apps":["textedit"],"project":"elsewhere"}';
  mod.save(cx, { ...mod.doc, apps: [] }); await settle();
  assert.match(mod.error, /Reload/);
  assert.equal(JSON.parse(file).project, "elsewhere");
  file = "invalid JSON";
  mod.load(cx); await settle();
  assert.equal(mod.doc, null);
  mod.save(cx, { apps: [] }); await settle();
  assert.equal(file, "invalid JSON");
});

test("timeout changes use the runner's key and reject stale or invalid input", () => {
  const state = new Map();
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: k => state.get(k), setShared: (k, v) => state.set(k, v),
  });
  const { cx } = events();
  let input = "0";
  mod.timeout = { value: () => input, set_value: v => { input = v; } };
  mod.saveTimeout(cx);
  assert.equal(state.size, 0);
  input = "4.5"; mod.saveTimeout(cx);
  assert.equal(state.get("quick-actions.timeoutMin"), 4.5);
  state.set("quick-actions.timeoutMin", 12);
  input = "8"; mod.saveTimeout(cx);
  assert.equal(input, "12");
  assert.equal(state.get("quick-actions.timeoutMin"), 12);
});

test("double-click extensions can be applied, corrected and cleared", () => {
  const state = new Map(), key = "file-explorer.externalExtensions";
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: k => state.get(k), setShared: (k, v) => state.set(k, Array.from(v)),
  });
  const { cx } = events();
  let value = "PDF, .png .PDF, tar.gz";
  mod.extensionsBase = "";
  mod.extensions = { value: () => value, set_value: v => { value = v; } };
  mod.saveExtensions(cx);
  assert.deepEqual(state.get(key), [".pdf", ".png", ".tar.gz"]);
  assert.equal(value, ".pdf, .png, .tar.gz");
  for (const invalid of ["*.png", "docs/.pdf", ".", ".\u0307"]) {
    value = invalid; mod.saveExtensions(cx);
    assert.match(mod.extensionsError, /Enter file extensions/);
    assert.equal(state.get(key).length, 3);
  }
  value = "PDF, İ"; mod.saveExtensions(cx);
  assert.equal(value, ".pdf, .i\u0307");
  mod.saveExtensions(cx);
  assert.equal(mod.extensionsError, "");
  value += ", png"; mod.saveExtensions(cx);
  assert.deepEqual(state.get(key), [".pdf", ".i\u0307", ".png"]);
  state.set(key, [".svg"]);
  value = ""; mod.saveExtensions(cx);
  assert.equal(value, ".svg");
  assert.match(mod.extensionsError, /changed elsewhere/);
  value = ""; mod.saveExtensions(cx);
  assert.deepEqual(state.get(key), []);
  assert.equal(mod.extensionsError, "");
});

test("Features switches share choices across layouts and keep the interval through off/on", () => {
  const state = {}, controls = new Map();
  const el = { w_full: () => el, child: () => el, gap: () => el, text_size: () => el, text_color: () => el };
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    layoutOptions: () => ({}), div: () => el, v_flex: () => el, card() {}, caption() {}, heading() {}, row() {},
    toggle: (_t, id, label, on, click) => controls.set(id, { on, click }),
    segmented: (_t, id, choices, value, click) => controls.set(id, { choices, value, click }),
  });
  const keys = ["machine_stats", "spotify_mini", "agent_usage", "container_discovery", "agent_tasks", "issues"];
  mod.available = Object.fromEntries(keys.map(k => [k, true]));
  mod.platform = "macos";
  mod.features({});
  const refresh = controls.get("stats-refresh");
  assert.deepEqual(Array.from(refresh.choices, c => c[0]), ["10", "30", "60"]);
  assert.equal(refresh.value, "10");
  refresh.click("30");
  for (const k of keys) {
    const control = controls.get("feature-" + k);
    assert.ok(control.on);
    control.click();
  }
  controls.clear();
  mod.features({});
  assert.equal(controls.has("stats-refresh"), false);
  for (const k of keys) assert.equal(controls.get("feature-" + k).on, false);
  controls.get("feature-machine_stats").click();
  controls.clear();
  mod.platform = "windows";
  mod.available.agent_usage = false;
  mod.features({});
  assert.equal(controls.has("feature-spotify_mini"), false);
  assert.equal(controls.has("feature-agent_usage"), false);
  assert.equal(controls.get("stats-refresh").value, "30");
  assert.equal(state["powertools.features"].container_discovery, false);
  assert.equal(state["powertools.features"].agent_tasks, false);
});

test("the embedded Collection switch uses the same mode preference as Agent Usage", async () => {
  const mode = await import("./usage-mode.js");
  const state = {};
  const el = new Proxy({}, { get: () => () => el });
  let flip;
  const { collectionSettings } = functionsFrom(new URL("./settings-collection.js", import.meta.url), {
    ...mode, ...registry, section: () => el, row: () => el, v_flex: () => el,
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    toggle: (_t, id, label, on, click) => { if (id === "simple-mode") flip = click; },
  }, ["collectionSettings"]);
  collectionSettings({});
  flip();
  assert.equal(state["agent-usage.simpleMode"], true);
});
