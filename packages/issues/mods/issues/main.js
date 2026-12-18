// The Issues panel: the open GitHub issues of the repository the focused pane is in, grouped by
// priority, flow, area or type, with what blocks what. It only reads: nothing here writes to GitHub.
//
//   refresh()   finds the repository (git, then `gh repo view`) and reads its issues (data.js)
//   due()       on a timer: reads again when the folder changed, every few minutes while shown,
//               and soon after a commit, merge, pull or push moves the repository's branches
//   listKey()   the keys of the list, while the panel has the keyboard
//   render()    the header, Group by and the search field, a one-line summary, and the grouped list
//
// Switching projects is instant for a folder seen before: which repository a folder belongs to is
// remembered (the refresh button looks it up again), and the last few repositories' issues are kept
// and shown at once while GitHub is read again in the background.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, Scrollbar, ScrollHandle, TextView, InputState, Input } from "gpui-base";
import { spaces, panes, focused, exec, theme, props, window, layout, layoutOptions, shared, nextCommand, openOverlay, run, checking } from "herdr";
import { repoOf, fetchIssues, isDenied, search, grouped, VIEWS, forAgent, ago, isPriority, isBlocked, areaOf, typeOf } from "./data.js";

const MOD = "issues";
const EVERY = 5 * 60 * 1000;
const SETTLE = 5 * 1000;       // after branches move, GitHub takes a moment to close the issues a push names
const FRESH = 60 * 1000;       // a repository read this recently isn't read again on a switch
const KEEP_REPOS = 6;          // repositories whose issues are kept between switches and restarts
const KEEP_PLACES = 60;        // folders whose repository is remembered
const KEEP_REFS = 20;          // checkouts whose branches are remembered, to see them move
const KEEP_VIEWS = 60;         // repositories whose chosen view is remembered
const KEEP_BYTES = 900 << 10;  // most UTF-8 bytes the kept issues may take (the store refuses a value over 1 MiB)

function load(name, fallback) {
  try { return JSON.parse(localStorage.getItem(name) ?? "null") ?? fallback; } catch { return fallback; }
}

// Everything stored is a convenience: a write the store refuses must not stop the panel.
function store(name, text) {
  try { localStorage.setItem(name, text); } catch (e) { console.log(`issues: couldn't keep ${name}: ${e?.message ?? e}`); }
}

// UTF-8 size of a string (Korean is 3 bytes a character, `length` counts it as 1).
function bytes(text) {
  let n = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text.charCodeAt(k);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c < 0xdc00) { n += 4; k++; }   // a surrogate pair
    else n += 3;
  }
  return n;
}

// Where a repository's issues were read: each machine has its own `gh` login, which may see other
// issues, so what one read is never shown for another.
const source = (repo, on) => JSON.stringify([on, repo]);

// The folder and machine of the focused terminal. A mod pane (the editor, a diff) is in no folder:
// the one the tab's terminal had last stays, else a terminal's of that tab or space.
const held = new Map();
function location() {
  const space = spaces().find(s => s.active), f = focused(), all = panes();
  const pane = f?.pane ? all.find(p => p.pane === f.pane) : null;
  if (pane?.mod && held.has(pane.tab)) return held.get(pane.tab);
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  const at = { cwd: pane?.cwd || f?.cwd || terminalFolder(all, space, pane?.tab ?? f?.tab) || space?.folder || null, on };
  if (pane && !pane.mod) held.set(pane.tab, at);
  return at;
}

function terminalFolder(all, space, tab) {
  const open = all.filter(p => p.terminal && p.cwd), tabs = new Set((space?.tabs ?? []).map(t => t.id));
  return (open.find(p => p.tab === tab) ?? open.find(p => tabs.has(p.tab)))?.cwd ?? null;
}

// The switch in Power Tools Settings: on unless it is turned off. Off, the panel runs nothing.
const enabled = () => (shared("powertools.features") ?? layoutOptions())?.issues !== false;

// The letter keys of the list, as a Korean keyboard types them.
const HANGUL = { "ㅊ": "c", "ㅐ": "o", "ㅎ": "g", "ㄱ": "r" };

// Is a block showing this mod on screen: nothing hidden around it, and every stack around it on its
// child? Null when the layout has no block of this mod, so it was opened some other way (a pane, a window).
function shownInLayout(node, shown = true) {
  if (!node || typeof node !== "object") return null;
  const here = shown && !node.hidden;
  if (node.content?.mod === MOD) return here;
  let found = null;
  for (const c of node.children ?? []) {
    const r = shownInLayout(c, here && (node.type !== "stack" || node.active === c.id));
    if (r) return true;
    if (r === false) found = false;
  }
  return found;
}

// Whether the block is inside the `sheet`, where the panels are drawn bare. Not a prop: views with
// the same props share `localStorage`.
function inSheet(node, inside = false) {
  if (!node || typeof node !== "object") return null;
  const here = inside || node.id === "sheet";
  if (node.content?.mod === MOD) return here;
  for (const c of node.children ?? []) {
    const found = inSheet(c, here);
    if (found !== null) return found;
  }
  return null;
}

export default class Issues extends View {
  init(_props, cx) {
    // Repository → the view chosen for it. `view` is the shown repository's (null: none chosen), and
    // `start` the one it has until then: Type without priority labels, null before they are known.
    this.views = load("views", {}); this.view = null; this.start = null;
    try { this.collapsed = new Set(JSON.parse(localStorage.getItem("collapsed") ?? "[]")); } catch { this.collapsed = new Set(); }
    this.issues = []; this.repo = null; this.root = null; this.on = null; this.key = null;
    this.loading = false; this.error = null; this.fetched = 0; this.flash = null; this.copied = null;
    this.expanded = new Set();
    // Folder (`{cwd, on}`) → { root, repo }, and repository on a machine (source()) → { issues, fetched,
    // ranked, total }, most recent last.
    this.places = load("places", {});
    this.cache = new Map(load("cache", []));
    // Checkout (`{root, on}`) → its branches as last read, the last looked at last.
    this.refs = new Map();
    // Reads are numbered as they begin: the last one kept for each source() (`newest`), so that a
    // slow one never replaces a later one's issues. `owed`: a read was given up out of sight.
    this.turn = 0; this.newest = new Map(); this.owed = false; this.total = 0;
    this.scroll = ScrollHandle.new(); this.drawn = false;
    // The keyboard: the panel's own handle, and the row the keys act on ({ group, number }, number
    // null for a group's header). That row tracks the handle, and keys go up from it to the panel.
    this.handle = cx.focus_handle(); this.cursor = null;
    // The Group by menu while it is open: { at }, the view the arrow keys are on.
    this.menu = null; this.menuFocus = cx.focus_handle();
    // The search field. While it has text every group starts unfolded, and the ones folded
    // meanwhile are kept apart from the saved ones.
    this.query = InputState.new({ placeholder: "Search" }); this.querying = false; this.foldedInSearch = new Set();
    this.query.on("change", (_e, cx) => this.searched(cx));
    this.query.on("submit", (_e, cx) => this.toList(cx));
    this.query.on("focus", (_e, cx) => { this.querying = true; cx.notify(); });
    this.query.on("blur", (_e, cx) => { this.querying = false; cx.notify(); });
    if (checking()) return;
    this.due(cx);
    cx.timer.every(20000, cx => this.due(cx));
    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        if (command === "refresh") this.refresh(cx, true);
        if (command === "focus") { this.handle.focus(); cx.notify(); }
      }
    });
  }

  // Turned on, on screen, and Herdr the active app.
  shown() {
    return enabled() && window()?.visible !== false && window()?.active !== false && shownInLayout(layout()) !== false;
  }

  // Otherwise the panel runs nothing, not even for a new folder; `render` calls this once it is again.
  due(cx) {
    this.wasShown = this.shown();
    if (!this.wasShown) return;
    if (JSON.stringify(location()) !== this.key) return this.refresh(cx);
    if (this.owed || Date.now() - this.fetched > EVERY) this.refresh(cx);
    this.checkRefs(cx);
  }

  // A commit, merge, pull or push moves a branch: read GitHub again once it has settled, so an
  // issue closed by it goes without waiting for the next read. Only `git` runs here, not `gh`;
  // a move while the panel was hidden is seen when it shows again.
  checkRefs(cx) {
    const { root, on } = this, at = JSON.stringify({ root, on });
    if (!root || this.refsChecking) return;
    this.refsChecking = true;
    cx.spawn(async cx => {
      try {
        const r = await exec("git", ["for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/remotes"], { cwd: root, on });
        if (r.code !== 0) return;
        const seen = this.refs.get(at);
        if (seen !== undefined && seen !== r.stdout) {
          await cx.sleep(SETTLE);
          // Hidden or on another project meanwhile: not noted, so found again once this one shows.
          if (!this.shown()) { this.wasShown = false; return; }
          if (JSON.stringify(location()) !== this.key || JSON.stringify({ root: this.root, on: this.on }) !== at) return;
          this.reread(cx);
        }
        this.refs.delete(at);
        this.refs.set(at, r.stdout);
        if (this.refs.size > KEEP_REFS) this.refs.delete(this.refs.keys().next().value);
      } catch {
        // git couldn't run or the machine is away: the timed read still comes
      } finally {
        this.refsChecking = false;
      }
    });
  }

  refresh(cx, force = false) {
    if (!enabled()) return;
    const { cwd, on } = location(), key = JSON.stringify({ cwd, on });
    const moved = key !== this.key;
    if (this.loading && !moved && !force) return;
    this.key = key;
    if (!cwd) { this.show(null, null, on); this.error = "No folder is open"; this.ticket = null; this.loading = false; cx.notify(); return; }
    // A folder seen before: show its repository's kept issues now, and skip the lookups.
    const place = force ? null : this.places[key];
    if (moved) this.show(place?.repo ?? null, place?.root ?? null, on);
    if (moved && place && Date.now() - this.fetched < FRESH) { this.ticket = null; this.loading = false; cx.notify(); return; }
    const ticket = this.ticket = {}, turn = ++this.turn;
    // Asked before each program: once the panel is out of sight a read goes no further, and is owed
    // for when it shows again. One asked for by hand is finished, unless Issues is turned off.
    const go = () => enabled() && (force || this.shown());
    const stop = () => { if (this.ticket === ticket) { this.owed = true; this.wasShown = false; } };
    this.owed = false;
    this.loading = true; cx.notify();
    cx.spawn(async cx => {
      let root = place?.root, repo = place?.repo;
      try {
        if (!repo) {
          const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
          if (this.ticket !== ticket) return;
          root = top.code === 0 ? top.stdout.trim() : null;
          if (!root) { this.forget(key); this.show(null, null, on); this.error = "Not a git repository"; return; }
          // Several folders share a git root: ask `gh` only for a root not seen yet (or on ↻).
          repo = force ? null : Object.values(this.places).find(p => p.root === root && p.on === on)?.repo;
          if (!repo) {
            if (!go()) return stop();
            const found = await repoOf(root, on);
            if (this.ticket !== ticket) return;
            const was = this.places[key]?.repo;
            // A remote belongs to the whole checkout. Keep other machines and nested roots separate.
            if (force) {
              for (const [folder, entry] of Object.entries(this.places)) {
                if (entry.root !== root || entry.on !== on) continue;
                if (found.repo) entry.repo = found.repo;
                else delete this.places[folder];
              }
            }
            if (!found.repo) {
              if (was && isDenied(found.error ?? "")) this.drop(source(was, on), turn);
              this.forget(key); this.show(null, root, on);
              this.error = /no git remotes/i.test(found.error ?? "") ? "This git repository has no remote. Add one with `git remote add origin <url>`, then refresh." : `Couldn't find the GitHub repository${found.error ? `: ${found.error}` : ""}`;
              return;
            }
            repo = found.repo;
          }
          this.remember(key, root, repo, on);
          // The same repository from another checkout (a nested one, made since): watch that one's branches.
          if (repo !== this.repo) this.show(repo, root, on); else this.root = root;
        }
        if (!go()) return stop();
        const read = await fetchIssues(repo, root, on, go), fetched = Date.now();
        if (!read) return stop();
        const { issues, total, ranked } = read;
        // Kept even if the panel has moved on meanwhile, but not over what a later read brought.
        const from = source(repo, on);
        if (turn <= (this.newest.get(from) ?? 0)) return;
        this.newest.set(from, turn); this.keep(from, issues, fetched, ranked, total);
        // Shown whenever its repository is, also when the panel went to another one and came back meanwhile.
        if (source(this.repo, this.on) !== from) return;
        this.issues = issues; this.total = total; this.fetched = fetched;
        if (this.ticket === ticket) this.error = null;   // a later read's error stays
        this.startOn(ranked);
      } catch (e) {
        const error = String(e?.message ?? e);
        const gone = isDenied(error) && this.drop(source(repo, on), turn);
        if (gone || this.ticket === ticket) { this.error = error; this.fetched = Date.now(); }
      } finally {
        if (this.ticket === ticket) this.loading = false;
        cx.notify();
      }
    });
  }

  // Switch the panel to a repository, with its kept issues if there are any.
  show(repo, root, on) {
    if (repo !== this.repo) { this.flash = null; this.expanded.clear(); this.clearSearch(); this.start = null; this.menu = null; }
    const kept = repo ? this.kept(repo, on) : null;
    this.view = this.views[repo] ?? null;
    if (kept) this.startOn(kept.ranked);
    this.repo = repo; this.root = root; this.on = on; this.error = null;
    this.issues = kept?.issues ?? []; this.fetched = kept?.fetched ?? 0;
    this.total = kept?.total ?? 0;
  }

  // Settled once per visit to a repository: the view doesn't change under the pointer when the
  // repository gets its first priority label.
  startOn(ranked) {
    this.start ??= ranked ? "priority" : "type";
  }

  remember(key, root, repo, on) {
    delete this.places[key];
    this.places[key] = { root, repo, on };
    const keys = Object.keys(this.places);
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_PLACES))) delete this.places[k];
    store("places", JSON.stringify(this.places));
  }

  forget(key) {
    delete this.places[key];
    store("places", JSON.stringify(this.places));
  }

  kept(repo, on) {
    return this.cache.get(source(repo, on));
  }

  // Keep a repository's issues for the next switch; the oldest go when there are too many.
  keep(from, issues, fetched, ranked, total) {
    this.cache.delete(from);
    this.cache.set(from, { issues, fetched, ranked, total });
    this.saveCache();
  }

  // GitHub refused a read: what was kept from before goes, also from the list. True if it was on screen.
  drop(from, turn) {
    if (turn <= (this.newest.get(from) ?? 0)) return false;   // a later read was let in
    this.newest.set(from, turn);
    if (this.cache.delete(from)) this.saveCache();
    if (source(this.repo, this.on) !== from) return false;
    this.issues = []; this.total = 0;
    return true;
  }

  saveCache() {
    while (this.cache.size > KEEP_REPOS) this.cache.delete(this.cache.keys().next().value);
    let text = JSON.stringify([...this.cache]);
    while (bytes(text) > KEEP_BYTES && this.cache.size > 1) {
      this.cache.delete(this.cache.keys().next().value);
      text = JSON.stringify([...this.cache]);
    }
    store("cache", bytes(text) > KEEP_BYTES ? "[]" : text);
  }

  setView(view, cx) {
    this.view = view;
    this.closeMenu(cx);
    if (this.repo) {
      delete this.views[this.repo];
      this.views[this.repo] = view;
      for (const repo of Object.keys(this.views).slice(0, -KEEP_VIEWS)) delete this.views[repo];
      store("views", JSON.stringify(this.views));
    }
    cx.notify();
  }

  // The groups folded now, as `view:group`: the saved ones, or a search's own.
  folded() {
    return this.query.value().trim() ? this.foldedInSearch : this.collapsed;
  }

  fold(k, on) {
    const set = this.folded();
    if (on) set.add(k); else set.delete(k);
    if (set === this.collapsed) store("collapsed", JSON.stringify([...set]));
  }

  // The search text changed: start again at the top of the list.
  searched(cx) {
    if (!this.query.value().trim()) this.foldedInSearch.clear();
    this.scroll.scroll_to_item(0);
    cx.notify();
  }

  clearSearch() {
    if (this.query.value()) this.query.set_value("");
    this.foldedInSearch.clear();
  }

  // Escape in the search field: clear it, or leave it when it is empty.
  searchKey(key, cx) {
    if (key !== "escape") return false;
    if (this.query.value()) { this.clearSearch(); this.searched(cx); } else this.query.blur();
    return true;
  }

  // A key in the open Group by menu: ↑/↓ move, Enter chooses (Escape is the popover's). True when taken.
  menuKey(key, views, cx) {
    if (!this.menu) return false;
    const at = Math.max(0, views.findIndex(v => v.id === this.menu.at)), n = views.length;
    if (key === "down") this.menu.at = views[(at + 1) % n].id;
    else if (key === "up") this.menu.at = views[(at + n - 1) % n].id;
    else if (key === "enter") this.setView(views[at].id, cx);
    else return false;
    cx.notify();
    return true;
  }

  searchField(t) {
    return h_flex().id("issues-search").flex_1().min_w(0).h(24).px(7).gap(5).items_center().rounded(6).border_1()
      .border_color(this.querying ? t.accent : t.input).bg(t.background).cursor_text()
      .tooltip("Search titles, numbers, labels and assignees (#12 for a number, @name for an assignee)")
      .on_click(() => this.query.focus())
      .on_key_down((e, cx) => { if (this.searchKey(e.key, cx)) cx.stop_propagation(); })
      .child(svg("mods/workspace-chrome/search.svg").flex_none().size(11).text_color(t.dim))
      .child(div().flex_1().min_w(0).child(Input.new(this.query).w_full().text_size(11.5).text_color(t.foreground)))
      .when(Boolean(this.query.value()), el => el.child(div().id("issues-search-clear").flex_none().size(16).flex().items_center().justify_center()
        .rounded(4).cursor_pointer().hover(s => s.bg(t.hover)).tooltip("Clear the search")
        .on_click((_e, cx) => { cx.stop_propagation(); this.clearSearch(); this.searched(cx); this.query.focus(); })
        .child(svg("mods/workspace-chrome/x.svg").size(10).text_color(t.muted))));
  }

  // What the list shows, top to bottom: { g } for a group's header and { g, i } for an issue. Their
  // places are the list's children, so an index here is one to scroll to.
  rows() {
    const folded = this.folded(), out = [];
    for (const g of grouped(this.shownView, search(this.issues, this.query.value()))) {
      out.push({ g });
      if (!folded.has(`${this.shownView}:${g.id}`)) for (const i of g.issues) out.push({ g, i });
    }
    return out;
  }

  // A row in its frame. The frame of the row the keys act on holds the keyboard, and has a border only
  // while it does (the app draws that by itself: the panel isn't drawn again when the keyboard leaves).
  // The frame, not the row: Enter and Space on the element that holds the keyboard also count as a
  // click on it, which folded again what the key had just unfolded.
  framed(id, row, active, t) {
    const frame = div().id(`row-${id}`).flex_none().rounded(7).border_1().border_color("#00000000").child(row);
    return active ? frame.track_focus(this.handle).focus(s => s.border_color(t.accent)) : frame;
  }

  // A click on a row: the keys go on from it.
  clicked(g, i) {
    this.cursor = { group: g.id, number: i?.number ?? null };
    this.handle.focus();
  }

  // Where the keyboard is among the rows: its own row, else the same issue in another group (after
  // another view was chosen), else its group's header, else the first row.
  at(rows) {
    const c = this.cursor;
    if (!c) return 0;
    const own = rows.findIndex(r => r.g.id === c.group && (r.i?.number ?? null) === c.number);
    if (own >= 0) return own;
    const same = c.number === null ? -1 : rows.findIndex(r => r.i?.number === c.number);
    return Math.max(0, same >= 0 ? same : rows.findIndex(r => r.g.id === c.group));
  }

  moveTo(rows, index) {
    const r = rows[index];
    if (!r) return;
    this.cursor = { group: r.g.id, number: r.i?.number ?? null };
    this.scroll.scroll_to_item(index);
  }

  // From the search field to the list: its first issue.
  toList(cx) {
    const rows = this.rows();
    this.handle.focus();
    this.moveTo(rows, rows.findIndex(r => r.i));
    cx.notify();
  }

  // Give the keyboard back to the pane it came from.
  leave() {
    const f = focused();
    if (f?.pane) {
      run("pane.focus", { pane: f.pane });
      if (panes().some(p => p.pane === f.pane && p.mod === "file-editor")) run("file-editor.focus");
    } else if (f?.terminal) run("pane.focus", { terminal: f.terminal });
  }

  // A key for the list. Only while the panel itself has the keyboard: a text field or the Group by
  // menu in it keeps its own keys, and one with ⌘, Ctrl or Alt is a shortcut of the app.
  listKey(e, cx) {
    const m = e.modifiers ?? {};
    if (!this.handle.is_focused() || m.platform || m.control || m.alt) return;
    const key = HANGUL[e.key] ?? e.key, rows = this.rows(), at = this.at(rows), { g, i } = rows[at] ?? {};
    const folded = g && this.folded().has(`${this.shownView}:${g.id}`), open = i && this.expanded.has(i.number);
    const moving = ["up", "down", "left", "right", "home", "end"].includes(key);
    if (e.is_held && !moving) return cx.stop_propagation();   // once a press: no row of browser tabs
    if (key === "escape") this.leave();
    else if (key === "/") this.query.focus();
    else if (key === "g") this.openMenu(cx);
    else if (key === "r") this.refresh(cx, true);
    else if (!g) return;
    else if (key === "up" && at === 0) this.query.focus();
    else if (key === "up") this.moveTo(rows, at - 1);
    else if (key === "down") this.moveTo(rows, Math.min(rows.length - 1, this.cursor ? at + 1 : at));
    else if (key === "home") this.moveTo(rows, 0);
    else if (key === "end") this.moveTo(rows, rows.length - 1);
    else if (key === "enter" || key === "space" || (key === "right" && (i ? !open : folded)) || (key === "left" && (i ? open : !folded))) {
      this.moveTo(rows, at);
      if (i) this.expand(i.number, cx); else this.toggle(g.id, cx);
    } else if (key === "left" && i) this.moveTo(rows, rows.findIndex(r => r.g === g));
    else if (key === "c" && i) this.copyForAgent(i, cx);
    else if (key === "o" && i) this.open(i.url, cx);
    else if (!moving) return;
    cx.stop_propagation();
    cx.notify();
  }

  // Open the Group by menu from the keyboard, which goes back to the list once it closes.
  openMenu(cx) {
    this.menu = { at: this.shownView, back: true };
    cx.timer.after(40, () => { if (this.menu) this.menuFocus.focus(); });
    cx.notify();
  }

  closeMenu(cx) {
    const back = this.menu?.back;
    this.menu = null;
    if (back) cx.timer.after(40, () => { if (!this.menu) this.handle.focus(); });
    cx.notify();
  }

  // "Group by <view>", and the menu of views it opens.
  groupBy(views, view, t) {
    const button = h_flex().id("group-by").flex_none().h(24).px(8).gap(5).items_center().rounded(6).text_size(11.5).cursor_pointer()
      .role("button").accessibility_label(`Group by ${views.find(v => v.id === view).label}`)
      .bg(this.menu ? t.selected : t.raised).hover(s => s.bg(t.hover))
      .child(div().text_color(t.muted).child("Group by"))
      .child(div().font_medium().child(views.find(v => v.id === view).label))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(11).text_color(t.dim));
    const list = v_flex().id("group-by-menu").role("menu").track_focus(this.menuFocus).w(150).mt(4).p(4).rounded(8)
      .bg(t.popover).border_1().border_color(t.border).shadow_lg().text_color(t.foreground).text_size(12)
      .on_key_down((e, cx) => { if (this.menuKey(e.key, views, cx)) cx.stop_propagation(); })
      .children(views.map(v => h_flex().id(`view-${v.id}`).role("menu_item").h(26).px(7).gap(7).items_center().rounded(5).cursor_pointer()
        .when(this.menu?.at === v.id, el => el.bg(t.selected))
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => this.setView(v.id, cx))
        .child(div().flex_1().child(v.label))
        .when(v.id === view, el => el.child(svg("mods/workspace-chrome/check.svg").size(12).text_color(t.accent)))));
    return Popover.new("group-by-popover").anchor("top_left").open(Boolean(this.menu)).track_focus(this.menuFocus)
      .on_open_change((open, cx) => { if (!open) return this.closeMenu(cx); this.menu = { at: view }; cx.notify(); })
      .trigger(button).content(list);
  }

  toggle(group, cx) {
    const k = `${this.shownView}:${group}`;
    this.fold(k, !this.folded().has(k));
    cx.notify();
  }

  expand(number, cx) {
    if (this.expanded.has(number)) this.expanded.delete(number); else this.expanded.add(number);
    cx.notify();
  }

  // Read GitHub again now, even if a read is under way (it may have started before the branches moved).
  reread(cx) {
    this.ticket = null; this.loading = false;
    this.refresh(cx);
  }

  // On this computer, whichever machine the repository is on. The app takes only http(s) addresses:
  // a relative link in an issue's body opens nothing.
  open(url, cx) {
    try { cx.open_url(url); } catch (e) { console.log(`issues: couldn't open ${url}: ${e?.message ?? e}`); }
  }

  // Copied to be pasted: the keyboard goes back to the pane.
  copyForAgent(i, cx) {
    cx.write_to_clipboard(forAgent(this.repo, i));
    if (this.handle.is_focused()) this.leave();
    const mark = this.copied = { number: i.number };   // its button says so for a moment
    cx.timer.after(1500, cx => { if (this.copied === mark) { this.copied = null; cx.notify(); } });
    cx.notify();
  }

  // Scroll to an issue in this view and light it for a moment; one not in the list opens on GitHub.
  // So does one of another repository, whose number may be some other issue's here. One the search
  // leaves out ends the search.
  jump({ number, url, elsewhere }, cx) {
    if (elsewhere) return this.open(url, cx);
    const view = this.shownView, among = list => list.some(i => i.number === number);
    if (among(this.issues) && !among(search(this.issues, this.query.value()))) this.clearSearch();
    const group = grouped(view, search(this.issues, this.query.value())).find(g => g.issues.some(i => i.number === number));
    if (!group) return this.open(url, cx);
    const k = `${view}:${group.id}`;
    if (this.folded().has(k)) this.fold(k, false);
    const rows = this.rows();
    this.moveTo(rows, rows.findIndex(r => r.i?.number === number));
    this.flash = number;
    const mark = this.flash;
    cx.timer.after(1800, cx => { if (this.flash === mark) { this.flash = null; cx.notify(); } });
    cx.notify();
  }

  chip(id, text, color, t, { tip, click, strong } = {}) {
    return div().id(id).px(5).h(18).flex().items_center().rounded(4).text_size(10.5)
      .text_color(color ?? t.muted).bg(strong ? (color ?? t.muted) + "22" : t.raised)
      .when(Boolean(tip), el => el.tooltip(tip))
      .when(Boolean(click), el => el.cursor_pointer().hover(s => s.bg(t.hover)).on_click((e, cx) => { cx.stop_propagation(); click(cx); }))
      .child(text);
  }

  priorityColors(t) {
    return [t.ansi1, t.ansi3, t.ansi4, t.dim];
  }

  row(g, i, t) {
    const PRIORITY = this.priorityColors(t);
    const chips = [], name = d => `${d.elsewhere ?? ""}#${d.number}`;
    for (const d of i.blockedBy) chips.push(this.chip(`by-${i.number}-${name(d)}`, `waits ${name(d)}`, t.blocked, t,
      { strong: true, tip: `Can start once ${name(d)} ${d.title} is done`, click: cx => this.jump(d, cx) }));
    for (const d of i.blocking) chips.push(this.chip(`blk-${i.number}-${name(d)}`, `→ ${name(d)}`, t.accent, t,
      { tip: `Blocks ${name(d)} ${d.title}`, click: cx => this.jump(d, cx) }));
    if (i.parent) chips.push(this.chip(`up-${i.number}`, `parent ${name(i.parent)}`, t.muted, t,
      { tip: i.parent.title, click: cx => this.jump(i.parent, cx) }));
    if (i.sub) chips.push(this.chip(`sub-${i.number}`, `sub ${i.sub.completed}/${i.sub.total}`, i.sub.completed === i.sub.total ? t.done : t.muted, t, { tip: "Sub-issues done/total" }));
    // Labels, priority ones left out (the card shows P0-P3), and the ones the list is grouped by.
    // Area and type labels show without their prefix. A GitHub issue type shows as a plain chip.
    const view = this.shownView;
    if (i.issueType && view !== "type") chips.push(div().h(18).px(5).flex().items_center().rounded(4).border_1().border_color(t.border)
      .text_size(10.5).text_color(t.muted).child(i.issueType));
    for (const l of i.labels) {
      if (isPriority(l.name)) continue;
      const area = areaOf(l.name), type = typeOf(l.name);
      if (view === "area" && area) continue;
      if (view === "type" && type && !i.issueType) continue;
      chips.push(h_flex().gap(4).h(18).items_center().text_size(10.5).text_color(t.muted)
        .child(div().size(8).rounded_full().bg(l.color).border_1().border_color(t.input))
        .child(area ?? type ?? l.name));
    }
    const meta = [ago(i.updated), i.comments ? `${i.comments} comment${i.comments === 1 ? "" : "s"}` : null, i.assignees.length ? i.assignees.join(", ") : null].filter(Boolean).join(" · ");
    const open = this.expanded.has(i.number);
    return v_flex().id(`issue-${i.number}`).w_full().px(7).py(5).gap(4).rounded(7).cursor_pointer()
      .when(open, el => el.bg(t.raised))
      .when(this.flash === i.number, el => el.bg(t.selected))
      .when(!open, el => el.hover(s => s.bg(t.hover)))
      .on_click((_e, cx) => { this.clicked(g, i); this.expand(i.number, cx); })
      .child(h_flex().gap(6).items_start()
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).flex_none().mt(3).size(10).text_color(t.dim))
        .when(i.priority !== null, el => el.child(div().flex_none().mt(1).px(4).rounded(4).text_size(10).font_semibold()
          .text_color(PRIORITY[i.priority]).bg(PRIORITY[i.priority] + "26").child(`P${i.priority}`)))
        .child(div().flex_none().text_color(t.dim).text_size(11.5).mt(1).child(`#${i.number}`))
        .child(div().flex_1().min_w(0).whitespace_normal().text_color(isBlocked(i) ? t.muted : t.foreground).child(i.title)))
      .when(chips.length > 0, el => el.child(h_flex().flex_wrap().gap(4).children(chips)))
      .child(div().text_size(10.5).text_color(t.dim).child(meta))
      .when(open, el => el.child(this.body(i, t)));
  }

  // The unfolded part of a card: what to do with the issue, and its body as Markdown.
  // Clicks in here don't fold the card, so the text can be selected and its links followed.
  body(i, t) {
    return v_flex().id(`body-${i.number}`).mt(2).pt(8).gap(8).border_t(1).border_color(t.border).cursor_default()
      .on_click((_e, cx) => cx.stop_propagation())
      // Above the body, which can be long: in reach as soon as the card unfolds.
      .child(h_flex().flex_wrap().gap(6)
        .child(this.chip(`copy-${i.number}`, this.copied?.number === i.number ? "Copied" : "Copy for agent", t.accent, t,
          { strong: true, tip: "Copy the title, description and URL, to paste into an agent's prompt (C)", click: cx => this.copyForAgent(i, cx) }))
        .child(this.chip(`gh-${i.number}`, "Open on GitHub ↗", t.accent, t, { strong: true, tip: "Open in the browser (O)", click: cx => this.open(i.url, cx) })))
      .child(i.body
        ? div().text_size(12).whitespace_normal().child(TextView.markdown(`md-${i.number}`, i.body).selectable(true)
            .on_link_click((url, cx) => this.open(url, cx)))
        : div().text_size(11.5).text_color(t.dim).child("No description."));
  }

  render(cx) {
    // Shown again, or a new folder while shown: read it after this render. `cx.notify()` throws
    // during render, and a task's body runs at once up to its first await, so it waits a tick
    // first (calling refresh here directly left the panel stuck on "Loading issues…" until ↻).
    const here = JSON.stringify(location()), shown = !checking() && this.shown();
    if (shown && (!this.wasShown || here !== this.key) && here !== this.queued) {
      this.queued = here;
      cx.spawn(async cx => { await cx.sleep(0); this.queued = null; this.due(cx); });
    }
    this.wasShown = shown;
    // The scrollbar comes with the second draw. After a reload of the mod the window still knows the
    // bar but the scroll handle is new, with no size before its first layout: the app then warns that
    // the bar drives nothing.
    const bar = this.drawn;
    if (!bar && !checking()) { this.drawn = true; cx.spawn(async cx => { await cx.sleep(0); cx.notify(); }); }
    const t = theme(), bare = props()?.bare === true || inSheet(layout()) === true;
    if (!enabled()) return v_flex().id("issues").size_full().p(14).gap(8).text_size(12.5).text_color(t.dim)
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child("Issues is turned off.")
      .child(h_flex().child(this.chip("issues-settings", "Open Features", t.accent, t,
        { strong: true, click: () => openOverlay({ mod: "powertools-settings", kind: "dialog", width: 880, props: { section: "features" } }) })));
    const issues = this.issues;
    // Area only for a repository whose open issues have areas; its view falls back to the starting one.
    const views = VIEWS.filter(v => v.id !== "area" || issues.some(i => i.areas.length));
    const view = this.shownView = views.some(v => v.id === this.view) ? this.view : this.start ?? "priority";
    const text = this.query.value().trim(), found = search(issues, text), folded = this.folded();
    const rows = this.rows(), at = this.at(rows);
    const blocked = issues.filter(isBlocked).length;
    const unranked = issues.filter(i => i.priority === null).length;
    // More are open than were read: say so, in a search too.
    const all = Math.max(this.total, issues.length), open = all > issues.length ? `${issues.length} of ${all} open` : `${issues.length} open`;
    const summary = text ? `${found.length} of ${issues.length} ${all > issues.length ? `read match (${all} open)` : "open match"}` : [open, blocked && `${blocked} blocked`, unranked && `${unranked} no priority`].filter(Boolean).join(" · ");

    const items = [];
    for (const [k, { g, i }] of rows.entries()) {
      if (i) { items.push(this.framed(`${g.id}-${i.number}`, this.row(g, i, t), k === at, t)); continue; }
      const closed = folded.has(`${view}:${g.id}`);
      items.push(this.framed(g.id, h_flex().id(`group-${g.id}`).w_full().h(24).px(5).gap(6).items_center().rounded(6).cursor_pointer()
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => { this.clicked(g); this.toggle(g.id, cx); })
        .child(svg(`mods/workspace-chrome/chevron-${closed ? "right" : "down"}.svg`).size(12).text_color(t.dim))
        .child(div().font_medium().text_size(12).child(g.title))
        .child(div().text_size(11).text_color(t.dim).child(String(g.issues.length))), k === at, t).mt(items.length ? 6 : 0));
    }

    const empty = this.error ? null : this.loading && !issues.length ? "Loading issues…" : !issues.length && this.repo ? "No open issues" : issues.length && !found.length ? "No issues match" : null;

    return v_flex().id("issues").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(12.5)
      .on_key_down((e, cx) => this.listKey(e, cx))
      .when(!rows.length, el => el.track_focus(this.handle))
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      // Header: the repository and a refresh button.
      .child(h_flex().h(32).flex_none().px(14).gap(8).items_center()
        .child(div().font_medium().child("Issues"))
        .when(Boolean(this.repo), el => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(this.repo)))
        .when(!this.repo, el => el.child(div().flex_1()))
        .child(div().id("issues-refresh").size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
          .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(this.fetched ? `Refresh (last: ${ago(this.fetched)})` : "Refresh")
          .on_click((_e, cx) => this.refresh(cx, true))
          .child(this.loading ? svg("mods/workspace-chrome/spinner.svg").size(13).spin(900) : div().text_size(14).child("↻"))))
      // How the list is grouped, the search, and what is in it.
      .child(h_flex().flex_none().px(10).pb(6).gap(6).items_center()
        .child(this.groupBy(views, view, t))
        .child(this.searchField(t)))
      .when(issues.length > 0, el => el.child(div().flex_none().px(14).pb(6).truncate().text_size(11).text_color(t.dim).child(summary)))
      .when(Boolean(this.error), el => el.child(div().flex_none().mx(10).mb(6).p(8).rounded(6).bg(t.ansi1 + "18").text_size(11).text_color(t.ansi1).whitespace_normal().child(this.error)))
      .child(div().flex_1().min_h(0).relative().border_t(1).border_color(t.border)
        .child(v_flex().id("issues-list").absolute().inset_0().overflow_y_scroll().track_scroll(this.scroll).p(6).gap(2)
          .children(items)
          .when(Boolean(empty), el => el.child(div().p(8).text_color(t.dim).child(empty))))
        .when(bar, el => el.child(Scrollbar.vertical("issues-list").absolute().inset_0())));
  }
}
