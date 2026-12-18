# Back and Forward

Return to the tab, pane and side panel you left when you switched workspaces or jumped to an agent, even after a restart. Right-click either status bar arrow to jump directly to a recent workspace.

![Recent workspaces menu and the Back and Forward arrows](preview.png)

## What you see

Place two 28 px buttons side by side in the status bar, Back on the left and Forward on the right. Center an 18 px chevron in each. Highlight the button background on hover when a visit is available, and dim the arrow when it reaches the end of history. The 260 px wide **Recent workspaces** popup lists one row per open workspace you’ve visited, most recent first. Check the current workspace and show the machine name beside remote workspaces. After ten rows the list scrolls.

## How it behaves

Switching tabs or spaces adds a visit. Switching panes, or opening, switching or closing the side panel, updates what that visit restores. Back and Forward retrace those visits, skipping closed tabs, and put back the pane and the side panel (Files, Search, Git, Issues, Databases or none). Choosing a different tab after going back discards the forward visits. The recent-workspace list still remembers those spaces. Right-click works even on a dim arrow. Choosing a workspace opens its currently selected tab. Cmd+Shift+Left and Cmd+Shift+Right step back and forward. The history survives restarts, layout switches and reloads.

## Built from

Mount one visible block in a 28 px status row in your layout.

```json
{ "id": "back-forward", "type": "block", "size": { "px": 76 }, "content": { "mod": "back-and-forward" } }
```

Keep the history in `history.js`, without Herdr imports, and test it with `node --test`. Track full space, tab and pane IDs from `focused()`, and the side panel from the layout: the active child of the `panel-body` stack, or none when `panel` is hidden. Store the history in `localStorage` whenever it changes. On navigation, select the space and tab, then focus the saved pane if it still belongs to that tab. Put back the saved panel 300 ms later with `layout.select` and `layout.show`, or `layout.hide`. Use Herdr’s shipped `workspace-chrome` chevrons and check mark. Open a popup copy with the recent IDs in its props. Resolve its rows against `spaces()` and use the bundled aliases when Hide Names is on. The status copy handles `back-and-forward.back` and `back-and-forward.forward` from the palette and from the package keymap.

Adapted from PostHog’s MIT-licensed mod. [Upstream source](https://github.com/PostHog/herdr/tree/8b0be111696030a626c47f90dceb77a579d33768/back-forward) · [License](mods/back-and-forward/LICENSE)

## Watch out

Keep up to 100 tab visits and 100 distinct recent workspaces. Keep steps whose tab is closed when loading: a remote machine can be offline while Herdr starts. Save the destination pane and panel before selecting the space because Herdr can redraw before the tab and pane commands finish. The tab bar restores each space's own panel right after a space switch, so the step's panel has to land after it. Layouts without `panel` and `panel-body` ids record no panel and restore none.

Plain mouse side buttons over terminals require the Power Tools `pane-names` header with `{"terminalHistory":true}`. Other panels keep their own plain side-button actions. The status mod also accepts Alt (Option) plus a side button across the window when the mouse driver reports the modifier.

## Done when

Focus the second pane of a split tab, then switch spaces. Click Back and confirm that the same pane regains focus. Click Forward and confirm that the other space returns. Open Search in one space and Files in another, switch between them, then press Cmd+Shift+Left: Search comes back with its space. Restart Herdr and press Back again. Right-click the dim Forward arrow, choose the first workspace, then use **Go Back** from the palette to return to the space you just left.
