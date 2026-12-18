#!/bin/bash
# shoot.sh [step ...]: the raw shots the pictures are made from, each the whole window as the app
# drew it, into the sandbox's raw/. After scene.sh. With no step named, all of them, in this order:
#   diff images editor guides split files search goto issues switcher git sidebar stats agents window usage review history ci tools spotify settings panes database providers
# A step sets the zoom and the panels it needs. The crop boxes in pictures.json are in these shots'
# pixels: a step that changes a zoom, a panel's width or a pane's place moves them.
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ -n "${T1:-}" ] || { echo "shoot: no scene (scene.sh first)"; exit 1; }
N=$D/fieldnotes
h window.minimize # it stays so through every step; a pointer over the window would leave marks in the shots

# The diff pane, side by side: one file ticked as viewed, the next one shown.
s_diff() {
  zoom 1.1; h layout.show '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"files"}'; h layout.resize '{"id":"panel","px":330}'
  h pane.focus "{\"terminal\":\"$TERM1\"}"
  local pane; pane=$(herdr-app do pane.split "{\"direction\":\"right\",\"mod\":\"git-diff\",\"props\":{\"tab\":\"$T1\"}}" | py -c 'import json, sys; print(json.load(sys.stdin).get("pane", ""))')
  nap 1.5; h pane.zoom "{\"pane\":\"$pane\"}"; draw 3
  req "[{\"shared\":[\"git-diff.open\",{\"tab\":\"$T1\",\"root\":\"$R\",\"on\":null,\"source\":{\"kind\":\"work\"},\"path\":\"packages/git-panel/mods/git-panel/lanes.js\",\"group\":\"staged\",\"at\":\"now\"}]}]" 6
  h git-diff.split
  h git-diff.viewed; nap 1; draw 5
  shot diff
  h pane.close "{\"pane\":\"$pane\"}"; nap 1.5
}

# Two versions of a landscape illustration in the working tree and index.
s_images() {
  local project="$DEMO/landscapes"
  mkdir -p "$project"
  git -C "$project" init -q
  py - "$project" <<'P'
from pathlib import Path
from PIL import Image, ImageDraw
import subprocess, sys
root = Path(sys.argv[1])
for night in (False, True):
    sky, sun, ridge, valley = (("#283857", "#eee6bf", "#495980", "#202944") if night else
                               ("#f2b68d", "#fff1bd", "#af7881", "#684f70"))
    im = Image.new("RGB", (380, 240), sky)
    d = ImageDraw.Draw(im)
    d.ellipse((250, 28, 306, 84), fill=sun)
    if night:
        d.ellipse((237, 18, 293, 74), fill=sky)
        for x, y in [(38, 40), (107, 58), (175, 27), (197, 80), (326, 38)]:
            d.ellipse((x, y, x + 2, y + 2), fill=sun)
    d.polygon([(0, 157), (83, 67), (149, 129), (204, 91), (380, 197), (380, 240), (0, 240)], fill=ridge)
    d.polygon([(0, 171), (100, 203), (210, 149), (287, 174), (380, 124), (380, 240), (0, 240)], fill=valley)
    im.save(root / "mountains.png")
    if not night:
        subprocess.run(["git", "add", "mountains.png"], cwd=root, check=True)
P
  zoom 1.3
  req '[{"overlay":{"mod":"git-diff","kind":"window","key":"image-demo","width":1080,"height":520,"props":{"tab":"image-demo"}}}]' 3
  req "[{\"shared\":[\"git-diff.open\",{\"tab\":\"image-demo\",\"root\":\"$project\",\"source\":{\"kind\":\"work\"},\"path\":\"mountains.png\",\"group\":\"unstaged\",\"at\":\"now\"}]}]" 6
  h git-diff.slider
  shot image-diff
  h overlay.close --id "$(py -c 'import json, sys; print(json.load(open(sys.argv[1]))["stage.last"])' "$A/shared.json")"
}

# The editor: a Markdown note, as text and as its preview.
s_editor() {
  zoom 1.6; h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"files"}'; h layout.resize '{"id":"panel","px":347}'
  h pane.focus "{\"terminal\":\"$TERM1\"}"; draw 3
  # A previous run may have kept the note open. Start this shot with a fresh single-click.
  open_file "$N/2026/11-week-48.md"; h file-editor.close; draw 2
  req "[{\"shared\":[\"file-editor.open\",{\"tab\":\"$T1\",\"path\":\"$N/2026/11-week-48.md\",\"temporary\":true,\"at\":\"now\"}]}]" 6
  shot ed-source
  h file-editor.toggle-pin; h file-editor.preview; nap 1; draw 5; shot ed-preview
  h file-editor.preview; h file-editor.toggle-pin; nap 0.5; draw 2
}

# Same-named tabs and a long, tab-indented line beside its guides.
s_guides() {
  if [ ! -f "$DEMO/patched-guides" ]; then
    echo "Skipping the native guide picture. Build the sandbox with HERDR_SHOTS_APP pointing at patched Herdr."
    return
  fi
  zoom 1.6; h layout.hide '{"id":"sidebar"}'; h layout.hide '{"id":"panel"}'
  local example="$D/fieldnotes/examples"
  mkdir -p "$example/client" "$example/server"
  printf '%s\n' 'export const rules = [];' > "$example/client/rules.js"
  printf '%b\n' 'export function check(project) {' '\tfor (const rule of project.rules) {' \
    '\t\tif (rule.required) {' \
    '\t\t\tconst message = "The project must include a description before this rule can be enabled for everyone in the workspace."; ' \
    '\t\t\tproject.report(rule, message);' '\t\t}' '\t}' '}' > "$example/server/rules.js"
  # Closing every file closes the editor's pane too: it is split in again on the first file.
  h file-editor.close-all; nap 1.5; draw 3
  split_editor "$example/client/rules.js"; open_file "$example/server/rules.js"
  shot editor-guides
  # Back as the scene left it: the editor on git.js.
  h file-editor.close-all; nap 1.5; draw 3
  split_editor "$R/packages/git-panel/mods/git-panel/git.js" 145
}

# The editor's two sides: a source file with the keyboard, and its test beside it, faded. The two
# files are this folder's split/, copied into the sandbox for the shot and taken away after it.
s_split() {
  zoom 1.45; h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"files"}'; h layout.resize '{"id":"panel","px":469}'
  # Outside every project: no change marks beside the text, and no change in any project's count.
  local X=$PHYS/home/split
  rm -rf "$X"; cp -R "$SHOTS/split" "$X"
  open_file "$X/limiter.ts"; open_file "$X/limiter.test.ts"
  # The keyboard in the editor: the test goes to a second side, and the keyboard back to the first.
  h pane.focus "{\"terminal\":\"$TERM1\"}"; h pane.go '{"direction":"right"}'; nap 0.5; draw 2
  h file-editor.split-right; nap 1; draw 3
  h file-editor.other-side; nap 0.5; draw 2
  # The pane over the whole tab: zoomed, as the diff's is.
  h pane.zoom; nap 1; draw 3
  shot ed-split
  h pane.zoom; nap 0.5
  # Back as the scene left it: one side, on git.js. A side goes with its last tab.
  h file-editor.close; nap 0.8; draw 2
  h file-editor.other-side; h file-editor.close; nap 1; draw 2
  rm -rf "$X"
  open_file "$R/packages/git-panel/mods/git-panel/git.js" 145
  h pane.focus "{\"terminal\":\"$TERM1\"}"; draw 2
}

# Reveal the editor file and show its menu.
s_files() {
  zoom 1.45; h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"files"}'; h layout.resize '{"id":"panel","px":340}'; nap 1; draw 3
  open_file "$R/packages/git-panel/mods/git-panel/git.js" 131
  h file-editor.reveal; nap 1; draw 6
  # `at` is in window pixels: left of the file's row, as the menu opens when there is no room below.
  local file=packages/git-panel/mods/git-panel/git.js
  req "[{\"overlay\":{\"mod\":\"file-explorer\",\"kind\":\"popup\",\"width\":236,\"height\":620,\"at\":{\"x\":1330,\"y\":215},\"props\":{\"menu\":{\"root\":\"$R\",\"on\":null,\"path\":\"$file\",\"dir\":false,\"project\":\"$R\",\"repo\":\"$R\",\"tab\":\"$T1\",\"diff\":{\"root\":\"$R\",\"path\":\"$file\",\"group\":\"unstaged\"},\"history\":{\"root\":\"$R\",\"path\":\"$file\"}}}}}]" 5
  shot file-actions
  h overlay.close; nap 0.8
}

# Project search with a replacement, opened from the editor.
s_search() {
  zoom 1.45; h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'; h layout.resize '{"id":"panel","px":340}'
  open_file "$R/packages/git-panel/mods/git-panel/git.js" 131
  req "[{\"shared\":[\"project-search.ask\",{\"query\":\"initials\",\"to\":\"monogram\",\"focus\":false,\"at\":\"now\"}]},{\"run\":[\"project-search.open\",{}]}]" 8
  nap 2; draw 4
  shot search
}

# Go to file, with two words typed.
s_goto() {
  zoom 1.8
  req '[{"overlay":{"mod":"go-to-file","kind":"popup","at":"top","offset":40,"width":640,"height":0.66,"props":{"query":"main git"}}}]' 7
  shot goto
  h overlay.close; nap 0.8
}

# The Issues panel in its Flow view (build.sh chose it), beside an agent at work.
s_issues() {
  zoom 1.6; h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"issues"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"issues"}'; h layout.resize '{"id":"panel","px":430}'
  nap 2; draw 6; nap 3; draw 4
  shot issues
  h layout.select '{"stack":"panel-body","child":"files"}'
}

# Go To, with the selected agent waiting for approval.
s_switcher() {
  zoom 1.5
  h mod.open --name go-to
  draw 3
  shot switcher
  h overlay.close; nap 0.8
}

# The Git panel: the graph in its place, the Refs view in a window of the same size.
s_git() {
  zoom 1.6; h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"changes"}'; h layout.resize '{"id":"panel","px":430}'
  nap 2; draw 6; nap 3; draw 4
  shot git-graph
  # `hot` draws a row as under the pointer, with its buttons: a hover can't be staged.
  req "[{\"overlay\":{\"mod\":\"git-panel\",\"kind\":\"window\",\"key\":\"refs\",\"width\":430,\"height\":794,\"at\":{\"x\":120,\"y\":70},\"props\":{\"root\":\"$R\",\"view\":\"refs\",\"hot\":\"git-h-feat/editor-minimap\"}}}]" 6
  # The pull request and the releases are read from `gh` a moment after the window opens.
  nap 6; draw 6; nap 6; draw 4
  shot git-refs
  h overlay.close --id "$(py -c 'import json, sys; print(json.load(open(sys.argv[1]))["stage.last"])' "$A/shared.json")"
}

# The usage widget sits above the sidebar's lists, and the crop boxes of the lists start under it.
# It is 84 px tall with its three rows, but its block grows to that only after the widget's own
# poll: a step run just after scene.sh would find it at 62 px, and its last row ("tight: heading
# for …") would be the top of every card. 84 px is the height the widget gives itself, so it keeps it.
widget_grown() { h layout.resize '{"id":"usage-side","px":84}'; }

# The sidebar, close: the folders open and folded, the agents before and after one is marked unread.
s_sidebar() {
  h layout.show '{"id":"sidebar"}'; h layout.hide '{"id":"panel"}'; zoom 2.5; widget_grown
  req "$(folders_json)" 3
  req '[{"shared":["space.folders.styles",{"f1":{"color":"#2dd4bf","icon":"layers"},"f2":{"color":"#ffbe38"},"f3":{"icon":"stat-cpu","color":"#e879f9"}}]},{"shared":["space.icons",{"'"$S1"'":"terminal","'"$S3"'":"layers"}]}]' 3
  h layout.hide '{"id":"agents"}'; nap 1.5; draw 4; shot side-spaces
  h spaces-sidebar.fold-all; nap 1; draw 4; shot side-folded
  h spaces-sidebar.unfold-all; req "$(folders_json)" 3
  zoom 1.8
  req '[{"overlay":{"mod":"spaces-sidebar","kind":"dialog","width":400,"height":484,"props":{"appearance":{"id":"f1","folder":true}}}}]' 3
  shot side-appearance
  h overlay.close
  req '[{"shared":["space.folders.styles",{}]},{"shared":["space.icons",{}]}]' 2
  zoom 2.5
  h layout.show '{"id":"agents"}'; h layout.hide '{"id":"spaces"}'; nap 1.5; draw 4; shot side-agents-before
  # The mark is made while looking at the agent, and counts once you have left.
  h agent.focus "{\"terminal\":\"$(terminal_of nimbus-web 'theme header')\"}"; nap 1.5; draw 2
  h mark-agents-unread.toggle; nap 1; draw 2
  h space.select "{\"id\":\"$S1\"}"; h tab.select '{"index":1}'; nap 2; draw 4; shot side-agents-after
  h layout.show '{"id":"spaces"}'
}

# Machine stats: the row under "This computer". The figures are the macmon stub's (build.sh); the
# collector reads them every 10 s, since the sandbox's mods read with the window minimized.
s_stats() {
  h layout.show '{"id":"sidebar"}'; h layout.hide '{"id":"panel"}'; zoom 2.5; widget_grown
  req "$(folders_json)" 3
  h layout.hide '{"id":"agents"}'
  # Folding every folder makes the list short enough to bring its scroll back to the top, where the
  # row is: a step before at a bigger zoom can leave it scrolled.
  h spaces-sidebar.fold-all; nap 1; draw 2; h spaces-sidebar.unfold-all; req "$(folders_json)" 3
  nap 11; draw 4; shot machine-stats
  h layout.show '{"id":"agents"}'
}

# A visible helper and one waiting inside the folded Lab folder. Restore the demo's settings
# and end both helpers before taking the pictures that use the separate Agents list.
s_agents() (
  local helper="" waiting="" session=""
  cp "$A/settings.json" "$DEMO/before-agents.json" || exit 1
  trap '
    if [ -n "$helper" ]; then hc kill "$helper" >/dev/null; fi
    if [ -n "$waiting" ]; then hc kill "$waiting" >/dev/null; fi
    if [ -n "$session" ]; then rm -f "$session"; fi
    cp "$DEMO/before-agents.json" "$A/settings.json"
    nap 1
  ' EXIT
  h layout.show '{"id":"sidebar"}'; h layout.hide '{"id":"panel"}'
  h layout.resize '{"id":"sidebar","px":290}'; widget_grown
  h pane.focus "{\"terminal\":\"$TERM1\"}"
  req "$(folders_json)" 3
  # Bind a sample Claude checklist to the focused stand-in for this shot only.
  local pid tasks="$HOME/.claude/tasks/initials"
  pid=$(hc get "$TERM1" --json | py -c 'import json, sys; print(int(json.load(sys.stdin)["foreground"]["pid"]))') || exit 1
  mkdir -p "$HOME/.claude/sessions" "$tasks" || exit 1
  echo '{"subject":"Update author initials","status":"completed"}' > "$tasks/1.json"
  echo '{"subject":"Run Git panel tests","status":"in_progress"}' > "$tasks/2.json"
  session="$HOME/.claude/sessions/$pid.json"
  echo '{"sessionId":"initials"}' > "$session"
  py - "$A/settings.json" <<'PY'
import json, sys
p = sys.argv[1]
with open(p) as f: settings = json.load(f)
settings["layouts"]["herdr-powertools"]["agents"] = "spaces"
with open(p, "w") as f: json.dump(settings, f, indent=2)
PY
  zoom 1.5
  h app.settings --section look
  shot agents-option
  h overlay.close
  helper=$(hc run --bg --json --no-notify --parent "$TERM1" --cwd "$R" --name test-runner -- \
    "$DEMO/agents/run.sh" codex working "Run tests" "$DEMO/agents/herdr-codex.txt" |
    py -c 'import json, sys; print(json.load(sys.stdin)["address"])') || exit 1
  waiting=$(hc run --bg --json --no-notify --parent "$(terminal_of quarry parquet)" --cwd "$D/quarry" --name schema-check -- \
    "$DEMO/agents/run.sh" codex blocked:kind=permission "Check schema" "$DEMO/agents/quarry-codex.txt" |
    py -c 'import json, sys; print(json.load(sys.stdin)["address"])') || exit 1
  # Fit the checklist and the folded Lab warning in the same card.
  h layout.resize '{"id":"sidebar","px":322}'
  zoom 1.8
  shot agents-under-spaces
)

# The whole window, with its names shown and hidden.
s_window() {
  zoom 1.3; h layout.show '{"id":"sidebar"}'; h layout.resize '{"id":"sidebar","px":290}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"changes"}'; h layout.resize '{"id":"panel","px":430}'
  h pane.focus "{\"terminal\":\"$TERM1\"}"; draw 3
  open_file "$R/packages/git-panel/mods/git-panel/git.js" 145; nap 3; draw 4
  shot hero
  h hide-names.toggle; nap 1.5; draw 4; shot hidden
  h hide-names.toggle; nap 1; draw 3
}

# Usage, with figures made just now ("Burning now" is the last hour): the whole dialog, then the
# sidebar's widget and the dialog's top one after the other, so that both say the same. The dialog
# keeps its layout through a zoom change: it is opened again after each.
s_usage() {
  node "$SHOTS/gen-usage.mjs" "$DEMO/home"
  usage_open() { herdr-app do mod.open '{"name":"agent-usage"}' >/dev/null; nap 2; draw 6; nap 4; draw 6; nap 2; draw 4; }
  h layout.show '{"id":"sidebar"}'
  zoom 1.1; usage_open; shot usage-whole; h overlay.close; nap 0.8
  zoom 2.5; h layout.hide '{"id":"agents"}'; nap 1.5; draw 3; shot widget; h layout.show '{"id":"agents"}'
  zoom 1.2; usage_open; shot usage-top; h overlay.close
  zoom 1.3
}

# Review a committed feature even though the terminal is on a different branch.
s_review() {
  zoom 1.45
  req '[{"overlay":{"mod":"git-diff","kind":"window","key":"branch-demo","width":1080,"height":585,"props":{"tab":"branch-demo"}}}]' 3
  req "[{\"shared\":[\"git-diff.open\",{\"tab\":\"branch-demo\",\"root\":\"$R\",\"on\":null,\"source\":{\"kind\":\"branch\",\"branch\":\"refs/heads/feat/editor-minimap\",\"base\":\"refs/heads/main\"},\"path\":\"packages/file-editor/mods/file-editor/minimap.js\",\"at\":\"now\"}]}]" 7
  shot branch-review
  h overlay.close --id "$(py -c 'import json, sys; print(json.load(open(sys.argv[1]))["stage.last"])' "$A/shared.json")"
}

# One file's commits, on a branch the terminal is not on: the list starts at the branch's last commit.
s_history() {
  zoom 1.45
  local tip; tip=$(git -C "$R" rev-parse refs/heads/feat/editor-minimap)
  req '[{"overlay":{"mod":"git-diff","kind":"window","key":"history-demo","width":1080,"height":585,"props":{"tab":"history-demo"}}}]' 3
  req "[{\"shared\":[\"git-diff.open\",{\"tab\":\"history-demo\",\"root\":\"$R\",\"on\":null,\"source\":{\"kind\":\"history\",\"path\":\"packages/file-editor/mods/file-editor/minimap.js\",\"at\":\"$tip\"},\"at\":\"now\"}]}]" 7
  shot file-history
  h overlay.close --id "$(py -c 'import json, sys; print(json.load(open(sys.argv[1]))["stage.last"])' "$A/shared.json")"
}

s_ci() {
  zoom 1.8
  req "[{\"overlay\":{\"mod\":\"git-panel\",\"kind\":\"window\",\"key\":\"failed-job-demo\",\"width\":780,\"height\":460,\"props\":{\"failure\":{\"root\":\"$R\",\"on\":null,\"repo\":\"github.com/example/herdr-app\",\"run\":{\"name\":\"Test suite\",\"id\":4,\"url\":\"https://github.com/example/herdr-app/actions/runs/4\",\"state\":\"fail\"}}}}}]" 7
  shot failed-ci
  h overlay.close --id "$(py -c 'import json, sys; print(json.load(open(sys.argv[1]))["stage.last"])' "$A/shared.json")"
}

s_tools() {
  zoom 3
  h space.select "{\"id\":\"$S2\"}"; draw 2
  h space.select "{\"id\":\"$S1\"}"; draw 2
  h space.select "{\"id\":\"$S3\"}"; draw 3
  h back-and-forward.back; draw 3; shot navigation
  h back-and-forward.forward; draw 3
  zoom 1.8
  req "[{\"overlay\":{\"mod\":\"back-and-forward\",\"kind\":\"popup\",\"at\":{\"x\":1000,\"y\":700},\"width\":260,\"props\":{\"recent\":[\"$S3\",\"$S1\",\"$S2\"]}}}]" 3
  shot recent-workspaces
  h overlay.close
  # Opened as a key opens it: through the stage mod's openOverlay its header stays on "Reading the
  # terminal…". The dialog is as tall as its three actions, and the picture shows it whole.
  h mod.open '{"name":"quick-actions"}'; draw 6; nap 2; draw 3; shot quick-actions
  h overlay.close
  h space.select "{\"id\":\"$S1\"}"; h tab.select "{\"id\":\"$T1\"}"
}

s_settings() {
  zoom 1.5
  h layout.show '{"id":"sidebar"}'
  h mod.open '{"name":"powertools-settings"}'; draw 3; shot settings-apps
  h overlay.close
  req '[{"overlay":{"mod":"powertools-settings","kind":"dialog","width":880,"props":{"section":"features"}}}]' 3
  shot settings-features
  h overlay.close
  req '[{"overlay":{"mod":"powertools-settings","kind":"dialog","width":880,"props":{"section":"quick"}}}]' 3
  shot settings-quick
  h overlay.close
  req '[{"overlay":{"mod":"powertools-settings","kind":"dialog","width":880,"props":{"section":"usage"}}}]' 3
  shot settings-usage
  h overlay.close
  req '[{"shared":["agent-usage.forecastSchedule",[[[540,750],[810,1080]],[[540,750],[810,1080]],[[540,750],[810,1080]],[[540,750],[810,1080]],[[540,750],[810,990]],[[600,780]],[]]]},{"overlay":{"mod":"powertools-settings","kind":"dialog","width":880,"props":{"section":"usage","tab":"forecast"}}}]' 3
  shot usage-forecast
  h overlay.close
  req '[{"shared":["agent-usage.forecastSchedule",null]}]' 2
  req '[{"overlay":{"mod":"powertools-settings","kind":"dialog","width":880,"props":{"section":"usage","setup":"statusline"}}}]' 3
  shot claude-statusline
  h overlay.close
  req '[{"overlay":{"mod":"powertools-settings","kind":"dialog","width":880,"props":{"section":"usage","setup":"pi"}}}]' 3
  shot pi-setup
  h overlay.close
}

s_spotify() {
  zoom 2
  mkdir -p "$A/data/spotify-mini/art"
  # The requested 5:34 Stray Feathers recording and its public Spotify artwork.
  local art=ab67616d00001e02f776eb6971a41f5a4e969c77
  local cover="$A/data/spotify-mini/art/$art.jpg"
  if [ ! -s "$cover" ]; then
    curl -fsSL --max-time 20 --retry 2 "https://image-cdn-ak.spotifycdn.com/image/$art" -o "$cover.part" &&
      mv "$cover.part" "$cover" || return 1
  fi
  printf '%s\n' '[{"id":"1111111111111111111111","name":"Quiet mornings"},{"id":"2222222222222222222222","name":"After hours"}]' > "$A/data/spotify-mini/playlists.json"
  printf '{"ok":true,"running":true,"playing":true,"volume":60,"track":{"id":"spotify:track:1gWKIOySPIvxvV3GwGA5Rf","title":"Stargazer","artist":"Bird of Prey","album":"Stray Feathers","position":84,"duration":334.647,"art":"https://i.scdn.co/image/%s"}}\n' "$art" > "$A/data/spotify-demo.json"
  nap 3; shot spotify-bar
  h mod.open '{"name":"spotify-mini"}'; draw 3; shot spotify-player
  h overlay.close
  py - "$A/data/spotify-demo.json" <<'PY'
import json, sys
p = sys.argv[1]
with open(p) as f: state = json.load(f)
state["playing"] = False
with open(p, "w") as f: json.dump(state, f)
PY
  nap 3; shot spotify-paused
  printf '%s\n' '{"ok":true,"running":false}' > "$A/data/spotify-demo.json"
}

s_panes() {
  zoom 1.5
  h layout.hide '{"id":"panel"}'; h layout.show '{"id":"sidebar"}'
  local created tab terminal pane
  created=$(herdr-app do tab.new "$(py -c 'import json, sys; s, d, r = sys.argv[1:]; print(json.dumps({"space":s, "folder":r, "name":"Pane layouts", "argv":[d + "/agents/run.sh", "claude-code", "working", "Two-letter initials", d + "/agents/herdr-claude.txt"]}))' "$S1" "$DEMO" "$R")")
  read -r tab terminal < <(printf '%s\n' "$created" | py -c 'import json, sys; d = json.load(sys.stdin); print(d["tab"], d["terminal"])')
  h tab.select "{\"id\":\"$tab\"}"
  h pane.split "$(py -c 'import json, sys; d = sys.argv[1]; print(json.dumps({"direction":"right", "argv":[d + "/agents/run.sh", "codex", "idle", "Review the minimap branch", d + "/agents/herdr-codex.txt"]}))' "$DEMO")"
  h pane.focus "{\"terminal\":\"$terminal\"}"
  pane=$(herdr-app ls | py -c 'import json, sys; print(next(t["pane"] for s in json.load(sys.stdin)["spaces"] for c in s["tabs"] for t in c["terminals"] if t["terminal"] == sys.argv[1]))' "$terminal")
  req "[{\"overlay\":{\"mod\":\"pane-menu\",\"kind\":\"popup\",\"width\":220,\"height\":260,\"at\":{\"x\":910,\"y\":440},\"props\":{\"tab\":\"pane\",\"target\":{\"pane\":\"$pane\",\"terminal\":\"$terminal\"}}}}]" 3
  shot pane-menu
  h overlay.close
  h tab.close "{\"id\":\"$tab\",\"confirmed\":true}"
}

# Last, so the additional account never appears in the other widget shots.
s_providers() {
  zoom 1.5
  local dir="$HOME/.local/state/herdr-usage/quotas"
  mkdir -p "$dir"
  node -e 'const at = Date.now(); console.log(JSON.stringify({ v: 1, provider: "claude",
    source: "pi", account: "demo", at, week: { pct: 42, resets: at + 3 * 86400000 },
    fiveHour: { pct: 11, resets: at + 7200000 } }))' > "$dir/demo.json"
  h mod.open --name agent-usage
  draw 16
  h agent-usage.settings
  draw 4
  shot providers
  h overlay.close
  h overlay.close
  # The same Pi account has two windows. Show both in the compact list.
  zoom 1.8
  req '[{"shared":["agent-usage.simpleMode",true]}]' 2
  h mod.open --name agent-usage
  draw 3
  h agent-usage.refresh
  draw 5
  shot usage-simple
  h overlay.close
  req '[{"shared":["agent-usage.simpleMode",false]}]' 2
}

s_database() {
  zoom 1.4
  h space.select "{\"id\":\"$S1\"}"; h tab.select "{\"id\":\"$T1\"}"
  h layout.hide '{"id":"sidebar"}'; h layout.show '{"id":"panel"}'
  h layout.select '{"stack":"panel-body","child":"database"}'
  h layout.resize '{"id":"panel","px":315}'
  local db="$D/catalog.sqlite" pane
  py - "$db" <<'PY'
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("drop table if exists books")
    db.execute("create table books (id integer primary key, title text, genre text, format text, copies integer, price real)")
    for name in ['authors','categories','orders','publishers','reviews','stores']:
        db.execute(f"create table if not exists {name} (id integer primary key)")
    for i,title in enumerate(["Paper Moon","Still Water","Far from Home","The Last Station","Small Worlds","North Wind","Winter Sun","Quiet Hours","Trails","New Leaves","Wood and Stone","Tidal Pools","Stargazing","Seasons","Field Notes","Glass Houses","Coastlines","Orbits","Wildflowers","Contours"]):
        db.execute("insert into books values(?,?,?,?,?,?)",(i+1,title,['Fiction','Travel','Poetry','Science'][i%4],['Paperback','Hardcover'][i%2],i*7%25,10+i%6+.95))
PY
  if [ ! -x "$DEMO/bin/herdr-db" ]; then
    (cd "$REPO/packages/database-explorer/helper" && env HOME="$REAL_HOME" PATH="$REAL_PATH" go build -o "$DEMO/bin/herdr-db" .) || return 1
  fi
  local panel="$A/mods/database-explorer/main.js"
  cp "$panel" "$DEMO/panel-original"
  sed "/this.saved = JSON.parse/a\\
    this.saved = [{Engine:'sqlite',Database:'$db',Source:'File'}]; cx.spawn(async cx => { await cx.sleep(100); this.connect(this.saved[0],cx); });
" "$DEMO/panel-original" > "$panel"
  nap 2; draw 5
  pane=$(herdr-app do pane.split "{\"direction\":\"right\",\"mod\":\"database-explorer\",\"props\":{\"space\":\"$S1\",\"tab\":\"$T1\"}}" | py -c 'import json,sys; print(json.load(sys.stdin)["pane"])')
  h pane.zoom "{\"pane\":\"$pane\"}"
  req "[{\"shared\":[\"database.open\",{\"space\":\"$S1\",\"tab\":\"$T1\",\"Conn\":{\"Engine\":\"sqlite\",\"Database\":\"$db\",\"Source\":\"File\"},\"Schema\":\"main\",\"Table\":\"books\",\"time\":$(date +%s)000}]}]" 6
  shot database
  h pane.close "{\"pane\":\"$pane\"}"
  cp "$DEMO/panel-original" "$panel"
  h layout.show '{"id":"sidebar"}'; h layout.select '{"stack":"panel-body","child":"files"}'
}

steps=("$@"); [ ${#steps[@]} -gt 0 ] || steps=(diff images editor guides split files search goto issues switcher git sidebar stats agents window usage review history ci tools spotify settings panes database providers)
for s in "${steps[@]}"; do
  declare -F "s_$s" >/dev/null || { echo "shoot: no step $s"; exit 1; }
  echo "== $s"; "s_$s"
done
herdr-app status | py -c 'import json, sys; d = json.load(sys.stdin); print("errors", d.get("errors"))'
