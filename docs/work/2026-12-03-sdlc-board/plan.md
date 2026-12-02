# sdlc board Implementation Plan

> Build: inline in this session (sdlc `build` role; lane L, tasks share `hooks/sdlc.mjs` and depend on each other).
> Commits only when the owner asks.

**Goal:** New trace events, trace rotation, and `node hooks/sdlc.mjs board` writing one self-contained `~/.sdlc/board.html`.

**Architecture:** Hooks append one JSON line per event (existing `trace()`). `hooks/board.mjs` reads the trace, builds
one aggregate per repo key with a pure `aggregate()`, and fills `hooks/board.html` (inline CSS/JS, JSON placeholder).

**Tech Stack:** Node ≥ 22.5, `node:test`, vanilla HTML/CSS/JS. No dependency.

**Spec:** docs/work/2026-12-03-sdlc-board/spec.md

## Global Constraints
- No dependency, no external request; one HTML file < 100 KB with a 2 MB trace; generation < 300 ms on 2 MB.
- Hooks never throw; each new event is one `trace()` call (one `appendFileSync`), no spawn.
- No absolute path, code, prompt or reply text in the trace.
- Tests write only under `SDLC_HOME` temp folders.
- Version 0.7.0 in package.json, .claude-plugin/plugin.json, .codex-plugin/plugin.json, .antigravity-plugin/plugin.json,
  gemini-extension.json (hosts.test checks they match).

## Review Focus
1. A trace with lines from 0.6.x (no `repo`, `load.path` absolute): the board counts them under `all` and never prints
   the path. → Task 3 test `aggregate: old events without repo count under all only`.
2. Two sessions interleaved in time in one file: each keeps its own gates and loads. → Task 3 test
   `aggregate: interleaved sessions stay apart`.
3. A reviewer whose transcript has no `Counts:` line: findings `null`, rendered `—`, not 0. → Task 2 test and Task 4 render test.
4. Worst-case names (a 120-char skill name, a repo named `<script>`): escaped, no layout break. → Task 4 test
   `board: names are escaped`; browser check at 360 px.
5. The trace starts in the middle of this week: last-week cells `—`, header says when data starts. → Task 3 test
   `aggregate: last week without data is null`.

---

### Task 1: Events in the hooks

**Files:** Modify `hooks/sdlc.mjs` (trace section ~526-537, `guard` ~308-349, `skillGate` ~506, `reviewerModel` ~251,
`checkFile` ~668, `verify` ~877, `start` ~979, `main` ~1200 and the catch ~1277, `skillReads` path ~551, `traceReport`
~618). Test: `hooks/sdlc.test.mjs` (trace section ~995+).

**Interfaces — produces:**
- `repoOf(dir: string): string|null` — folder name of the nearest ancestor holding `.git`; null if none.
- `readTrace(): { events: object[], bad: number }` (exported) — parsed lines of `trace.1.jsonl` then `trace.jsonl`;
  `bad` counts non-empty lines that failed to parse.
- Event shapes exactly as the spec table. Guard results carry `kind`.
- `PLUGIN_VERSION` read once from `../package.json`.
- Exports for the board: `installedSkills`, `loadStacks`, `skillMap`, `bareSkill`, `loadState`, `userHome`.

- [ ] Write failing tests:
  - `trace: every event names its repo, and load carries no absolute path` — stacked repo; edit (gate), skill load, a
    transcript Read of a SKILL.md; every event has `repo === basename(root)`; no event has `path`.
  - `trace: refusals are traced by kind` — protect, secret, denyBash, approve (ask), skill gate, testfix through
    `main` via spawnSync `guard` mode; kinds equal `["protect","secret","denyBash","approve","skill","testfix"]`.
  - `trace: verify and check runs carry ms and result; a blocking verify says so` — repo with `check` and a failing
    `verify`; events `check {result:"ok"}` with numeric `ms`, `verify {result:"fail", blocked:true}`.
  - `trace: start records the plugin version and the repo; state keeps the repo root` — `v === package.json version`,
    `state.json repos[name] === root`.
  - `trace: past 1 MB the file rotates and both halves are read` — write 1 000 001 bytes of valid lines, one `trace()`
    via a gate; `trace.1.jsonl` exists, `trace.jsonl` small, `readTrace().events.length` = total.
  - `trace: a hook that throws records an error event` — spawn `sdlc.mjs verify` with a broken sdlc.json cwd; an
    `error {mode:"verify"}` line.
- [ ] Run `node --import ./test-tmp.mjs --test hooks/sdlc.test.mjs` → the new tests fail.
- [ ] Implement. Rotation in `trace()`: after append, `if (size > TRACE_MAX) renameSync(f, f.replace(/\.jsonl$/, ".1.jsonl"))`.
  `deny` traced in `main` guard mode only when `g` is emitted (after the bypass yield). `traceReport` uses `readTrace()`.
- [ ] Run the file → all pass.

### Task 2: Reviewer results (`reviewed`) and the `Counts:` line

**Files:** Modify `hooks/sdlc.mjs` (`scanTranscript`), `skills/sdlc/references/reviewer.md` (Output). Test: `hooks/sdlc.test.mjs`.

**Interfaces — produces:** `reviewed` event `{id, model, tokens, ms, must, should, minor, repo}`; `review` event gains `id`.

- [ ] Failing test `trace: a finished reviewer's tokens, model and counts are recorded once` — temp transcript with
  `<name>/subagents/agent-a1.meta.json` `{agentType:"sdlc:reviewer", finished:true, toolUseId:"toolu_1"}` and
  `agent-a1.jsonl` of two assistant lines (first at T, last at T+90 s, model `claude-sonnet-5-5`, usage 2/625/35524/981,
  text ending `Counts: must=1 should=2 minor=0`); scan twice; exactly one `reviewed` with tokens 37132, ms 90000,
  must 1, should 2, minor 0, model `claude-sonnet-5-5`, id `toolu_1`. A second agent without the line → counts null.
  A meta with `finished:false` → nothing.
- [ ] Failing assertion in the reviewer-model test: the `review` event carries `id` from `tool_use_id`.
- [ ] Implement in `scanTranscript`: for each `*.meta.json` in the subagents folder, marker
  `tmpdir()/sdlc-reviewed-<sha1(file)[:12]>`; read the jsonl whole (once per reviewer). Reviewer.md: add the `Counts:`
  bullet to Output with the full/scoped definitions from spec req. 2.
- [ ] Run the file → pass.

### Task 3: `aggregate()`

**Files:** Create `hooks/board.mjs`, `hooks/board.test.mjs`.

**Interfaces — produces:** `aggregate(events: object[], { now: number, installed: Set<string>, maps: Map<skill,string[]> /* where it is named */, fresh: string[] }): Data`
where `Data = { generated, starts /* first event t */, versions: [{v, from}], repos: string[], bad, byRepo: { [key]: View } }`,
`View = { kpi: {name: [thisWeek, lastWeek|null]}, skills: [{skill, gated, loaded, never}], missing: [{skill, where}],
fresh: string[], review: { summary: [{mode, model, rounds, tokens, lines, must, should, minor}], rounds: [...] },
friction: { deny: {kind: [w0, w1]}, verify: {runs, fail, blocked, p50, p90}, check: {runs, fail, pending, p50, p90}, errors: {mode: n} },
sessions: [{id, start, end, repo, gated, loaded, deny, blocks, reviews, red, details}], suggestions: string[] }`.
Key `"all"` always exists. Seconds in p50/p90, one decimal.

- [ ] Failing tests (fixed `now`, synthetic events):
  - `aggregate: an empty trace gives an all view with zeros and no sessions`
  - `aggregate: this week against last week, and last week null before the trace starts`
  - `aggregate: interleaved sessions stay apart`
  - `aggregate: old events without repo count under all only`
  - `aggregate: repo filter keeps only that repo's sessions and figures`
  - `aggregate: gated then loaded is per session, agent and bare skill name`
  - `aggregate: a reviewed line joins its review by id; missing counts stay null`
  - `aggregate: suggestions follow the thresholds, worst first, at most five` (errors 1 → first line mentions the mode;
    a skill gated 3× never loaded; 6 rules triggered → 5 lines)
  - `aggregate: 60 newest sessions only`
- [ ] Run `node --test hooks/board.test.mjs` → fail.
- [ ] Implement `aggregate` (pure: no fs). Suggestion copy verbatim from spec req. 13.
- [ ] Run → pass.

### Task 4: `board()` and the page

**Files:** Modify `hooks/board.mjs` (`board`), create `hooks/board.html`, modify `hooks/sdlc.mjs` `main` (mode `board`).
Test: `hooks/board.test.mjs`.

**Interfaces — consumes:** Task 1 exports, `aggregate`. **Produces:** `board({ now = Date.now() } = {}): string` (path written).

- [ ] Load skills before the HTML: modern-web-guidance, emil-design-eng, break-ui, principle-prove-it-works,
  technical-writing, unslop (note in review.md).
- [ ] Failing tests:
  - `board: writes board.html under SDLC_HOME and the CLI prints its path` (spawnSync `sdlc.mjs board`)
  - `board: an empty trace still renders the no-trace sentence`
  - `board: names are escaped` (`</script><b>` as a skill and repo name never appears raw in the file)
  - `board: a 2 MB trace renders under 100 KB in under 300 ms` (synthetic 2 MB across 400 sessions, 5 repos)
  - `board: unreadable lines are counted in the footer`
- [ ] Implement. JSON embedded via `JSON.stringify(data).replaceAll("<", "\\u003c")`. Template sections and copy per
  spec req. 10, look per req. 15-16. `main`: `if (mode === "board") return import("./board.mjs").then((m) => console.log(m.board()))`.
- [ ] Run both test files → pass.

### Task 5: Docs and version
**Files:** README.md, docs/ARCHITECTURE.md, ROADMAP.md, skills/sdlc/SKILL.md (one line: `board`), the header comment of
`hooks/sdlc.mjs`, the five manifests.
- [ ] Bump to 0.7.0; `npm test` → all pass (hosts.test included).
- [ ] Write docs (technical-writing + unslop).

### Task 6: Prove it on the real file
- [ ] Generate from the real `~/.sdlc` and from a worst-case `SDLC_HOME` (long names, empty trace, huge counts, bad
  lines, 2 MB); open each over `file://` in the browser pane at desktop and 360 px, light and dark; time first paint
  and filter; check each Laws of UX row; record numbers in review.md.
- [ ] `sdlc:verifier`, then R1 `sdlc:reviewer` (full), fixes, scoped rounds as needed; review.md with skills per stage
  (`node hooks/sdlc.mjs trace`).
