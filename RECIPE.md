# Herdr Power Tools

Keep your agents, their code and the change you are reviewing in one Herdr window. The sidebar shows which projects need attention and which subscription limits may run out before reset. Open a file beside its terminal, search the project, and follow a branch from a commit to a word-level diff.

![Weekly usage, project folders and a Git commit graph in the demo workspace](preview.png)

## What you see

Keep Herdr’s 0.1.19 sheet look. The tab, pane header and program share one rounded sheet whose color follows the program. The 268 px left sidebar has the fold button on top, a usage widget that starts at 62 px and grows with the number of readings, spaces grouped into folders, the Agents list with its count, and the machine menu at the bottom. The 46 px tab bar's active tab joins the sheet. Terminal and mod panes have a 32 px header with the folder and branch, and a softer background when inactive. A resizable 368 px panel on the right of the sheet switches among Files, Git, Search and Issues, drawn bare. A 28 px status bar runs under the sheet. Settings → Look offers pane gaps, the sidebar button, space marks, agents and helpers. Keep the separate Agents list by default. Choose **Under their spaces** to show each space’s agents and helpers directly beneath it.

## How it behaves

- File spaces into a folder, fold it, or start and stop its project's containers.
- In the [Agents Sidebar](packages/mark-agents-unread/RECIPE.md), group agents by priority or space, follow their tasks and pin agents to the top. Mark an idle agent unread to revisit it later. Blocked, done, working and idle agents retain their distinct indicators and keyboard order.
- Press Cmd+P to open Go To with the longest waiting agent selected. Preview its message, search across panes or press Enter to go there. Cmd+Alt+P steps through waiting and unread agents directly.
- Click the usage widget for subscription forecasts and project totals. Agent Usage reads Claude Code, Codex, GitHub Copilot CLI, OpenCode and Antigravity CLI sessions. Pi can supply Claude and Codex limits.
- Open **Settings** on the dashboard to manage subscriptions, collection and model prices in Power Tools Settings. If that section is unavailable, Agent Usage opens the same controls on its own.
- The optional commit-message writer supports Claude Code and Codex. File editing, project navigation, Git and the sidebar also work with ordinary terminals.
- Right-click a terminal and choose **Equalize panes** to share the tab’s space evenly among its panes.
- Press Cmd+Shift+E or click Editor just left of Files to open or close the editor pane. Reopening restores the tab’s last active file and drafts. Cmd-click a source path or use Cmd+O to open a file. Cmd+Shift+F searches across the project. The editor keeps unsaved drafts and asks before saving over a change. Search keeps one undo step per project within its memory budget.
- Toggle the Git Panel with Ctrl+Cmd+G or the Git button beside Files and Search. Select a commit, stash or working-tree file to read its diff. Review an entire branch from its common ancestor, mark a revision reviewed and copy line notes. The next review can start at that revision. Go to a checked-out branch’s open space or inspect a failed CI step from the panel. Stage and commit in the panel. Cmd+Shift+H disguises names around the content for screen sharing.
- Open Issues in the same panel to see the repository's open GitHub issues by priority, type, area or what waits on what. Copy one for an agent's prompt. It reads through `gh` and writes nothing.

## Built from

Install the mod packages under `packages/`, then install `layouts/herdr-powertools.json` and merge the root `keys.json`. Follow the full install in the [README](README.md). Start from Herdr's `main` layout of 0.1.19, keeping its block IDs, options and active-tab content. Replace the sidebar top and foot, Spaces, Agents, Tabs, pane header, Files and Changes mod references as shown in the layout, and add the status row in place of the empty bottom margin. Add the `usage-side` block with `{"mod":"agent-usage","props":{"role":"side"}}`, the search child and its always-present zero-height key receiver. Register `editor-links` at the layout root. Install `powertools-settings` for the preferences dialog in the command palette. The status row includes Spotify Mini, Back and Forward and the Quick Actions launcher. Add a zero-height `machine-stats` block with `headless: true`. Start `usage-side`, `spotify-status` and `machine-stats` hidden. Give the `hide-names` status block `manageFeatures: true` so it can show each installed, enabled feature. When the Agents option is set to `spaces`, remove the divider and give the `agents` block zero height so it still handles unread commands and pins. Keep feature switches and the stats interval in Power Tools Settings → Features. Each mod reads its own switch to stop its background work, including in retained hidden copies. The [Agent Usage](packages/agent-usage/RECIPE.md) and [Power Tools Settings](packages/powertools-settings/RECIPE.md) recipes describe the shared controls.

## Watch out

Agent Usage needs Node.js 18+ on each machine it reads. Claude Code session history works without a statusline. Offer the bundled statusline helper for limits and keep existing custom displays intact. Read Pi quota files on this computer only. Keep Codex, Copilot and Antigravity online checks off by default. Each needs its own permission, which covers this computer and connected machines.

Run Git and ripgrep on the machine holding the project. GitHub marks use an authenticated `gh`. The optional message writer sends the change to the chosen provider when requested. Finder, Trash and the system clipboard integrations are Mac-specific. Spotify Mini works on macOS only. Keep the pane gaps option’s `set` and the optional blocks’ `hidden: true` so Herdr can load the layout without their packages. Keep real identifiers for actions while drawing disguised names. Screenshots use a separate demo workspace.

## Done when

Open Settings → Look and check that the Power Tools layout card shows the workspace with its usage sidebar, agent pane, code diff and Git panel.

Click the widget, filter by project and open Settings. Verify that Agent Usage opens directly and closing Settings preserves the filter. Hiding all limits leaves session totals visible.

Switch to `herdr-powertools` and open Files, Git and Search from the same tab. Follow a search match to the editor, save it and review the working-tree diff beside the terminal. Mark an agent unread and revisit it. Switch name hiding on and off and confirm the same spaces and files still open. Move the `spotify-mini` folder out of `mods/` and restart: Power Tools still shows, with nothing where Spotify Mini was and its entry marked **Not installed** in Power Tools Settings → Features on macOS. Put the folder back. Switch back to the previous layout.
