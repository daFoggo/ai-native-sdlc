---
name: sdlc
description: The development process for a repo that has an sdlc.json (in .agents/ or .claude/). Use at the start of any feature, bug fix, refactor or other code change there, to pick the lane; it holds the review and done steps too, so invoke it once per session and again only when it is no longer in context (after a compaction). Also use when asked to "follow the sdlc", review a change, or run the review loop.
---

# SDLC

From request to merge: each stage leaves something the next one reads, machines check what they can, humans decide at the
gates. The repo's `sdlc.json` (in `.agents/` or `.claude/`) holds its settings; `<artifacts>` below is the folder it names, else
`docs/sdlc`. Where a skill of another plugin disagrees with this one, this one decides: who approves and when, where files go, when a test is needed, the
review, commits. These files are read only when their case comes up:

- [references/providers.md](references/providers.md): which skill does which stage, hosts without the plugin's agents, the reviewer's model.
- [references/rare-cases.md](references/rare-cases.md): a dirty tree at the start, several repos, a new request in the middle, an
  incident or ticket, a user who is away.
- [references/upstream.md](references/upstream.md): a fault that comes from a repo this one is built from, or from this plugin.

## 1. Pick the lane

| Lane | When | Path |
|---|---|---|
| **S** | Copy, config, styling, a rename: no new logic | Edit → the hooks check it → done |
| **M** | A feature or fix inside one area | Short spec and plan in chat → build → review |
| **M, risky** | Lane M with new logic in a `riskyPaths` file | `spec.md`, approved → build → review and verifier |
| **L** | Several modules or a new subsystem | `spec.md`, approved → `plan.md` → build → review and verifier |

- New logic (a branch, a computation, a parser, a data write) is never lane S, however short. Never downgrade to skip a step; if
  the work grows, step up and say so.
- Lanes M and L start with four lines at most: the goal, the problem it solves, what you assume, and only the questions whose
  answer would change the direction, in one round, each with the answer you recommend. Look facts up yourself.
- Say the lane and its reason in one line; the user can override it.
- Note `git rev-parse HEAD` per repo you will change: it is the review's `<base>`.
- **One stop.** The user approves `spec.md`, and nothing else before the build. Plain lane M has no stop. Stop again only when the
  approved spec turns out wrong, or for something that needs the user (`approve` in sdlc.json, a push, what cannot be undone).
- **What the owner handed over** (`delegated` in sdlc.json, named at session start) changes who approves, who merges and what follows R3:
  read [delegated.md](references/delegated.md) when there is an entry. Never add one without the owner's word.

## 2. Spec and plan

Lane L and risky lane M save them in `<artifacts>/YYYY-MM-DD-<slug>/`, from [templates/](templates/). Plain lane M keeps both in chat.
Before lane L's spec or plan, and before any bug or new page, load the skill for that stage ([providers](references/providers.md)).
In lanes M and L, search `<artifacts>/lessons.md` for the files you will change.

**`spec.md`**: the intent, numbered requirements, the design, and what is unsure (**Areas of concern**).
- `## Intent` opens with the request word for word, written before anything else: each message or issue text that states or changes it, in
  order, as a `>` quote with its source, in its own language, never reworded or translated. A later message is added below with what it
  replaces; earlier quotes stay. Leave out what is not about the request as `[...]`, and replace secrets and personal data with `[removed]`.
  From a long issue, quote the parts that ask for or limit something and link the rest. When nobody wrote a request, quote the alert or the
  failing output. Then the problem and the outcome in two or three
  sentences of your own. What the quotes ask for and the spec leaves out is named as out of scope.
- Each requirement names the check that proves it, at the highest public surface that reaches it: the page, the endpoint, the command.
- Name the one fact the change is safe because of, and prove it by running real code. An outside service's shape comes from a real
  response. What you could not prove is written `unproven`, with the check that will settle it, or
  `unproven, accepted` and why it cannot be tested here.
- Auth, money or user data: say who could abuse it and what stops them.
- Then someone who was not in the conversation reads it, once: dispatch `sdlc:spec-reader` with the spec path and nothing else.
  Check its points against the code, fix the spec, and add `## Fresh read`: how the reader understood it, its `Points: N`, what you changed in the spec,
  and what the spec adds to or changes in the request. No `Points:` line in the reply means it did not
  run: send it once more, then write `not run`. The approval message repeats how the reader understood it, and the differences.

**`plan.md`** (lane L): the files, the order, and per task the test that proves it and the rule cards that bind it. Each task works end to end
before the next one starts. Update the plan in the same commit when the build departs from it.

## 3. Build

- Load the skills the repo maps to your files (`skills` in sdlc.json) before the first edit. The guard refuses that edit once
  otherwise and shows their text; what it showed whole is loaded, what it only named you must read.
- **Tests first** for new logic and for every bug fix; none for copy, config, styling, a constant or a pass-through. Test
  behavior through the public surface, with the real object before a fake, and a fake before a mock.
- **A bug fix** starts from the real input that triggers it (the request, the stored row, the log line), never from a shape you assumed.
  See the test fail for the expected reason, run `node <plugin root>/hooks/sdlc.mjs fix on` (tests become read-only until
  `fix off`; the plugin root is two folders above this one), and fix the code.
- A new check (lint rule, hook, guarding test) is seen failing once on the fault it is for.
- Read the history of code whose reason is unclear before you change it.
- Never weaken a check, a rule or a test to get green. A real exception gets an inline waiver that cites the doc allowing it. A
  deliberate shortcut gets a comment `shortcut: <limit>, <when to upgrade>`.
- **Interface work, when the repo names a design reference** (a prototype, a design file, an agreed page): as soon as a screen
  renders, and before you write its e2e tests or any record, take full-page pictures of it at the reference's sizes and states and put each
  beside the same picture of the reference. Look at every pair. Fix each difference, or write it down with its reason. Take the pictures again
  after the last fix; the reviewer gets the folder with the pairs and that list.

## 4. Review, at most three rounds (lanes M and L)

`node <this folder>/scripts/review-package.mjs <base>` writes the whole change, committed or not, and its rule cards to one file.

1. **R1, full, always**, by a reviewer with a fresh context: `sdlc:reviewer`. The prompt holds `mode: full`, the package path, the spec and plan
   paths, the folder of picture pairs when there is one, and nothing else: a claim of yours would be taken as checked. Plain lane M
   first writes the quoted request, its restatement and its requirements as `spec.md` with `Status: lane M`.
2. **The verifier, beside R1**, for lane L and risky lane M: `sdlc:verifier`, with the spec and plan paths, uses the change like its first
   user. **None, in any lane, for a change nobody can use yet**: tooling, tests, CI, docs, a refactor, a function no page, API or
   command reaches. Its report becomes `## Proof` in `review.md`: requirement, PASS / FAIL / NOT RUN, evidence. A PASS names what was run
   and what came out, or a picture. Without a verifier the table is one `NOT RUN` row with the reason. Edit nothing until both have reported.
3. **One fix pass for everything**: Must, Should, Minor and each `FAIL`. A fix with logic gets a test that failed first, and
   covers every place the pattern occurs, not only the line cited. You may reject a finding: `Ruling: <finding> — <why> — <cost if wrong>`, where
   the why is something the reviewer could have read. Only the user defers one. `review.md`, in the change's artifact folder, holds `<base>`, each `Snapshot:`
   and `Counts:`, one line per fixed finding, each ruling, what is open and the proof table, not the reviewer's prose; update it after every round.
4. **R2, scoped**, when the pass fixed a Must, a Should or a `FAIL`: `review-package.mjs <base> --since <Snapshot of R1>`, `mode: scoped`, that package
   and the open findings only. Rerun the verifier on the failed IDs beside it. **Minors alone never cost a round**: fix them, run verify, done.
   Pre-existing faults go to the debt file or become their own change; they cost no round either.
5. Still a Must or Should open: one more pass and **R3**, scoped, since the snapshot of R2, the last. What is open after that goes to the user with your rulings,
   unless `last-round` is delegated; more rounds do not converge, the fault is in the spec or the plan.

A reply with no `Counts:` line is no review, however good it reads: send it once more (not a round). If that fails too, stop and tell the user.

## 5. Done

- Verify passed on the final tree: read its result, do not assume it. With `verifyFast` in sdlc.json, Stop runs only the quick one: run
  `verify` yourself. A check that was pending, skipped or timed out is named with its reason, never called a pass.
- Before the first push, run each `verifyFull` command in sdlc.json whose `glob` matches a file of this change. One that did not run is a NOT RUN row in `## Proof`
  with its reason. A failure is a Must: fix it, with a scoped round if one is left. Push the commit that was checked, not a later one with more code in it.
- While CI runs, begin the next change, if one was asked for, on a new branch. When CI ends, go back: merge, or fix this one first. After a red run, find
  the cause here before you push again: a second run in the hope that it passes hides a flaky test.
- UI changes were opened in the running app; say what you exercised.
- Report: the proof table first, with its pictures; what changed; the rounds used; each `Ruling:`; what is deferred, also added to the
  repo's debt file (`debt` in sdlc.json, else `docs/debt.md`) with each new `shortcut:`.
- Each kind of mistake that the review or the user corrected gets one line in `<artifacts>/lessons.md`, reusing its slug:
  ``- YYYY-MM-DD `kind-slug` what happened (file) | guard: <path, upstream@branch or none>``. The second time, make it impossible at the highest
  level that works: types, then a lint rule, then a test, and only for a judgment call a line in CLAUDE.md or AGENTS.md. Too big for
  this change: propose it as the next one. If the cause lies upstream, follow [upstream.md](references/upstream.md).
- Update the repo's verification skill or feature map when users can do something new, and say when agent instructions became stale.
- Before a release, and not at every stage, do the [audit of the whole repo](references/release-audit.md), also when every review is closed.
- Commit, push and merge only when the user asks, or as `delegated` says. Once the pull request shows as merged, remove the worktree and the branch you made for
  it, if `git status` is clean there; never force away work that is nowhere else.
