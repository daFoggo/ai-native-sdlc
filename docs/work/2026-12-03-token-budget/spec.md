# Spec: 0.7.5

Approval: delegated by the owner, 2026-12-03 (see intent.md). Base: snapshot 93980970f41971f50eb394f0593ea88bef24f944
(0.7.4 uncommitted in the tree).

## Approaches

1. **Sum usage at Stop from the transcripts (chosen).** The Stop hook already tails the main transcript and reads each
   finished subagent's file. Adding the weighted sum there costs one JSON parse per assistant line, read once.
2. A separate `cost` CLI mode that reads all transcripts when the board runs. Rejected: transcripts are deleted or moved
   by the host; the trace would still hold nothing, and the board would get slow on long histories.
3. A PostToolUse hook per turn. Rejected: runs on every tool call for a figure needed once per turn.

## Decisions

- D1. No `/clear` reminder (request item 9 dropped, owner's word). Automation loops have no one to type it. The README
  recommends option A instead (`autoCompactWindow` 200 000 / `/autocompact 200000`), which works with nobody watching.
- D2. Weights (input-equivalent, "eq"): input 1, cache read 0.1, cache write 1.25 (5-minute) or 2 (1-hour), output 5.
  Cache writes split by `usage.cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`; when absent,
  `cache_creation_input_tokens` at 1.25. A reply written as several lines with one `message.id` counts once.
- D3. Old trace lines keep their meaning: `tokens` (last-turn context) is no longer written and never shown as cost.
  Rows without `cost` show "—" and are left out of cost totals and per-issue figures.
- D4. On-hand skills (R7) are advice, never a gate: a gate that asks for five more skills per edit costs more than it saves.

## Requirements, batch A (board)

- R1. Cost. One helper `usageCost(lines)` returns `{ cost, turns }` by D2. Integer eq.
- R2. Every subagent. At Stop, each finished subagent (any type) is traced once: `sdlc:reviewer` as `reviewed` (as today,
  plus `cost`, `turns`, `at` = its last message time; `tokens` dropped), every other type as `agent`
  `{ type, id, model, cost, turns, ms, at, session, repo }`.
- R3. Main session. At each Stop, the main transcript lines written since the last Stop give one `main`
  `{ cost, turns, session, repo }` event (a delta). Zero turns writes nothing.
- R4. Board cost. A "Cost by agent" table: one row per type (`main` first), runs, turns, total eq, mean eq per run. KPI tile
  "reviewer tokens" becomes "cost (eq)" (all agents and main) and "reviewer cost (eq)". Review tables show cost and turns
  instead of tokens. Each session row shows its cost and turns. The review verdict uses eq per issue.
- R5. Defects (research section 5):
  - 6: a session whose only events are `start` is not counted and not listed.
  - 7: a dispatch with no id joins the earliest unjoined result of the same session at or after it; a result-only row is
    timed by its `at` when present.
  - 8: fewer than 10 gates in the window → skills verdict "none" with the count ("2 gates; 10 needed to judge").
  - 9: loads are counted by bare skill name (`sdlc:sdlc` and `sdlc` are one row).
  - 10: a used plugin that is not in `installed_plugins.json` reads "not from a plugin install"; hook-only plugins are listed
    under "Active through hooks (not traced)", apart from "Installed, never loaded".
  - 11: covered by R3 and R4.
- R6. Text summary. `node hooks/sdlc.mjs board` prints the page path, then the four verdicts (status and sentence) and one
  line of numbers (sessions, cost eq, review rounds, gated→loaded %). The HTML holds no "No trace yet" text: the script
  writes it. An empty trace prints "No trace yet." to stdout.
- R7. On-hand skills per kind of work (owner's addition). For each repo map row the board lists, beside the required skill,
  the skills "on hand" for that work: every skill in the same `## Section` of `~/.agents/skills-library/INDEX.md` as any
  skill of that row, plus the row's optional `also: [skill names]` in sdlc.json, minus skills already required in that
  row. Capped at 12 names shown plus a count. The inventory counts them as tied ("on hand for <work>").
  `also` that is not a list of strings is ignored and reported by `configProblems`.
- R8. `configProblems` warns when `artifacts` or `debt` resolves outside the repo, existing or not
  (`debt: ../wattprint-nextjs/ROADMAP.md is outside this repo; another repo's file gets this repo's debt`).

## Requirements, batch B (hook)

- R9. A scoped round with a readable package and 0 code lines (only docs and tests) is Sonnet.
- R10. Default subagent model. On an Agent/Task call with no `model`, not `sdlc:reviewer`, not built-in `Explore`, `Plan`,
  `claude-code-guide`, `statusline-setup` or `fork`, whose definition (repo `.claude/agents/`, `~/.claude/agents/`, or the
  plugin's `agents/` for `plugin:name`) names no `model` other than `inherit`, the guard sets `model: sonnet` through
  `updatedInput`. `models` in sdlc.json still wins; a model in the call or the definition is kept.
- R11. Shell edits. After a Bash call, files it changed that map to an unloaded skill get a `gate` event (same shape as an
  edit gate, `via: "bash"`) and context asking to load the skill and re-check the change. The session state remembers it;
  at Stop, a gated skill still not loaded blocks Stop once with the skill names.
- R12. The edit gate's refusal and the Bash gate message name up to 5 on-hand skills (R7) as optional reads.
- R13. README, ARCHITECTURE and ROADMAP updated; five manifests and package.json at 0.7.5.

## Areas of concern

- Transcript shape: `usage` and `message.id` are Claude Code's; Codex, Gemini, Antigravity write no such file, so their
  cost stays "—". The board says so under the cost table.
- The main transcript tail between Stops can be several MB (tool results). Only lines containing `"usage"` are parsed.
- `ephemeral_1h_input_tokens` naming is from Claude Code 2.1.3xx transcripts on this machine; if absent the 1.25 fallback
  under-reports 1-hour writes.
- INDEX.md section parsing (R7) relies on `## Name (n)` headers and `- **name**:` items; any other format yields no on-hand
  skills, not an error.
- R10 reads agent definition files on every Agent call: one small `readFileSync` per call, no scan.
- R11 at Stop must not block twice for the same skill, and must not block in a session that bypasses permissions any more
  than verify does today (it follows verify's block-once rule).

## Not done here

Options E and F (implementer agent, smaller review packages) wait for the corrected board figures, as research section 6
says. Option A, C, H, S1 are settings on each machine.
