# Issues

See what the project needs next beside the agent that will do it. Its open GitHub issues are grouped by what is ready to start and what waits, and one click copies an issue for the agent's prompt.

![Open issues grouped by what is ready to start and what waits on what](preview.png)

## What you see

A panel beside the terminal lists the open issues under foldable headings with their counts. A **Group by** menu and a search field sit above a one-line summary. Each issue shows its priority, number, title, what it waits on, its labels, age, comments and assignees. Click one to unfold its description, with **Copy for agent** and **Open on GitHub** above it.

## How it behaves

Follow the focused terminal to its repository. Group by priority, flow, area or type, remember the choice per repository, and start on type where there are no priority labels. Read GitHub's "blocked by" relations, sub-issues and issue types, and labels in the spellings repositories commonly use. Search titles, numbers, labels and assignees in any view.

Go to the panel with `pane.go` or a click. Arrows move, Enter unfolds, `/` searches, `G` groups, `C` copies for an agent and returns to the pane, `O` opens the browser and Esc gives the keyboard back.

Read while the panel is on screen and Herdr is the active app: every five minutes, on another project, and soon after a branch moves. Keep the last repositories' issues so that switching back is instant. Never write to GitHub.

## Built from

Install `mods/issues/` and give it a block with `{ "mod": "issues" }`, as a child of the Files/Changes stack in a personal layout. It needs a signed-in `gh` on the machine holding the project. In the full layout the block is optional: **Issues** in Power Tools Settings → Features shows and hides it.

## Watch out

Start no `git` or `gh` by itself while the panel is hidden or another app is in front, and none at all with the feature off. Leave control characters out of copied text, since it is pasted into a terminal. Put the keyboard's focus on an element that takes no clicks, or Enter acts twice. Keep the stored issues under the 1 MiB that a mod's store accepts.

## Done when

Open a repository with issues that block each other and choose Flow. The blocked one is under Waiting on other issues, and its `waits` number goes to the other. Press `C` on an issue and paste it into the agent's prompt. Hide the panel, change projects, and see no `gh` run until it shows again.
