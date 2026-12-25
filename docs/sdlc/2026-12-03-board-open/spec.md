# Spec: open the board on one repo (0.7.3)
Lane M. Base: 450c756.

Goal: opening one repo's board takes one step. Before this change it took three: a long command with the plugin path,
opening the file by hand, and picking the repo from the dropdown.

1. `node sdlc.mjs board [repo] [--open]`. The page opens on `repo` when it is given. Otherwise it opens on the repo of
   the current folder (`repoOf(cwd)`). Otherwise it opens on all repos.
2. A repo with no events in the trace is not in the dropdown. The page then opens on all repos.
3. `--open` opens the written file in the default app: `cmd /c start` on Windows, `open` on macOS, `xdg-open` elsewhere.
   The opener is detached. A missing opener never fails the command: the printed path stays. Without `--open`, the
   output is unchanged, so scripts and tests open no window.
4. On Claude Code, `/sdlc:board [repo]` runs the command with `--open`, using `${CLAUDE_PLUGIN_ROOT}`.
5. The preselected repo is written into the page data (`pick`), not into the URL hash. Windows `start` drops a hash on a
   file path, and the hash already names the tab.

Areas of concern: a session that touches several repos is labelled with one of them. That is existing behaviour and is
out of scope here.
