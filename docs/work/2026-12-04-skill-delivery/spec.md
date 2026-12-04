# Spec: push skills, do not name them (sdlc 0.8.0)

Record: none
Approval: self-approved under the delegation in intent.md. Evidence: r1..r5 in this folder.

## Findings that decide the design
- Skills only named after a write: loaded 0 of 73 (r4). Named at the gate: 1 of 6 (r1). A blind retry passes the gate.
- 78% of host skill-listing entries had no description (r4): a global plugin cannot rely on the host listing.
- Read-loaded skills re-attached after compaction: 0 of 29 (r4).
- A typed knowledge graph lost to a plain ranker for retrieval; dependency edges help order only (r2).
- The Node launcher (version range of the folder) failed more than 1,000 hook runs, silently (r4).

## Approaches
1. Graph engine (task -> nodes -> ordered bundle). Needs authored edges, no cross-project data, unmeasured for coding. Rejected for now.
2. Lexical ranker naming top-3 per prompt. Still naming. Rejected until delivery is measured.
3. **Chosen:** the hook puts the skill text into context at the moment it is needed; a short ordered route table (the graph, as a list) covers prompt-time cases.

## Requirements
- R1 Gate refusal carries the SKILL.md body (frontmatter stripped) of each missing skill, in mapping order, within the host budget: 40,000 on Claude Code (measured: 9,000 cut long skills and they were followed 0 of 5), 9,000 elsewhere and for added context. A skill that does not fit is cut with its path and "read the rest". Only files that start with frontmatter are delivered. One refusal per skill per agent still holds.
- R2 After-write advice (shell, subagent, MCP) and `check` advice carry the same bodies.
- R3 Hosts without native path rules, and `.agents/rules` cards on Claude, get matching rule cards in the refusal, before the write.
- R4 Prompt routing: mode `prompt` (UserPromptSubmit on Claude/Codex, BeforeAgent on Gemini). Routes = shipped `hooks/routes.json` + `routes` of sdlc.json: `{when: regex, skills: [ordered], repo?: true}`; `@debug` etc. resolve through `providers`. Matched, installed, unloaded skills are delivered once per agent. No match: no output.
- R5 After `compact` or `clear`, delivered/loaded marks and earlier transcript Reads no longer count, so a skill is delivered again.
- R6 Trace `deliver {skills, via, cut}`; `trace` report lists delivered; the board counts a fully delivered skill as followed-through load.
- R7 `doctor` reports a repo where `node` cannot start (hooks would be silently off).
- R8 `suggest` stays names only (a human or planner command).

## Non-goals
Graph database, embeddings, LLM classifier, Antigravity prompt routing, transcript parsers for non-Claude hosts, judging whether content was obeyed (measured by the canary eval, not at runtime).

## Areas of concern
- Repo-controlled skill text enters context via a hook: same trust as the agent reading it; names are regex-limited and the file must have frontmatter.
- Token cost: up to 40k characters in a Claude refusal and 9k elsewhere, once per skill per agent.
- Regex routes can false-trigger; keep shipped routes few and narrow; `"routes": false` turns them off.
- Codex needs re-trust of changed hooks after update.

## Success measure
Canary eval (a rule that exists only in a skill body): obeyed with 0.8.0, compared with 0.7.8, same model and prompt. Unit tests per requirement.
