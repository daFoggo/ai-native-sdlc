# Spec: dollars, units and layout cleanup on the board

Lane M (one area: cost in `hooks/sdlc.mjs`, the board page). Record: none. Approval: owner delegated the calls; research in docs/work/2026-12-03-board-redesign/research.md sections 10-11.
Base: d757eda2dcea305548497855fea3d1342c85ac3e (snapshot before this change).

## Goal
Numbers on the board say what they are, cost is in dollars when it can be, and the page reads less cluttered.

## Requirements
1. `usageCost` also returns `usd`: each turn at the list price of its model (PRICES: input $/MTok, cache-read share, Haiku 5.5 long-prompt tier), output 5x, cache write 1.25x/2x. Any turn on an unknown model makes `usd` null (unknown is not free). `eq` is unchanged.
2. Events `main`, `agent`, `reviewed` carry `usd`. The board sums only lines that have it; no line with `usd` gives null.
3. Board data: `kpi.usd`, `daily.usd`, `costs[].usd`, rounds and summary `usd`. Each verdict carries its `tab`.
4. Page: cost tile and chart metric in dollars when any run has them (default metric `usd`), eq otherwise with the unit spelled out; cost split by dollars when available; money shown as `$`, else `N eq`.
5. Units: column and label names carry them (API calls, changed lines, median/p90 in seconds, cost); a "What the numbers mean" fold.
6. Layout: header is title and repo only, the week range one small line, plugin versions in the footer; counts as bars not lines in tiles; one tidy row per session.
7. Total budget unchanged (HTML ≤ 160 KB on the 2 MB trace); own JS limit raised 26 to 30 KB for V1–V3 (see redesign spec B2): session/round caps lowered to 25/14 (all) and 10/8 (repo) to hold it.

## Areas of concern
- Prices are a dated snapshot of the Anthropic page (2026-12-03); a new model id prefix gives null until PRICES is updated.
- History has no `usd`: totals mix coverage, so the page says so under the tiles.
- `eq` still uses 0.1 for cache read on every model (wrong for opus 5.5, sonnet 5.5, fable 5.2); left as is for comparability, $ is the accurate measure.

## Added after R1 (owner requests, 2026-12-03)
- V1. Skill→work map is visual: one row per kind of work, skills as state tags (● read, ▲ skipped, ○ not needed yet, ✕ not installed), a per-repo summary meter. Supersedes redesign spec T2 "map stays a table".
- V2. Review rounds are rows (model dot, cost bar, must/should/minor counts), not a table. Supersedes T3 "rounds stay a table".
- V3. "Copy prompt to fix these": one button on Overview (Fix next) copies a prompt built from the board's own suggestions, failed verdicts and evidence; preview in `details`; clipboard failure falls back to select + `execCommand`, then tells the user to copy by hand. Shown only when there is an issue.
- V4. Borders: one divider kind. Section top line, a line between rows (`li + li`), none after the last; tags and chips use a tint, not an outline; status tags keep a 1 px inset ring in the state colour. No border on a block that already has a shadow or a tint.
- V5. A hook error event records `msg` (first 200 chars) so an audit can name the cause.
- V6. Each kind of issue (hook errors, refusals, verify blocks) is tied to the plugin version it happened on (`friction.release`: per kind total, count on the current version, last time and its version). The Review tab lists it under "By plugin version" and the copy prompt carries it, so an agent can tell whether an update stopped the issue ("none since the update to X") or not; with only one version in the window it says it cannot tell. Version of an event = latest `start` version at or before its time (a session that spans an update is attributed by event time).
