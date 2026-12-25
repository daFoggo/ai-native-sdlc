# R4: failure modes measured in real Claude Code transcripts

Research only, 2026-12-04, plugin 0.7.8 (commit 3e4ccc2). V = VERIFIED (counted or seen), U = UNVERIFIED. All counts are aggregates; no project names or quotes.

## 0. Data and method
- V: `~/.claude/projects/**/*.jsonl` modified in the last 14 days (2026-11-20 to 12-04): 384 transcripts, 77 active main
  sessions, 287 subagents, Claude Code 2.1.308 to 2.1.336. 4 files started before the window.
- V: also `~/.sdlc/trace*.jsonl`, 2,258 events, only 2026-12-02 19:08 onwards.
- Claude Code only, one machine, one user with an unusually large skill set. Codex, Antigravity, Gemini: not measured (U).
- Counts come from throwaway regex scripts; classification is mine. "~" = heuristic, expect some error. Hand-read: the
  gate and deny next steps, the lane L and bug-prompt snippets, samples of shell loads. Not every conversation was read.
- "Load" = Skill tool call, Read of SKILL.md, or a shell command printing SKILL.md. Needed-skill ground truth exists only
  where a rule, hook mapping or listed trigger names the skill. Needs nothing names are invisible here.## 1. Headline
Skills with one strong, early, repeated trigger get loaded and followed. Skills that are only *named* (advice after the
fact, a name-only listing line, a sentence in CLAUDE.md, anything inside a subagent) mostly do not.

| What | Result | Mark |
|---|---|---|
| `sdlc` loaded before first code edit (main sessions with the sdlc start text and a code edit) | 16 of 17 | V~ |
| M/L sessions that loaded it: reviewer dispatched / test-lint run after last code edit | 11 of 11 / 11 of 11 | V~ |
| Skill suggested after a shell/subagent write, then loaded (skill+agent pairs) | **0 of 73** (3 were already loaded) | V |
| Editing `implementer` subagents that loaded any skill | **16 of 41** | V |
| Clear bug-fix prompts where `systematic-debugging` was loaded (13 keyword hits, 2 loaded; about 5 hits were not bug fixes) | ~2 of 8 | V~ |
| Agents writing a new mermaid block into docs with the user-rule diagram skill loaded | 3 of 10 | V~ |
| Skills loaded by file Read before a compaction, re-attached by the host | **0 of 29** | V |

## 2. Needed, never loaded
**2.1 The listing hides what a skill is for.** V: across 87 initial `skill_listing` records, 6,134 of 7,871 entries (78%)
have a name and no description. The largest listing is 30,002 chars. By listing size, descriptions kept: under 80 skills
97%, 80-99 77%, 100+ 43%. V: `superpowers:systematic-debugging` had a description in 65 of 79 sessions that listed it,
`verification-before-completion` in 23 of 79, `sdlc`/`brainstorming`/`writing-plans` in 76-77.
V: the docs say descriptions are dropped to fit a budget of 1% of the context window, least-invoked first
(https://code.claude.com/docs/en/skills.md, Last-Modified 2026-12-04). So a rarely used skill loses the keywords that
would get it used. A global plugin cannot assume its triggers are visible.

**2.2 Library skills.** V: `INDEX.md` was read in 11 of 77 main sessions and 4 of 287 subagents. 29 agents loaded a
library file; 9 of them had read the index (others got a path from a prompt, gate or inventory task).

**2.3 Subagents.** V: any skill load by type: implementer 23/64 (editing: 16/41), general-purpose 16/51 (editing: 1/2),
sdlc:reviewer 9/113. superpowers text reached 10 of 287, sdlc start text 10 of 287. 42 of 297 Agent prompts (~14%) name
a skill or ask to load one. All 64 implementers got a skill listing; 16 got a suggestion message.

**2.4 Stage skills in lane L.** V~: sessions that said lane L and wrote spec.md or plan.md: both `brainstorming` and
`writing-plans` loaded 5, one of the two 3, neither 5. Some "neither" are resumed work (spec already approved elsewhere),
which per-session counting cannot separate. One session said outright it skipped them because the run was autonomous
and the documents existed.

**2.5 Lane statement.** V~: 17 sessions with code edits: lane stated before the first edit in 11 (M 2, L 8, S 1), none in 6.

**2.6 Instructions without a mechanism.** The mermaid row in §1: the rule lived only in the user's CLAUDE.md. Subagents
that wrote the docs were most of the misses (V~).

## 3. Loaded partially
- V: shell loads: main sessions 11 full / 50 partial (`head`, `sed -n`, pipes); subagents 40 full / 36 partial. Read tool:
  2 partial of 140 in subagents, 0 of 5 in main. Skill tool: always whole.
- V~: 51 of 372 skill+agent pairs (14%) only ever saw a partial load. Includes maintenance work on skill files and about
  5 regex artefacts, so treat 14% as an upper bound.
- V: after compaction Claude Code re-attaches only invoked skills, first 5,000 tokens each, 25,000 combined (docs page
  above). 103 re-attachments seen, 2 cut with a "truncated" marker. 57 compactions.
- V: file-Read skills are not "invoked": 0 of 29 came back; in a looser count 9 of 55 were re-read after compaction.
  Every library skill is delivered this way, so it silently drops at the first compaction.

## 4. Loaded, then not followed
- Good: review dispatch and post-edit verification (11/11, §1). V~: these have hook or Stop pressure plus a concrete artifact.
- Weaker: lane statement missing in 6/17 although `sdlc` was loaded in 16/17; lane L stage skills (§2.4), which `sdlc`
  names in its provider table (skills/sdlc/SKILL.md:186-189). V~.
- Not measured: whether the content of a domain skill shaped the code. A regex cannot judge it; it needs the graded evals
  in §7. U.

## 5. Gate refusals and what happened next
V, transcripts (11 refusals):

| Kind | n | Next |
|---|---|---|
| skill gate | 1 (2 skills) | loaded one, declined the other with a reason, retried, passed. Designed behaviour. |
| denyBash | 8 (5 in implementers) | every agent reissued in another form and went on; none stopped to ask. Whether each rewrite respects the rule's intent: U |
| sdd (build inline) | 1 | complied (the session was testing the hook) |
| testfix | 1 | moved to other commands; effect unclear |

- V, trace: 3 `gate` events (6 skill names); 1 skill loaded. Two of the events have no Claude transcript (probably a test
  or another host, U), so there is **no usable follow rate for the pre-edit gate**: 1 real case in this data.
- Why so rare, besides few mapped repos (U): the hook failures below, shell writes (§6.2), and the trace's short span.

## 6. Delivery plumbing failures
**6.1 Hooks failing open, silently to the model.** V: 989 `hook_non_blocking_error` records for `hooks/sdlc.mjs`
(PreToolUse 520, PostToolUse 461, SessionStart 8) in 12 transcripts, 2026-11-23 to 12-02, all with a launcher message that
a Node version in a required range "is not installed or cannot be found". In those turns no gate, check or start text ran.
Which launcher emits it: U. V: the trace also has 166 `error` events (guard 133, check 25, verify 7, bash 1), 12-03 to
12-04, almost all with no message stored; cause U (may include test runs).

**6.2 Shell writes bypass the pre-edit gate.** V: the gate acts on file-tool targets only (hooks/sdlc.mjs `guard`: the shell
branch returns before `skillGate`). V~: 127 agents wrote code; 47 of them only through the shell. 971 shell write-like
calls vs 1,798 Edit/Write calls (the shell figure is an upper bound). Their skills arrive as after-write advice: 0/73.

**6.3 Measurement gaps.** V: library Reads are logged only at Stop (`scanTranscript`); shell loads (137 of 282 file loads
  here, 49%) are not logged at all (`skillReads` looks for Read of SKILL.md). No event records "skill needed",
partial reads, or compaction loss, so the board cannot show delivered/read/followed today.

## 7. Offline eval harness (proposal)
**Layer A: transcript scorer (free, deterministic, run on every release).** One script, `transcripts -> metrics.json`:
M1 required-skill recall before the first relevant action; M2 full-read ratio; M3 order violations; M4 follow checks
(per skill, a machine-checkable artifact: lane line, plan.md before code, reviewer dispatched, test run after last edit,
no mermaid without the skill); M5 hook errors per session; M6 injected chars per session. Split main/subagent and host.
It generalises what this report did by hand; only the host parser differs per host.

**Layer B: replay (free).** A labelled corpus of ~40 anonymised cases: `{prompt, repo fixture, files touched, tool-call
sequence, required skills in order, skills that must not load}`. Feed the recorded hook inputs to each delivery strategy's
hook and score what it *would* deliver: recall, precision, order, chars, latency. Include shell writes, subagent dispatch,
post-compaction, name-only listing, missing-Node cases. Cannot measure following.

**Layer C: live A/B (paid, small).** `claude plugin eval` (V: v2.1.334 `--help` has `--runs`, `--model`, `--case`, `--json`,
`--max-cost-usd`, `tool_used: Skill` graders; its built-in ablation is only with/without). Compare strategies as separate
plugin directories on the same cases and diff the JSON. Add to evals/ (existing 11 cases do not test skill order, V~):
bug fix; docs with a diagram; edit via shell; delegated implementer; resume after compaction; 100+ installed skills.
Seed each skill with a canary rule that can only be known from its body, graded by regex: this measures *followed*, not
just *opened*. 5 runs per case per arm; report pass rate, first-edit-after-load rate, tokens. Codex/Antigravity/Gemini
need their own runner scripts (like evals/manual/codex-docs-missed.sh); transcript parsers for them: U.

Strategies to compare: S0 today; S1 content injected at the gate; S2 per-task manifest (ordered list) at prompt submit;
S3 manifest + subagent injection; S4 S3 + Stop receipt.

## 8. Design recommendations, each with its measure

1. **Deliver content, not names**, at the moment of need (gate refusal text or `additionalContext`: the skill body or its
   binding rules, capped, once per agent). Drop name-only after-write advice (0/73). Measure: M1, M4, canary pass, M6.
2. **Make delegation carry the skills.** On Agent/Task, add required skill paths or bodies to the prompt (the hook already
   rewrites Agent input for models) or at subagent start where the host has it. Measure: editing subagents with the required
   skill before first edit; baseline 16/41 for "any skill". Per-host support: see the host reports; U here.
3. **Do not depend on the host listing.** The plugin keeps its own small task/file -> skill map and emits only the 1-3 that
   apply; `doctor` warns when mapped or stage skills are name-only. Measure: recall in a 100+ skill fixture.
4. **Trigger on observable events, not model judgment**: failing test or error prompt -> debugging; writing a diagram fence
   -> diagram skill; writing spec/plan in lane L -> that stage's skill; shell write targets -> the same gate as Edit.
   Measure: M1 per trigger; false-trigger rate on the replay corpus (copy-only cases must stay silent).
5. **A small ordered manifest per task** (the owner's graph, as a list: skill/doc, when, proof of use) instead of a graph
   engine. Tick items from hook events; at Stop, report unmet items once. Measure: M3, M4; Stop-block false positives.
6. **Re-deliver after compaction**: on SessionStart `compact`, name or inject the manifest items already read by file.
   Measure: re-read rate after compaction (baseline 9/55, host re-attach 0/29 for Read loads).
7. **Count partial reads as not read** in the gate and trace; keep skill heads self-sufficient (top of file = rules).
   Measure: M2.
8. **Fail loudly and check health**: surface "sdlc hooks did not run" to the user, `doctor` runs the real hook command with
   the host's PATH. Measure: M5 = 0; time from first failure to a visible warning.
9. **Log the missing events** (`need`, `deliver`, `load` with full/partial and shell reads, `follow`) and keep more than
   about two days of trace. Measure: Layer A on trace agrees with Layer A on transcripts within a few percent.

Order I would build: 8 and 9 (measure honestly), then 1, 2, 4, then 5-7. Before building S2+, run Layer C on S0 vs S1: if
injected content already passes the canaries, the manifest only needs to cover ordering.
