# Intent: anti-slop checks, a verifier, lean tests
Author: dafoggo. Status: accepted (the user delegated the calls: "cứ tự nghiên cứu các hướng và triển khai đến hết").
Source: two talks reviewed in this session: Dex Horthy, "12 Rules for a Software Factory That Doesn't Ship Slop"
(youtu.be/-NFMsM2y0Vk), and "I Have Spent 1000+ Hours With Claude Code" (youtube.com/watch?v=YAsxyoTWFDA). Record: none.

## Problem
- Agents write the same slop patterns again and again (type assertions, `range(len(x))`, defensive guards), and
  `sdlc-init` only enforces what a repo's own docs state, so these patterns pass every check.
- Lane L ends with "UI changes were opened in the running app", checked by the agent that wrote the change. Both
  talks rank letting an agent run and see its own result highest, and the roadmap already holds "a verifier
  subagent that runs the app and checks behavior against `plan.md` before done".
- The test policy says when a test is required but not when it is waste; stronger models test every line and
  bloat the suite.

## Proposed outcome
1. `sdlc-init` offers a published anti-slop rule set for the repo's languages, measured and enforced like any other
   checkable rule.
2. Lane L changes with runnable behavior get an independent verifier run before R1; its failures are fixed first.
3. The sdlc test policy names what not to test.

## Affected users and systems
`skills/sdlc-init/SKILL.md`, `skills/sdlc/SKILL.md`, a new verifier prompt (shared reference + Claude agent), plugin
manifests, README, ROADMAP. Repos that run `sdlc-init` again.

## Constraints
- No new dependency in this repo. The rule sets are offered to target repos, never installed blindly: step 2 of
  `sdlc-init` (measure before enforcing) still applies.
- The verifier changes nothing, like the reviewer, and works on every host (Codex has no agent files).
- Out of scope: a model-tier floor for the verifier, a hook that enforces the verifier ran, visual approval gates.

## Open questions
None: the user delegated the decisions.
