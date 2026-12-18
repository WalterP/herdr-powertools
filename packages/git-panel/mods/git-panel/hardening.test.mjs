// herdrMod fork: a repository that is only looked at runs none of its own programs.
// node --test packages/git-panel/mods/git-panel/hardening.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";
import { layout as lanes } from "./lanes.js";

const source = name => new URL(`./${name}.js`, import.meta.url);
const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const exec = (command, args, { cwd }) => {
  const r = spawnSync(command, args, { cwd, env, encoding: "utf8" });
  if (r.error) throw r.error;
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
};
const sh = (args, options) => exec("sh", args, options);

// A repository with a modified file, and `config` set in its own (local) config.
function repo(t, config = []) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-hardening-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) => assert.equal(exec("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { cwd }).code, 0);
  run("init", "-q", "-b", "main");
  writeFileSync(join(cwd, "a.txt"), "one\n");
  run("add", "-A"); run("commit", "-qm", "First");
  writeFileSync(join(cwd, "a.txt"), "two\n");
  for (const [key, value] of config) run("config", key, value);
  const ask = (args) => exec("env", [...git.NO_FETCH, "git", ...git.READ, ...args], { cwd });
  return { cwd, ask };
}

test("the gates see a repository's own filter and write programs, and only those", async t => {
  const plain = repo(t), evil = repo(t, [["filter.x.clean", "/path/evil.sh"]]), ssh = repo(t, [["core.sshCommand", "/path/evil.sh"]]);
  writeFileSync(join(evil.cwd, ".gitattributes"), "* filter=x\n");
  assert.equal(await git.namesFilterPrograms(plain.ask), false);
  assert.equal(await git.namesWritePrograms(plain.ask), false);
  assert.equal(await git.namesFilterPrograms(evil.ask), true);
  assert.equal(await git.namesWritePrograms(evil.ask), true);
  assert.equal(await git.namesFilterPrograms(ssh.ask), false);
  assert.equal(await git.namesWritePrograms(ssh.ask), true);
});

test("the panel does not read a repository whose filter would run, and runs no program of it", { skip: process.platform === "win32" }, async t => {
  const { cwd } = repo(t, [["filter.x.clean", "touch ran; cat"]]);
  writeFileSync(join(cwd, ".gitattributes"), "* filter=x\n");
  const { probe } = functionsFrom(source("git-guard"), { exec, sh }, ["probe"]);
  const panel = view(source("main"), { ops: { probe, below: async () => [] }, git, exec, lanes });
  Object.assign(panel, {
    pin: { cwd, on: null }, input: { value: () => "" }, find: { value: () => "", set_value() {} }, drafts: new Map(),
    pending: {}, bad: new Set(), choice: {}, surveys: new Map(), watch() {}, survey() {}, load() {},
  });
  const { cx, settle } = events();
  panel.refresh(cx); await settle();
  assert.equal(panel.error, git.FILTER_REFUSAL);
  assert.equal(panel.root, null);
  assert.ok(!existsSync(join(cwd, "ran")));
});

test("writes are refused for a repository's own programs, and a remote can't be an option", async t => {
  const { cwd } = repo(t, [["core.sshCommand", "/path/evil.sh"], ["tag.gpgSign", "true"], ["gpg.program", "/path/evil.sh"]]);
  const { guard, probe } = functionsFrom(source("git-guard"), { exec, sh }, ["guard", "probe"]);
  const { perform } = functionsFrom(source("ops"), { ...git, exec, sh, guard, probe }, ["perform"]);
  for (const op of ["fetch", "stage", "stash", "commit"]) {
    assert.equal((await perform({ op, root: cwd, on: null, message: "x" })).error, git.WRITE_REFUSAL, op);
  }
  // Only refs: allowed.
  assert.equal((await perform({ op: "tag", root: cwd, on: null, name: "v1", at: "HEAD" })).error, undefined);
  assert.equal((await perform({ op: "push", root: cwd, on: null, remote: "--receive-pack=x", branch: "main" })).error, "That is not a remote's name");
});
