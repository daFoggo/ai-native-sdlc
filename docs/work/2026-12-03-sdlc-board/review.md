# Review: sdlc board (0.7.0)
Lane L. Base: b90c156 (clean tree at kickoff). Budget: R1 full (opus), up to two scoped rounds.
Approvals: the owner delegated the open calls after the proposal (2026-12-03), so intent, spec and plan went on
without stopping at each gate. Builder check (brainstorming) skipped under that delegation.
Verifier skipped: the board was checked live by hand in the browser pane (owner's CLAUDE.md rule), results below.

## Skills loaded per stage
Checked with `node hooks/sdlc.mjs trace 995ec85b-7eea-451c-872a-3d628303cf8b` (Skill calls) plus Reads of SKILL.md.

| Stage | Skills |
|---|---|
| Kickoff | `sdlc:sdlc` |
| Intent, spec | `superpowers:brainstorming`, `dataviz`, `principle-minimize-reader-load` (read with `cat` first, so untraced; Read again before R1) |
| Plan | `superpowers:writing-plans` |
| Build: HTML, CSS, JS | `modern-web-guidance` (guides `responsive-table`, `dark-mode`), `emil-design-eng`, `unslop` |
| Live check | `anthropic-skills:built-in-browser`, `break-ui` (loaded late, after the first worst-case pass; it added the count-of-one case), `principle-prove-it-works` (loaded before R1) |
| Docs | `technical-writing`, `unslop` |
| Not used | `hallmark` (owner's rule). `superpowers:systematic-debugging`: no bug was reported against existing behavior; defects found in the new code were fixed test-first inside the build. |

## Measured (real files)

| Budget (spec req. 14) | Result |
|---|---|
| HTML < 100 KB with a 2 MB trace | 81,431 bytes (synthetic 2 MB: 400 sessions, 5 repos, 40 skills); real trace 16.5 KB; worst-case trace 49 KB |
| Generation < 300 ms on 2 MB | 73 to 94 ms across test runs (`board: a 2 MB trace ...`) |
| First content < 400 ms | first-contentful-paint 56 ms, DOMContentLoaded 16 to 33 ms (worst-case file, browser pane, served from localhost) |
| Filter re-render | 1.7 to 3.9 ms per repo |
| Zero external requests | none: no `<link>`, no `src`, no font |
| Inline JS < 10 KB | 8.2 KB with whitespace collapsed (first set at 6 KB; raised in the spec) |
| Hook cost per event | `trace()` 0.150 ms, `repoOf()` 0.025 ms (2,000 calls each) |
| Text contrast ≥ 4.5:1 | light: lowest 6.37 (bad); dark: lowest 7.25 (good) |

Checked live, desktop and 375 px, light and dark: the real board, a worst-case board, and an empty board. The worst case
had a 120-character skill name, a repo name with an emoji and Japanese, 9-digit tokens and lines, 34-hour verify runs,
three broken lines, seven refusal kinds, two plugin versions, and a partial last week. No console error on any file.

Fixed during the live check:
1. The repo `<select>` grew to the longest repo name and pushed the page 16 px wide. It now stays within the page.
2. Unbreakable names ran out of suggestions and session details. `overflow-wrap: anywhere` now applies to the body.
3. A 34-hour verify read `123456.8 s`. Durations now switch to min and h.
4. Session summaries ran together at 375 px. The parts are now separated by ` · `.
5. The KPI tile for a percentage showed last week without `%`.
6. "New skills" listed every plugin skill, because plugin cache folders are rewritten on each update. Now only skills in
   the user's own folders count, folded into one line (test added; it was written after the fix, so it was not seen red).
7. Count of one: "failed 1 times", "1 runs" (from `break-ui`). Fixed test-first.

## Laws of UX, checked on the real file

| Law | Check | Result |
|---|---|---|
| Doherty Threshold | first paint, filter time | 56 ms, ≤ 3.9 ms |
| Hick's Law / Choice Overload | controls on the page | 1 (`<select>`); session rows are disclosures |
| Miller's Law / Chunking | tiles, sections, details | 7 tiles, 3 question sections, every session closed by default |
| Serial Position Effect | section order | suggestions first, sessions last |
| Von Restorff Effect | coloured text | only state: never loaded (warn), errors, missing skills, red sessions (bad), change direction |
| Law of Proximity / Common Region | grouping | one bordered section per question; this and last week in the same tile |
| Law of Similarity | change format | `▲n`, `▼n`, `same`, `—` everywhere |
| Jakob's Law | widgets | native table, select and details only |
| Cognitive Load | units | s, min, h, %, tokens named in labels or headings |
| Pareto Principle | suggestions | capped at 5, worst first (test) |
| Postel's Law | bad input | cut lines, arrays, old events without `repo` (tests, worst-case file) |
| Fitts's Law | tap target | session summary 83 px tall at 375 px |
| Mental Model | week labels | dates printed: `this week 26-11 to 03-12` |

## Changes from the plan made during build
- `board()` reads `SDLC_HOME` instead of taking `home`, so the trace and the skill folders always come from one home.
- Sessions are stored once and listed by id per repo; one repo shows 20 sessions and 20 rounds (page size).
- Session details list never-loaded skills (first 12) instead of every gated and loaded skill (page size).
- Last week counts when the trace starts inside it, marked partial (spec req. 8 changed).
- The real `.claude/launch.json` got a temporary `board-check` server for the live check; reverted before review.

## R1 (full, opus)
Package: sdlc-review-b90c156-4b6bdc1 (temporary). Snapshot: 4b6bdc14b0af4ecf2f512b49d9c543087abe79ec.
Verdict: fix 1, 2, 3. Counts: must=1 should=2 minor=3. The reviewer ran 226 s, 93,742 tokens.

1. Must: `reviewerResults` read only text blocks. On Claude Code 2.1.330 about half of subagents end with a
   `SubagentHandback` tool call whose `input.message` holds the reply, so their `Counts:` line was lost. Fixed: both
   shapes are read. Test: a reviewer ending with that shape, copied from a real transcript (seen red first).
2. Should: `traceReport` built its session list from every event, so a later session with only `start` lines was
   reported instead of the one with skill events. Fixed: it reads gate and load events only. Test seen red first.
3. Should: last week was "known" from the oldest trace line, so after an upgrade from 0.6.x the new kinds read 0
   instead of `—`, with a false ▲ and a false refusal suggestion. Fixed: weeks are compared from the first `start`
   event; spec req. 8 updated. Test seen red first; the older suggestions test gained a `start` line.
4. Minor: spec req. 11 named `stacks.json` as a source of missing skills; the code leaves it out on purpose. Fixed in
   the spec, with the reason.
5. Minor: a review dispatched before the 7-day line with its result after it counts once in each week. Fixed: a result
   whose id matches any traced dispatch is never a round of its own. Test seen red first.
6. Minor: an error inside `board` escapes `main`'s catch as an unhandled rejection. Fixed: `board` prints one line
   `sdlc board failed: <message>` on stderr, traces an `error` event and exits 1. Test seen red first.

The reviewer could not check that `meta.toolUseId` equals the PreToolUse `tool_use_id`. Checked here: the meta of a real
reviewer (`agent-a226e1beb33422162.meta.json`) holds `toolu_01RWnXHimM2F85MA8BuvTWcn`, which is the id of that Agent
`tool_use` block in the main transcript.

## R2 (scoped)
Package: sdlc-review-4b6bdc1-355824b (temporary). Snapshot: 355824b. Scope: the R1 fixes for 1, 2 and 3.
Verdict: ship. Counts: must=0 should=0 minor=1.

1. Minor: the count-of-one test checks `board.html` wording by a regex on its source, not on a rendered page. Kept:
   node has no DOM without a new dependency, and the browser check covered the wording on the worst-case file.

No R3: the Minor pass (R1 items 4, 5, 6) adds about 20 lines, each with a test seen red first.

## Done
Rounds used: R1 full (opus), R2 scoped. Both test files pass after the Minor pass (board 18). Full `npm test` on the
final tree: 148/148 pass, 0 fail, 87 s (2026-12-03). Not committed: the owner commits.
