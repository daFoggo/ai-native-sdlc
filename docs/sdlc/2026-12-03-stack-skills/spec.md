# Spec: stack skills and trace
Requirements:
- R1 `hooks/stacks.json`: `[{ id, when: [{file, has?}], skills: [{glob, skill}] }]`; `when` is any-of; `has` is a
  substring of the file. `~/.agents/skills-map.json` (same shape) replaces a default entry with the same id.
- R2 Stack roots: for an edited file, the ancestors up to and including the first folder holding `.git` (at most 6
  levels); stacks are detected per folder and globs are relative to the folder that matched.
- R3 Routing: a file under an sdlc.json repo with a non-empty `skills` list uses only that list. A file with no
  sdlc.json, or an sdlc.json without `skills` (and not `"stacks": false`), uses the stack mappings. A stack mapping
  whose skill is not found in `<root>/.claude/skills`, `<root>/.agents/skills`, `~/.claude/skills`,
  `~/.agents/skills`, `~/.agents/skills-library` is dropped. Found skills are named with their absolute SKILL.md path.
- R4 Same once-per-skill-per-agent-session refusal as 0.5.18; `skillOverrides: off` is honoured; `suggest` works too.
- R5 Start: with no curated `skills`, one line `Skills by stack ...` listing stack → skills; silent when none.
- R6 Trace (a Read of a `SKILL.md` is found in the transcript: at Stop for the trace, and by the gate before it refuses, so a skill the agent already Read is not asked for again; subagents have their own transcript files): JSONL at `~/.sdlc/trace.jsonl` (`SDLC_HOME` overrides home), capped near 1 MB. Events: `gate`, `load`
  (via `skill` tool or `read`). A new mode `read` records a Read of any `*/SKILL.md` and counts as loading it.
- R7 `node hooks/sdlc.mjs trace [--all|<session>]` prints per session: gated, loaded (with via), gated-not-loaded.
- R9 No Read hook (measured 0.2 s per Read on Windows, mostly Node start): Reads of a `SKILL.md` are found by scanning the
   session transcript from the last offset at Stop. R10 `start` also says once when an installed skill is in no stack map
   (baseline on the first run) and offers `sdlc-init` once per git repo that has a stack and no sdlc.json; state in
   `~/.sdlc/state.json`. R11 `plugin:skill` mappings resolve in the Claude plugin cache. R12 the `ui-new`/hallmark default
   was removed on the owner's instruction ("không muốn hallmark cho new page"): part of this release, not an accident.
R8 Hook failures: every new path is try/caught; an unreadable stacks.json or trace file degrades to no-op.
Areas of concern: Read hook adds one node start per Read (measured below); monorepo roots; a stack skill name that
also exists as a plugin skill; Windows paths in globs; trace file growth.
