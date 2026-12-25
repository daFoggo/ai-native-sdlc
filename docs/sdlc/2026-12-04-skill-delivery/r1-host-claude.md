# R1: Claude Code host: what sdlc delivers today, the mechanisms available, and the gaps

Research only, 2026-12-04, plugin 0.7.8 (commit 3e4ccc2). V = VERIFIED (source given), U = UNVERIFIED.
Doc pages: code.claude.com/docs/en/{hooks,skills,memory,sub-agents,plugins-reference}. None of them shows a date.
All were fetched 2026-12-04. Some parts of the long pages came back as a model summary, not verbatim text. Those
claims are marked "(doc summary)" and count as weaker evidence.

## 1. What the plugin delivers today, by moment

| Moment | Hook / file | Content pushed or only named | Before or after the first edit | How an agent skips it |
|---|---|---|---|---|
| Session start, resume, clear, compact | SessionStart `start` (hooks/claude-codex.json:4-5) | Named only: one paragraph that names the `sdlc` skill, the stage skills, stack skills and the library INDEX path (sdlc.mjs:1243, 1323-1331, 1368-1378, 1386-1393) | Before | It is advice, so the model can ignore it. No hook checks that `sdlc` was invoked before an M/L edit. |
| First edit of a mapped file | PreToolUse `guard` → `skillGate` (sdlc.mjs:532-549) | Named, with the SKILL.md path. The skill text is never sent. | Before. The edit is refused once. | Retry the same edit. By design it passes (spec 2026-12-03-skill-gate req 3). Nothing checks that a load happened between the refusal and the retry. |
| Skill tool call | PreToolUse `guard` (sdlc.mjs:334-337) | Recorded only: a seen mark plus a trace `load` | n/a | n/a |
| After a file-tool edit | PostToolUse `check` (sdlc.mjs:820-850, 852-858) | Rule cards are pushed in full, but only when `rules` is on. That is non-Claude hosts only (sdlc.mjs:1524, `nativeRules: true` at 1401). The skill advice is named only. | After | The cards arrive after the write. On Claude the plugin relies on native rules (see §2). |
| After a shell, subagent or MCP call | PostToolUse `bash` (sdlc.mjs:915-962) | Check output plus skill advice, named only. Skipped when more than 20 files changed (sdlc.mjs:865, 955). | After | The advice comes after the write. Before the gate, 39 such messages led to 0 loads (skill-gate spec, "Problem"). |
| Stop | `verify` + `scanTranscript` | Nothing is delivered. It measures SKILL.md Reads after the fact (sdlc.mjs:593-608, 703). | After | n/a |
| On demand | `sdlc.mjs suggest <files>` (sdlc.mjs:1481) | Names skills, but only when an agent or human runs it | Either | Nothing calls it automatically. |

What decides which skills are named: the repo's curated `skills` list in sdlc.json. Without one, the stack map is
used: 12 stacks with 15 mappings (hooks/stacks.json, counted with node). A stack skill is named only when its
SKILL.md is on this machine (sdlc.mjs:497-498). V

Measured follow rate, from `node hooks/sdlc.mjs trace --all` on this machine today: 26 sessions, 6 skills gated, 1
loaded afterwards (17%). One session was gated on 4 skills and loaded 0. V. This is a small sample; the board itself
treats fewer than 10 gates as noise (board.mjs:13).

## 2. Claude Code mechanisms (from the official docs)

- Hook events: 34 in total. They include SessionStart, UserPromptSubmit, UserPromptExpansion, PreToolUse, PostToolUse, PostToolBatch, SubagentStart, SubagentStop, InstructionsLoaded, PreCompact, PostCompact and FileChanged. V (hooks, lifecycle table)
- `additionalContext` is accepted by SessionStart, SubagentStart, UserPromptSubmit, UserPromptExpansion, PreToolUse, PostToolUse, PostToolUseFailure, PostToolBatch, Stop, SubagentStop and PostModelSwitch. It is "wrapped in a system reminder", "inserted ... at the point where the hook fired", and for tool hooks "next to the tool result". V (hooks, "Add context for Claude")
- Size limit: additionalContext, systemMessage and plain stdout are each "capped at 10,000 characters". Longer output is saved to a file and replaced by "the file path and a preview of up to the first 2,000 characters". "Claude can read the file, but Claude Code doesn't ask it to". "No setting or environment variable" raises the cap. V (hooks, "JSON output")
- PreToolUse can return `allow`, `deny`, `ask` or `defer` (`defer` only with `-p`), plus `updatedInput` and `additionalContext`. When hooks disagree, deny > defer > ask > allow. V
- SubagentStart is context only, with no blocking. Its additionalContext is "added to the subagent's context at the start of its conversation". It has a matcher on agent type. V. The page lists the input fields as `agent_id` and `agent_type` (doc summary). U: whether that input carries the task prompt.
- UserPromptSubmit: plain stdout and additionalContext both become context, and it can block the prompt. The default timeout is 30 s. V
- SessionStart matchers are startup, resume, clear, compact and fork. V. Whether SessionStart output is re-injected automatically after compaction: the docs do not say (U). The plugin re-runs it on `compact` by matcher anyway (claude-codex.json:5). V
- `once: true` works only for hooks declared in skill frontmatter. `if:` (permission-rule syntax) works only on tool events. `async` hooks cannot block or steer. V (hooks, common fields)
- Skill frontmatter includes `paths`, `when_to_use`, `disable-model-invocation`, `user-invocable`, `context: fork`, `agent`, `model`, `effort` and `hooks` (doc summary). U: what a `paths` match does. The page says only "files that activate this skill" and never says whether a match loads the full text or only lists the skill. Test it live before the design depends on it.
- Skill listing budget: "1% of the model's context window". It can be overridden with `skillListingBudgetFraction` or `SLASH_COMMAND_TOOL_CHAR_BUDGET`. Each entry is cut at 1,536 characters of `description` + `when_to_use` (doc summary).
- After compaction: "re-attaches the most recent invocation of each skill ... first 5,000 tokens of each", within "a combined budget of 25,000 tokens", most recent first (doc summary). The `sdlc` SKILL.md is 17,682 characters (`wc -c`). V. That is about 4.4k tokens at 4 characters per token, so it probably fits (U).
- Nested `<subdir>/.claude/skills` load "the first time Claude reads or edits a file in that subdirectory". V (skills, monorepos)
- Rules: "A path-scoped rule loads when Claude uses the Read, Write, or Edit tool on a matching file". This is also true for `cat`/`head` through Bash. Rules without `paths` load at launch. V (memory). The docs name only `.claude/rules`.
- Subagents: the `skills:` frontmatter field means "The full skill content is injected, not only the description". The cap is 32 names (doc summary). Subagents do not inherit the skills the parent invoked (doc summary). Plugin agents ignore `hooks`, `mcpServers` and `permissionMode`, but `skills` is not on that list. V (sub-agents, scope note)
- Plugins can ship skills, commands, agents, hooks, .mcp.json, .lsp.json, output-styles, monitors and `bin/`. "A CLAUDE.md at the plugin root isn't loaded as context ... put them in a skill." V. Whether a plugin can ship rules or a settings.json: the docs do not say (U). The env vars are `CLAUDE_PLUGIN_ROOT`, `CLAUDE_PLUGIN_DATA` (kept across updates) and `CLAUDE_PROJECT_DIR`. V

## 3. Gaps

G1. The gate names skills but does not deliver them, and a blind retry clears it. In the trace, 1 of 6 gated skills was loaded. The text sits one Read away, yet the hook only names the path, even though PreToolUse can carry up to 10k characters of `additionalContext`. V (§1 and §2)
G2. Subagents get nothing at start. The plugin registers no SubagentStart hook (claude-codex.json has only SessionStart, PreToolUse, PostToolUse and Stop). V. Subagents do not inherit invoked skills (doc summary), so a subagent learns about a mapped skill only when the gate refuses its own first edit (sdlc.mjs:181 sets the agent from `agent_id`).
G3. Nothing routes on the task itself. There is no UserPromptSubmit hook. V. Stage skills (debug, plan) and the library are named once at start, never checked against the prompt, and never enforced. Work that edits no mapped file (debugging, docs, config, a new stack) gets no gate at all. V (`skillGate` acts only on `e.files` matched by the map, sdlc.mjs:532-534)
G4. `.agents/rules` cards never reach Claude. On Claude `rules` is false (sdlc.mjs:1524), so `checkFile` does not inject cards (sdlc.mjs:826). The docs name only `.claude/rules` for native loading. sdlc-init offers either folder (sdlc-init/SKILL.md:38). The code path is V. That Claude ignores `.agents/rules` is U; a live check is needed.
G5. On Gemini, Antigravity and Codex the rule cards come after the first write (PostToolUse `check`). Antigravity gets them even later, on the next PostInvocation (sdlc.mjs:1437-1457). V
G6. On non-Claude hosts the gate cannot see that a skill was loaded. Reads are parsed only from Claude's JSONL shape (`tool_use` named `Read`, sdlc.mjs:600-604). The Gemini and Antigravity guard matchers do not include a skill-activation tool (hooks/gemini.json, hooks.json). So the gate refuses once whatever the agent did, and the trace undercounts loads. The code is V. What those hosts' skill tools are called is U (ROADMAP.md:88 leaves it open).
G7. Compaction can drop a loaded skill while the gate's "seen" marks stay set. The marks are temp files per session (sdlc.mjs:804-816), and nothing clears them on SessionStart `compact`. A skill pushed out of the 25k re-attach budget is therefore never gated again. The code is V. That skills really are dropped follows the doc summary, so U.
G8. Some paths are specific to one machine's layout. `~/.agents/skills-library/INDEX.md`, `~/.agents/skills-map.json` and the library search path are hard-coded (sdlc.mjs:413, 468, 1306, 1324). A fresh user has no library, so there is no index line and only the 12 shipped stacks. The routing is global in code but only as good as what is on that machine. V
G9. Order is not measured. The trace logs gate and load events. The board computes a follow rate (board.mjs:32-35) but not "loaded before the first edit of the mapped area". Reads are only seen at Stop, so a mid-session regression is invisible until the session ends. V
G10. Advice after a shell write is too late, and it stops above 20 files (sdlc.mjs:865). Before the gate, advice after the write led to 0 loads out of 39 (skill-gate spec). V

## 4. Design recommendations and how to measure each

R1. Push, don't name: deliver the skill text in the refusal. When `skillGate` refuses, put the skill's SKILL.md in PreToolUse `additionalContext`, trimmed to 9,000 characters with a pointer to the rest. The total must stay under the 10,000-character cap, or the host turns it into a file path plus a 2,000-character preview. Mark the skill delivered at that point, so the retry passes with the content already in context. This fixes G1 and G6 on every host where the guard can add context. That is V for Claude; for Codex, Gemini and Antigravity it is U and needs a live check. Measure: the trace gains `ev:"deliver"`. Target: 100% of gates followed by a delivery. Compliance: an eval case per stack skill with one planted rule that only the skill states, with and without the plugin, 3 runs each. Today's 17% follow rate is the baseline.
R2. Add a SubagentStart hook that gives the subagent the start paragraph. Where the parent's mapped areas are known (touched files this session), also add their skills' summaries, capped at 10k characters. This fixes G2. Measure: the share of gates with `agent != main` (it should fall), and the reviewer eval (`e-reviewer`) must not regress.
R3. Add a UserPromptSubmit router. It is deterministic: keywords and stack tokens checked against each skill's `description` and `when_to_use` and the stack map. It names at most 3 skills with absolute paths, each once per session, and pushes a short excerpt (at most 2k characters) for the top match. No model call, so the 30 s timeout is safe. This fixes G3. Measure: per session, "skill loaded before the first edit" (new, see R6). Also run a/ trigger evals: a bug prompt must load the debug stage skill, 3/3.
R4. On Claude, inject `.agents/rules` cards at PreToolUse when no `.claude/rules` twin exists. Better still: have sdlc-init always write the card under `.claude/rules` and link the other hosts to it. This fixes G4. Measure: a fixture repo with only `.agents/rules`. A live Claude session must quote the card before the first edit (manual eval), and a hosts.test unit test covers the code path.
R5. Move rule-card delivery on all hosts from after the edit (PostToolUse) to before it (PreToolUse `additionalContext`, or `deny` with the card text on hosts that lack it). This fixes G5. Measure: the trace adds `card` events with a `before|after` tag. Target: 100% before. Then rerun `b-standards` and `b3-docs-missed` on Gemini and Antigravity.
R6. Make order the main metric: log `edit` events (first edit per mapped skill area) next to `gate`, `deliver` and `load`. The board then shows "loaded or delivered before the first edit". Read SKILL.md Reads at gate time too, as `readSkillNames` already does, not only at Stop. This fixes G9. Measure: the metric itself. Once 10 or more gates have been logged (the board's noise floor), compare one week before and one week after R1-R3.
R7. Clear the skill-seen marks on SessionStart `compact`. A gated area is then gated or delivered again after a compaction. This fixes G7. Measure: an eval with a forced `/compact` mid-task. The mapped rule must still hold after it.
R8. Make the library location configurable and global. Read the index paths from `CLAUDE_PLUGIN_DATA` or an sdlc.json/user setting. Default to host-native skill dirs. Have `doctor` report "no library, only N shipped stacks". This fixes G8. Measure: run `start` and `doctor` against an empty HOME in a unit test. The output must name only skills that exist.
R9. Keep a budget rule in code. Every hook output is assembled with a 9,500-character ceiling and truncated with an explicit "Read <path> for the rest". A unit test asserts the ceiling on all modes. Measure: the test, plus a trace field `chars`.
R10. Before relying on `paths:` in SKILL.md frontmatter, run one live probe on the current Claude Code: a skill with `paths`, a matching Read, and a check of whether the content arrives or only the listing entry does. If it loads the content natively, sdlc-init can emit `paths` and the gate becomes a fallback for the other hosts. Measure: the probe's transcript, recorded in evals/manual.

Not checked: what Codex, Gemini and Antigravity can return from their pre-tool hooks (left to the other hosts'
reports), and any doc change made after 2026-12-04.
