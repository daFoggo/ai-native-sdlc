# Architecture: how the plugin stays correct and cheap

For people who change the hooks. What the plugin does for a user is in the [README](../README.md).

The design comes from the first 30 bugs (November 2026: friction logs 1–23, pilot P1–P7; P1 and the like below name
entries of the [pilot log](pilot/wattprint-friction.md)). Almost none were in the core
logic: they sat where the plugin meets something it does not control. So the design puts all the risk at three
boundaries, keeps the inside small and pure, and sets one rule for when a hook may block.

```
 host payload ──► normalize() ─┐                                  ┌─► HOSTS[host] adapter ──► host output
 (Claude, Codex,               │     pure decisions                │   (JSON, exit code, message)
  Antigravity, Gemini)         ├──► guard / check / bash / verify ─┤
 shell & git    ──► runnable(), git -z, snapshot ─┤                 └─► once per session or per turn
 repo config    ──► loadConfig() + configProblems() at start ─┘
```

## 1. Three boundaries, each parsed once

| Boundary | What broke there | The rule |
|---|---|---|
| **Host payload** (field names, modes, what a host does with an answer) | `"ask"` still prompted in bypassPermissions (P7); `stop_hook_active` assumed; Codex `apply_patch` paths | Only `normalize()` and the `HOSTS` adapters know a host's payload. One exception: at Stop, the skill trace, the reviewer's result and the user's own words come from Claude Code's transcript and subagent files, and on a host without them these parts do nothing. A field or behavior the code relies on comes from a **recorded real payload** in `hooks/fixtures/<host>/`, not from the docs; until it is recorded, the code must be safe when it is missing. Recorded so far: Codex and Antigravity |
| **Shell and git** | Regex over raw text banned a grep that only mentioned `pnpm add` (P1); racy-git index mtime (P6); quoted non-ASCII paths; CRLF | Read input the way the tool reads it: `runnable()` keeps only what a shell runs, git output with `-z` and `--no-renames`, text with `\r\n` normalized. Never pattern-match raw command text |
| **Repo config** (sdlc.json, settings) | A ban that also stopped `pnpm install` (P2); a mapped skill turned off (P3); `debt` in a renamed folder (P5); a typo'd key does nothing | `loadConfig()` is the only reader in the hooks and the review package (`metrics.mjs` still reads `sdlc.json` itself, without `sdlc.local.json`). `configProblems()` checks once at session start what can never work (dead paths, unknown keys, a mapped skill that is off) and says so in one line. A new `denyBash` pattern is tried on a legit command beside the banned one |

## 2. When a hook may block

| Kind | Examples | Behavior |
|---|---|---|
| **Safety** (damage that is hard to undo) | secrets, `protect`, `denyBash`, fix-mode tests | Always block, in every permission mode |
| **Human gate** | `approve` | Ask through the host's prompt; silent when the user chose `bypassPermissions` |
| **Skill guidance** | `skills` mappings and rule cards | The first edit of a mapped file is refused once, with the text of all unloaded skills in one message; the retry passes. Once per repo, skill and agent, and silent when that once cannot be recorded. Files written outside the file tools get the list as advice after the write. Disabled skills are omitted. A repo with no `skills` list is routed by `hooks/stacks.json` (manifest markers to skills that exist on disk, user override in `~/.agents/skills-map.json`). Every gate, load and delivery is traced; `sdlc.mjs trace` reports gated-but-never-loaded skills. |
| **Build gate** | `superpowers:subagent-driven-development` | Refused unless a lane L plan is a day old at most or `providers.build` names it. Claude Code only. |
| **Verification** | verify on Stop | Code failures can block up to three times per user turn. Infrastructure failures are reported as pending, including a dependency this machine cannot build. Files already dirty at session start do not count. |
| **Learning** | `lessons.md` on Stop | One hold per full review that found something, unless the ledger was written after the review ended; after any full review, one per repeated class and session while its newest line names no guard that exists. When a review ends with no Must and no Should, one hold that shows what the user typed since the last time (at most 30 messages of 300 characters, without the first), so a correction reaches the ledger. All three name the repos this one is built from (`upstreams`, and the plugin), so that a fault from there is fixed there; `<upstream>@<branch or commit>` counts as a guard and is not looked up. Claude Code only: other hosts do not write the reviewer's result where a hook can read it. |
| **Process** | fresh read of a spec, proof table, a `PASS` with no evidence, a review with no `Counts:` line, on Stop | One hold per spec for each of the first three, one per silent review. All but the fresh read are Claude Code only. A `Status: lane M` spec is left alone. |

**The trace.** Each event is one `appendFileSync` inside `trace()`, which never throws; no event adds a hook or
a process. Every line carries `repo`, the folder name of the git root found by walking up for `.git`. Events:
`start` (plugin version), `gate`, `load`, `deliver` (skills whose text went into context, characters), `deny` (kind), `check` and `verify` (ms, result, and for verify whether it
blocked Stop), `review` (dispatch: mode, planned model, lines, tool_use id), `reviewed` (the Stop scan reads
`subagents/agent-<id>.meta.json` and its transcript: model as run, cost, ms, counts), `agent` (the same for any other
subagent, without counts), `main` (the main session's cost since the last Stop), `lesson` (kind: record, guard, reflect,
spec, proof, evidence or silent), and `error` (the hook's own catch). Costs are weighted tokens and dollars at the list
prices in `PRICES`, which is dated. The `trace` mode prints only the skill events; the rest is read from the file. Past 1 MB, `trace.jsonl` is renamed to `trace.1.jsonl`; readers take both.

A nudge that can repeat forever is a bug, whatever it protects. Every new block names its kind and its cap.

## 3. Token budget

- **Silent when healthy.** Hooks print nothing on pass; `start` adds config problems only when there are some.
- **Once, then remembered.** Atomic temp markers for each session and advice or rule key avoid concurrent rewrites.
- **Pay for a file once.** The review package lists artifacts, binary files and files over 800 changed lines by path, and
  inlines the rest of the diff at 5 lines of context; R2/R3 package only the fix (`--since`).
- **Review depth follows the round.** R1 runs on opus. A scoped follow-up that only checks named fixes (at most 60
  changed code lines, no risky path) runs on sonnet; anything bigger or unmeasurable stays on opus, because a follow-up
  that carries new logic is a full review of that logic (R2 of 0.6.0 found a real defect in code added after R1). The
  `review` and `reviewed` trace events let the owner compare the tiers' tokens and
  findings before moving the line.
- **Each agent sets its own effort.** Without `effort` in its file, an agent on the session's model runs at the session's
  level: in a Sonnet 5.6 session at `low` the verifier ran at `low` (2026-12-25), where that model checks its work less.
  All three run at `medium`, the default of Opus 5.6 and Sonnet 5.6. `high` was not measured.
- **Text the agent re-reads every session is short.** The start line, the skill and the deny reasons are budgeted
  like code: a new sentence must remove a wasted turn somewhere.

## 4. How a bug is closed

1. Rebuild it from the **real input** (payload, command, config) as a failing test; the pilot logs say where.
2. Fix it at the boundary layer above, once, for every caller; test both sides (the bad case and a legit neighbour).
3. Bump the version in the five manifests; a pushed hook change is live only after `claude plugin update`.
4. A second report of the same class becomes a rule here or in the skill, not another patch.

## Open

- Verify under load (P4): a slow box turns verify into a warning; a `verifyFast` per area is the candidate.
- Everything else is in the [roadmap](../ROADMAP.md).
