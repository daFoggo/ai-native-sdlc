# Spec: one set of process rules (0.5.18)
Lane M. Record: none. Base: 336849a.

## Restatement
- Goal: the plugin, the user's global CLAUDE.md and project instructions state the same rules, so an agent never
  weighs two contradicting ones.
- Owner's rulings (2026-12-03): ponytail is always ultra; every reviewer round runs on opus; build is inline for
  small tasks (lanes S, M) and subagent-driven-development is for lane L.
- Assumption: a `plan.md` in the artifacts folder modified within 24 hours marks a lane L change in progress.

## Requirements
1. `sdlc:reviewer` defaults to opus (agent frontmatter). The guard rewrites any other `model` passed to it to opus,
   unless sdlc.json `models` names a model for `sdlc:reviewer` (the repo's choice wins). No model passed: untouched.
2. `superpowers:subagent-driven-development` is allowed when sdlc.json `providers.build` names it, or when any repo
   in the workspace has `<artifacts>/<dir>/plan.md` modified within 24 hours; refused otherwise, with a reason that
   says how to qualify.
3. The sdlc skill, README and ARCHITECTURE state rules 1 and 2; the hosts test still matches each agent file to its
   shared prompt.
4. Outside this repo (not in the package): ~/.claude/CLAUDE.md gets one "Quy trinh" section that outranks skills
   (using-superpowers included); the stale "R1 sonnet" and "ponytail full" lines are removed; two memories and
   wattprint-fastapi/AGENTS.md are aligned.

## Areas of concern
- A plan.md from another change touched within the day also unlocks subagents (shortcut in code).
- The 24-hour window: a lane L change that runs over several days needs its plan.md touched or providers.build.
- Cost: opus on every round raises review cost; the owner accepted it.
