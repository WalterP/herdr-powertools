import test from "node:test";
import assert from "node:assert/strict";
import { tabLabels, tabGap, tabEdge, tabSlot, moveTab } from "./edit.js";
import { events, view } from "../../../../docs/tests/mod-view.mjs";

test("tab labels add just enough of each path, including the machine for identical paths", () => {
  const paths = ["/x/a/src/index.js", "/x/b/src/index.js", "/lib/index.js", "/lib/index.js", "/x/unique.md"];
  const docs = paths.map((path, id) => ({ path, id, name: path.split("/").pop(), on: id === 3 ? "host" : null }));
  const labels = tabLabels(docs);
  assert.deepEqual([...labels.values()], ["a/src/index.js", "b/src/index.js", "this computer: lib/index.js", "host: lib/index.js"]);
  assert.equal(tabLabels([docs[0], docs[4]]).size, 0);
});

// Hold the disk reads so another open can arrive while the first file is loading.
function editorTabs(host = {}) {
  const storage = new Map(), notes = [], left = [];
  const editor = view(new URL("./main.js", import.meta.url), {
    localStorage: { setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k) },
    previews: { format: path => (path.endsWith(".md") ? "markdown" : null), binary: () => false, discard() {} },
    InputState: { new: () => ({ on() {}, release() {}, value: () => "" }) },
    // A strip's row of tabs, not scrolled, before its first frame.
    ScrollHandle: { new: () => ({ offset: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 0, height: 0 }), release() {} }) },
    edit: { markdownLinks: () => null, tabGap, tabEdge, tabSlot, moveTab },
    settings: () => ({ zoom: 1 }),
    shared: () => null,
    notify: note => notes.push(note.title),
    ...host,
  });
  const cx = { notify() {}, spawn() {}, timer: { after() {} } };
  Object.assign(editor, { docs: [], serial: 0, closing: null, split: null, look() {}, head() {}, focus() {}, leave() { left.push(true); } });
  editor.sides = [editor.newSide()];
  editor.cur = editor.sides[0];
  const open = (path, temporary = false, on = null) => {
    editor.load({ path, temporary, on }, cx);
    return editor.doc();
  };
  // The names of each side's tabs, the shown one in brackets.
  const strips = () => editor.sides.map(side => editor.of(side).map(d => (d.of ? "page:" : "") + (editor.shown(d) ? `[${d.name}]` : d.name)).join(" "));
  return { editor, cx, open, storage, notes, left, strips };
}

test("single clicks reuse the preview's position and a permanent open keeps the same file tab", () => {
  const { editor, open } = editorTabs();
  const first = open("first", true);
  const permanent = open("permanent");
  assert.equal(open("permanent", true), permanent);
  assert.equal(permanent.temporary, false);
  const second = open("first", true, "remote");
  assert.deepEqual([...editor.docs], [second, permanent]);
  assert.equal(editor.docs.includes(first), false);
  assert.equal(open("first", false, "remote"), second);
  assert.equal(second.temporary, false);
  assert.equal(second.pinned, false);
  const third = open("third", true);
  assert.deepEqual([...editor.docs], [second, permanent, third]);
});

test("editing keeps a preview even after undo or when the next click beats the change callback", () => {
  const { editor, cx, open } = editorTabs();
  const first = open("first", true);
  let value = "typed";
  first.base = first.text = "";
  first.state = { value: () => value };
  editor.changed(first, cx);
  assert.equal(first.temporary, false);
  value = "";
  editor.changed(first, cx);
  assert.equal(first.dirty, false);
  const next = open("next", true);
  next.state = { value: () => "pending edit" };
  const last = open("last", true);
  assert.deepEqual([...editor.docs], [first, next, last]);
  assert.equal(next.text, "pending edit");
  assert.equal(next.temporary, false);
});

test("restoring a preview keeps older tabs and drafts permanent, and pinning keeps the preview", () => {
  const { editor, open, cx, storage } = editorTabs();
  storage.set("state", JSON.stringify({ open: [
    { path: "legacy" }, { path: "draft", draft: "edited", base: "", temporary: true },
    { path: "preview", temporary: true },
  ] }));
  editor.restore(cx);
  const [legacy, draft, preview] = editor.docs;
  assert.equal(legacy.temporary, false);
  assert.equal(draft.temporary, false);
  assert.equal(draft.dirty, true);
  assert.equal(preview.temporary, true);
  editor.tabAction("toggle-pin", preview, cx);
  editor.tabAction("toggle-pin", preview, cx);
  assert.equal(preview.temporary, false);
  open("another", true);
  const kept = JSON.parse(storage.get("state")).open;
  assert.deepEqual(kept.filter(file => file.temporary).map(file => file.path), ["another"]);
  assert.equal(kept.find(file => file.path === "draft").draft, "edited");
  assert.equal(kept.length, 4);
});

test("a tab goes to a second side and back, and a side left empty goes", () => {
  const { editor, cx, open, notes, strips } = editorTabs();
  const a = open("a");
  editor.command("split-right", cx);
  assert.deepEqual(strips(), ["[a]"]);
  assert.deepEqual(notes, ["Open another file first"]);
  const b = open("b"), c = open("c");
  editor.tabAction("split-down", b, cx);
  assert.deepEqual(strips(), ["a [c]", "[b]"]);
  assert.equal(editor.split.dir, "down");
  assert.equal(editor.cur, b.side);
  // A file opened now goes where the keyboard is, and one already open is shown where it is.
  open("d");
  open("a");
  assert.deepEqual(strips(), ["[a] c", "b [d]"]);
  assert.equal(editor.cur, a.side);
  editor.command("rotate", cx);
  assert.equal(editor.split.dir, "right");
  // With two sides the same action sends the tab across; pinned tabs stay first there.
  editor.tabAction("toggle-pin", c, cx);
  editor.tabAction("split-right", c, cx);
  assert.deepEqual(strips(), ["[a]", "[c] b d"]);
  editor.tabAction("split-right", a, cx);
  assert.deepEqual(strips(), ["c b d [a]"]);
  assert.equal(editor.split, null);
  assert.equal(editor.sides.length, 1);
});

test("closing acts on the tab's own side, and the last tab of a side takes the side with it", () => {
  const { editor, cx, open, left, strips } = editorTabs();
  const a = open("a"), b = open("b"), c = open("c"), d = open("d");
  editor.tabAction("split-right", c, cx);
  editor.tabAction("split-right", d, cx);
  assert.deepEqual(strips(), ["a [b]", "c [d]"]);
  editor.tabAction("close-others", a, cx);
  assert.deepEqual(strips(), ["[a]", "c [d]"]);
  editor.tabAction("close", d, cx);
  assert.deepEqual(strips(), ["[a]", "[c]"]);
  editor.tabAction("close-all", c, cx);
  assert.deepEqual(strips(), ["[a]"]);
  assert.equal(editor.cur, a.side);
  assert.equal(left.length, 0);
  editor.tabAction("close", a, cx);
  assert.equal(left.length, 1);
  assert.deepEqual(strips(), [""]);
  assert.equal(b.side, a.side);
});

test("a restored pinned tab has to be unpinned before it can close", () => {
  const overlays = [];
  const { editor, cx, open, storage, notes, left } = editorTabs({ openOverlay: overlay => overlays.push(overlay) });
  storage.set("state", JSON.stringify({ open: [{ path: "pinned", pinned: true }] }));
  editor.restore(cx);
  const pinned = open("pinned");
  open("other");
  const enabled = name => {
    editor.openTabMenu(pinned);
    return overlays.at(-1).props.tabMenu.items.find(item => item[0] === name)[2];
  };
  assert.equal(enabled("close"), false);
  assert.equal(enabled("toggle-pin"), true);
  editor.tabAction("close", pinned, cx);
  assert.equal(editor.docs.includes(pinned), true);

  open("pinned");
  editor.command("close", cx);
  assert.equal(notes.at(-1), "Unpin the tab before closing it");
  editor.command("close-all", cx);
  assert.equal(editor.docs.length, 1);
  assert.equal(editor.doc(), pinned);
  assert.equal(editor.closing, null);
  assert.equal(left.length, 0);

  editor.command("toggle-pin", cx);
  assert.equal(enabled("close"), true);
  editor.command("close", cx);
  assert.equal(editor.docs.length, 0);
  assert.equal(left.length, 1);
});

test("pinning a tab cancels its pending close and keeps its unsaved text", () => {
  const { editor, cx, open } = editorTabs();
  const d = open("draft");
  d.dirty = true;
  d.text = "unsaved";
  editor.command("close", cx);
  assert.equal(editor.closing.files[0], d);
  editor.command("toggle-pin", cx);
  assert.equal(editor.closing, null);
  assert.equal(editor.doc(), d);
  assert.equal(d.dirty, true);
  assert.equal(d.text, "unsaved");
});

test("a file asked for aside opens on the other side, which is made for it", () => {
  const { editor, cx, strips } = editorTabs();
  const aside = path => editor.load({ path, on: null, aside: true }, cx);
  aside("a");
  assert.deepEqual(strips(), ["[a]"]);
  aside("b");
  assert.deepEqual(strips(), ["[a]", "[b]"]);
  aside("c");
  // The keyboard is on the second side: aside from there is the first.
  assert.deepEqual(strips(), ["a [c]", "[b]"]);
  // One open already is shown where it is, so the second request of a double click moves nothing.
  aside("d");
  aside("d");
  assert.deepEqual(strips(), ["a [c]", "b [d]"]);
  aside("a");
  assert.deepEqual(strips(), ["[a] c", "b [d]"]);
  assert.equal(editor.cur, editor.sides[0]);
});

test("the two sides come back after a restart, with what each showed", () => {
  const { editor, cx, open, storage } = editorTabs();
  open("a"); open("b"); const c = open("c");
  editor.tabAction("split-down", c, cx);
  open("d");
  editor.split.ratio = 0.3;
  editor.show(editor.docs.find(d => d.name === "a"), cx);
  editor.store();
  const next = editorTabs();
  next.storage.set("state", storage.get("state"));
  next.editor.restore(next.cx);
  assert.deepEqual(next.strips(), ["[a] b", "c [d]"]);
  assert.deepEqual({ ...next.editor.split }, { dir: "down", ratio: 0.3 });
  assert.equal(next.editor.cur, next.editor.sides[0]);
  // A store written before there were sides.
  const old = editorTabs();
  old.storage.set("state", JSON.stringify({ active: "\nb", open: [{ path: "a" }, { path: "b" }] }));
  old.editor.restore(old.cx);
  assert.deepEqual(old.strips(), ["a [b]"]);
  // A side kept with nothing on it is not brought back.
  const lone = editorTabs();
  lone.storage.set("state", JSON.stringify({ split: { dir: "right", ratio: 0.5 }, shown: [null, "\na"], at: 1, open: [{ path: "a", side: 1 }] }));
  lone.editor.restore(lone.cx);
  assert.deepEqual(lone.strips(), ["[a]"]);
  assert.equal(lone.editor.split, null);
});

test("a Markdown file's page opens beside its text, follows it and goes with it", () => {
  const { editor, cx, open, storage, strips } = editorTabs();
  const note = open("note.md");
  note.state = { release() {} };
  editor.command("preview-aside", cx);
  assert.deepEqual(strips(), ["[note.md]", "page:[note.md]"]);
  assert.equal(editor.cur, note.side);
  const other = open("other");
  assert.deepEqual(strips(), ["note.md [other]", "page:[note.md]"]);
  editor.store();
  const next = editorTabs();
  next.storage.set("state", storage.get("state"));
  next.editor.restore(next.cx);
  assert.deepEqual(next.strips(), ["note.md [other]", "page:[note.md]"]);
  // A page kept on its text's side is not brought back.
  const same = editorTabs();
  same.storage.set("state", JSON.stringify({ split: { dir: "right", ratio: 0.5 }, shown: [], at: 0,
    open: [{ path: "note.md" }, { path: "note.md", page: true }, { path: "other", side: 1 }] }));
  same.editor.restore(same.cx);
  assert.deepEqual(same.strips(), ["[note.md]", "[other]"]);
  // The page is not sent across, and its text changes places with it.
  const page = editor.pageBeside(note);
  editor.tabAction("split-right", page, cx);
  assert.deepEqual(strips(), ["note.md [other]", "page:[note.md]"]);
  assert.equal(editor.zone(page, { x: 100, y: 400 }, { width: 1000, height: 800 }), null);
  editor.tabAction("split-right", note, cx);
  assert.deepEqual(strips(), ["other page:[note.md]", "[note.md]"]);
  editor.tabAction("split-right", note, cx);
  assert.deepEqual(strips(), ["other [note.md]", "page:[note.md]"]);
  editor.show(other, cx);
  // The command again closes the page, and so does closing the text.
  editor.previewAside(note, cx);
  assert.deepEqual(strips(), ["[other] note.md"]);
  editor.previewAside(note, cx);
  editor.tabAction("close", note, cx);
  assert.deepEqual(strips(), ["[other]"]);
  assert.equal(other.side, editor.sides[0]);
});

test("a file asked for with keep is shown without taking the keyboard, even when its pane is focused", () => {
  const { editor, cx } = editorTabs({ panes: () => [{ mod: "file-editor", tab: "t", focused: true }] });
  let focuses = 0;
  const timers = [];
  editor.focus = () => { focuses++; };
  const timed = { ...cx, timer: { after: (_ms, f) => timers.push(f) } };
  // A new file, then the same one again.
  editor.load({ path: "kept", temporary: true, keep: true }, timed);
  editor.load({ path: "kept", temporary: true, keep: true }, timed);
  timers.forEach(f => f(timed));
  assert.equal(focuses, 0);
  assert.equal(editor.doc().path, "kept");
  // The pane becoming the focused one for it doesn't take the keyboard either.
  Object.assign(editor, { tab: "t", wasFocused: false });
  timers.length = 0;
  editor.arrived(timed);
  timers.forEach(f => f(timed));
  assert.equal(focuses, 0);
  // A request without keep (a double click) takes it at once, and arriving takes it again.
  editor.load({ path: "kept" }, timed);
  assert.equal(focuses, 1);
  editor.wasFocused = false;
  editor.arrived(timed);
  timers.at(-1)(timed);
  assert.ok(focuses >= 2);
});

test("only the last request says where the keyboard goes: a timer or a read begun earlier follows it", async () => {
  let read;
  const logs = [];
  const { editor, cx } = editorTabs({
    readTextFile: () => new Promise(resolve => { read = resolve; }),
    EditorState: { new: () => ({ on() {}, release() {} }) },
    theme: () => ({}), edit: { markdownLinks: () => null, tabGap, tabEdge, tabSlot, moveTab, indent: () => ({ size: 2, hard: false }) },
    console: { log: m => logs.push(m) },
  });
  let focuses = 0;
  const timers = [], jobs = [];
  Object.assign(editor, { focus() { focuses++; }, measure() {}, textStats() {}, refreshMarkdown() {} });
  const timed = { ...cx, spawn: f => jobs.push(f(timed)), timer: { after: (_ms, f) => timers.push(f) } };
  // A double click's two requests, then a single click on the same file before its timer.
  editor.load({ path: "slow" }, timed);
  focuses = 0;
  editor.load({ path: "slow", temporary: true, keep: true }, timed);
  timers.forEach(f => f(timed));
  assert.equal(focuses, 0);
  // The text read after: still the single click's wish, so no keyboard.
  read("text");
  await Promise.all(jobs);
  assert.equal(focuses, 0);
  // The other way round: a single click, then a double click, before the read ends.
  editor.load({ path: "slower", temporary: true, keep: true }, timed);
  editor.load({ path: "slower" }, timed);
  focuses = 0;
  read("more");
  await Promise.all(jobs);
  assert.equal(focuses, 1);
  // Both texts were read and made editable: the checks above were of the reads' focus.
  assert.deepEqual(logs, []);
  assert.ok(editor.docs.every(d => d.state && !d.error));
});

test("every move of a batch from Files renames the open files it reaches", () => {
  const board = new Map();
  const { editor, cx, open, strips } = editorTabs({ shared: k => board.get(k) ?? null, setShared: (k, v) => board.set(k, v) });
  editor.seen = { open: null, moved: 0 };
  open("/p/a"); open("/p/b"); open("/p/c/x"); open("/p/keep");
  // A file and a folder dropped into d together: the file in the folder goes with it.
  board.set("file-editor.moved", { from: "/p/a", to: "/p/d/a", on: null, at: 1, moves: [
    { from: "/p/a", to: "/p/d/a" }, { from: "/p/c", to: "/p/d/c" }] });
  editor.requests(cx);
  assert.deepEqual(editor.docs.map(d => d.path), ["/p/d/a", "/p/b", "/p/d/c/x", "/p/keep"]);
  assert.deepEqual(strips(), ["a b x [keep]"]);
  // A move of another machine's files leaves these alone.
  board.set("file-editor.moved", { from: "/p/b", to: "/p/d/b", on: "vps", at: 2, moves: [{ from: "/p/b", to: "/p/d/b" }] });
  editor.requests(cx);
  assert.equal(editor.docs[1].path, "/p/b");
  // The old record, one move with no list, still works.
  board.set("file-editor.moved", { from: "/p/keep", to: "/p/kept", on: null, at: 3 });
  editor.requests(cx);
  assert.equal(editor.docs[3].path, "/p/kept");
});

test("a dragged tab lands on the other side, or on a new one at the edge it is near", () => {
  const { editor, cx, open, strips } = editorTabs();
  const a = open("a"), box = { width: 1000, height: 800 };
  const key = (d, x, y) => editor.zone(d, { x, y }, box)?.key ?? null;
  // The only tab makes no side.
  assert.equal(key(a, 900, 400), null);
  const b = open("b");
  assert.deepEqual([key(b, 900, 400), key(b, 100, 400), key(b, 500, 700), key(b, 500, 100), key(b, 500, 400), key(b, 500, 20), key(b, 1100, 400)],
    ["right", "left", "down", "up", null, null, null]);
  // Dropped at the left edge: the tab is the first side.
  editor.drag = { doc: b, moving: true, zone: editor.zone(b, { x: 100, y: 400 }, box), at: { x: 100, y: 400 } };
  editor.released(cx);
  assert.deepEqual(strips(), ["[b]", "[a]"]);
  assert.equal(editor.drag, null);
  // With two sides, only the other one takes it.
  editor.split.ratio = 0.25;
  assert.deepEqual([key(b, 100, 400), key(b, 300, 400), key(a, 300, 400), key(a, 100, 400)], [null, "across", null, "across"]);
  editor.drag = { doc: a, moving: true, zone: editor.zone(a, { x: 100, y: 400 }, box), at: { x: 100, y: 400 } };
  editor.released(cx);
  assert.deepEqual(strips(), ["b [a]"]);
});

test("a strip's gap is found from its tabs' widths, and pinned tabs stay first", () => {
  // Tabs 100, 50 and 80 wide, 2 apart: a gap is before the first tab whose middle is past x.
  const widths = [100, 50, 80];
  assert.deepEqual([-5, 49, 50, 126, 127, 500].map(x => tabGap(x, widths, 2)), [0, 0, 1, 1, 2, 3]);
  assert.deepEqual([0, 1, 3].map(gap => tabEdge(gap, widths, 2)), [0, 102, 236]);
  const [p, q, a, b, c] = ["p", "q", "a", "b", "c"].map(name => ({ name, pinned: name === "p" || name === "q" }));
  const strip = [p, q, a, b, c];
  // Its own place, before or after itself, moves nothing.
  assert.equal(tabSlot(strip, a, 2), null);
  assert.equal(tabSlot(strip, a, 3), null);
  // One not pinned stops after the last pinned one.
  assert.deepEqual(tabSlot(strip, a, 0), null);
  assert.deepEqual(tabSlot(strip, c, 0), { at: 2, gap: 2 });
  assert.deepEqual(tabSlot(strip, a, 5), { at: 4, gap: 5 });
  assert.deepEqual(tabSlot(strip, a, 4), { at: 3, gap: 4 });
  // A pinned one stays among the pinned.
  assert.deepEqual(tabSlot(strip, p, 5), { at: 1, gap: 2 });
  assert.deepEqual(tabSlot(strip, q, 0), { at: 0, gap: 0 });
  // A tab from another strip: there is no own place, and the same rules hold.
  const x = { name: "x" }, y = { name: "y", pinned: true };
  assert.deepEqual(tabSlot(strip, x, 0), { at: 2, gap: 2 });
  assert.deepEqual(tabSlot(strip, y, 4), { at: 2, gap: 2 });
  assert.deepEqual(tabSlot([], x, 3), { at: 0, gap: 0 });
  // The list keeps the other side's tabs where they are.
  const o = { name: "o" }, docs = [p, q, a, o, b, c], rest = [p, q, b, c];
  assert.deepEqual(moveTab(docs, a, rest, 3).map(d => d.name), ["p", "q", "o", "b", "a", "c"]);
  assert.deepEqual(moveTab(docs, a, rest, 4).map(d => d.name), ["p", "q", "o", "b", "c", "a"]);
  assert.deepEqual(moveTab(docs, x, rest, 0).map(d => d.name), ["x", "p", "q", "a", "o", "b", "c"]);
});

test("a tab dragged along its strip goes to the place aimed at, and to that place of the other side's", () => {
  const { editor, cx, open, storage, strips } = editorTabs();
  const box = { width: 1000, height: 800 };
  // Every tab 100 wide: the tab at i spans 6 + 102 i to 106 + 102 i of its side's strip.
  const measure = () => editor.docs.forEach(d => { d.tabWidth = 100; });
  const zone = (d, x, y = 10) => editor.zone(d, { x, y }, box);
  const drop = (d, x, y = 10) => { editor.drag = { doc: d, moving: true, zone: zone(d, x, y), at: { x, y } }; editor.released(cx); };
  // A zone as plain values (it comes from the module's own realm).
  const plain = z => z && { key: z.key, gap: z.gap, at: z.at, mark: { x: z.mark.x, y: z.mark.y } };
  const a = open("a"), b = open("b"), c = open("c");
  // Not measured yet: nowhere, and the strip never makes a side.
  assert.equal(zone(c, 10), null);
  assert.equal(zone(c, 990, 20), null);
  measure();
  // Before the first tab: the line is in the strip's padding, before it.
  assert.equal(zone(c, 10).side, editor.sides[0]);
  assert.deepEqual(plain(zone(c, 10)), { key: "tab-1-0", gap: 0, at: 0, mark: { x: 4, y: 0 } });
  // A's own place, on either half of it or of the gap after it: nowhere.
  assert.deepEqual([zone(a, 10), zone(a, 100), zone(a, 150)], [null, null, null]);
  assert.equal(zone(a, 990, 20).key, "tab-1-2");
  // A press that never became a drag changes nothing; a drag does, keeping the tab shown.
  editor.drag = { doc: c, x: 0, y: 0, moving: false, zone: null, at: null };
  editor.released(cx);
  assert.deepEqual(strips(), ["a b [c]"]);
  drop(c, 10);
  assert.deepEqual(strips(), ["[c] a b"]);
  assert.equal(editor.drag, null);
  // The open files are kept in strip order.
  assert.deepEqual(JSON.parse(storage.get("state")).open.map(o => o.path), ["c", "a", "b"]);
  // Below the strip, the edges still make a side.
  assert.equal(zone(c, 990, 400).key, "right");

  // Pinned: b goes first, a tab not pinned stops after it, and b stays among the pinned.
  editor.tabAction("toggle-pin", b, cx);
  assert.deepEqual(strips(), ["b [c] a"]);
  drop(a, 10);
  assert.deepEqual(strips(), ["b a [c]"]);
  assert.equal(zone(b, 990), null);
  assert.equal(b.pinned, true);

  // A strip scrolled 204 px, 300 wide: the pointer 4 px into it is past the middles of b and a,
  // 54 px into it past c's too, and the line is drawn where c's end is now.
  const row = editor.sides[0].scroll;
  editor.sides[0].scroll = { ...row, offset: () => ({ x: 204, y: 0 }), viewport_size: () => ({ width: 300, height: 26 }) };
  assert.equal(zone(c, 10), null);
  assert.deepEqual(plain(zone(a, 60)), { key: "tab-1-2", gap: 3, at: 2, mark: { x: 106, y: 0 } });
  assert.deepEqual(plain(zone(a, 900)), plain(zone(a, 60)));
  editor.sides[0].scroll = row;
  assert.equal(zone(a, 60), null);

  // Two sides: over the other side's strip, the tab lands at that place there.
  const d = open("d");
  editor.tabAction("split-right", d, cx);
  open("e");
  measure();
  assert.deepEqual(strips(), ["b a [c]", "d [e]"]);
  const second = editor.sides[1];
  assert.equal(zone(a, 520).key, `tab-${second.k}-0`);
  assert.equal(zone(a, 520).mark.x, 504);
  drop(a, 610);
  assert.deepEqual(strips(), ["b [c]", "d [a] e"]);
  assert.equal(editor.cur, second);
  // A pinned tab sent across lands among the pinned ones there; elsewhere on that side, after them.
  drop(b, 990);
  assert.deepEqual(strips(), ["[c]", "[b] d a e"]);
  drop(c, 700, 400);
  assert.deepEqual(strips(), ["b d a e [c]"]);
});

test("a page beside moves along its own strip only, and a text dropped across with its page lands where aimed", () => {
  const { editor, cx, open, strips } = editorTabs();
  const box = { width: 1000, height: 800 };
  const measure = () => editor.docs.forEach(d => { d.tabWidth = 100; });
  const zone = (d, x, y = 10) => editor.zone(d, { x, y }, box);
  const drop = (d, x, y = 10) => { editor.drag = { doc: d, moving: true, zone: zone(d, x, y), at: { x, y } }; editor.released(cx); };
  const note = open("note.md"), x = open("x");
  note.state = { release() {} };
  editor.previewAside(note, cx);
  editor.tabAction("split-right", x, cx);
  measure();
  const page = editor.pageBeside(note);
  assert.deepEqual(strips(), ["[note.md]", "page:note.md [x]"]);
  // Its text's side takes no page; its own strip does.
  assert.equal(zone(page, 10), null);
  drop(page, 990);
  assert.deepEqual(strips(), ["[note.md]", "[x] page:note.md"]);
  // The text dropped between x and its page goes there, and the page to the text's old side.
  drop(note, 620);
  assert.deepEqual(strips(), ["page:[note.md]", "x [note.md]"]);
  editor.tabAction("split-right", note, cx);
  open("y");
  measure();
  drop(editor.pageBeside(note), 510);
  assert.deepEqual(strips(), ["note.md [y]", "page:[note.md] x"]);
  // Dropped between its page and x: the page counted in the gap aimed at has left, so the text
  // is before x, not after it.
  drop(note, 606);
  assert.deepEqual(strips(), ["y page:[note.md]", "[note.md] x"]);
});

test("a close that waits goes back to a file that is still there, and Escape cancels it from either side", () => {
  const { editor, cx, open, strips } = editorTabs();
  const note = open("note.md"), y = open("y"), x = open("x");
  note.state = { release() {} };
  editor.tabAction("split-right", y, cx);
  editor.tabAction("split-right", x, cx);
  editor.previewAside(note, cx);
  assert.deepEqual(strips(), ["[note.md]", "y x page:[note.md]"]);
  // An unsaved file is asked about, with the page as the tab to go back to.
  x.dirty = true;
  editor.tabAction("close", x, cx);
  assert.equal(editor.closing.back, editor.pageBeside(note));
  assert.deepEqual(strips(), ["[note.md]", "y [x] page:note.md"]);
  // The page goes meanwhile: the close goes back to a tab that is there.
  editor.previewAside(note, cx);
  editor.advanceClose(x);
  assert.deepEqual(strips(), ["[note.md]", "[y]"]);
  // The keyboard on the first side, a close asked about on the second: Escape cancels it.
  y.dirty = true;
  editor.tabAction("close", y, cx);
  editor.cur = editor.sides[0];
  editor.command("escape", cx);
  assert.equal(editor.closing, null);
  assert.deepEqual(strips(), ["[note.md]", "[y]"]);
});

function pathMenu(path, on = null, windows = false) {
  const board = new Map(), copied = [];
  let props;
  const host = {
    shared: key => board.get(key), setShared: (key, value) => board.set(key, value),
    focused: () => ({ tab: "t" }), nativeWindows: () => windows,
    openOverlay: overlay => { props = JSON.parse(JSON.stringify(overlay.props)); },
    props: () => props,
  };
  const panel = view(new URL("../../../file-explorer/mods/file-explorer/main.js", import.meta.url), host);
  const { editor, open } = editorTabs(host);
  editor.tab = "t";
  const clicked = open(path, false, on);
  const active = open("/other");
  editor.openTabMenu(clicked);
  assert.equal(editor.doc(), active);
  const { editor: popup, cx } = editorTabs(host);
  popup.init({}, { focus_handle: () => ({ focus() {} }) });
  cx.write_to_clipboard = text => copied.push(text);
  const publish = (root, machine = on) => {
    Object.assign(panel, { root, on: machine });
    panel.publishFolder();
    return popup.copyText(true);
  };
  return { popup, cx, copied, publish, board };
}

test("the clicked tab copies immediately and requires a fresh Files answer for relative paths", async () => {
  const { popup, cx, copied, publish, board } = pathMenu("/project/sub/docs/my note.md", "remote");
  assert.deepEqual(popup.menu.items.filter(([name]) => name.startsWith("copy-")).map(item => item[1]),
    ["Copy Path", "Copy Relative Path"]);
  popup.copyPath(false, cx);
  popup.copyPath(true, cx);
  assert.deepEqual(copied, ["/project/sub/docs/my note.md"]);
  assert.equal(publish("/project/sub"), "docs/my note.md");
  assert.equal(publish("/project"), "sub/docs/my note.md");
  popup.copyPath(true, cx);
  assert.deepEqual(copied, ["/project/sub/docs/my note.md", "sub/docs/my note.md"]);
  assert.equal(publish("/project", null), null);
  assert.equal(publish("/project/s"), null);
  assert.equal(publish("/project/sub"), "docs/my note.md");
  board.set("file-editor.moved", { at: 1 });
  assert.equal(popup.copyText(false), null);
  await popup.close();
  assert.equal(board.get("file-explorer.folder"), null);
});

test("a previous menu's folder cannot authorize a relative copy", async () => {
  const { popup, board } = pathMenu("/project/a");
  const other = { request: "other", tab: "t", root: "/project", on: null };
  board.set("file-explorer.folder", other);
  assert.equal(popup.copyText(true), null);
  await popup.close();
  assert.equal(board.get("file-explorer.folder"), other);
});

test("Unix paths preserve case and backslashes and never guess what a parent segment traverses", () => {
  const relative = path => pathMenu(path, "remote").publish("/project");
  assert.equal(relative("/project/../outside/a"), null);
  assert.equal(relative("/project/link/../a"), null);
  assert.equal(relative("/Project/a"), null);
  assert.equal(relative("/project/./docs/a"), "docs/a");
  assert.equal(pathMenu("//project/a", "remote").publish("/"), "project/a");
  assert.equal(relative("///project/a\\b"), "a\\b");
});

test("Windows compares drive letters without changing the suffix and keeps network shares separate", () => {
  const relative = path => pathMenu(path, null, true).publish("C:\\project");
  assert.equal(relative("c:\\project\\Dir\\Test.js"), "Dir/Test.js");
  assert.equal(relative("D:\\project\\a"), null);
  assert.equal(relative("C:\\project/src/../a"), "a");
  assert.equal(relative("C:\\project/../outside/a"), null);
  const share = path => pathMenu(path, null, true).publish("\\\\server\\share");
  assert.equal(share("//server/share/src/a"), "src/a");
  assert.equal(share("//server/other/a"), null);
});

test("a tab's menu opens the file's history in the diff pane, named as git has the file", async () => {
  const overlays = [], sent = [], commands = [], calls = [];
  let panesNow = [{ pane: "editor", tab: "tab", mod: "file-editor" }];
  let answer = { code: 0, stdout: "/repo\nsrc/deep/\n" };
  const { editor, open, notes } = editorTabs({
    openOverlay: overlay => overlays.push(overlay),
    exec: async (...args) => { calls.push(args); return answer; },
    panes: () => panesNow,
    setShared: (key, value) => sent.push([key, value]),
    run: (command, args) => commands.push([command, args]),
  });
  editor.tab = "tab";
  const d = open("/link/to/src/deep/file[1].js", false, "remote");
  const items = () => { editor.openTabMenu(d); return overlays.at(-1).props.tabMenu.items.map(item => item[0]); };
  // Without the diff pane installed there is nothing to show a history.
  assert.equal(items().includes("history"), false);
  editor.diffThere = true;
  assert.equal(items().at(-1), "history");

  const { cx, settle } = events();
  const choose = async () => { editor.tabAction("history", d, cx); await settle(); };
  await choose();
  // Asked of git in the file's folder, on the file's machine: the path may reach it by a link.
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), ["env", ["GIT_ALLOW_PROTOCOL=", "GIT_NO_LAZY_FETCH=1", "git", "--no-optional-locks", "rev-parse", "--show-toplevel", "--show-prefix"], { cwd: "/link/to/src/deep", on: "remote", timeout: 10000 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.split", { pane: "editor", direction: "down", mod: "git-diff", props: { tab: "tab" } }]);
  const [key, { at, ...request }] = JSON.parse(JSON.stringify(sent.at(-1)));
  assert.equal(key, "git-diff.open");
  assert.equal(typeof at, "number");
  assert.deepEqual(request, { tab: "tab", root: "/repo", on: "remote", source: { kind: "history", path: "src/deep/file[1].js" } });

  // The tab's diff pane takes it when there is one. A file at the top of its checkout has no folder before its name.
  panesNow = [...panesNow, { pane: "diff", tab: "tab", mod: "git-diff" }];
  answer = { code: 0, stdout: "/repo\n\n" };
  await choose();
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.focus", { pane: "diff" }]);
  assert.equal(sent.at(-1)[1].source.path, "file[1].js");

  // Not in a repository: it says so, and asks the diff pane for nothing.
  answer = { code: 128, stdout: "", stderr: "fatal: not a git repository" };
  const before = sent.length;
  await choose();
  assert.equal(sent.length, before);
  assert.equal(notes.at(-1), "This file is not in a Git repository");
});
