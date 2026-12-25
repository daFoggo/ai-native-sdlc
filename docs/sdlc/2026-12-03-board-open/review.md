# Review: open the board on one repo (0.7.3)
Lane M. Base: 450c756 (clean tree). Budget: R1 full (opus), up to two scoped rounds.

## Checked live
- `board` from `project-wattprint/wattprint-nextjs`: the page data has `"pick":"wattprint-nextjs"`, the dropdown shows
  it, and the sessions shown match a manual pick of the same repo. No console error (browser pane, served from
  localhost).
- `board --open` from `wattprint-expo`: exit 0 in 0.13 s, path printed. Whether the window opened was not visible
  from the agent; the owner confirms on their screen.

## R1 (full, opus)
Package: sdlc-review-450c756-8fa7ebd (temporary). Snapshot: 8fa7ebd.
Verdict: ship. Counts: must=0 should=0 minor=2. 48 s, 24,971 tokens.

1. Minor: `openFile` sat between `repoOf` and its doc comment. Fixed: moved below `repoOf`.
2. Minor: on Windows, `cmd /c start "" <file>` splits a path holding `&` and expands `%`. Fixed: Windows now uses
   `explorer.exe <file>`, which takes the path as one argument. No unit test: the opener spawns a window. Checked by
   hand: explorer was given a path under a folder named `R&D`; it exits 1 by design, which `openFile` ignores.

Not checked by the reviewer: whether Claude Code expands `${CLAUDE_PLUGIN_ROOT}` in a plugin command body. To check
after the release: run `/sdlc:board` once.

No R2: both findings were Minor, fixed in the pass after the loop.

## Done
Rounds used: R1. Full `npm test` on the final tree: 153/153 pass, 0 fail, 52 s (2026-12-03). Not committed: the owner commits.
