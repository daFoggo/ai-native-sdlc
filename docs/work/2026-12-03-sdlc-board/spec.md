# Spec: sdlc board
Intent: docs/work/2026-12-03-sdlc-board/intent.md. Status: approved (owner delegated the calls, 2026-12-03). Record: none

## Requirements

### Events (hooks/sdlc.mjs)
Every event keeps `t` and `session`, and gains `repo`: the folder name of the git root of the path the event is about
(an edited file's repo, the verified repo, else the session's cwd), or `null` outside a git repo. The repo is found by
walking up for `.git` (file or folder); no git process. No absolute path is written to the trace.

| ev | fields | written by |
|---|---|---|
| `start` | repo, v (plugin version) | `start()`, once per SessionStart, every workspace (with or without sdlc.json) |
| `gate` | skills, file, agent, repo (exists; `repo` added) | `skillGate` |
| `load` | skill, via, agent, repo (exists; `path` removed: it was absolute) | `guard` (Skill), Stop scan (Read) |
| `deny` | kind, repo; kind is one of `protect`, `secret`, `testfix`, `denyBash`, `approve`, `sdd`, `skill` | `main` guard mode, when the hook answers deny or ask |
| `check` | repo, ms, result `ok`/`fail`/`pending` | `checkFile`, only when at least one `check` command ran |
| `verify` | repo, ms, result `ok`/`fail`/`pending`, blocked (true when this run blocked Stop) | `verify()`, once per command it runs |
| `review` | mode, model, lines, pinned, id (the Agent call's tool_use id), repo (exists; `id`, `repo` added) | `reviewerModel` |
| `reviewed` | id, model (as run), tokens, ms, must, should, minor (null when the count line is missing) | Stop scan of the reviewer's own transcript |
| `error` | mode | `main`'s catch |

1. `reviewed`: at Stop, for each `subagents/agent-<id>.meta.json` beside the session transcript whose `agentType` is
   `sdlc:reviewer` and `finished` is true, once per agent id (a marker in tmpdir): `model` is the last assistant
   message's `model`; `tokens` is that message's `input_tokens + cache_creation_input_tokens + cache_read_input_tokens
   + output_tokens` (the context the reviewer ended with plus its last reply); `ms` is the last line's timestamp minus
   the first's; the counts come from the last assistant text's line `Counts: must=N should=N minor=N`.
2. The reviewer prompt (`skills/sdlc/references/reviewer.md`, Output) ends with that line: full mode counts every
   finding; scoped mode counts findings still open (NOT ADDRESSED plus new breakage in the fix). Outside-scope notes
   do not count.
3. A reviewer still running at Stop is recorded at a later Stop; one that never finishes in the session has no
   `reviewed` line, and the board shows its tokens as `—`.
4. Trace rotation: when `trace.jsonl` passes 1 000 000 bytes it is renamed to `trace.1.jsonl` (replacing the old one)
   and a new file starts. The board reads `trace.1.jsonl` then `trace.jsonl`. `traceReport` reads both too.
5. `state.json` gains `repos: { <name>: <absolute root> }`, written by `start()` for workspaces with sdlc.json. It
   stays on this machine and is used only to read each repo's `skills` map. The trace never holds it.
6. Every new write sits inside the existing `trace()` try/catch. Hooks never throw and add no process spawn.

### The board (`node hooks/sdlc.mjs board`)
7. Writes `~/.sdlc/board.html` (under `SDLC_HOME` when set) and prints its absolute path. No server, no watcher.
8. Windows: "this week" is the 7 days ending at generation time; "last week" is the 7 days before. Headings print the
   dates (`27-11 to 03-12`). The weeks are compared from the first `start` event, the first session on 0.7.0: a 0.6.x
   trace holds gates and loads but no other kind. When that event is less than 7 days old, every last-week figure is
   `—` and the header says `last week: no data (0.7.0 data starts DD-MM)`. When it falls inside last week, last week
   covers only those days and the header says `last week: partial (0.7.0 data starts DD-MM)`. (R1 finding 3.) (Changed during build: requiring a full last week would hide
   every comparison for 14 days after an upgrade.)
9. One filter: repo (`all` plus each repo seen in the 14 days, sorted by event count). Choosing one recomputes every
   section from data embedded for that repo; no reload. Events with `repo: null` (and old events with no repo field)
   count under `all` only.
10. Page order, top to bottom:
    1. Header: title, the two windows, the repo filter, generated time, plugin versions seen in the 14 days
       (`0.6.2 → 0.7.0 on 04-12`); a version change inside the window adds `weeks span a release`.
    2. Suggestions: at most 5 lines, worst first (rules in 13). None: `No suggestions: nothing crossed a threshold.`
    3. KPI row, each `this week`, `last week`, change: sessions; gated→loaded %; review rounds; reviewer tokens;
       refusals; verify blocks; hook errors.
    4. Skills: table per skill (gated, loaded after the gate, never loaded); then `map names a missing skill` and `new
       skills no map names` lists.
    5. Review: summary table by (mode, model as run): rounds, mean tokens, mean lines, must, should, minor per round;
       then one row per round, newest 50 (one repo: 20) (time, repo, mode, model, lines, tokens, duration, must/should/minor).
    6. Friction: refusals by kind (this week, last week); verify (runs, fail, blocked Stop, p50 and p90 seconds);
       after-edit check (runs, fail, pending, p50 and p90 seconds); hook errors by mode.
    7. Sessions: the last 60 (all repos) or 20 (one repo; page-size budget) in the filter, newest first: start, repo, length, gated/loaded, refusals, verify blocks,
       review rounds, and the flags `red` (last verify in the session failed) and `3 rounds` (three or more reviews).
       Each row opens (native `<details>`) to the skills gated and never loaded (first 12), refusals by kind, reviews,
       and verify runs, failures and p90. A session is shown whole under any repo filter that lists it.
11. Skills section definitions: "gated" counts unique (session, agent, skill) gates; "loaded after" counts those whose
    skill the same session and agent loaded at any time; a skill name compares without its `plugin:` prefix. "Map
    names a missing skill": skills in `~/.agents/skills-map.json` and the `skills` of each repo in `state.json` `repos`
    that `installedSkills()` does not find. `hooks/stacks.json` is left out on purpose: it names skills for every stack,
    and a user who never installs one stack's skills would see them all as missing. "New skills": installed, in no map, folder modified in
    the last 14 days.
12. Bad input never stops the board: unreadable or cut-off lines are skipped and counted (`2 unreadable lines
    skipped` in the footer); missing fields read as absent; an empty or missing trace renders the page with the
    sentence `No trace yet. Work in a repo with the plugin, then run this again.` and the static sections empty.
13. Suggestion rules (fixed thresholds, 14-day data, each line carries its numbers):
    - hook errors > 0: `The hook failed N times (mode: verify ×2). Checks did not run then: run the mode by hand.`
    - a mapped skill not installed: `Map names <skill>, which is not installed: install it or remove the entry.`
    - a skill gated ≥ 3 times and never loaded: `<skill> was gated N times and never loaded: trim it from the map or
      narrow its glob.`
    - sessions ending red ≥ 2: `N sessions ended with verify failing.`
    - check p90 > 10 s with ≥ 5 runs, or pending ≥ 3: `After-edit check p90 is X s (N pending): make it faster or
      move it to verify.`
    - a refusal kind ≥ 5 this week and above last week: `<kind> refused N times (last week M): review that rule.`
    - scoped rounds: with ≥ 5 sonnet and ≥ 5 opus scoped rounds, compare must+should per round and tokens per round,
      and say which the numbers favour; with fewer, one line `Scoped rounds so far: sonnet N, opus M; 5 of each
      before moving the 60-line limit.` only when no other line is shown.
    - a new unmapped skill: `New skill <name> is in no map.`
14. Budgets (measured, written to review.md): the HTML is under 100 KB with a 2 MB trace (sessions capped at 60,
    per-repo aggregates embedded, not raw events); generation under 300 ms on a 2 MB trace; first content painted
    under 400 ms from `file://`; zero external requests; inline JS under 10 KB with whitespace collapsed, hand-written, no build step (first set at 6 KB;
    the build measured 8.2 KB); each hook event adds one `appendFileSync` and no more than 1 ms.
15. Look: system monospace stack, light and dark through `prefers-color-scheme`, numbers right-aligned with tabular
    figures, one accent at most. Colour encodes only state (good, warning, bad) and always comes with a sign or word
    (`▲`, `▼`, `red`, `!`). Readable at 360 px wide: tables scroll inside their own box, the page never scrolls
    sideways. No chart, image or icon font in v1: every figure is a number or a table cell.
16. Accessibility: one `<h1>`, a `<h2>` per section, `<table>` with `<th scope>`, the filter is a labelled native
    `<select>`, session rows are native `<details>`, focus is visible, contrast ≥ 4.5:1 for text.

### Docs and release
17. README (board command and what it shows), docs/ARCHITECTURE.md (events, rotation, board), ROADMAP.md (0.7.0 line,
    deferred items), version 0.7.0 in package.json and the four plugin manifests.

## Design

**Data flow.** Hooks append events (one line each) → `board` reads `trace.1.jsonl` + `trace.jsonl`, keeps the last 14
days, groups by session, computes one aggregate object per repo key (`all` and each repo) and the 60 newest session
summaries → writes one HTML file: static markup and CSS, a `<script type="application/json">` with the aggregates, and
a short script that renders the sections from the selected repo's object and re-renders on filter change.

**Reuse.** `trace()`, `bareSkill`, `installedSkills()`, `loadStacks()`, `skillMap()`, `loadState`/`saveState`,
`transcriptFiles` and the Stop scan's per-file marker pattern. The board lives in its own module `hooks/board.mjs`
(`board()` and the pure `aggregate()`), loaded by `main` mode `board` through a dynamic import: every hook call parses
`sdlc.mjs`, so the board's code must not add to that. The HTML template is `hooks/board.html` (CSS and JS inline, a
placeholder for the JSON), so the markup stays readable.

**Kinds.** Each `guard` return gets a `kind` field next to `decision`; `main` traces `deny` from it. The host adapters
ignore unknown fields.

**Version.** Read once from `package.json` beside the plugin root (`../package.json` from the hook file).

**Week math.** `now` passed into `board({ now })` so tests are deterministic.

### Laws of UX (lawsofux.com, 30 laws; those that bind a decision here)

| Law | Decision on the board | Check on the real file |
|---|---|---|
| Doherty Threshold | First content < 400 ms; filter re-render < 100 ms; no spinner | Measure load and filter in the browser |
| Hick's Law / Choice Overload | One control (repo); fixed windows, no date picker, no sort toggles | Count controls = 1 |
| Miller's Law / Chunking | Seven KPI tiles, three question sections, session details hidden until opened | Count tiles; details closed by default |
| Serial Position Effect | Suggestions first, sessions last (the reference, not the message) | Section order on the page |
| Von Restorff Effect | Only bad/warning figures carry colour; everything else is ink | No coloured text without state |
| Law of Proximity / Common Region | Each question in one bordered section; this week beside last week in adjacent columns | Visual check, light and dark |
| Law of Similarity | One change format everywhere (`▲3`, `▼12%`, `—`) | Grep the rendered text |
| Jakob's Law | Plain tables, native select and details, right-aligned numbers | No custom widgets in the DOM |
| Cognitive Load | No chart to decode; every number labelled with its unit (s, %, tokens) | Read each label |
| Pareto Principle | Suggestions capped at 5, worst first | Worst-case data yields 5 lines |
| Postel's Law | The board accepts cut lines, old events without `repo`, unknown kinds; it writes a strict format | Broken-line test and worst-case trace |
| Fitts's Law | Session rows are full-width tap targets, ≥ 40 px tall on small screens | Measure at 360 px |
| Mental Model | Week labels print dates, so "this week" never means "since Monday" by surprise | Header text |

Left out: the others (Aesthetic-Usability, Flow, Goal-Gradient, Peak-End, Zeigarnik, Parkinson's, Tesler's,
Prägnanz, Uniform Connectedness, Paradox of the Active User, Selective Attention, Working Memory, Cognitive Bias,
Occam's Razor) do not change a decision on a read-only page of tables beyond what the rows above already do.

## Approaches considered

1. **Static file, aggregates embedded, small renderer (chosen).** One HTML under budget whatever the trace size; the
   filter works offline; one code path renders every repo.
2. **Pre-render every repo in HTML, toggle with CSS.** No JS, but the file grows with each repo (×N tables) and the
   session list repeats per repo.
3. **A local server.** Live data, but it runs in the background, which the owner ruled out.

Parsing `review.md` for findings was rejected: three sampled files use three formats. The reviewer's `Counts:` line is
exact and costs one line of output. Line counts as a token proxy were dropped: the reviewer's own transcript carries
real usage.

## Areas of concern
- `subagents/*.meta.json` and the transcript `usage` fields are Claude Code internals, not a documented API. A host
  or version without them yields no `reviewed` line; the board then shows `—` for tokens and findings, and lines stay.
- Reviewers launched before 0.7.0 have no `Counts:` line: their findings are `—`, not 0.
- Two repos with the same folder name merge into one filter entry. Accepted: one machine, one owner.
- Rotation keeps 1–2 MB. If two weeks need more, last week is partly missing; the header says when the data starts.
- Concurrent sessions append to one file; a rotation racing an append can lose that one line. Accepted (the trace is
  advisory).
- The `skill` refusal kind overlaps the `gate` event: the board counts refusals from `deny` only and skill use from
  `gate`/`load` only.

## Open questions carried forward
None.
