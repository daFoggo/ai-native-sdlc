# Spec: skill gate before the first edit (0.5.17)
Lane M. Record: none. Base: 87502af.

## Restatement
- Goal: agents load the skills a repo maps to its code before writing that code, and know the stage skills.
- Problem: since 0.5.12 the mapping only produced advice after the write. In the project-wattprint logs (36
  sessions) 39 advice messages produced 0 loads of the mapped skills; sessions opened in the parent folder do not
  list the child repos' skills at start, so a Skill call fails and the agent skips the skill.
- Assumption: one refusal per skill, all skills of an edit in one message, is cheap enough (0.5.11's gate refused
  once per file group, three times for one patch).

## Requirements
1. The guard refuses the first edit (any file tool, any host) of a file that `skills` maps to a skill this agent has
   not loaded in this session, after every other guard check passed (protect, fix mode, secrets, approve win).
2. One refusal lists every unloaded skill of every file in that edit, each once.
3. Each skill is refused at most once per session, agent and repo; the retry of the same edit passes.
4. A repo-local skill (`.agents/skills/<n>/SKILL.md` or `.claude/skills/<n>/SKILL.md`) is named with its absolute
   path and told to be Read when the Skill tool does not list it.
5. If the once-only mark cannot be recorded, the skill is neither refused nor advised (no loop, no repeated text).
6. Files written outside the file tools (shell, MCP) still get the advice after the write; `suggest` still lists
   matches without consuming the gate.
7. The session-start line names the stage skills (intent, spec, plan, debug, new page) from `providers`, defaults
   from the sdlc skill's Roles table; `inline` omits a role.
8. sdlc-init: a web frontend maps UI files to `modern-web-guidance`, sets a Baseline target line; skills from an
   on-demand library are linked into the repo to be mapped.

## Areas of concern
- Subagents each get their own refusal (agent_id differs): one extra turn per subagent per mapped skill.
- Hosts without a session id share "nosession": the gate then fires once per machine, not per session (fails open).
- The start line uses the first readable repo's providers in a multi-repo folder.
- `check()` throws when the temp folder is unwritable (markTouched); pre-existing, not changed here.
