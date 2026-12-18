import test from "node:test";
import assert from "node:assert/strict";
import { view, events } from "../../../../docs/tests/mod-view.mjs";

const main = new URL("./main.js", import.meta.url);

// herdrMod fork: the AI writer is gone; drafts are typed by hand, per machine and worktree.
const local = JSON.stringify([null, "/work"]), remote = JSON.stringify(["host", "/work"]);

test("drafts follow the resolved worktree and machine, and a commit clears only its own", async () => {
  const { cx, settle } = events();
  // The commit ends after another repository is shown: its busy mark must still go.
  const panel = view(main, { ops: { perform: async () => { panel.showDraft(remote); return {}; } } });
  let field = "";
  Object.assign(panel, { root: "/work", on: null, status: { staged: [1], unstaged: [] }, drafts: new Map(), pending: {},
    input: { value: () => field, set_value: value => { field = value; } }, refresh() {} });
  panel.showDraft(local); panel.setDraft(local, "Mine");
  panel.showDraft(remote); panel.setDraft(remote, "Other work");
  assert.equal(field, "Other work");
  panel.showDraft(local);
  assert.equal(field, "Mine");
  assert.deepEqual(JSON.parse(panel.pending.commitDrafts), { [local]: "Mine", [remote]: "Other work" });
  await panel.act({ op: "commit", root: "/work", on: null, message: "Mine" }, cx); await settle();
  panel.showDraft(local);
  assert.equal(field, "");
  assert.equal(panel.busy, null);
  assert.deepEqual(JSON.parse(panel.pending.commitDrafts), { [remote]: "Other work" });
});
