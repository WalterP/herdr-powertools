# Back and Forward

Click **Back** in the status bar, or press <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>←</kbd>, to return to the tab you were using before you switched spaces or jumped to an agent. Herdr restores the pane you last used in that tab, including a file editor or diff pane, and the side panel you had beside it: Files, Search, Git, Issues, Databases or none. **Forward** (<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>→</kbd>) takes you back through the same visits. A dim arrow means there is no visit in that direction.

Right-click either arrow, even a dim one, to see **Recent workspaces**. Each open space you’ve visited appears once, most recent first, with a check beside the current space. Click a name to switch directly to that space’s selected tab and pane. **Back** returns you to the tab you just left.

In the Power Tools layout, point at a terminal and press the mouse’s **Back** or **Forward** button to use workspace history. In a split tab, the pointer decides which history you use. Over the File Editor the buttons switch files, and over a diff they move between changed files.

**Option** (Alt) plus a side button also navigates workspace history over other panels when the mouse reports the modifier. With an MX Master 3 on macOS, Herdr can receive these as plain side clicks.

Switching panes or opening another side panel within one tab updates where you return. Going back and then choosing a different tab starts a new path. Closed tabs are skipped. If a pane has closed, the arrow opens its tab with the pane Herdr selects. If the panel is no longer in the layout, the arrow leaves the panel as it is.

The history keeps up to 100 tab visits and 100 distinct recent workspaces, and survives restarts, layout switches and reloads of the mod. A tab on a machine that is offline stays in the history and is skipped until it is back. **Go Back** and **Go Forward** are also in the command palette. The keys run `back-and-forward.back` and `back-and-forward.forward` from the global section of `keys.json`.

Adapted from the MIT-licensed [PostHog mod](https://github.com/PostHog/herdr/tree/8b0be111696030a626c47f90dceb77a579d33768/back-forward).

[Back to the README](../README.md)
