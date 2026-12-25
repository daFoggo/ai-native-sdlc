# R2: Skill retrieval, activation and adherence research, plus Codex context hooks

Date: 2026-12-04. Research only. Tags: **V** = VERIFIED (I read the page, file or output; arXiv items marked "abs" were read from the abstract only). **U** = UNVERIFIED (search snippet or secondary source).

## 1. Short answer

- Most failures happen at selection, not at reading. Agents that choose skills themselves load the right ones about half the time, and wrong or extra skills in the pool reduce pass rates.
- Delivery that does not depend on the model choosing wins every time it was measured: pre-selected context the harness injects, or a short always-on index.
- Skills help only when they are focused. Long, numerous or self-generated skills fail.
- Instructions in skill or tool descriptions lose to the system prompt, project files and the user. Adherence is close to all-or-nothing per rule, so rules that matter need deterministic enforcement, not more prose.
- Skill graphs have mixed evidence. Explicit dependency edges help ordering and bundling; a typed knowledge graph lost to a plain hybrid ranker for recall.

## 2. Measured evidence: activation and selection

1. **Vercel, "AGENTS.md outperforms skills"** (27 Jan 2026) [V, https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals]
   - Next.js 16 API evals. Pass rates: baseline 53%, default skill 53%, skill with an explicit "use it" instruction 79%, compressed docs index in AGENTS.md 100%.
   - "In 56% of eval cases, the skill was never invoked." Explicit instructions raised triggering to "95%+".
   - "You MUST invoke the skill" made the agent read docs before it knew the project; "Explore project first, then invoke skill" did better.
   - The index was compressed from 40KB to 8KB with no loss. Caveat: the post names no model, harness or case count.
2. **"How Well Do Agentic Skills Work in the Wild"**, arXiv:2604.04323 (6 Apr 2026) [V, html partly read]
   - 84 SkillsBench tasks, 34,198-skill pool; Claude Opus 4.6 in Claude Code, plus Kimi K2.5 and Qwen3.5.
   - Claude pass rates: no skills 35.4; curated force-loaded 55.4; curated, agent selects 51.2; curated plus distractors 43.5; retrieved with curated in pool 40.1; retrieved without curated 38.4.
   - Only about 49% of Claude runs loaded all curated skills, about 31% with distractors (from a summary, U on exact numbers).
   - Query-specific refinement raised the retrieved setting from 40.1 to 48.2 and the load rate from 44.4 to 72.2; query-agnostic refinement barely helped (40.1 to 42.0).
   - Recall@5: direct semantic 47.0, agentic hybrid with skill content 65.5. For weaker models, retrieval without curated skills scored below no skills (Kimi 19.8 vs 21.8).
3. **SkillsBench**, arXiv:2602.12670 (v1 13 Feb 2026, v4 14 Jun 2026) [V abs; rest from a summary = U]
   - 87 tasks, 18 configs across Claude Code, Codex CLI, Gemini CLI and OpenHands. Curated skills raised the average pass rate from 33.9% to 50.5% (+16.6 pp; per config +4.1 to +25.7).
   - "Focused Skills with at most three modules outperform larger or exhaustive bundles" [V abs]. Self-generated skills hurt: Codex with GPT-5.5 lost 11.3 pp [U].
   - Lift by skills per task: 1 skill +18.0 pp, 2–3 +19.0, 4 or more +10.1 [U]. By length: "comprehensive" +0.7 pp vs "standard" +21.5 [U].
   - Invocation is not resolution: Codex invoked skills in 99.2% of trials but resolved 66.5% [U, Appendix K via snippet].
4. **SkillsBench audit**, arXiv:2611.33943 (25 Nov 2026) [V abs]
   - The lift is real: mean 15.3 pp once grader artifacts are removed (17.6 before), and no task shows a significant loss.
   - Gating skills on baseline failure showed no held-out gain. OpenHands silently injects 48 built-in skills, which confounds comparisons.
5. **Skill Roulette**, arXiv:2611.23266 [V abs]: a registered report with **no results yet**. It plans to measure invocation under different description wording, near-duplicates, pool size and task framing on Claude Code, Codex, OpenCode and Pi. Watch it; cite nothing yet.
6. **Scott Spence, Claude Code activation hooks** [U, snippets only; https://scottspence.com/posts/measuring-claude-code-skill-activation-with-sandboxed-evals]: a UserPromptSubmit hook forcing a YES/NO evaluation per skill reached 84% on Haiku 4.5 (42/50) and 100% on Sonnet 4.5 (22 cases), vs about 20–50% for self-selection. Small samples, older models.

## 3. Measured evidence: retrieval and skill graphs

1. **Comparative retrieval over 690 skills**, arXiv:2608.06196 (6 Aug 2026) [V abs]
   - A hybrid lexical plus dense ranker put the correct skill in the top 5 for 73.5% (±8.0) of queries.
   - Spending the same token budget on a typed knowledge graph was "significantly worse (-11.2 points, p = 0.0007)"; 98.6% of its edges joined skills the ranker had already surfaced together.
   - Queries written by skill authors overstated hit@5 "by up to 44 points", so evals need held-out real prompts.
2. **Graph-of-Skills**, arXiv:2604.05333 (v1 7 Apr 2026, v4 11 Sep 2026, EMNLP 2026) [V abs]
   - Dependency-aware bundles via reverse-aware PageRank. On SkillsBench with GPT-5.2 Codex: +7.0 reward (+25.6% relative) and 56.7% fewer tokens vs **loading the full library**; no plain-ranker comparison in the abstract.
   - Replacing reverse traversal with forward propagation cost 9.1 points: prerequisites matter for the bundle.
3. **CaSKG**, arXiv:2608.25500 (26 Aug 2026) [V abs]: beats Graph-of-Skills on ALFWorld and ScienceWorld. Embodied benchmarks, not coding; self-reported.
4. **Takeaway:** graphs earn their keep for **ordering and bundling prerequisites**, not first-hop recall. A cheap hybrid ranker is the baseline to beat.

## 4. Measured evidence: always-on context and adherence

1. **Evaluating AGENTS.md**, arXiv:2602.11988 (v3 29 Sep 2026; ICLR 2026 workshop) [V abs]: context files "do not generally improve task success rates" and raise cost by more than 20%. Their instructions "are well followed", but repository overviews "are not helpful". Keep always-on text to actionable minimum requirements and pointers.
2. **Harness-IF**, arXiv:2608.11727 (12 Aug 2026) [V abs]: 12 models, 642 rules, five instruction surfaces; rule accuracy 72.1–85.9%. Rules against the model's prior score 5.8 points lower on average. In conflicts, the system prompt, project files and user win "ahead of tool and skill descriptions".
3. **"Do They Do as They Are Told?"**, arXiv:2611.13709 (10 Nov 2026) [V abs]: adherence "splits sharply"; an instruction is followed consistently or never. Rates [U, snippet]: of 2,053 instructions, 54.4% always followed, 37.3% never.
4. **OctoBench**, arXiv:2601.10343 (Jan 2026) [V abs]: a systematic gap between solving the task and following the scaffold's rules. The claim that "skill constraints are the bottleneck" is [U].
5. **Takeaway:** a rule ignored in one run tends to be ignored in every run, and rewording rarely fixes it. Move it to a stronger surface (hook-injected, project file) or a deterministic check.

## 5. What each host supports for injecting or enforcing context

### Codex CLI

Source: official docs, now redirecting to learn.chatgpt.com/docs/{hooks.md, build-skills.md, agent-configuration/agents-md}; no page dates shown. All facts below are [V].

- **Events:** SessionStart, SessionEnd, PreToolUse, PermissionRequest, PostToolUse, PreCompact, PostCompact, UserPromptSubmit, SubagentStart, SubagentStop, Stop, Interrupt, PreModelRequest, PostModelRequest. Hooks are "enabled by default" (`[features] hooks = false` turns them off).
- **Context injection:** `hookSpecificOutput.additionalContext` on SessionStart (plain stdout too), UserPromptSubmit, PreToolUse, PostToolUse and SubagentStart. `systemMessage` is a UI warning the model does not see.
- **Size cap:** `additionalContextLimit` defaults to about 2,500 tokens; larger output spills to a temp file and the model gets a head-and-tail preview. Keep each injection small.
- **Enforcement:** PreToolUse can deny (`permissionDecision: "deny"` or exit 2); UserPromptSubmit can block the prompt; Stop with `decision: "block"` turns `reason` into a continuation prompt (the "you did not read X, do it now" lever); PostToolUse block replaces the tool result but does not undo the action.
- **Matchers:** regex on tool name, SessionStart source and subagent type; ignored for UserPromptSubmit and Stop.
- **Config and trust:** `hooks.json` or `[hooks]` in `config.toml`, at system, user (`$CODEX_HOME`) and project (`.codex/`, trusted projects only) level, or managed in `requirements.toml`. Plugins ship hooks via `hooks/hooks.json` or `plugin.json`. Non-managed hooks need a hash-keyed review in `/hooks`, and a changed script is skipped until re-trusted: friction on every plugin update.
- **Skills:**
  - Search paths: `.agents/skills` from the cwd up to the repo root, `$HOME/.agents/skills`, `/etc/codex/skills`, plus bundled system skills.
  - Codex lists only name, description and path up front, within 2% of the context window or 8,000 characters. Descriptions are shortened first, then skills dropped with a warning; `skills.max_context_tokens` raises the budget up to 10k tokens.
  - Explicit invocation: `$name` or `/skills`. `agents/openai.yaml` `policy.allow_implicit_invocation: false` limits a skill to explicit use. Duplicate names are not merged.
- **AGENTS.md:** global `~/.codex/AGENTS.override.md`, else `AGENTS.md`. Project files are read from the root down to the cwd, one per directory (`AGENTS.override.md`, then `AGENTS.md`, then `project_doc_fallback_filenames`), merged root-first with the closer file winning, capped by `project_doc_max_bytes` (32 KiB default).
- **This plugin today:** `.codex-plugin/plugin.json` points `hooks` at `hooks/claude-codex.json`, which registers SessionStart, PreToolUse, PostToolUse and Stop but **no UserPromptSubmit** [V, grep found no match in hooks/]. The library pointer at `hooks/sdlc.mjs:1323-1328` tells the agent to "Read INDEX.md, pick one to three": model self-selection, the weakest measured mode (section 2, item 2).

### Other hosts (for comparison)

- **Claude Code** [V, code.claude.com/docs/en/skills and /hooks; hooks page partly summarised = U on details]: the skill listing uses 1% of the context window, truncates each entry at 1,536 characters, and drops descriptions of the least-invoked skills first. `paths` globs activate a skill; `disable-model-invocation` removes it from automatic use. `additionalContext` works on SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Stop and more, capped at 10k characters.
- **Gemini CLI** [V, geminicli.com docs, updated Apr–Jun 2026]: pages carry the banner "Gemini CLI was replaced by Antigravity CLI on June 18th, 2026." Skill names and descriptions go into the system prompt; `activate_skill` asks for consent. Hooks: SessionStart injects context, BeforeAgent can block or add context, BeforeTool can deny. `context.fileName` can include AGENTS.md.
- **Antigravity** [V, antigravity.google/docs/{skills,rules,hooks}, no dates shown]:
  - Skills are listed every turn within a shared 20k-token customization budget; recommended description length is at most 1,024 characters.
  - Rules support the triggers `always_on`, `model_decision`, `glob` and `manual`; AGENTS.md and GEMINI.md are always active.
  - Hooks: SessionStart, PreToolUse, PostToolUse, PreInvocation, PostInvocation, Stop. SessionStart and PreInvocation inject via `injectSteps`; PreToolUse can deny; Stop can force continuation.
  - Risk: `hooks/gemini.json` targets `~/.gemini/extensions/...` [V file]; whether that still loads under Antigravity CLI is [U] (see r3).

**Common denominator across all four hosts:** a session-start injection, a per-turn injection (UserPromptSubmit, BeforeAgent or PreInvocation), a pre-tool deny, a stop-continue, and AGENTS.md read always-on.

## 6. What failed or is weak

- Relying on the model to discover skills: 56% of Vercel's cases never invoked the skill, and agent-selected retrieval scored near the no-skill baseline.
- Big catalogs plus distractors (pass rate 51.2 → 43.5).
- Long or "comprehensive" skills (about 0 lift) and self-generated skills (negative lift).
- Repository overviews in always-on files: no gain and +20% cost.
- Typed knowledge graphs for recall (−11.2 points vs a hybrid ranker).
- "MUST invoke" wording that reorders work badly, and gating skills on baseline failure (no held-out gain).

## 7. Design recommendations (global, host-agnostic), with how to measure each

Primary metric for all of these: **need-recall**, the share of a task's required skills that are Read before the first edit.

1. **Harness-side retrieval on every prompt instead of model self-selection.** A per-turn hook (UserPromptSubmit on Claude Code and Codex, BeforeAgent on Gemini, PreInvocation on Antigravity) runs a zero-dependency BM25 ranker over INDEX.md entries, installed skill descriptions, and the repo's rule-card globs for paths named in the prompt. It injects the top ≤3 as `name | path | one-line why`, under 1,500 characters so it fits Codex's ~2,500-token cap. Leave dense embeddings out until BM25 misses are measured.
   - Measure: need-recall per task and pass rate vs today's "read INDEX, pick 1-3" line (A/B on the same tasks, 3 trials each).
2. **Order-aware wording.** The injected text says "explore the files you will touch, then Read these skills, then edit", not "MUST invoke first" (Vercel's wording result).
   - Measure: the share of runs where the SKILL.md Read comes before the first Edit or Write, from the PostToolUse log the plugin already has.
3. **Explicit `requires:` edges in skill frontmatter, not a knowledge graph.** When a ranked skill has prerequisites, inject them as a reverse-ordered bundle (the Graph-of-Skills ablation shows prerequisites matter), capped at 3 skills (SkillsBench lift drops at 4 or more).
   - Measure: bundle co-recall and order violations against the flat top-3 baseline.
4. **Keep the always-on surface to a compressed index.** AGENTS.md or the SessionStart text carries only a pipe-delimited map (domain → skill path, like Vercel's 8KB index) and hard rules. No overviews.
   - Measure: SessionStart and AGENTS.md bytes (a budget test fails above a cap), and cost per task vs the current text.
5. **Treat rules as switches and enforce the ones that matter.** A rule seen ignored in two runs moves out of skill text into a hook: PreToolUse deny, or an `additionalContext` reminder on the first edit in a matching glob. Stop with `decision: block` fires when a required skill or rule card was never Read for the touched paths.
   - Measure: rule-violation rate per rule from the existing check and verify hooks, before and after the move.
6. **Keep the visible catalog small and distinct.** Keep host-listed skills few: hide most catalog skills via `allow_implicit_invocation: false` or `disable-model-invocation` so only retrieval reaches them. Keep descriptions under 1,024 characters and lint near-duplicate descriptions for lexical overlap above a threshold.
   - Measure: distractor-load rate (non-needed skills Read per task) and host truncation warnings.
7. **Build the eval set from real prompts.** Use about 30 held-out real prompts (author-written prompts overstate hit@5 by up to 44 points), each with its required skill set and order. Run Claude Code, Codex and Antigravity, 3 trials each, logging Reads through the plugin's own hooks, and report need-recall, order rate, pass rate and tokens.
   - Ship a change only if need-recall rises with no pass-rate or cost regression.

Not covered: full texts of the Harness-IF, OctoBench and adherence papers (abstracts only), Codex hook behaviour inside subagents, and Antigravity workflows.
