# Roadmap

What is open, then what shipped. This file is also the repo's debt list (`debt` in [.claude/sdlc.json](.claude/sdlc.json)).
The full record of each change is in [docs/sdlc](docs/sdlc/); details of the older closed items are in this file's git
history.

## Open: measure it in real use

- [ ] Per task on the pilot repo (wattprint-web, since 2026-11-20): repeat violations of a written standard, review
      rounds used, cost. The evals only show the hooks' floor (`b3-docs-missed`); their value in long sessions with
      compaction can only be measured there.
- [ ] Decide from those numbers whether lane M needs its one review, or only lane L.
- [ ] After about 10 reviews, compare the findings of Opus and Sonnet rounds in the trace before moving the 60 lines of
      `scopedReviewLines`.
- [ ] Measure from the trace how often a gated skill is then loaded.
- [ ] Revisit the 60,000-character cap per agent with the `put in context` numbers from real sessions: it is a guess.
- [ ] Repeat the audit of the whole repo inside a long project, not only before a release? One project, one case so far.
- [ ] No hook counts approvals or sees that the verifier and R1 ran together. Compare the next real lane L changes with
      tanstart-kit's sign-in change before adding one.

## Open: gaps in the hooks

- [ ] Stop verifies only repos the session is rooted in: a second worktree edited by path is not verified.
- [ ] The skill gate does not see files written through the shell before the write.
- [ ] A review reads the live tree, so nothing may be edited while it runs; a review of the snapshot would free the author.
- [ ] A hook that keeps `plan.md` in step with the diff (the playbook suggests one; today it is an instruction).
- [ ] Nothing enforces that the verifier ran, or that a `## Proof` table exists: Stop only reads the PASS rows of one that does.
      `disallowedTools` is the verifier's only guard besides its prompt.
- [ ] A prompt that only mentions a topic (a list of skills to keep) still fires that topic's route.
- [ ] Routes are regexes. Add a ranker only if the trace shows requests that needed a skill and matched none.
- [ ] Session start only names the skill library; nothing delivers a library skill that no map or route names.
- [ ] A Haiku subagent still ignores delivered skill text about 1 in 5; Sonnet followed 3 of 3.
- [ ] `start` says "sdlc.json unreadable" also when only `sdlc.local.json` is broken; guard, check and verify let a broken
      config throw (a visible error, but the check does not run).
- [ ] `configProblems`: an in-repo folder named `..foo` counts as outside the repo; an absolute `debt` or `artifacts` on
      another Windows drive is not checked (a missed warning only).

- [ ] A review sent through another tool (T3 Code's `delegate_task`) leaves no trace, and no hold sees one without `Counts:`. Left out of 0.15.0: judging the
      record would hold an agent for a missing line, which [ARCHITECTURE.md](docs/ARCHITECTURE.md#2-when-a-hook-may-block) rules out. The trace could still list it.
- [ ] `verifyFull` is matched by the agent, not by a command. Add one that prints the matching checks if runs are missed.
- [ ] PowerShell: text built from variables, `& 'npm'`, `"$(...)"` and a bare `powershell "..."` behind another program (`sudo`, `Start-Process`) are not read,
      and a search such as `rg -t sh -ce '...'` counts as a shell. Needs PowerShell's own parser, half a second for each command.
- [ ] Bash tool: a ban written as `(^|[;&|\s])npm` does not match right after the quote of `bash -c 'npm ...'` (in PowerShell the quote is taken off).
      Closing it is a new hold for old configs.

## Decided against

- **A machine for tests that prove nothing** (branch `feat/tests-on-old-code`, 2026-12-29, three commits up to `e2c0e64`, never merged). A `testRun` key and
  `unguarded.mjs` (224 lines, 273 of tests) undid each added line and replaced block in a temporary worktree, ran the changed tests, and named what
  stayed green. Measured on 50 lessons of one project: a machine could find about 10, about 7 without a browser; 23 were cases that both code and test
  forgot, which only a reader sees. Left out of 0.14.0, whose aim was less to maintain, and again after the audit of 2027-01-02: 4 of 12 sampled would
  fall to "see it fail for the right reason", which the skill already asks for. The commits are kept under the tag `archive/tests-on-old-code`.

## Open: other agent hosts

- [ ] Codex end to end: install from GitHub, trust the hooks, run the `b3-docs-missed` task with and without.
      Known: `codex exec` needs `--trust` (project config) and `--dangerously-bypass-hook-trust` (unreviewed hooks).
- [ ] Codex custom agent (`.codex/agents/reviewer.toml` with `model`) written by `sdlc-init`, if the generic
      subagent reviews worse than the Claude agent on `e-reviewer`.
- [ ] Codex: `spawn_agent` is not treated like `Agent`. Antigravity and Gemini skill Reads are not recognised, so a loaded
      skill can be delivered a second time; capture their skill activation payloads if this becomes noisy.
- [ ] Gemini CLI end to end. Its hooks hardcode `~/.gemini/extensions/sdlc/` and have no captured payloads.
- [ ] Antigravity has no prompt routing (`PreInvocation` `lastUserInput` is unverified at runtime).
- [ ] Run `evals/manual/skill-canary.sh` on Codex and Antigravity.
- [ ] Save real Claude Code payloads as fixtures in `hooks/fixtures/claude/`: a Skill call, an edit in a subagent, and
      Stop with `stop_hook_active` on a new turn. The first two were seen to work live; no file was captured.
- [ ] In `claude -p`, the reviewer runs in the background and the session ends before its findings arrive; interactive
      sessions and `claude plugin eval` wait for it. Check whether headless use (CI) needs a foreground reviewer.

## Open: evals and tests

- [ ] Run the evals again: [the results](evals/RESULTS.md) are for 0.3.2.
- [ ] Five runs instead of three for `e-reviewer` and `b3-docs-missed`; an arm with Opus as the main model.
- [ ] A reviewer case with a subtler defect (a race or a missing authorization check): the two planted bugs contradict
      their own doc comments and are easy.
- [ ] Run the eval suite in CI when `skills/`, `claude/agents/` or `hooks/` change (the playbook's continuous evals).
- [ ] A killed `pnpm test` process skips `test-tmp.mjs`'s exit handler and leaves its temp folder (low).

## Open: skills and templates

- [ ] sdlc-init: the formatter `check` glob must cover the files the CI formatter checks (markdown too); verify skips
      docs-only turns, so a README-only edit can pass locally and fail CI.
- [ ] SKILL.md: the bug-fix input list lacks "or the code that produces it", which the reviewer accepts.
- [ ] SKILL.md: "a repo's own templates in that folder win" does not say where to look.
- [ ] `templates/ci/pr-review.yml` and `templates/maintain/bands.yaml` hardcode `docs/sdlc`.
- [ ] ponytail switches itself on through its own hook whatever `providers.style` says: document it as the one
      provider that is not swappable per repo.
- [ ] The playbook's managed-settings example.
- [ ] Friction items 7, 9 and 12 in [friction.md](docs/sdlc/2026-11-23-skill-routing/friction.md) (see its Status).

## Open: rollout

- [ ] Onboard wattprint-text2sql-mcp, then wattprint-backend once its developer agrees, with `sdlc-init`.

## Shipped

| Version | What changed |
|---|---|
| 0.15.1 | After a look at 26 red CI runs: half came from a system other than this machine, and some from a commit nobody tried as it was pushed. Setup now proposes one command that tries the commit in the image of CI, and a hook that refuses a push without it. The next change begins while CI runs. The reviewer names the pattern behind a fault, and lists faults that were there before without counting them. |
| 0.15.0 | After the first whole project. `delegated`: the owner hands over approving specs, merging, or a fourth look. `verifyFull`: slow checks before the first push. `check[].fix`: the formatter mends before it reports. PowerShell is guarded like Bash. An audit of the whole repo before a release. The verifier looks at whole pages at five widths and in every state. Faults upstream wait until the change at hand is done. Session start deletes its old temp files and no longer counts lessons, which it counted wrongly. `metrics.mjs` is gone. |
| 0.14.1 | Every saved spec opens with the request quoted word for word, wherever it came from, so the fresh readers can see what the spec dropped. |
| 0.14.0 | Trimmed. SKILL.md fits in one read; provider details, rare cases and upstream faults are in files read only when needed. Minor findings alone cost no extra round, and a change nobody can use yet gets no verifier. Screens are compared with the design reference by pictures while building. Stop holds for three reasons instead of eight and judges only the session's own work. Files that git brings in, and files in conflict, are no longer treated as edits. A PASS needs a result, not only a name. |
| 0.13.0 | Every fix pass that changes code gets a scoped review, minor fixes too. Stop asks for the evidence behind a `PASS`, and shows the user's own words when a review closes. `{files}` in a `check`. |
| 0.12.0 | The board (0.7.0 to 0.11.1) is removed: less to keep in step with every change. The trace stays. The default artifacts folder is `docs/sdlc`, no longer `docs/work`. |
| 0.11.0, 0.11.1 | A fresh agent reads each spec before approval. The handoff opens with a proof table. Agents run at medium effort. The README explains `/goal`. |
| 0.10.0 | `lessons.md`: Stop asks for a line per kind of mistake, and for a guard the second time. |
| 0.9.0 | One approval, at the spec. `riskyPaths` adds a saved spec instead of forcing lane L. The verifier runs beside R1. The business map (0.5.0) is removed. |
| 0.8.0, 0.8.1 | Skill text is put into context instead of only naming the skill. Request routes, also per machine. |
| 0.7.0 to 0.7.8 | The trace records checks, verify, refusals, reviews and cost. `doctor`. |
| 0.6.0 to 0.6.2 | Skills by stack for repos with no `skills` list. The skill trace. The reviewer's model follows the round. Hooks run through a symlinked plugin folder (Antigravity). |
| 0.5.0 to 0.5.18 | Config problems reported at session start. `verifyFast`, `approve[].preview`. The verifier. Minor findings are fixed, not kept as debt. Stop judges only the session's own work. |
| 0.4.0 to 0.4.11 | Reviews cover uncommitted work, and later rounds only the fix. `skills` maps files to skills. `sdlc.local.json` adds to lists. Subagent models from `sdlc.json`. |
| 0.3.0 to 0.3.2 | Codex, Antigravity and Gemini CLI. Files changed by subagents and MCP tools are checked. |
| 0.1.1, 0.2.0 | Files changed by shell commands are checked. Installed provider skills are used. |
