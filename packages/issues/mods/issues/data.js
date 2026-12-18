// What GitHub knows about the open issues of the repository the focused pane is in, read
// with `gh` (its own login) in one GraphQL query per 100 issues, and the ways to group them.
// Nothing here writes to GitHub, and nothing touches the app but `exec`, so it runs under `node`.
//
// Any repository works without settings: GitHub's own issue types, "blocked by" relations and
// sub-issues come first, and labels are read by the spellings repositories commonly use
// (priorityOf, typeOf, areaOf, isBlockedLabel below).

import { exec } from "herdr";

const TIMEOUT = 30000;
const HOST = "github.com";
const PAGES = 5;

// As many of each as GitHub lets an issue have (10 assignees, 100 labels, 50 issues a relation), so
// that nothing goes missing unsaid: a blocker left out would make a blocked issue look ready.
// A related issue can be another repository's, so each says which one it is in.
const QUERY = `query($owner:String!,$name:String!,$cursor:String){repository(owner:$owner,name:$name){
nameWithOwner
labels(first:100){nodes{name}}
issues(first:100,after:$cursor,states:OPEN,orderBy:{field:UPDATED_AT,direction:DESC}){
totalCount pageInfo{hasNextPage endCursor}
nodes{number title url body createdAt updatedAt
issueType{name}
comments{totalCount}
assignees(first:10){nodes{login}}
labels(first:100){nodes{name color}}
blockedBy(first:50){nodes{number state title url repository{nameWithOwner}}}
blocking(first:50){nodes{number state title url repository{nameWithOwner}}}
parent{number title state url repository{nameWithOwner}}
subIssuesSummary{total completed}
}}}}`;

// The GitHub repository of a git root: `owner/name`, with the host before it when that isn't github.com
// (`git.example.com/owner/name`, as `gh` writes it), or null (with gh's error) when it is not on GitHub.
export async function repoOf(root, on) {
  const view = await exec("gh", ["repo", "view", "--json", "url", "-q", ".url"], { cwd: root, on, timeout: TIMEOUT });
  const [, host, repo] = /^https?:\/\/([^/]+)\/([^/]+\/[^/]+?)\/?$/.exec(view.stdout.trim()) ?? [];
  return { repo: view.code === 0 && repo ? (host === HOST ? repo : `${host}/${repo}`) : null, error: view.code === 0 ? null : (view.stderr || view.stdout).trim() };
}

// Does gh's error say that its login can't see the repository (any more), or that it has none? Not when
// GitHub is out of reach or the rate limit is used up: that passes, and says nothing about access.
export function isDenied(error) {
  return !/rate limit/i.test(error) && /could not resolve to a repository|bad credentials|http 40[13]\b|gh auth login|saml enforcement|not accessible by/i.test(error);
}

// The open issues (the last changed, at most 500), how many there are in all (`total`), and whether
// the repository has priority labels (`ranked`): among its first 100, also the ones no open issue
// carries, or on an open issue. `go()` is asked before each page after the first: once it says no,
// nothing more is run and the answer is null.
export async function fetchIssues(repo, root, on, go = () => true) {
  const [name, owner, host = HOST] = repo.split("/").reverse();
  const all = [];
  let cursor = null, ranked = false, total = 0;
  for (let page = 0; page < PAGES; page++) {
    if (page && !go()) return null;
    // `-f`, never `-F`, which sends a repository called `2048` as a number and is refused.
    // The host is always named: without it `gh api` asks its default one, whatever the checkout's is.
    const args = ["api", "graphql", "--hostname", host, "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`];
    if (cursor) args.push("-f", `cursor=${cursor}`);
    const r = await exec("gh", args, { cwd: root, on, timeout: TIMEOUT });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `gh exited ${r.code}`);
    const { issues, labels, nameWithOwner } = JSON.parse(r.stdout)?.data?.repository ?? {};
    if (!issues) throw new Error("GitHub returned no issues");
    all.push(...issues.nodes.map(n => normalize(n, nameWithOwner)));
    total = issues.totalCount;
    ranked ||= Boolean(labels?.nodes.some(l => isPriority(l.name)));
    if (!issues.pageInfo.hasNextPage) break;
    cursor = issues.pageInfo.endCursor;
  }
  return { issues: all, total, ranked: ranked || all.some(i => i.priority !== null) };
}

// ---- What labels say, by common conventions ----

// Words that name a priority level, after a `priority` prefix or before a `priority` suffix.
// Kubernetes' names (`priority/critical-urgent`...) are among them.
const PRIORITY_WORDS = [
  ["critical", "urgent", "blocker", "highest", "showstopper", "critical-urgent"],
  ["high", "important", "major", "important-soon"],
  ["medium", "normal", "moderate", "mid", "important-longterm"],
  ["low", "lowest", "minor", "trivial", "backlog", "someday", "awaiting-more-evidence"],
];

function priorityWord(word) {
  const w = word.trim().replace(/\s+/g, "-");
  const n = /^p?([0-9])$/.exec(w);
  if (n) return Math.min(3, Number(n[1]));
  const k = PRIORITY_WORDS.findIndex(words => words.includes(w));
  return k < 0 ? null : k;
}

// The priority a label names, 0 (most urgent) to 3, or null: `priority:P1`, `P1`, `P1: High`,
// `priority-2`, `priority: high`, `priority/critical-urgent`, `high priority`, `prio:low`...
// Levels past 3 (`P4`) count as 3.
export function priorityOf(name) {
  const s = name.trim().toLowerCase();
  const bare = /^p([0-9])(?![a-z0-9])/.exec(s);
  if (bare) return Math.min(3, Number(bare[1]));
  const before = /^(?:priority|prio|pri)\s*[:/\-_ ]\s*(.+)$/.exec(s);
  if (before) return priorityWord(before[1]);
  const after = /^(.+?)[\s\-_]+priority$/.exec(s);
  if (after) return priorityWord(after[1]);
  return null;
}

// A type label's name without its prefix (`type:bug`, `kind/feature`, or one of the common
// bare type names), or null.
export const TYPE_ORDER = ["bug", "security", "performance", "feature", "enhancement", "task", "refactor", "tech-debt", "chore", "documentation", "question"];

export function typeOf(name) {
  const m = /^(?:type|kind)\s*[:/]\s*(.+)$/i.exec(name.trim());
  if (m) return m[1].trim();
  return TYPE_ORDER.includes(name.trim().toLowerCase()) ? name.trim() : null;
}

// An area label's name without its prefix (`area:ui`, `area/ui`, `component:api`, `scope:docs`), or null.
export function areaOf(name) {
  const m = /^(?:area|component|scope)\s*[:/]\s*(.+)$/i.exec(name.trim());
  return m ? m[1].trim() : null;
}

// Does a label say that an issue can't go on: `blocked`, `blocked: upstream`, `blocked by design`,
// `status: blocked`, `S-blocked`? Not `unblocked`, `blocker` or `blocked users`, which say something else.
export function isBlockedLabel(name) {
  const s = name.trim().toLowerCase().replace(/^(?:status|state|s)\s*[:/\-]\s*/, "");
  return /^blocked(?:$|\s*[:/(]|[\s\-_]+(?:by|on|upstream|external|externally)(?![a-z0-9]))/.test(s);
}

// What an issue's labels (and GitHub issue type, which wins over type labels) say.
export function classify(names, issueType = null) {
  const levels = names.map(priorityOf).filter(p => p !== null);
  return {
    priority: levels.length ? Math.min(...levels) : null,
    areas: [...new Set(names.map(areaOf).filter(Boolean))],
    types: issueType ? [issueType] : [...new Set(names.map(typeOf).filter(Boolean))],
  };
}

export const isPriority = name => priorityOf(name) !== null;

// `own` is the repository the issues are in, as GitHub names it now (it may have been renamed).
function normalize(n, own) {
  const open = list => list.nodes.filter(d => d.state === "OPEN").map(d => related(d, own));
  const labels = n.labels.nodes.map(l => ({ name: l.name, color: `#${l.color}` }));
  const names = labels.map(l => l.name);
  const issueType = n.issueType?.name ?? null;
  return {
    number: n.number,
    title: n.title,
    url: n.url,
    body: (n.body ?? "").trim(),
    created: Date.parse(n.createdAt),
    updated: Date.parse(n.updatedAt),
    comments: n.comments.totalCount,
    assignees: n.assignees.nodes.map(a => a.login),
    labels,
    names,
    issueType,
    ...classify(names, issueType),
    blockedBy: open(n.blockedBy),
    blockedByDone: n.blockedBy.nodes.filter(d => d.state !== "OPEN").length,
    blocking: open(n.blocking),
    parent: n.parent && related(n.parent, own),
    sub: n.subIssuesSummary?.total ? n.subIssuesSummary : null,
  };
}

// An issue another one names: { number, title, url, elsewhere }, `elsewhere` its repository when that is
// not this one, where the number would be some other issue's.
function related({ number, title, url, repository }, own) {
  return { number, title, url, elsewhere: repository.nameWithOwner === own ? null : repository.nameWithOwner };
}

// Release work and things that are broken go first, then what holds up the most other work.
function weight(i) {
  return (i.priority ?? 4) * 100
    - (i.names.includes("release") ? 20 : 0)
    - (i.types.some(x => x.toLowerCase() === "bug") ? 10 : 0)
    - Math.min(9, i.blocking.length * 3);
}

export function sorted(list) {
  return [...list].sort((a, b) => weight(a) - weight(b) || b.updated - a.updated);
}

// The issues that match every word typed: in the title, a label, the issue type or an assignee, or
// at the start of the number. `#12` is that issue, or while there is none the numbers that start
// so; `@name` looks at assignees only.
export function search(issues, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return issues;
  const exact = new Set(words.filter(w => issues.some(i => w === `#${i.number}`)));
  return issues.filter(i => {
    const number = String(i.number), people = i.assignees.map(a => a.toLowerCase());
    const texts = [i.title, ...i.names, i.issueType ?? ""].map(x => x.toLowerCase()).concat(people);
    return words.every(w => /^#\d+$/.test(w) ? (exact.has(w) ? w === `#${number}` : number.startsWith(w.slice(1)))
      : /^@./.test(w) ? people.some(a => a.includes(w.slice(1)))
      : number.startsWith(w) || texts.some(x => x.includes(w)));
  });
}

export const VIEWS = [
  { id: "priority", label: "Priority" },
  { id: "flow", label: "Flow" },
  { id: "area", label: "Area" },
  { id: "type", label: "Type" },
];

// The group of what has no priority, area or type. Labels make lowercase ids, so none can make this one.
export const NONE = "NONE";

// Groups for a view: [{ id, title, hint?, issues }], empty groups left out.
export function grouped(view, issues) {
  const by = (keys, pick, title, rest) => {
    const groups = keys.map(k => ({ id: k, title: title(k), issues: [] }));
    const other = { id: NONE, title: rest, issues: [] };
    for (const i of issues) {
      const ks = pick(i);
      if (!ks.length) other.issues.push(i);
      for (const k of ks) {
        let g = groups.find(x => x.id === k);
        if (!g) groups.push(g = { id: k, title: title(k), issues: [] });
        g.issues.push(i);
      }
    }
    return [...groups, other].filter(g => g.issues.length).map(g => ({ ...g, issues: sorted(g.issues) }));
  };
  if (view === "priority") {
    return by(["P0", "P1", "P2", "P3"], i => i.priority === null ? [] : [`P${i.priority}`],
      k => ({ P0: "P0 · Urgent", P1: "P1 · High", P2: "P2 · Medium", P3: "P3 · Low" })[k], "No priority");
  }
  if (view === "area" || view === "type") {
    // Grouped case-blind (an issue type "Bug" and a label "bug" are one group), titled as first seen.
    const field = view === "area" ? "areas" : "types";
    const titles = new Map();
    for (const i of issues) for (const x of i[field]) if (!titles.has(x.toLowerCase())) titles.set(x.toLowerCase(), x);
    const rank = k => view === "type" && TYPE_ORDER.includes(k) ? TYPE_ORDER.indexOf(k) : TYPE_ORDER.length;
    const keys = [...titles.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return by(keys, i => [...new Set(i[field].map(x => x.toLowerCase()))], k => titles.get(k), view === "area" ? "No area" : "No type");
  }
  // flow, from GitHub's own relations: what can start now, what waits on its open sub-issues,
  // and what waits on the issues blocking it; then what only a label says is blocked.
  const blocked = issues.filter(i => i.blockedBy.length);
  const marked = issues.filter(i => !i.blockedBy.length && isBlocked(i));
  const split = issues.filter(i => !isBlocked(i) && hasOpenSubIssues(i));
  const ready = issues.filter(i => !isBlocked(i) && !hasOpenSubIssues(i));
  return [
    { id: "ready", title: "Ready to start", issues: sorted(ready) },
    { id: "sub", title: "Waiting on sub-issues", issues: sorted(split) },
    { id: "blocked", title: "Waiting on other issues", issues: sorted(blocked) },
    { id: "marked", title: "Marked as blocked", issues: sorted(marked) },
  ].filter(g => g.issues.length);
}

// By an open issue, or by a label.
export const isBlocked = i => i.blockedBy.length > 0 || i.names.some(isBlockedLabel);

const hasOpenSubIssues = i => Boolean(i.sub && i.sub.completed < i.sub.total);

// An issue as text for an agent's prompt. Anyone can write an issue on a public repository, and this
// is pasted into a terminal: control characters go, since an escape sequence could end the paste
// early and have the rest taken as typed.
export function forAgent(repo, i) {
  const clean = s => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
  return [`GitHub issue ${repo}#${i.number}: ${clean(i.title)}\n${i.url}`, clean(i.body).trim() || "(No description.)"].join("\n\n");
}

export function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return `${Math.floor(s / (86400 * 30))}mo ago`;
}
