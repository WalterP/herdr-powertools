// herdrMod fork: the all-repositories view. Every repository the panel found for the folder
// (`survey()` in main.js) is a section of its own: pinned ones first, hidden ones apart, and a
// tick on each that says whether the next commit goes to it. Nothing here touches the app, so
// it runs under `node` (repos.test.mjs).
//
// Pins, hides and ticks are kept per workspace (the outermost repository found), as the keys of
// its sections: a repository's folder below the top, "" for the top itself.

// The outermost repository found: the workspace the sections are named and kept under.
export function workspaceTop(survey) {
  const repos = survey?.repos ?? [];
  return (repos.find((r) => r.kind === "around") ?? repos.find((r) => r.kind === "here"))?.root ?? survey?.base ?? null;
}

const base = (path) => path.slice(path.lastIndexOf("/") + 1);
export const repoKey = (root, top) => (root === top ? "" : top && root.startsWith(`${top}/`) ? root.slice(top.length + 1) : root);
// The top itself is shown by its folder's name.
export const repoName = (root, top) => repoKey(root, top) || base(root);

// What was kept for a workspace, whatever was stored: { pinned, hidden, ticks? }. `ticks` is
// left out until one is changed by hand: then the default (below) no longer applies.
export function readPrefs(value) {
  const list = (x) => (Array.isArray(x) ? x.filter((k) => typeof k === "string") : []);
  const out = { pinned: list(value?.pinned), hidden: list(value?.hidden) };
  if (Array.isArray(value?.ticks)) out.ticks = list(value.ticks);
  return out;
}

// The sections in order: { shown, hidden }. Pinned ones first, in the order they were pinned,
// then the others as found. A hidden one is never among the shown, pinned or not.
export function order(repos, prefs, top) {
  const p = readPrefs(prefs);
  const all = repos.map((r) => ({ root: r.root, key: repoKey(r.root, top), name: repoName(r.root, top) }));
  for (const s of all) { s.pinned = p.pinned.includes(s.key); s.hidden = p.hidden.includes(s.key); }
  const visible = all.filter((s) => !s.hidden);
  const pinned = p.pinned.map((k) => visible.find((s) => s.key === k)).filter(Boolean);
  return { shown: [...pinned, ...visible.filter((s) => !s.pinned)], hidden: all.filter((s) => s.hidden) };
}

// The keys a commit goes to: as ticked by hand, or else every repository with something staged.
// `statusOf(root)`: its parsed status (git.parseStatus), null when it was not read.
export function ticked(sections, prefs, statusOf) {
  const p = readPrefs(prefs), keys = new Set(sections.map((s) => s.key));
  if (p.ticks) return new Set(p.ticks.filter((k) => keys.has(k)));
  return new Set(sections.filter((s) => statusOf(s.root)?.staged.length > 0).map((s) => s.key));
}

// One commit request per ticked repository that has something to commit, as the single view
// makes it: what is staged, or everything when nothing is. Each checks its own branch.
export function commitRequests(sections, ticks, statusOf, message, on) {
  const out = [];
  for (const s of sections) {
    const st = statusOf(s.root);
    if (!ticks.has(s.key) || !st || !(st.staged.length + st.unstaged.length)) continue;
    out.push({ op: "commit", root: s.root, on: on ?? null, name: s.name, message, all: st.staged.length === 0, expect: { branch: st.branch } });
  }
  return out;
}

// Runs requests one after the other: one that fails stops none of the others. [{ name, root,
// error?, note? }], in order.
export async function runEach(requests, perform) {
  const out = [];
  for (const r of requests) {
    let done;
    try { done = await perform(r); } catch (e) { done = { error: String(e?.message ?? e) }; }
    out.push({ name: r.name, root: r.root, ...(done?.error ? { error: done.error } : done?.note ? { note: done.note } : {}) });
  }
  return out;
}

// What a round of writes says: the failures by repository, or how many went well.
export function summary(results, verb) {
  const failed = results.filter((x) => x.error);
  if (failed.length) return { error: failed.map((x) => `${x.name}: ${x.error}`).join("; ") };
  return { text: `${verb} ${results.length} repositor${results.length === 1 ? "y" : "ies"}` };
}

// ---- Fetch & update main

// What tells a repository's default branch, read with `git for-each-ref` and these arguments.
export const DEFAULT_ARGS = ["for-each-ref", "--format=%(refname)%09%(symref)",
  "refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master", "refs/heads/main", "refs/heads/master"];

// Its default branch: where origin/HEAD leads, else main, else master (origin's, then a local
// one). null when there is none, or its name would be an option.
export function defaultBranch(text) {
  const found = new Map(String(text ?? "").split("\n").filter(Boolean).map((l) => l.split("\t")));
  const head = found.get("refs/remotes/origin/HEAD");
  let name = head?.startsWith("refs/remotes/origin/") ? head.slice(20) : null;
  name ??= ["main", "master"].find((b) => found.has(`refs/remotes/origin/${b}`)) ?? ["main", "master"].find((b) => found.has(`refs/heads/${b}`)) ?? null;
  return name && !name.startsWith("-") ? name : null;
}

// The one request that updates a repository, fetching as it does: { request, note? } with
// `note` said when it went well. `main`: its default branch; `sha`: that branch's tip here (null:
// no such local branch); `st`: its parsed status; `remotes`: its remotes' names.
//   - main checked out with no change to a tracked file: `pull` (fast-forward only)
//   - another branch checked out: `forward`, `git fetch origin main:main`, which git refuses
//     unless it is a fast-forward, and for a branch checked out in another worktree
//   - otherwise only a `fetch`, saying why nothing moved
export function updateStep({ main, sha, st, remotes }) {
  const fetch = (note) => ({ request: { op: "fetch" }, note });
  if (!remotes.includes("origin")) return fetch("Fetched; no remote called origin");
  if (!main) return fetch("Fetched; origin names no default branch");
  if (!sha) return fetch(`Fetched; no local ${main}`);
  if (st.branch === main) {
    if ([...st.staged, ...st.unstaged].some((f) => f.mark !== "U")) return fetch(`Fetched; ${main} has uncommitted changes, so it was not pulled`);
    return { request: { op: "pull", expect: { branch: main } } };
  }
  return { request: { op: "forward", branch: main, remote: "origin", remoteBranch: main, expect: { branch: st.branch, refs: [[`refs/heads/${main}`, sha]] } } };
}

// Fetches one repository and fast-forwards its default branch. `read(args)` runs a read-only
// git there; `perform` is ops.perform. Resolves with { name, root, error? | note }.
export async function updateRepo(section, st, on, read, perform) {
  const { name, root } = section;
  try {
    const [refs, remotes] = await Promise.all([read(DEFAULT_ARGS), read(["remote"])]);
    const main = defaultBranch(refs.stdout);
    const tip = (await (main ? read(["rev-parse", "-q", "--verify", `refs/heads/${main}`]) : null))?.stdout.trim() || null;
    const step = updateStep({ main, sha: tip, st, remotes: remotes.stdout.split("\n").filter(Boolean) });
    const done = await perform({ ...step.request, root, on: on ?? null });
    if (done?.error) return { name, root, error: done.error };
    if (step.note) return { name, root, note: step.note };
    const now = (await read(["rev-parse", "-q", "--verify", `refs/heads/${main}`])).stdout.trim();
    if (now === tip) return { name, root, note: `${main} is up to date` };
    const count = Number((await read(["rev-list", "--count", `${tip}..${now}`])).stdout.trim()) || 0;
    return { name, root, note: `${main} +${count} commit${count === 1 ? "" : "s"}` };
  } catch (e) {
    return { name, root, error: String(e?.message ?? e) };
  }
}

// ---- Commits per repository

// The latest commits of HEAD alone, read as the graph's log is (git.parseLog reads it).
export const recentArgs = (n) => ["log", "--date-order", `-n${n}`, "-z", "--format=%H%x1f%P%x1f%at%x1f%an%x1f%s", "HEAD"];
