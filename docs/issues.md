# Issues

The open GitHub issues of the project you are in, in the right panel: what is ready to start, what waits on what, and what each one says. Copy one for an agent without opening a browser. The panel reads with [`gh`](https://cli.github.com), which must be installed and signed in (`gh auth login`). It writes nothing to GitHub.

![The Issues panel grouped by what is ready to start and what waits, beside an agent at work](images/issues.webp)

*The Flow view. The issues and names in the pictures are made up.*

- **Open it** with **Issues** (the dot in a circle), after Git on the Power Tools tab bar. The same button closes it. No button? Check that **Issues** is on in [Power Tools Settings → Features](powertools-settings.md).
- **The project.** The panel follows the active tab's terminal to its repository, on this computer or another machine. With the editor or a diff focused, it keeps the repository of the tab's terminal. A repository on another GitHub host is read from that host, which `gh` must be signed in to, and shows as `host/owner/name`.
- **Group by:**

  | View | Groups |
  |---|---|
  | Priority | P0 to P3, from labels such as `priority:P1`, `P1`, `priority: high`, `high priority` or Kubernetes' `priority/critical-urgent` |
  | Flow | Ready to start, Waiting on sub-issues, Waiting on other issues ("blocked by" on GitHub) and Marked as blocked (a label such as `blocked`, `blocked: upstream` or `status: blocked`) |
  | Area | `area:*`, `component:*` and `scope:*` labels, also with a `/`. Listed only when an open issue has one |
  | Type | GitHub's issue type, else `type:*` and `kind/*` labels and common ones such as `bug`, `feature` and `documentation` |

  The choice is remembered per repository. Until you make one, a repository without priority labels starts on Type, any other on Priority.
- **Search** narrows every view to the issues that match all the words typed: in the title, the labels, the issue type, the assignees or the start of the number. `#12` is that issue, or the ones whose number starts with 12 when there is no open issue 12 in the list. `@name` is an assignee. Escape or × clears it.
- **Order in a group:** priority, then issues labelled `release`, bugs, those that hold up the most others, and the last changed.
- **What waits on what:** `waits #12` must be done first, `→ #12` waits on this one, and `parent #12` and `sub 1/3` are GitHub's sub-issues. Click a number to go to that issue in the list. One that is not in it opens on GitHub, and so does one of another repository, shown as `waits owner/name#12`.
- **Read an issue:** click it to unfold its description under it.
- **Copy for agent** copies an unfolded issue's title, description and URL, ready to paste into an agent's prompt. Characters that a terminal would act on are left out. On a public repository anyone can write an issue: read one from a stranger before an agent does.
- **Open on GitHub** shows it in the browser.

## Keys

With the panel open, Cmd+Alt+Right goes to it as to a pane (Herdr's `pane.go`), and so does a click on an issue or a group. A border marks the row the keys act on. They act only while the list has the keyboard.

| Key | |
|---|---|
| Up, Down, Home, End | Move. Up on the first row goes to the search field |
| Enter, Space | Unfold or fold the issue or the group |
| Right, Left | Unfold, fold. Left on a folded issue goes to its group |
| `/` | Search. Enter there goes to the first result |
| `G` | Group by |
| `C` | Copy for agent, and back to the pane to paste it |
| `O` | Open on GitHub |
| `R` | Refresh |
| Escape | Back to the pane |

## When it reads

While it is on screen and Herdr is the active app: every five minutes, when you go to another project, a few seconds after a commit, merge, pull or push moves a branch, and on the refresh button or **Issues: Refresh** in the command palette. Otherwise it starts nothing by itself, and catches up when you come back. A refresh you asked for is finished even if you hide the panel meanwhile. With **Issues** turned off nothing runs at all. Going back to a project seen before shows its issues at once, as that machine's `gh` last read them. Once GitHub says that your login can't see a repository, its issues are gone from the panel too.

After changing a project's remote, refresh once from any folder in the checkout. This updates all its folders on that machine. Until then the panel keeps reading the old repository.

Up to 500 open issues are read, the last changed first. With more, the line above the list says so ("500 of 812 open"), and the views and the search cover those 500.

To do without it, turn **Issues** off in [Power Tools Settings → Features](powertools-settings.md).

---

[Back to the README](../README.md)
