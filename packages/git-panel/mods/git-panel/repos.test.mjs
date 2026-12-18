// herdrMod fork: the all-repositories view (repos.js): section order, ticks, the default branch,
// and, against real repositories, a commit to two ticked ones and Fetch & update main.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { functionsFrom, view, events } from "../../../../docs/tests/mod-view.mjs";
import * as gitModule from "./git.js";
import * as repos from "./repos.js";

const source = (name) => new URL(`./${name}.js`, import.meta.url);
const status = (staged = [], unstaged = [], branch = "main") => ({ branch, oid: "a".repeat(40), staged, unstaged, ahead: 0, behind: 0 });

test("sections: pinned first in pin order, hidden apart, named below the top", () => {
  const top = "/w/app";
  const found = [{ root: "/w/app", kind: "here" }, { root: "/w/app/lib", kind: "inside" }, { root: "/w/app/tools/cli", kind: "inside" }, { root: "/w/app/docs", kind: "inside" }];
  const { shown, hidden } = repos.order(found, { pinned: ["docs", "lib", "gone"], hidden: ["tools/cli", "lib"] }, top);
  assert.deepEqual(shown.map((s) => s.key), ["docs", ""]);
  assert.deepEqual(hidden.map((s) => s.key), ["lib", "tools/cli"]);
  assert.equal(shown[1].name, "app");
  assert.equal(hidden[1].name, "tools/cli");
  assert.equal(repos.order(found, null, top).shown.length, 4);
  // The top is the outermost repository found: one the folder's own is inside of.
  assert.equal(repos.workspaceTop({ repos: [{ root: "/w", kind: "around" }, { root: "/w/app", kind: "here" }] }), "/w");
  assert.equal(repos.workspaceTop({ repos: [{ root: "/w/a", kind: "inside" }], base: "/w" }), "/w");
});

test("ticks: by default the repositories with something staged; once changed, as kept", () => {
  const sections = [{ root: "/w", key: "" }, { root: "/w/lib", key: "lib" }, { root: "/w/cli", key: "cli" }];
  const st = { "/w": status([{ path: "a", mark: "M" }]), "/w/lib": status([], [{ path: "b", mark: "M" }]) };
  const of = (root) => st[root] ?? null;
  assert.deepEqual([...repos.ticked(sections, {}, of)], [""]);
  assert.deepEqual([...repos.ticked(sections, { ticks: ["lib", "gone"] }, of)], ["lib"]);
  assert.deepEqual([...repos.ticked(sections, { ticks: [] }, of)], []);
  assert.deepEqual(repos.readPrefs({ pinned: ["a", 3], hidden: "x" }), { pinned: ["a"], hidden: [] });
});

test("commit requests: one per ticked repository with changes, each with its own branch", () => {
  const sections = [{ root: "/w", key: "", name: "w" }, { root: "/w/lib", key: "lib", name: "lib" }, { root: "/w/cli", key: "cli", name: "cli" }];
  const st = { "/w": status([{ path: "a", mark: "M" }]), "/w/lib": status([], [{ path: "b", mark: "M" }], "dev"), "/w/cli": status() };
  const list = repos.commitRequests(sections, new Set(["", "lib", "cli"]), (r) => st[r], "Fix", null);
  assert.deepEqual(list.map((r) => [r.root, r.all, r.expect.branch]), [["/w", false, "main"], ["/w/lib", true, "dev"]]);
});

test("one failing commit stops none of the others, and is named", async () => {
  const seen = [];
  const results = await repos.runEach([{ name: "a", root: "/a" }, { name: "b", root: "/b" }, { name: "c", root: "/c" }], async (r) => {
    seen.push(r.root);
    if (r.root === "/b") return { error: "hook said no" };
    if (r.root === "/c") throw new Error("gone");
    return {};
  });
  assert.deepEqual(seen, ["/a", "/b", "/c"]);
  assert.deepEqual(repos.summary(results, "Committed to"), { error: "b: hook said no; c: gone" });
  assert.deepEqual(repos.summary([{ name: "a" }, { name: "b" }], "Committed to"), { text: "Committed to 2 repositories" });
});

test("the default branch: origin/HEAD, else main, else master", () => {
  assert.equal(repos.defaultBranch("refs/remotes/origin/HEAD\trefs/remotes/origin/trunk\nrefs/remotes/origin/main\t\n"), "trunk");
  assert.equal(repos.defaultBranch("refs/remotes/origin/master\t\nrefs/remotes/origin/main\t\n"), "main");
  assert.equal(repos.defaultBranch("refs/heads/master\t\n"), "master");
  assert.equal(repos.defaultBranch("refs/remotes/origin/HEAD\trefs/remotes/origin/-x\n"), null);
  assert.equal(repos.defaultBranch(""), null);
  const st = (branch, unstaged = []) => status([], unstaged, branch);
  const remotes = ["origin"], sha = "b".repeat(40);
  assert.equal(repos.updateStep({ main: "main", sha, st: st("main"), remotes }).request.op, "pull");
  // An untracked file is no reason not to pull; a changed tracked one is.
  assert.equal(repos.updateStep({ main: "main", sha, st: st("main", [{ path: "n", mark: "U" }]), remotes }).request.op, "pull");
  assert.equal(repos.updateStep({ main: "main", sha, st: st("main", [{ path: "m", mark: "M" }]), remotes }).request.op, "fetch");
  assert.deepEqual(repos.updateStep({ main: "main", sha, st: st("feature"), remotes }).request,
    { op: "forward", branch: "main", remote: "origin", remoteBranch: "main", expect: { branch: "feature", refs: [["refs/heads/main", sha]] } });
  assert.equal(repos.updateStep({ main: "main", sha: null, st: st("feature"), remotes }).request.op, "fetch");
  assert.equal(repos.updateStep({ main: "main", sha, st: st("feature"), remotes: [] }).request.op, "fetch");
});

// ---- against real repositories

const fixture = (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-repos-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const exec = (command, args, { cwd }) => {
    const r = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const git = (cwd, ...args) => {
    const r = exec("git", args, { cwd });
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  const init = (path) => {
    mkdirSync(path, { recursive: true });
    git(path, "init", "-q", "-b", "main");
    git(path, "config", "user.name", "Fixture");
    git(path, "config", "user.email", "fixture@example.invalid");
    return git(path, "rev-parse", "--show-toplevel");
  };
  const put = (path, text) => writeFileSync(path, text + "\n");
  const sh = (args, options) => exec("sh", args, options);
  // The panel's transports leave out `file`, so a remote that is a folder can't be fetched. The
  // tests let it back in, here only, to have a remote at all.
  const withFile = (command, args, options) => exec(command, args.map((a) => (a === "GIT_ALLOW_PROTOCOL=ssh:https:http:git" ? `${a}:file` : a)), options);
  const make = (run) => {
    const { guard, probe } = functionsFrom(source("git-guard"), { exec: run, sh }, ["guard", "probe"]);
    return functionsFrom(source("ops"), { ...gitModule, exec: run, sh, guard, probe }, ["perform"]).perform;
  };
  const read = (root) => (args) => Promise.resolve(exec("env", [...gitModule.NO_FETCH, "git", ...gitModule.READ, ...args], { cwd: root }));
  const statusOf = (root) => gitModule.parseStatus(exec("git", gitModule.statusArgs, { cwd: root }).stdout);
  return { dir, git, init, put, exec, perform: make(withFile), strict: make(exec), read, statusOf };
};

test("a commit goes to each ticked repository: a root and the clone inside it", async (t) => {
  const { dir, git, init, put, perform, statusOf } = fixture(t);
  const top = init(join(dir, "app"));
  put(join(top, ".gitignore"), "lib/");
  put(join(top, "a.txt"), "one");
  git(top, "add", "."); git(top, "commit", "-q", "-m", "Start");
  const lib = init(join(top, "lib"));
  put(join(lib, "b.txt"), "one");
  git(lib, "add", "."); git(lib, "commit", "-q", "-m", "Start");
  // Both changed: the root with something staged, the clone with nothing staged.
  put(join(top, "a.txt"), "two"); git(top, "add", "a.txt");
  put(join(top, "c.txt"), "not staged");
  put(join(lib, "b.txt"), "two");
  const sections = repos.order([{ root: top, kind: "here" }, { root: lib, kind: "inside" }], {}, top).shown;
  const st = { [top]: statusOf(top), [lib]: statusOf(lib) };
  const of = (root) => st[root];
  // By default only the root (something staged) is ticked; tick the clone too.
  assert.deepEqual([...repos.ticked(sections, {}, of)], [""]);
  const list = repos.commitRequests(sections, new Set(["", "lib"]), of, "Both", null);
  const results = await repos.runEach(list, perform);
  assert.deepEqual(results.map((x) => x.error ?? null), [null, null]);
  assert.equal(git(top, "log", "-1", "--format=%s"), "Both");
  assert.equal(git(lib, "log", "-1", "--format=%s"), "Both");
  // The root's commit took what was staged only; the clone's, everything.
  assert.match(git(top, "status", "--porcelain"), /^\?\? c\.txt$/m);
  assert.equal(git(lib, "status", "--porcelain"), "");
  // A branch that moved under the panel refuses its commit, and the other still goes.
  put(join(top, "a.txt"), "three"); put(join(lib, "b.txt"), "three");
  const again = repos.commitRequests(sections, new Set(["", "lib"]), (root) => statusOf(root), "Again", null);
  git(lib, "switch", "-q", "-c", "elsewhere");
  const second = await repos.runEach(again, perform);
  assert.equal(second[0].error, undefined);
  assert.match(second[1].error, /branch changed/);
});

test("Fetch & update main: forwards main beside another branch, pulls a clean main, refuses one in a worktree", async (t) => {
  const { dir, git, init, put, perform, strict, read, statusOf } = fixture(t);
  const origin = join(dir, "origin.git");
  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  const up = init(join(dir, "upstream"));
  put(join(up, "a.txt"), "one");
  git(up, "add", "."); git(up, "commit", "-q", "-m", "Start");
  git(up, "push", "-q", origin, "main");
  const clone = (name) => {
    git(dir, "clone", "-q", origin, name);
    const root = join(dir, name);
    git(root, "config", "user.name", "Fixture"); git(root, "config", "user.email", "fixture@example.invalid");
    return git(root, "rev-parse", "--show-toplevel");
  };
  const beside = clone("beside"), onMain = clone("on-main"), dirty = clone("dirty"), held = clone("held");
  git(beside, "switch", "-q", "-c", "feature");
  put(join(beside, "wip.txt"), "uncommitted work on the feature branch");
  put(join(dirty, "a.txt"), "changed here");
  git(held, "switch", "-q", "-c", "feature");
  git(held, "worktree", "add", "-q", join(dir, "held-main"), "main");
  // Two new commits upstream.
  for (const n of ["two", "three"]) { put(join(up, "a.txt"), n); git(up, "commit", "-q", "-am", n); }
  git(up, "push", "-q", origin, "main");
  const tip = git(up, "rev-parse", "HEAD");
  const update = (root, name, run = perform) => repos.updateRepo({ root, name }, statusOf(root), null, read(root), run);

  const a = await update(beside, "beside");
  assert.equal(a.error, undefined, a.error);
  assert.equal(a.note, "main +2 commits");
  assert.equal(git(beside, "rev-parse", "refs/heads/main"), tip);
  // The work tree and the branch checked out are as they were.
  assert.equal(git(beside, "symbolic-ref", "--short", "HEAD"), "feature");
  assert.match(git(beside, "status", "--porcelain"), /wip\.txt/);

  const b = await update(onMain, "on-main");
  assert.equal(b.error, undefined, b.error);
  assert.equal(b.note, "main +2 commits");
  assert.equal(git(onMain, "rev-parse", "HEAD"), tip);
  assert.equal((await update(onMain, "on-main")).note, "main is up to date");

  const c = await update(dirty, "dirty");
  assert.match(c.note, /uncommitted changes/);
  assert.notEqual(git(dirty, "rev-parse", "HEAD"), tip);

  // main is checked out in a linked worktree: git refuses to move it from here.
  const d = await update(held, "held");
  assert.match(d.error, /refusing to fetch into branch 'refs\/heads\/main' checked out/);
  assert.notEqual(git(held, "rev-parse", "refs/heads/main"), tip);

  // Without the test's own transport list, a remote that is a folder is not reached at all.
  const e = await update(dirty, "dirty", strict);
  assert.match(e.error, /transport 'file' not allowed/);
});

test("the panel: Commit to several keeps the draft when one fails, and a section's request is said under it", async (t) => {
  const { dir, git, init, put, exec } = fixture(t);
  const top = init(join(dir, "app"));
  put(join(top, ".gitignore"), "lib/");
  git(top, "add", "."); git(top, "commit", "-q", "-m", "Start");
  const lib = init(join(top, "lib"));
  put(join(lib, "b.txt"), "one");
  git(lib, "add", "."); git(lib, "commit", "-q", "-m", "Start");
  put(join(top, "a.txt"), "two"); git(top, "add", "a.txt");
  put(join(lib, "b.txt"), "two");
  const statusOf = (root) => gitModule.parseStatus(exec("git", gitModule.statusArgs, { cwd: root }).stdout);
  let fail = null;
  const asked = [];
  const perform = async (r) => { asked.push([r.op, r.root, r.all]); return r.root === fail ? { error: "hook said no" } : {}; };
  const { cx, settle } = events();
  const panel = view(new URL("./main.js", import.meta.url), { ops: { perform }, git: gitModule, repos, exec: async (c, a, o) => exec(c, a, o) });
  let field = "";
  Object.assign(panel, {
    pin: { cwd: top, on: null }, everyRepo: true, root: top, on: null, status: statusOf(top), surveys: new Map(), repoPrefs: {}, repoNotes: new Map(),
    drafts: new Map(), pending: {}, input: { value: () => field, set_value: (v) => { field = v; } }, refresh() {},
  });
  panel.surveys.set(panel.folder(), { repos: [{ root: top, kind: "here" }, { root: lib, kind: "inside" }], statuses: { [lib]: statusOf(lib) } });
  const key = JSON.stringify([null, top]);
  panel.showDraft(key); panel.setDraft(key, "Both");
  // The clone has nothing staged: ticked by hand, its commit takes everything.
  panel.toggleTick("lib");
  fail = lib;
  panel.commitTicked(cx); await settle();
  assert.deepEqual(asked, [["commit", top, false], ["commit", lib, true]]);
  assert.equal(panel.busy, null);
  assert.equal(field, "Both", "a failure keeps the draft");
  assert.equal(panel.repoNotes.get(lib).text, "hook said no");
  assert.match(panel.note.error, /^lib: hook said no$/);
  fail = null; asked.length = 0;
  panel.commitTicked(cx); await settle();
  assert.equal(asked.length, 2);
  assert.equal(field, "", "all went well: the draft goes");
  assert.equal(panel.repoNotes.has(lib), false);
  // The ticks are back to the default.
  assert.equal("ticks" in panel.repoPrefs[key], false);
  // A request for the clone, from its file row: said under its section, nothing left busy.
  fail = lib;
  await panel.act({ op: "stage", root: lib, on: null, paths: ["b.txt"], expect: { branch: "main" } }, cx);
  assert.equal(panel.busy, null);
  assert.equal(panel.repoNotes.get(lib).text, "hook said no");
  assert.equal(panel.note, null);
});
