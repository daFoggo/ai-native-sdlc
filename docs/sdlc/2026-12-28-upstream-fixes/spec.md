# Spec: fix a fault where it comes from

Status: lane M (reviewer's copy)
Source: the owner's request, 2026-12-28. Record: none

## Intent

"Can we save this into the process from now on: my projects are based on tanstart-kit as the base project and on the ai-native sdlc plugin. So when, in the course of the work, after the rounds of reflect / correct / improve of the sdlc process, we see that those have a problem, send a subagent to go and fix the faults over there right away." (translated from Vietnamese)

The plugin carries this for every project that uses it, instead of a line in each project's CLAUDE.md. An *upstream* is a repo that this one is built from: its base project, and always this plugin.

## Requirements

1. `upstreams` in sdlc.json lists the repos a repo comes from: `[{ repo, path? }]`. `path` is where the clone probably is, from the repo root; without it, a folder beside the repo with the upstream's name. The plugin is always one, except in its own repo. An entry in `sdlc.local.json` for the same `repo` (as `owner/name` or as a URL) replaces the shared one. A malformed entry is reported at session start and by `doctor`, and ignored.
2. Each Stop message that asks for a lesson or a guard (record, guard, your corrections) names the upstreams with their probable clone, asks whether the cause lies there, and points to the section of the skill.
3. The skill says what to do then: a subagent in the same session, in the upstream's own clone, in its own worktree and branch, by that repo's rules and lane, given the evidence and not a fix, commits there while the work here goes on. Never an installed copy. No push, merge or release without the user's word. The report lists the waiting branches.
4. The skill says: an upstream with no clone here, or that the user cannot write to, is not cloned or changed; the report names the fault. A host with no subagents hands the brief to a new session.
5. A ledger line may name `<upstream>@<branch or commit>` as its guard, the upstream with or without its owner. It counts as a guard, so Stop and session start stop asking. A name that is no upstream does not count.
6. The reference, architecture, README, workflow page, `sdlc-init` and the template describe it.
7. Requirements 1, 2 and 5 have tests that failed before the code.

## Areas of concern

- The branch or commit in a guard is not looked up: another machine may have no clone, and a merged branch is deleted. When the mistake comes back, the new line decides, as for any guard.
- A clone in the expected folder may be another repo or a fork, and a user of this plugin rarely owns it. The skill makes the agent check `origin` and the write permission; no hook checks it.
- `path` may be absolute in `sdlc.json` and nothing refuses it: after the merge with `sdlc.local.json`, where that is right, the two cannot be told apart. The reference says so.
- The Stop messages exist on Claude Code only, as before. Elsewhere the skill alone carries this.
- The version is not raised: that belongs to a push, which the owner decides.
