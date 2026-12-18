# Power Tools Settings

Open **Power Tools Settings…** from the command palette. Choose a section on the left. Tab and Shift-Tab move between controls. Space or Enter activates a focused button or switch. The × closes Settings. Escape goes back from an Agent Usage setup, forecast editor or link confirmation page first, then closes Settings.

![Power Tools Settings showing the External Apps section](images/powertools-settings.webp)

**External Apps** controls the local **Open in** menus in File Explorer, Project Search, and Spaces Sidebar. Enable a launcher with its switch. The up and down arrows change the order of enabled apps. Use the pencil to edit a custom launcher. The changes appear the next time you open a menu.

Under **File Explorer**, enter the extensions to open in their system default app on double-click, then choose **Apply** or press Enter. For example, `.pdf, .png` opens local PDFs and PNG images externally. Matching ignores case and accepts compound extensions such as `.tar.gz`. The list starts empty. [File Explorer](file-actions.md)

**Add launcher…** accepts a menu name, a unique ID, and the file or folder targets. For a command, enter each argument on its own line. You can also configure file extensions, search-match arguments, or a macOS bundle identifier. Editing a launcher here keeps its definitions for other operating systems. **Restore defaults…** asks before replacing the list with the built-in presets. [External app file format](external-apps.md)

**Features** controls the background work of [Agent Usage](usage.md), [Machine stats](machine-stats.md), [Database Explorer](database-explorer.md), [Docker and DDEV in Spaces](spaces-sidebar.md), [Agent tasks](unread-agents.md#agent-tasks), the [Issues](issues.md) panel and [Spotify Mini](spotify-mini.md). Each starts on when installed and supported. Switch it off to stop new work and hide its controls. An existing command can finish. Turning a feature back on restores your preferences. While Machine stats is on, choose a **Stats refresh** interval of 10, 30 or 60 seconds.

![Power Tools Settings showing the feature switches and Stats refresh](images/settings-features.webp)

These choices follow you across layouts. On the first use of the updated Power Tools layout, it imports the choices saved for that layout in **Settings → Look**. Look keeps the appearance and sidebar options. The **Docker and DDEV in Spaces** switch controls the sidebar. To skip Docker when collecting agent usage too, turn off **Agent Usage → Collection → Collect devcontainer usage**.

**Quick Actions** lets you choose where agents save new scripts and how long a new background job can run. **Reset** restores the default script directory. Enter the timeout in minutes and click **Apply** or press Enter. The initial timeout is 30 minutes. The gear in the Quick Actions picker opens this section directly. [Quick Actions](quick-actions.md)

**Agent Usage** appears when that mod is installed. Click **Settings** in Agent Usage to open this section directly. If you use Agent Usage alone, the same tabs open in a standalone dialog.

| Tab | What to do here |
|---|---|
| [Subscriptions](usage.md#subscriptions) | Show or hide limits, [link readings](usage.md#link-two-readings), set up [Claude Code](usage.md#set-up-claude-code) or [Pi](usage.md#set-up-pi), and manage [online checks](usage.md#online-quota-checks). |
| [Collection](usage.md#collection) | Turn on [Simple mode](usage.md#simple-mode) for local quota checks and a compact list of limits. Choose which agents to read here and on connected machines. Enable or disable Docker discovery for Claude Code and Codex. |
| [Models](usage.md#models) | Classify third-party models and set prices. **Resume draft** restores unfinished prices while Settings stays open, including models opened from a saved dashboard. |
| [Forecast](usage.md#forecast) | Set daily hours, breaks and days off for all agents. |

**Show** only changes visibility. Codex, Copilot and Antigravity each have a separate **Check online** switch, off by default. Enabling one allows that CLI to contact its provider here and on connected machines. Simple mode checks this computer only.

**Tab Bar** has **Toolbar labels**: on, the Editor, Files, Search, Git, Issues and Databases buttons on the Power Tools tab bar show their names; off, the default, they are icons, each named when you point at it. The tab bar changes at once. A window too narrow for the names shows the icons either way, and one too narrow for the icons hides the buttons, as before.
