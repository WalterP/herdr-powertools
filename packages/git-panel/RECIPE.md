# Git Panel

Follow a repository's history across branches, then stage files, write a commit or push from the same panel. Select a commit to read its message and see exactly which files changed.

![Commit graph and references in the Git panel](preview.png)

## What you see

Put the graph above a resizable detail area in the right panel. Draw branch lanes and merge curves, a ring at HEAD and a dashed line to the uncommitted row. Show staged and unstaged files separately. A second view groups branches, remotes, tags and stashes. Show ahead and behind counts beside Fetch, Pull and Push.

## How it behaves

Follow the focused pane's repository, with a chooser for repositories inside it or enclosing it. Page history in groups of 1,000. Click to inspect, double-click a branch to switch, and right-click for actions on that exact reference or file. Shift-click or Cmd-click a second commit to list the files that differ between the two, older commit first, and mark the two rows from and to. **Compare with Selected Commit** in a commit's menu does the same and opens the first file in Git Diff. Say when the two are on separate lines of history. The current branch and the **Git: Switch Branch** palette entry open a picker with a name filter, tip subjects and tracking counts. Arrow keys move the selection and Enter switches or goes to the branch's open checkout. Stage with +, unstage with −, and commit with Cmd+Enter. Show the number of files on the commit button. With nothing staged, **Commit all** includes all changes. Discard saves a recoverable stash. Persist commit drafts per machine and resolved worktree. If the user edits while the message writer is running, show **Use generated message** for that worktree.

Open a failed commit run or PR check on request. For GitHub Actions, show the failed jobs, step names and a bounded log with Copy log. Offer the original URL when GitHub cannot supply the log or the provider hosts its own check.

Offer **Discard All…** in the Uncommitted changes row's right-click menu and in the menu of each file in its changes list. Ask first and save staged and unstaged changes in one recovery stash. Include untracked files in that stash only if the user checks **Also remove untracked files**. Leave ignored files alone.

Offer **Review branch…** on a branch in Refs and on the current repository. Let the reader filter local and remote base refs and open a committed branch comparison in the tab’s Git Diff pane.

Confirm local branch deletion first. Only if Git refuses because the branch is unmerged, warn that commits may be lost and offer **Cancel** or **Delete Anyway**. Recheck the checkout, HEAD and the selected branch’s commit before either attempt. Offer **Go to Open Checkout** when the branch is in use and **Refresh** when it changed or disappeared. Neither button retries deletion.

Offer **Open History** in the menu of a file Git has. It lists the commits that changed the file in the tab's Git Diff pane, at the selected commit.

## Built from

Offer **Go to Open Checkout** in the menu for a checked-out branch. Focus the terminal using that checkout, offering a choice if several spaces have one open. Check the repository and branch on the space’s machine before navigating.

Install `mods/git-panel/` and point the existing `changes` block at `git-panel` so the tab bar opens it. Install the **Git Diff** package for file diffs and **File Editor** for Open in Editor. Read and change Git through Herdr's `exec` on the project's machine. Keep graph layout separate from Git parsing. This fork (herdrMod) has no GitHub integration and no AI message writer: nothing leaves the machine but the Fetch, Pull and Push the person clicks, and a repository's own programs (filters, ssh commands, hooks but on commit) never run from the panel.

## Watch out

Before a write, recheck HEAD and the selected reference or stash. Pull fast-forward only. Preserve staged and unstaged changes in a discarded file's stash. Treat filenames as literal Git pathspecs. End each record of the log, the refs and the stashes with a NUL, and keep a row only when its IDs are full commit IDs: a commit subject can hold any other separator. Pause background reads while the panel is hidden or Herdr is inactive.

## Done when

In a scratch repository, stage one of two files and commit just that file. Click the commit to review it. Discard a change and recover it from its stash. If another terminal moves a selected reference before an action runs, the panel reports the change and asks the user to start again.
