import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const key = "powertools.features";
const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));

function setup(readTextFile) {
  const values = { layout: "demo" }, calls = [];
  const host = {
    readTextFile, platform: () => "darwin", appHome: () => "/fixture", layout: () => layout,
    shared: name => values[name], setShared: (name, value) => { values[name] = value; },
    run: (command, { id }) => calls.push([command, id]),
  };
  return { values, calls, host, ...functionsFrom(new URL("feature-blocks.js", import.meta.url),
    host, ["importFeatures", "syncBlocks", "find", "followBlocks"]) };
}

test("the active layout seeds shared preferences once, without other layout fields", async () => {
  const saved = { spotify_mini: false, machine_stats: true, stats_interval: "60", container_discovery: false };
  let reads = 0;
  const h = setup(async () => {
    reads++;
    return JSON.stringify({ layouts: { demo: { ...saved, agent_usage: "false", helpers: "show" }, other: { agent_usage: false } } });
  });
  await h.importFeatures();
  assert.deepEqual({ ...h.values[key] }, saved);
  h.values[key].machine_stats = false;
  await h.importFeatures();
  assert.equal(reads, 1);
  assert.equal(h.values[key].machine_stats, false);
});

test("late migration cannot overwrite a change or an active layout switch", async () => {
  for (const change of [{ layout: "other" }, { [key]: { machine_stats: true } }]) {
    const h = setup(async () => '{"layouts":{"demo":{"machine_stats":false}}}');
    const pending = h.importFeatures();
    Object.assign(h.values, change);
    await pending;
    assert.equal(h.values[key], change[key]);
  }
});

test("the status block shows only installed, enabled features and hides them without editing the layout file", async () => {
  const h = setup(async path => path.includes("/spotify-mini/") ? null : "{}");
  assert.equal(h.find(layout, "status").content.props.manageFeatures, true);
  h.values[key] = { agent_usage: false, issues: false };
  await h.syncBlocks();
  assert.deepEqual(h.calls, [["layout.show", "database"], ["layout.show", "machine-stats"]]);
  const block = h.find(layout, "machine-stats");
  assert.equal(block.hidden, true);
  block.hidden = false;
  try {
    h.values[key].machine_stats = false;
    await h.syncBlocks();
    assert.deepEqual(h.calls.at(-1), ["layout.hide", "machine-stats"]);
  } finally { block.hidden = true; }
});

test("turning Issues off while it is the panel shown goes back to Files first", async () => {
  const h = setup(async () => "{}");
  const block = h.find(layout, "issues"), body = h.find(layout, "panel-body");
  assert.equal(block.hidden, true);
  h.values[key] = { agent_usage: false, machine_stats: false, database_explorer: false, spotify_mini: false, issues: false };
  block.hidden = false;
  try {
    await h.syncBlocks();
    assert.deepEqual(h.calls.splice(0), [["layout.hide", "issues"]], "another panel stays");
    body.active = "issues";
    const selected = [];
    h.host.run = (command, args) => selected.push([command, { ...args }]);
    await h.syncBlocks();
    assert.deepEqual(selected, [["layout.select", { stack: "panel-body", child: "files" }], ["layout.hide", { id: "issues" }]]);
  } finally { block.hidden = true; body.active = "files"; }
});

test("late manifest replies do not show disabled blocks", async () => {
  const h = setup(async () => "{}");
  h.values[key] = {};
  const pending = h.syncBlocks();
  h.values[key] = { agent_usage: false, machine_stats: false, database_explorer: false, spotify_mini: false, issues: false };
  await pending;
  assert.deepEqual(h.calls, []);
});

test("a live layout update adds Issues after the status mod has checked the old layout", async () => {
  const h = setup(async () => "{}");
  const owner = {}, { cx, settle } = events();
  const old = structuredClone(layout);
  const body = h.find(old, "panel-body");
  body.children = body.children.filter(child => child.id !== "issues");
  h.host.layout = () => old;
  h.values[key] = { machine_stats: false, database_explorer: false, agent_usage: false, spotify_mini: false };
  h.followBlocks(owner, cx);
  await settle();
  assert.deepEqual(h.calls, []);

  h.host.layout = () => layout;
  h.followBlocks(owner, cx);
  await settle();
  h.followBlocks(owner, cx);
  await settle();
  assert.deepEqual(h.calls, [["layout.show", "issues"]]);
});

test("watch only for missing enabled packages, and release the watch on disable", async () => {
  const h = setup(async () => null);
  const owner = {}, tasks = [];
  const cx = { sleep: async () => {}, spawn: fn => tasks.push(fn(cx)) };
  let watches = 0, cancels = 0;
  h.host.watchFolder = () => {
    watches++;
    let resolve;
    const pending = new Promise(done => { resolve = done; });
    pending.cancel = () => { cancels++; resolve([]); };
    return pending;
  };
  h.values[key] = { machine_stats: false, database_explorer: false, agent_usage: false, issues: false };
  h.followBlocks(owner, cx);
  h.followBlocks(owner, cx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(watches, 1);
  h.values[key].spotify_mini = false;
  h.followBlocks(owner, cx);
  await Promise.all(tasks);
  assert.equal(cancels, 1);
  assert.equal(watches, 1);
});
