# Review: stack skills and trace

Base: 9e667a3 (the uncommitted hallmark removal and skill-inventory reports are in the same tree).
R1 Snapshot: 590c6b8d9f692a72e4c2e0b48591e179824279cb (opus, full). Verdict: fix 1-6.

| # | Finding | Handling |
|---|---|---|
| 1 | Skill call not recorded when the manifest sits below the session folder | Fixed: recorded when the skill is in any stack map; test. |
| 2 | `childDirs` regex matched every name (parent-folder start was dead) | Fixed + test. |
| 3 | Read hook costs ~0.2 s per Read | Fixed by removal: transcript scan at Stop (28 ms on a 6.8 MB transcript). |
| 4 | Gemini `read_file` hook outside the plan | Removed with the Read hook. |
| 5 | hallmark default removed without a spec line | Ruling: intended (owner's instruction); recorded as R12 in spec.md. |
| 6 | "Told" key per package, not per repo | Fixed: keyed by the repo root; test. |
| 7-10 | Unknown-session crash, one bad trace line, `readEvent` state, double file reads | Fixed (7, 8, 10); 9 moot (`readEvent` gone). |

Added after R1 (new logic, covered by R2): transcript scan, new-skill detector, init nudge, plugin-skill lookup, `skills` mode, `web` stack.
Ruling: gating edits in repos with no sdlc.json is the point of R3; the old "safe to install everywhere" promise is replaced
by "only suggests skills found on this machine, once each, and `stacks: false` opts out".

## R2 (opus, scoped; Snapshot 590c6b8 -> 455a82b)
Verdict: fix 1, 2, 3 (1 Must, 2 Should) plus 2 Minors.
- Must 1 `pluginSkill` stopped at the first marketplace without the plugin: fixed (per-marketplace try), test with an earlier empty marketplace.
- Should 2 a Read no longer satisfied the gate: fixed, the gate checks the agent's own transcript tail before refusing; test.
- Should 3 subagent Reads never traced: fixed, scan covers `<session>/subagents/*.jsonl`, one offset per file; test.
- Minor 4 state.json of the wrong shape, 5 weak test regex: fixed.
- Ruling: Gemini/Antigravity Stop payloads may carry no Claude-format transcript; read tracing there is Claude Code and Codex only (ROADMAP open item). The `web` stack is accepted: gating css/html in Vite/Next repos fires once per session.
- Added after R2 (small): `trace --all` totals line, README note on switching a stack off.
