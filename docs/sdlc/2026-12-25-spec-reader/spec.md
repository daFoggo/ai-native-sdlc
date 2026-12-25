# Spec: a fresh reader before the build, proof after it
Status: approved (owner, 2026-12-25). Lane: L. Base: 5ccf415. Record: none
Source: google/elephant-goldfish-model, Dave Rensin's essay, Lauren Tan's talk "All Code Is Slop (Except Mine)", 2026-12-25

## Intent
The owner asked for the best model of an automatic loop, taken from both sources and argued against, not copied. The
owner rarely types commands: every part must run inside the process. The owner's own hint: "review proof, not code".

The two sources cover opposite ends. EGM: a fresh context reads the design before code exists. Tan: turn each correction into
a check, then look at proof that the thing runs instead of its code. This plugin has the middle (checks, review, lessons).

What this machine shows (trace and transcripts, 2026-12-25):
- 75 of 137 review rounds still found a Must or Should fix. Agents cannot stop reading code yet.
- The verifier ran 12 times, the reviewer 307 times. 7 of the 12 found behavior that failed.
- 7 of 60 `review.md` files hold a PASS, FAIL or NOT RUN line. The owner has almost no proof to look at.
- On two old specs, a fresh reader of the first draft found 4 real defects that review or use found later.

## The loop
1. Spec: a fresh reader checks it, the user approves it. **New.**
2. Build: hooks check every edit, tests first. Exists.
3. Review and run: one agent reads the code, one uses the result. Exists; **the second now leaves proof.**
4. Hand over: the user looks at proof per requirement, not at code. **New.**
5. Learn: a mistake made twice becomes a check. Exists since 0.10.0.

## Requirements
Before the build:
1. Before `spec.md` is approved, by the user or by delegation, the agent sends it once to a new read-only agent,
   `sdlc:spec-reader` (opus), with the spec path and nothing else. Lane L, and lane M on `riskyPaths`. Proved by: a real
   session on a scratch repo.
2. The reader reports: what the spec proposes and how the system works today, in its own words; false statements about
   existing code (`file:line`); decisions left to the builder; things the repo already has. Last line `Points: N`. It
   reopens a rejected approach only with new evidence. Proved by: the same session.
3. The agent fixes the spec and adds `## Fresh read`: the reader's understanding, `Points: N, used: M`, each unused
   point with its reason. `Points: 0` is written "found nothing", never "correct". A reply with no `Points:` line did not run: send
   it once more, then write `not run` and tell the user when asking for approval. Proved by: the same session.
4. In that section the agent lists where the spec differs from what the user asked and what it added. The approval
   message shows this and the reader's understanding. Proved by: the same session.
5. Stop holds once per spec and session when this session wrote a `spec.md` under `<artifacts>` (by file tool or
   shell) that was not committed at that moment, has no `## Fresh read`, and is not `Status: lane M`. A missing `Status:` holds. No hold,
   and no mark, while a `sdlc:spec-reader` of this session is still running. Proved by: `hooks/sdlc.test.mjs`.
6. A lane M spec saved only for the reviewer has `Status: lane M`. Proved by: the same test.

After the build:
7. The verifier's evidence is something the user can look at: the command and the output line that shows it, or a
   screenshot for a screen. Screenshots go to the system temp folder, with the path in the report. Proved by: a verifier
   run on a scratch app.
8. `review.md` gets a `## Proof` table: requirement, PASS / FAIL / NOT RUN, evidence. The handoff opens with it and shows
   the screenshots where the host can. A change with nothing to run has one `NOT RUN` row with the reason. Proved by:
   the real session.
9. Stop holds once per spec and session when a full review that names the spec finished in this session, the spec is
   not `Status: lane M`, and the `review.md` beside it has no `## Proof`. No hold while a `sdlc:verifier` or
   `sdlc:reviewer` is still running. Proved by: `hooks/sdlc.test.mjs`.

Review rules:
10. An `unproven` fact names the check that will settle it, or says `accepted` and why it cannot be tested here. The full
    review reports a Should fix for one with neither, or whose named check is missing from the change. A check that is the
    verifier's to run goes under `Not checked`, not in the findings. Proved by: a reviewer run on a fixture spec.
11. A rejected finding (`Ruling:`) cites something the reviewer could have read: a file and line, a test, a run. When
    the reason is known only from the conversation, the user decides. No test: guidance.
12. A reviewer reply with no `Counts:` line did not run. The agent sends it once more; the resend is not one of the
    three rounds. If that fails too, the loop stops and the user is told the review did not happen. Every counted finding
    has a line in `review.md`. Stop holds once per such run (Claude Code), unless a later run of the same mode gave its
    counts or one is still at work: as guidance alone it failed 3 of 3 trials. Proved by: `hooks/sdlc.test.mjs`.

## Design
- `skills/sdlc/references/spec-reader.md` holds the prompt; `claude/agents/spec-reader.md` is the same text plus
  frontmatter and is listed in `.claude-plugin/plugin.json`. The existing test in `hooks/hosts.test.mjs` keeps them equal.
- `hooks/sdlc.mjs`: `checkFile`, which file edits and shell edits share, remembers a `spec.md` this session wrote. A shell command that changes
  more than 20 files skips it, as it skips the checks today. `verify` (Stop) adds both holds beside the lesson holds,
  marked before they are sent, traced as `ev: "lesson"` with `kind: "spec"` and `kind: "proof"`.
- "Still running" comes from the subagent files the Stop scan already reads. Hosts without them get the same
  message, which says: if it is still running, wait for it.
- `SKILL.md` sections 1, 3 and 4, `references/reviewer.md`, `references/verifier.md`, `templates/spec.md`, README, 0.11.0.

## Approaches considered
- **The user reviews proof and no agent reads code** (Tan's end state). Rejected for now: 55% of rounds still find
  something. Look again when a repo's rounds mostly come back clean.
- **Auto-merge.** Rejected: a push to `main` deploys production here. Her measure, few reverts, does not show few bugs:
  six repos on this machine have 1 revert in 998 commits, and 207 commits that start with `fix`.
- **Ban comments.** Rejected: a comment that says why is wanted here. The reviewer already reports one that defends a workaround.
- **Repeat the read until clean** (EGM, up to 5 rounds). Rejected: about 100,000 tokens a read, and results vary by run.
- **A new mode of the reviewer** for the spec. Rejected: every code review would carry the text, and the board would
  count spec reads as reviews.
- **Skill text only, no hooks.** Rejected: the verifier step is text only today, and proof is missing in most records.
- **Commit the screenshots.** Rejected: they grow the repo for good. The table stays, the images do not.

## Safe because
Each hold fires at most once per spec and session, by the same mark the lesson holds use (tested, and seen in a real
session on 2026-12-25). Both new steps only read, or run the app.

## Areas of concern
- The reader is not fully fresh. It also gets the user's and the repo's CLAUDE.md, the memory index, git status and
  recent commit subjects. A decision saved in memory can hide a gap in the spec.
- Read quality varies: EGM's own test found 10 to 14 of 18 planted defects over four runs.
- A read cost 99,000 to 133,000 tokens and two to three minutes. `Points: N, used: M` shows whether to keep the step.
- An approval asked in a question dialog, or delegated, does not stop the turn. There the hold comes after the build.
- The Stop hold on Codex and Gemini: `unproven`, accepted, neither is run end to end here (ROADMAP).

## Fresh read
Understood as: a fresh Opus agent reads the spec once before approval, the agent records the result in the spec, and
Stop holds once if that is missing; three review rules change with it.

Points: 10, used: 10. The worst two: the hold would have fired while the reader was still running, and a reader that
died would have been recorded as "found nothing".

Not read by it: requirements 7 to 9 and the loop, added afterwards from Tan's talk.

Different from what the owner asked: "review proof, not code" is taken for the owner only; agents still read the code.
Added: requirements 11 and 12, from EGM's failures.
