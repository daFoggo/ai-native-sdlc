# 0.7.5 Implementation Plan

> Build: inline in this session (sdlc `build` role), batch A then stop for the owner's commit, then batch B.
> Commits only when the owner asks.

**Goal:** the board reports weighted cost of every agent and the main session; the hook stops paying for Opus and skipped skills where it need not.

**Architecture:** the Stop hook (`verify` mode → `scanTranscript`) already tails the main transcript and opens each finished
subagent's file; cost is summed there and traced. `board.mjs` aggregates the new events; `board.html` renders them.

**Tech Stack:** Node ESM, `node:test`, no dependencies.

**Spec:** docs/work/2026-12-03-token-budget/spec.md

## Global Constraints

- No new dependency. Hooks never throw. Trace holds names and numbers only.
- Weights: input 1, cache read 0.1, cache write 5m 1.25, 1h 2, output 5; one count per `message.id`.
- Page < 100 KB and < 300 ms on the 2 MB trace test; no console error; 375 px and dark mode usable.
- Standards: no rule cards in this repo (`.claude/rules/` absent); CLAUDE.md global + ponytail.

## Review Focus

1. A reply split over several transcript lines with the same `message.id` → counted once (Task A1 test).
2. A transcript line cut mid-write at the tail → skipped, no throw (Task A1 test uses a broken line).
3. Old trace lines with `tokens` and no `cost` → "—", not summed as cost (Task A3 test).
4. An id-less dispatch with two results in the same session → joins only the first after it (Task A3 test).
5. INDEX.md missing or in another format → no on-hand skills, page still renders (Task A4 test).

---

## Batch A

### Task A1: weighted cost helper and Stop events (R1, R2, R3)

**Files:** Modify `hooks/sdlc.mjs` (`scanTranscript`, `reviewerResults` → `subagentResults`); Test `hooks/sdlc.test.mjs` (the
reviewer-results test near line 1400).

**Interfaces — Produces:** `export function usageCost(lines: object[]): { cost: number, turns: number }` (assistant lines with
`message.usage`; dedupe by `message.id`, a line with no id counts alone). Events `reviewed {…, cost, turns, at}` (no `tokens`),
`agent {type, id, model, cost, turns, ms, at, session, repo}`, `main {cost, turns, session, repo}`.

- [ ] Test `usageCost: weights and one count per message id`: two lines same id `{input_tokens:2, cache_read_input_tokens:1000,
  cache_creation_input_tokens:100, cache_creation:{ephemeral_1h_input_tokens:100, ephemeral_5m_input_tokens:0}, output_tokens:10}`
  plus one line other id `{input_tokens:0, cache_read_input_tokens:0, cache_creation_input_tokens:40, output_tokens:0}` (no split)
  → `{ cost: 2+100+200+50 + 50, turns: 2 }` = `{cost: 402, turns: 2}`.
- [ ] Extend the reviewer test: reviewer `reviewed` has `cost`, `turns`, `at` and no `tokens`; the `scout` agent now gives an
  `agent` event with `type: "scout"`; unfinished agents give nothing; a second scan gives nothing new.
- [ ] Test `main cost: each Stop traces the delta of the main transcript`: write 2 assistant lines, scan → one `main` with turns 2;
  append 1 line + one broken line, scan → `main` turns 1; scan again → no new `main`.
- [ ] Run `node --test hooks/sdlc.test.mjs` → these fail. Implement. Run → pass.

### Task A2: config warnings and on-hand data (R7 data side, R8)

**Files:** Modify `hooks/sdlc.mjs` (`configProblems`, new `export function libraryGroups(): Map<skill, string[] sameSection>`);
`hooks/board.mjs` (`mapHealth` adds `also: string[]` and `alsoMore: number` to each map row). Tests in both test files.

- [ ] Test `configProblems`: `debt: "../other/ROADMAP.md"` with the folder existing → a problem containing "outside this repo";
  `also: "x"` → a problem naming `also`.
- [ ] Test board `mapHealth` through `board()`: a fake `SDLC_HOME` with `.agents/skills-library/INDEX.md` holding
  `## React, UI & Design (2)\n- **impeccable**: x\n- **vercel-react-best-practices**: y` and a repo map row
  `{glob:"**/*.tsx", skill:"vercel-react-best-practices", also:["emil-design-eng"]}` → the page data row has
  `also: ["emil-design-eng","impeccable"]` (sorted, required skill removed). No INDEX.md → `also` from the entry only.
- [ ] Implement, run both test files.

### Task A3: aggregate (R4, R5, R6 data)

**Files:** Modify `hooks/board.mjs` (`roundsOf`, `sessionSummary`, `pluginUse`, `verdicts`, `view`, `aggregate`, new
`export function summaryText(data, repo): string`). Test `hooks/board.test.mjs`.

**Interfaces — Produces:** `view.costs: [{ type, runs, turns, cost, mean }]` (`main` first, then by cost); `kpi.cost`,
`kpi.reviewCost` replace `kpi.tokens`; round rows `{…, cost, turns}` replace `tokens`; session summary `cost`, `turns`;
`plugins.used[].installed`, `plugins.hooks: string[]`, `plugins.idle` without hook-only ones.

- [ ] Tests:
  - `start-only sessions are not counted or listed`: sessions s1 (start + gate) and s2 (start only) → `kpi.sessions[0] === 1`, `sessions` = ["s1"].
  - `id-less dispatch joins the next result of its session`: review (no id, t=day1 10:00) + reviewed (id "x", at 10:05, cost 900) +
    a second reviewed later in another session → rounds: 2, the first has cost 900 and mode from the dispatch; a result-only row's `t` is its `at`.
  - `cost: rounds, kpi and agent table use cost; old tokens are not cost`: a `reviewed` with `tokens: 5000` and no cost → round cost null,
    `kpi.reviewCost[0] === 0`; `main` events 1000 + 500 in s1 and an `agent` scout 200 → `costs[0] = {type:"main", runs:1, turns:…, cost:1500, mean:1500}`, scout row present, `kpi.cost[0] === 1500+200+reviewer cost`.
  - `fewer than 10 gates → skills verdict none` with "10 needed"; 10 gates → judged.
  - `loads group by bare name`: loads `sdlc` and `sdlc:sdlc` → `loads.sdlc === 2`.
  - `plugins: not from a plugin install; hook-only apart`: installed ["ponytail","superpowers"], loads `anthropic-skills:pdf` →
    used row installed false; `plugins.hooks` = ["ponytail"]; idle = ["superpowers"].
  - `summaryText` contains each verdict question and "cost".
- [ ] Update the existing tests that asserted `tokens` (review join test, suggestions, verdict test) to the cost shape.
- [ ] Implement; run `node --test hooks/board.test.mjs`.

### Task A4: page and CLI (R4, R6, R7 view, R5 labels)

**Files:** Modify `hooks/board.html`, `hooks/sdlc.mjs` (`board` mode prints `summaryText`), `hooks/board.mjs` (`board()` returns
`{ file, text }`). Test `hooks/board.test.mjs`.

- [ ] Tests: CLI on a trace prints the path on line 1 and "Are skills used?" below; an empty trace prints "No trace yet." and
  the HTML does not contain "No trace yet"; the 2 MB test stays < 100 KB / < 300 ms.
- [ ] Page: Overview tiles "cost (eq)", "reviewer cost (eq)"; Review tab cost/turns columns and a "Cost by agent" table with the
  note that other hosts write no usage; Sessions rows show `cost eq · turns`; Skills map table gets a fourth column "also on hand"
  (names, "+N more"); Plugins: "not from a plugin install" marker and an "Active through hooks (not traced)" list.
- [ ] Browser check: real board, 375 px, dark mode, worst-case data (long names, 0 rows); console clean.

## Batch B (after the owner commits A)

### Task B1: 0-line scoped round on Sonnet (R9) — `reviewerModel`: `lines >= 0` when readable. Test: a package whose Stat lists only `docs/x.md` and `a.test.mjs` → sonnet.
### Task B2: default Sonnet (R10) — `guardDispatch` + `export function agentDefinitionModel(type, cwd): string|null` reading `<root>/.claude/agents/<name>.md`, `~/.claude/agents/<name>.md`, plugin `agents/<name>.md` frontmatter `model:`. Tests: general-purpose with no model → sonnet; call model kept; definition `model: haiku` kept; `models` in sdlc.json wins; `Explore` untouched.
### Task B3: shell skill gate (R11, R12) — `bashCheck` calls `unloadedSkills` on the changed files; traces `gate` with `via:"bash"`; state file keeps `pendingSkills`; `verify` blocks once listing them if still unloaded. Gate messages append "On hand for this work: …" (≤5). Tests: a Bash that writes a mapped file → gate event + context; Stop without load → block once, second Stop passes; load then Stop → no block.
### Task B4: docs and release (R13) — README, ARCHITECTURE, ROADMAP; 5 manifests + package.json to 0.7.6 (0.7.5 shipped batch A and the on-hand tiers); full `npm test`.
