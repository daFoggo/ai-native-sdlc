---
name: sdlc
description: The development process for a repo that has an sdlc.json (in .agents/ or .claude/). Use at the start of any feature, bug fix, refactor or other code change there, to pick the lane; it holds the review and done steps too, so invoke it once per session and again only when it is no longer in context (after a compaction). Also use when asked to "follow the sdlc", review a change, or run the review loop.
---

# SDLC

One process from request to merge, after the AI-Native SDLC Playbook: each stage leaves a committed artifact the
next stage reads, machines enforce what they can, and humans decide at the gates. This skill names **roles**, not
tools: the repo's `sdlc.json` (in `.agents/` or `.claude/`) → `providers` says which skill fills each role (defaults
below), so a skill can be swapped by editing one line. It works the same on every agent host the plugin supports
(Claude Code, Codex, Antigravity, Gemini CLI); where a host lacks a feature, the step below says what replaces it.

## 0. Pick the lane

| Lane | When | Path |
|---|---|---|
| **S** | Copy, config, styling, a rename: no new logic | Do it → hooks check → done. No review. |
| **M** | A feature or fix inside one area | Short spec and plan in chat (`riskyPaths`: spec saved and approved) → build → verify → review loop (R1 always) |
| **L** | Several modules or a new subsystem | spec, saved and approved → plan → build → verify and R1 together → fixes and re-review |

Size picks the lane; risk adds a gate. New logic in a `riskyPaths` file from sdlc.json (auth, money, migrations) inside
one area stays lane M, with its spec saved as `spec.md` and approved before the build.

Lanes M and L start by restating the request in four lines at most: the goal, the problem it solves, the
assumptions not yet confirmed, and only the questions whose answer would change the direction. Put those questions in
one round, each with the answer you recommend. A fact is yours to look up, and a question that running something
would settle is yours to run. Say the lane in one line with the reason; the user can override. If the work grows, step
up a lane and say so.

**One stop.** The approval of `spec.md` is the only one before the build (lane M off `riskyPaths` has none). A
provider's own stops (picking an approach, reviewing the plan, choosing how to execute) fold into it: put the approaches and
your pick in the spec. Stop again only when the build shows the approved spec is wrong, or for an action that needs
the user (`approve` in sdlc.json, a push, anything that cannot be undone).

Note where you start, per repo the change touches: `git rev-parse HEAD` on a clean tree; on a dirty one
`node <this skill dir>/scripts/review-package.mjs --snapshot`, so work already there stays out of the review. It is
the review's `<base>`.

Size never skips review. A change with new logic (a branch, a computation, a parser, a data write) is lane M or L
however short it is, and lanes M and L always get R1; "too small for a reviewer" means it was lane S, which holds
only changes with no new logic. Pick the lane before building; never downgrade it afterwards to skip a step.

## 1. Artifacts (lane L, and the spec of a `riskyPaths` change; other lane M work keeps both in chat)

In `<artifacts>/YYYY-MM-DD-<slug>/`, where `<artifacts>` is the folder sdlc.json names (`docs/sdlc` only when it
names none; the session-start line says which). Templates: [templates/](templates/); a repo's own templates in that
folder win. When the work has a record elsewhere (a ticket, an incident), each artifact names its ID on the
`Record:` line and the record gets the artifact's commit, so neither system is orphaned.

1. `spec.md`: opens with the intent (the problem in the originator's words, the outcome, constraints), then
   requirements and design, written against the repo's docs and rules, with **Areas of concern** where policies
   conflict or the spec is unsure. Roles `intent` and `spec`. The user approves it. Work that starts from an incident, a
   failed CI run or a breached metric names it on the `Source:` line with the evidence.
   Before you ask for approval, move what you can to the left:
   - Each requirement names the check that proves it, at the highest public interface that reaches it (the page, the
     endpoint, the command) rather than an internal function.
   - Name the one fact the change is safe because of and prove it by running real code. A fact you could not
     prove is written `unproven` with the check that will settle it, or `unproven, accepted` and why it cannot be
     tested here.
   - The shape of an outside service comes from a real response. A shape known only from its
     published contract is written `unproven` the same way.
   - Auth, money or user data: say who could abuse the change and what stops them.

   Then have it read once by someone who was not in the conversation, also when the user delegated the approval. On Claude
   Code dispatch `sdlc:spec-reader`; elsewhere a fresh subagent whose instructions are
   [references/spec-reader.md](references/spec-reader.md), on the most capable model. Give it the spec path and nothing else.
   Check its points against the code, fix the spec, and add `## Fresh read`: how the reader understood it,
   `Points: N, used: M`, and each unused point with its reason. In the same section list, from the conversation, where the
   spec differs from what the user asked and what you added: the reader cannot know that. Never a second read of the same
   spec. `Points: 0` means it found nothing, not that the spec is right. A reply with no `Points:` line did not
   run: send it once more, then write `not run`. The approval message itself, not only the file, has a line `Understood as:` with the
   reader's own understanding, then the differences and any `not run`: that is where the user sees a misreading.
2. `plan.md`: files that change, order, interfaces, the test that proves each step, risks, and a **Standards**
   line per task naming the rule cards (`.claude/rules/` or `.agents/rules/`) that bind it. Role `plan`. Plans are where review loops are
   prevented: an ambiguous plan is the main cause of extra rounds. Each task is a slice that works end to end and passes its check
   before the next one starts, not one layer of all of them. Check the plan against the spec yourself, then build. When building departs from the plan, update
   `plan.md` in the same commit.

## 2. Build

Select specialist skills by the task and relevant project rules. Once paths are known, load the skills the
repo's `skills` mappings name for them (`node <plugin-root>/hooks/sdlc.mjs suggest <path> [...]` lists them)
before the first edit; the guard refuses that edit once otherwise, and the refusal carries their text and the rule
cards. A skill shown whole there, or by the prompt hook, is loaded: apply it. One marked too long to show, or only named, must
be read (Skill tool, or the `SKILL.md` path given). A repo without a `skills` list is routed by its stack
(`hooks/stacks.json`); the session-start line names those skills. `node <plugin-root>/hooks/sdlc.mjs trace` shows which
skills were gated and which were loaded. Revisit the choice if scope changes.

- Before changing code whose reason is unclear, read its history (`git log -L` or blame, then the PR or artifact it names).
- Role `build` executes the plan; role `style` (if set) governs how code is written.
- A new check (a lint rule, a hook, a test that guards a rule) is seen failing once on the fault it is for, then passing.
- Tests: write the failing test first for new logic (a branch, parser, money, auth, data write) and for every bug
  fix. Copy, config and styling need none. This policy wins over any provider that says otherwise. Test behavior
  that can break: no test for a constant, a pass-through, or one that restates the implementation line by line.
  Test through the public interface, and prefer the real object, then a fake, over a mock.
- Bug fix: first read the real input that triggers it (the request, the stored row, the log line, the screen) and
  build the failing test from that exact shape, not from a shape you assumed; a test on invented data passes while
  the bug stays. Write the failing test and see it fail for the expected reason, then run
  `node <plugin root>/hooks/sdlc.mjs fix on` from the repo (the plugin root is two folders above this skill's
  folder); tests are read-only until `fix off`. Fix the code, not the test.
- The hooks run the project's check after every edit and its verify command when you stop; a failing check comes
  back to you. They also refuse an edit that writes a secret into a tracked file, and pause for the user on the
  paths and commands sdlc.json lists under `approve` (not in a session that bypasses permission prompts); the reason
  says who approves. Never weaken a check, a lint rule or a test to get green; a real exception gets an inline waiver
  that cites the doc that allows it.
- A deliberate shortcut gets a `shortcut: <limit>, <when to upgrade>` comment.

After-edit checks share a 15-second budget per tool call. If a hook reports a check as pending,
continue independent work and resolve the pending check before handoff. Read the effective repo
config, including `sdlc.local.json`, at kickoff. For code changes in a repo with `verifyFast`, always
run full `verify` before sending the handoff, even on the first Stop. Record the result or name what
prevented it from running. A quick pass is evidence for its own checks.

## 3. The review loop (lanes M and L): at most three reviews

At task kickoff, state the review budget and when a follow-up round is needed. The default is one full
R1 and up to two scoped follow-ups for open findings. The owner can set a lower cap for the task. Still
run R1, verify the fixes, and name any Must-fix or Should-fix items whose independent recheck was cut.
An open Must-fix at the cap stays open for the owner, even if other checks pass.

The reviewer (role `review`) is always a fresh context. R1 (the full round) runs on the most capable model; a scoped
follow-up runs on a mid-tier model only when its package changes at most 60 code lines (docs and tests not counted),
none on a `riskyPaths` file: it then only checks named fixes. A larger follow-up, or one with new logic, runs on the most
capable model, as does any package the hook cannot measure. On Claude Code it is the `sdlc:reviewer` agent, whose default
is `opus`; the guard sets the model from the round (`mode:` and the package path in the prompt), so passing a model
is never needed, unless sdlc.json `models` names one for it (then that wins). `scopedReviewLines` changes the 60;
`0` makes every round opus. Each dispatch is traced (`review` event: mode, model, lines), and on Claude Code the Stop
scan adds the reviewer's model, tokens and `Counts:` line.
Elsewhere, start a fresh subagent whose instructions are
[references/reviewer.md](references/reviewer.md), on the host's most capable model, told to change nothing;
a host with no subagents gets the same file in a new session. Package the change first:
`node <this skill dir>/scripts/review-package.mjs <base>` prints a file with everything since `<base>` (committed or
not, new files included) and the rule cards that bind it.

**Read what it says before you dispatch.** In a repo with `testRun` in sdlc.json the script also undoes each change, one at a
time, in a temporary copy, and runs the changed tests again. This takes at most about 90 seconds. Each line it names is one that no
changed test notices: add the case that turns red without it, delete the line, or keep it because it cannot matter
or another test guards it, and say which in the spec. Then package again if you changed something. `Not tried` and `Left out` are not proof. It undoes
only what is there: it cannot see a case that the code and the tests both forgot, nor a test that is red for the wrong reason.

**No verifier for a change that nobody can use**: tooling, tests, CI, lint rules, docs, code brought in from an upstream
that changes no page or answer, a refactor. This holds in every lane. R1 and the verify command cover it, and `## Proof` has one `NOT RUN` row with that reason.

**With R1, on lane L or a change whose spec `riskyPaths` made you save, when a user can meet the behavior** (a page, a public API, a
shipped CLI), check it by using it. Dispatch the verifier and R1
together on the same tree, and edit nothing until both report. On Claude Code dispatch
the `sdlc:verifier` agent; elsewhere a fresh subagent whose instructions are [references/verifier.md](references/verifier.md),
on a mid-tier model. Pass the spec path, the plan path when there is one, and nothing else. Every `FAIL` joins
R1's findings in the same fix pass (a test that failed first, as for any bug). Code changed for a `FAIL` always gets a scoped
R2, also when R1 was clean, with the failed IDs in its list of findings. Rerun the verifier beside that R2 with the same
IDs added, and save its reports to `review.md` as a `## Proof` table: requirement, PASS / FAIL / NOT RUN, evidence. A `PASS`
names what was run and what came out (a command with its result, or a picture); Stop asks for it. The verifier is not a review round and does not count toward the three.

1. **R1, full.** Dispatch the reviewer with the package path (one per repo the change touches), the spec and plan
   paths, `mode: full`, and nothing else: no summary of the change and no claims about the environment ("no CDN in
   front", "only one caller"). A claim you hand over is taken as checked; an assumption belongs in the spec's
   **Areas of concern**, where the reviewer tests it. Lane M keeps its spec in chat: unless an approved `spec.md`
   is already saved, write its restatement and requirements as `spec.md`, with `Status: lane M`, in the lane M folder (the one that holds `review.md`) and pass that path.
   A reply with no `Counts:` line did not run: send it once more (the resend is not a round). If that fails too, stop and tell the
   user the review did not happen; it is never a clean round, however good the reply reads (the Stop hook asks on Claude Code).
2. Sort the findings yourself: **Must fix** and **Should fix** enter ONE fix pass, all together; each fix gets a
   test that failed first. A fix covers every place the finding's pattern occurs, not only the lines the reviewer
   cited, and its test covers the pattern: fixing the examples leaves the sibling for the next round. **Minor** findings
   go into the same pass, a test first where one carries logic, each fix listed in `review.md`. Only what the user
   explicitly defers goes to the debt list. A finding you reject is a
   ruling: `Ruling: <finding> — <why> — <cost if wrong>`. The why cites something the reviewer could have read (a file and
   line, a test, a run); a reason known only from the conversation is the user's to rule on. Every counted finding has a line
   in `review.md`: fixed, ruled or deferred. Save the report, your rulings and each repo's
   `<base>` and `Snapshot:` to `review.md` in the change's artifact folder (lane M: `<artifacts>/<date>-<slug>/`
   too, created for it), and update it after each round: a compaction keeps files, not the findings in chat.
3. **R2, scoped.** Package the fix only: `review-package.mjs <base> --since <snapshot>`, where `<snapshot>` is the
   `Snapshot:` line of the R1 package. Dispatch with `mode: scoped`, that package and the open findings only (R1's, and the verifier's `FAIL`s).
   A fix pass for a Must, a Should or a `FAIL` always gets one: a fix is new code. **Minors alone never cost a round**, after R1 or
   later: fix them, with the test first where one carries logic, run the verify command, and the loop is done.
4. The loop is done when the last review has no Must and no Should and its Minors are fixed. Still open after R2: one more fix pass, then **R3, scoped**, the last one, packaged `--since` the R2 snapshot.
5. Anything open at the task's cap stops the loop: hand it to the user with your rulings. A fourth round does not
   converge; the problem is in the plan or the spec.

Within the task budget, run the rounds needed. Never review the whole diff again in R2 or R3.

The cap is per change. New scope (a feature or bug added to the request, not a fix for a finding) is a new change, also
when it arrives while this one is open: write it down, finish and ship this one first, unless the user wants it in here.
Then pick its lane, and it gets its own R1 to R3 from a new `<base>`. Say so in
one line. While the earlier change is uncommitted, ask the user to commit it first; otherwise the new `<base>`
still holds it, and the new R1 reviews the closed change again. A fix for a finding, or for something its review missed, is never new scope and never restarts the count.

## 4. Done

- The verify command passed on the final tree (the Stop hook runs it; read its result, do not assume).
- UI changes were opened in the running app; say what you exercised.
- When there is a `## Proof` table (section 3), the handoff opens with it and shows its screenshots where the host can: the
  user judges the change by what it does, not by its code.
- Every Minor is fixed unless the user deferred it. Debt is only what the user deferred and
  deliberate `shortcut:` limits with their trigger; an item there is paid in a later change, never left by default.
- In the handoff, record the review budget and rounds used, the base and snapshot IDs or committed diff,
  and each verification command with its result and elapsed time when measured. Give skipped or timed-out
  checks a reason. Keep this evidence in the task's review artifact when it has one. A temporary package
  path alone does not preserve the result.
- Report: what changed, the review rounds used, every `Ruling:`, the Minors fixed, and the debt you added
  (`shortcut:` comments and user-deferred items, appended to the file named by `debt` in sdlc.json, `docs/debt.md`
  when it names none).
- Work that carries record IDs (tickets, a bug list) ends with one line per ID: its status (fixed, deferred, not
  reproduced), the commit or PR (or `uncommitted`), and how it was fixed. An ID with no line is not done. Hand the
  lines to the user; update the tracker yourself only when the user asks.
- Each kind of mistake a review or the user corrected gets one line in `<artifacts>/lessons.md`:
  ``- YYYY-MM-DD `kind-slug` what happened (file) | guard: <path, upstream@branch or none>``. Reuse the slug when the kind is there already.
  The Stop hook asks for it after a full review with findings. When a review closes, it shows what the user said in the
  session: each correction there gets a line too.
- **A fault from upstream.** Each time you write such a line (a review finding, a correction by the user, a reflect
  round), ask whether its cause lies in a repo this one is built from: those under `upstreams` in sdlc.json, and always
  this plugin (`daFoggo/ai-native-sdlc`), except in its own repo. If it does, do not only work around it here. Send a subagent to fix it there
  in the same session, one per upstream, and go on here:
  - **Where.** The upstream's own local clone: `path` from the root of this repo's main checkout, or a folder beside it
    with the upstream's name. Check that its `origin` is that repo and that the user can write to it
    (`gh repo view <repo> --json viewerPermission` says `WRITE`, `MAINTAIN` or `ADMIN`, or the user says so). No clone,
    or not theirs: clone nothing, change nothing and open no issue there; report the fault with its evidence. Never edit an
    installed copy of a plugin (`plugins/cache`, `marketplaces`).
  - **The brief.** The evidence (what happened, the input that shows it, file and line), not your fix. The subagent makes
    a git worktree on a new branch from the default branch, leaves the clone's own checkout alone, follows that repo's
    instructions and sdlc lane, and commits there. What is private to this repo (names, data, secrets) stays out of those
    commits. It sends no subagent further upstream: it reports that to you. You bring the user any approval its lane
    needs, and dispatch its reviewer if it cannot.
  - **After.** Wait for it before your report. The line here names the result: `guard: <upstream's name>@<branch or
    commit>`, `none` until there is a commit. The report lists each waiting branch: repo, branch, commit, what it fixes.
    Pushing, merging and releasing there need the user's word.
  - A host with no subagents: put the same brief in the report, for a new session in that clone.
- A mistake corrected for the second time (its slug is in the ledger) is made impossible in this change, at the highest
  level that works: structure or types that cannot express it, then a lint or script whose message names the fix, then
  a test, and only for a judgment call a line in CLAUDE.md or AGENTS.md (nothing fails when an agent skips it). See the
  new check fail on the old mistake. When it needs more than this change should hold, propose it as the next one.
  Say when a change made the agent instructions stale.
- A change to what users can do updates the repo's verification skill or feature map, when it has one.
- After the report, when the user moves to an unrelated change, suggest a fresh context first (`/clear` on Claude
  Code, a new session elsewhere): the artifacts, the debt file and git carry what the next change needs, while a
  long session pays for every earlier turn again on each new one. Say it once, in one line.
- Commit, push and merge only when the user asks (one exception: the commit on an upstream's new branch, above). The agent never approves its own work: the PR review in CI
  (`templates/ci/pr-review.yml`, when the repo uses it) and a human code owner come after this loop, not instead.

## 5. Measure

`node <this skill dir>/scripts/metrics.mjs [since]` prints the playbook's indicators from git: spec to plan
time, spec rework after the plan, plan updates during the build, how often agent instructions and rule cards
change, and debt added. Run it when the user asks how the process is doing.

## Roles and default providers

Lane M does intent, spec, plan and build inline (in chat, or in the `spec.md` a `riskyPaths` change needs); their providers run in lane L, where the artifacts are
worth their cost. Review, style, debug and ui-new apply in every lane where they fit.

When a role applies and its provider is installed, invoke that skill (Claude: the Skill tool; Codex: `$name`;
Gemini and Antigravity: activate it) before doing the role, unless it is already in context this session (invoking
it again loads the same text twice),
and save what it produces in the artifact's place (its design doc becomes `spec.md`, its plan `plan.md`). The
sdlc rules above still bind it: the lanes, the test policy, the review cap. A provider that asks the user
questions one by one (brainstorming) is the one exception when the user said up front they will not answer:
then write intent and spec inline and say so. The exception covers only that provider; plan and build still go
through theirs. When brainstorming fills both roles, its playback opens `spec.md` and its design doc is the rest,
in the artifact folder (not `docs/superpowers/`). When the user delegates the calls ("just decide"), the
spec records that as its approval and the work goes on without stopping. When the user wants several items done while
they are away, on Claude Code give them a filled-in `/goal` line to paste (only the user can start one): the items, the end condition (each
committed with its review closed and tests passing, or written down as blocked), a turn limit, "decide everything,
approve the specs, commit each item, do not push", and a closing report. `writing-plans` ends by asking for a plan review and how to execute: neither goes to the user. The
spec's approval covers the plan, and this repo's `build` role is how (inline unless sdlc.json names another).
Override any of these in `sdlc.json` → `"providers": { "<role>": "<skill or 'inline'>" }`. If the named
skill is not installed, do the role inline with the template and say so in one line.

| Role | Default provider | Inline fallback |
|---|---|---|
| intent | `superpowers:brainstorming` | ask until the template's fields are concrete |
| spec | `superpowers:brainstorming` (its design doc, saved as `spec.md`) | fill `templates/spec.md` |
| plan | `superpowers:writing-plans` (saved as `plan.md`) | plan mode, saved with `templates/plan.md` |
| build | inline (lane L with a saved plan may use `superpowers:subagent-driven-development`) | work the plan task by task |
| style | `ponytail:ponytail` | the repo's CLAUDE.md or AGENTS.md |
| review | the reviewer (section 3) | same |
| ui-new | none (a repo that wants one names it in `providers`) | the repo's design docs |
| debug | `superpowers:systematic-debugging` | reproduce → failing test → root cause → fix |

A provider's own artifact paths and loop limits yield to this skill: artifacts go where section 1 says, and its
review rounds count toward the three above. Lanes S and M always build inline. `superpowers:subagent-driven-development`
runs only on lane L once its `plan.md` is saved (a plan written in the last day), or when sdlc.json names it as
`build`; the hook refuses it otherwise: a fresh implementer per task re-reads the code and pays the session's whole
startup context again, two to three times the cost of the main session, which only a plan of several independent
tasks repays. Set its per-task fix rounds to one and keep only the final review here. Build defaults to inline because `superpowers:executing-plans` ends with
its own review, a commit and a workspace cleanup; a repo that sets it as `build` skips that final section, since
section 3 is the review. Committing stays the user's call: the artifacts and tests go into the change's commits
when the user asks for them.
