# Who does each stage

Lanes S and M do intent, spec, plan and build inline. Debug, ui-new, style and review apply in every lane where they fit. `providers` in
sdlc.json names another skill, or `"inline"`; one that is not installed is done inline, and you say so in one line.

| Role | Default | Inline |
|---|---|---|
| intent, spec | `superpowers:brainstorming`, saved as `spec.md` | ask until the fields of `templates/spec.md` are concrete |
| plan | `superpowers:writing-plans`, saved as `plan.md` | fill `templates/plan.md` |
| build | inline | work the plan task by task |
| style | `ponytail:ponytail` | the repo's CLAUDE.md or AGENTS.md |
| debug | `superpowers:systematic-debugging` | reproduce, failing test, root cause, fix |
| ui-new | none, a repo names its own | the repo's design docs |
| review | the reviewer of the sdlc skill | same |

Invoke a skill once per session (Claude: the Skill tool; Codex: `$name`; Gemini and Antigravity: activate it). The sdlc skill binds it: its
lanes, test policy, one stop and three rounds win, and its files go to the artifacts folder, not `docs/superpowers/`.

- **brainstorming** asks questions one by one. When the user said they will not answer, write intent and spec inline. "Just decide" is the
  approval; write that in the spec. The approaches and your pick go in the spec, not in a stop of their own.
- **writing-plans** ends by asking for a plan review and how to execute. Neither goes to the user: the spec's approval covers the plan.
- **subagent-driven-development** runs only on lane L with a `plan.md` saved in the last day, or when `providers.build` names it; the
  hook refuses it otherwise. It costs two to three times a build in the main session, so use it for several independent
  tasks, with one fix round each, and keep only the review of the sdlc skill.
- **executing-plans** as `build`: skip its last section (its own review, a commit, a cleanup).

## Agents and models

- On Claude Code dispatch `sdlc:reviewer`, `sdlc:verifier` and `sdlc:spec-reader`. Elsewhere start a fresh subagent, told to change nothing, with
  [reviewer.md](reviewer.md), [verifier.md](verifier.md) or [spec-reader.md](spec-reader.md) as its instructions; with no subagents, a new session.
- The reviewer and the spec reader run on the most capable model, the verifier on a mid-tier one. A scoped review of at most 60 changed code lines
  with no risky file may run on a mid-tier model. On Claude Code the hook sets this (`models` and `scopedReviewLines` in sdlc.json change it).
- `node <plugin root>/hooks/sdlc.mjs suggest <path>` lists the skills mapped to a file; `trace` shows which ones were loaded.
