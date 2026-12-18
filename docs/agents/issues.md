# `issues`

Notes for agents on the mod in `packages/issues/mods/issues/`. The index and what holds for every mod are in `AGENTS.md`.

The open GitHub issues of the focused repository, in the right panel. It is not a clone. It only reads (`data.test.mjs` checks the sources for a write).

## What is where

- `main.js`: the panel. `location()` is the focused terminal's folder and machine, kept while a mod pane has the focus; `shown()` says whether it may work at all; `due()` decides what to read, on a 20 s timer and from `render()` when the panel comes back or the folder changed; `refresh()` finds the repository and reads it; `checkRefs()` sees branches move. `rows()` is what the list shows, `at()` the row the keyboard is on, `listKey()` its keys, `framed()` the element that holds the keyboard.
- `data.js`: the two `gh` calls (`repoOf()`, `fetchIssues()`, one GraphQL query per 100 issues, at most 5), what labels say (`priorityOf()`, `typeOf()`, `areaOf()`, `isBlockedLabel()`), the groups and their order (`grouped()`, `sorted()`), `search()` and `forAgent()`. It touches nothing of the app but `exec`.
- `issues.svg`: the panel's icon, on its tab bar button.
- State, in the mod's `localStorage`: `views` (repository → chosen view), `places` (folder and machine → git root and repository, the last 60), `cache` (machine and repository, `source()` → its issues, the last 6) and `collapsed` (folded groups).
- The switch: `issues` in shared `powertools.features`, on unless it is `false`. `hide-names` shows and hides the layout's `issues` block by it (`feature-blocks.js`).
- The button: `tabs-names/panels.js` draws **Issues** after Git while the block is shown, and restores the panel per space (see [Hide names](hide-names.md)). It gives the panel no keyboard, as Files and Git.
- Keys: none in `keys.json`. `pane.go` reaches the panel (`"focusable": true`), and the rest is `on_key_down`.

## Behavior to preserve

- **Nothing runs out of sight.** No `git` or `gh` by itself while the panel or Herdr's window is hidden or another app is in front, not even for a new folder, and none at all with the feature off. `wasShown` is how a draw tells that the panel came back. A branch that moved is noted when the read for it begins (`checkRefs()`): with the panel hidden or on another project before that, the move is found again on coming back. A read that fails is not tried again for it, but with the next timed one. Each checkout has its own note (`refs`). A read that has begun asks again before each program and each page (`go()` in `refresh()`), and one given up is `owed` for when the panel shows. An explicit refresh (↻, `R`, **Issues: Refresh**) starts and is finished out of sight too, but not with the feature off.
- **The frame holds the keyboard, not the row.** Herdr counts Enter and Space on the element that holds the keyboard as a click on it: with the handle on the row, the key unfolded an issue and the click folded it again. `panel.test.mjs` fails if what tracks the handle ever takes clicks.
- The frame's border is a `focus()` style, which the app draws. Drawn from `is_focused()`, it stayed after the keyboard had left: the panel is not drawn again then.
- `rows()` gives one entry for each child of the list, since `scroll_to_item()` takes a child's index. Keep them one to one.
- The scrollbar is left out of the first draw (`drawn`). After a reload of the mod the window still knows the bar while the scroll handle is new and has no size, and Herdr 0.1.21 then logs that the bar drives nothing (`warn_if_unclaimed()` in its `scrollbar.rs`).
- While a search has text its groups start unfolded, and folds made then are kept apart (`foldedInSearch`) from the saved ones.
- The view a repository starts on is settled once a visit (`startOn()`): its first priority label must not change the list under the pointer. The query also reads the repository's first 100 labels, so that priority labels no open issue carries count.
- `forAgent()` leaves out control characters. An escape sequence in an issue could end a terminal's bracketed paste and have the rest taken as typed.
- The store refuses a value over 1 MiB and the write throws. `keep()` drops the oldest repositories until the issues fit in 900 KiB, counted in UTF-8 bytes, and `store()` never throws.
- The query asks for as many labels, assignees and related issues as GitHub lets an issue have. With less, an open blocker past the limit was left out without a word and the issue stood under Ready to start.
- **What one machine's `gh` read is never shown for another.** Each has its own login, which may see other issues of the same repository, so `cache` and `newest` go by `source()`. The chosen view goes by repository alone. When GitHub refuses a read (`isDenied()`: no such repository for this login, a bad or missing login), the kept issues go too (`drop()`). Being offline or out of rate limit keeps them.
- Only an explicit refresh looks up the remote again for a known folder. Update every entry in `places` with the same Git root and machine, or clear those entries if the lookup returns no repository. Otherwise a sibling folder can restore the old repository even for a newly visited folder. Keep nested checkouts and other machines separate.
- A repository is `owner/name` on github.com and `host/owner/name` anywhere else (`repoOf()`). `gh api` gets its `--hostname` always: without it, it asks its own default host, where the same name may be another repository.
- A related issue can be another repository's (`elsewhere`). Its number means nothing in this list, so it opens its own address.
- Labels make the ids of the area and type groups, in lowercase. The group without any is `NONE`, which no label can make.
- Reads are numbered as they begin (`turn`). Once GitHub has answered a later read of the same `source()` (`newest`), an earlier one is neither shown nor kept: a later one that merely failed, or one of another repository, doesn't count. Any other is kept, and shown if its `source()` is the one on screen, whatever the panel showed meanwhile.
- `gh api` gets `owner`, `name` and `cursor` with `-f`. `-F` sends a repository called `2048` as a number, which GitHub refuses.
- A priority, type, area or blocked label is recognized by the spellings many repositories use, never by one repository's own. `data.test.mjs` lists what counts and what only looks like it.
- Links open with `cx.open_url()`, which takes http(s) addresses only, on this computer whichever machine the project is on.
- The letters in `HANGUL` are the list's keys as a Korean keyboard types them.
- A long unfolded issue can't be scrolled by keyboard: a `ScrollHandle` only brings a child into view.

## Trying it

- `node --test packages/issues/mods/issues/*.test.mjs`. The stand-ins for Herdr are in `docs/tests/issues-host.mjs`.
- In the screenshot sandbox, `./shoot.sh issues`. `gh` is a stub there, with issues of its own (`build.sh`).
- Tried in the sandbox on macOS with Herdr 0.1.21: the Flow view, the switch turned off with the panel open (it goes back to Files, and no `gh` runs on going to another project) and on again. In the standalone version this mod comes from: every view, search, an unfolded issue, the panel at 280 px and `pane.go` in the sandbox, and clicks, typing and the keys by hand on macOS. Not tried on Windows or Linux. Another GitHub host is tried only in `panel.test.mjs`.
