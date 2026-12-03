# Research: token cost and speed of sessions that use the sdlc plugin

Date: 2026-12-03. Status: research only, no change made. Its decisions become `intent.md` and `spec.md` once the
owner picks the options.

## 1. What was measured

"Input-equivalent" (eq) weighs every token by its price relative to plain input tokens:
- a cache read is 0.1;
- a cache write is 1.25 for a 5-minute cache and 2 for a 1-hour cache;
- an output token is 5.

The weights come from Anthropic's [pricing](https://platform.claude.com/docs/en/about-claude/pricing). Each figure is a
sum of the per-turn `usage` in the session transcripts on this machine.

| Session | Turns | Context at turn 1 | Largest context | Cost (eq) |
|---|---|---|---|---|
| This session, main (plugin work, 4 tasks) | 240 | 91,456 | 366,066 | about 7.8 M |
| This session, 8 subagents | 2 to 19 each | 3.8 k to 9.2 k | 136 k | about 1 M in total |
| Wattprint M4, main (one task) | 46 | 93,186 | 164,104 | 876 k |
| Wattprint M4, reviewer R1 (Opus) | 21 | 9,362 | 135,644 | 418 k |
| Wattprint M4, reviewer R2 (Opus, risky path) | 15 | 9,556 | 36,339 | 105 k |

What these rows show:

- **The main session dominates.** It is about 88% of this session's cost and 63% of M4's.
- **The fixed prefix is about 92 k tokens in every session.** That is the system prompt, tool definitions, skill
  list, MCP names and instructions, CLAUDE.md and hook context, read again on every turn. In M4 it accounts for about
  half of the main session's cost: 93 k × 46 turns × 0.1 = 430 k eq. Subagents start at only 4 k to 9 k.
- **Cost grows faster than turns.** Each turn reads the whole context again. This session averaged 225 k of context
  per turn, because the owner's auto-compact window is 400 k (`/autocompact` "auto" on a 1 M model). The default is
  near 400 k on 1 M models, per [model-config](https://code.claude.com/docs/en/model-config.md).
- **The board under-reports reviewer cost by about 3×.** It records the context size of the last turn, not the sum
  of all turns. For example, R1 here is 93,742 on the board against about 300 k eq measured.
- **Large tool results enter the main context and stay there.** This session had 296 tool results totalling 852 k
  characters. The largest single result was 118 k characters, about 30 k tokens, read on every later turn.
- **The hooks are not the bottleneck.**

  | Hook | Time |
  |---|---|
  | After-edit check | 83 to 165 ms median, 455 ms worst |
  | Stop `verify` in this repo | 51 s each, 6 runs, 5.2 min in total |
  | Stop `verify` in wattprint-agent | 46 s |
  | Stop `verify` in the other wattprint repos | 1 to 6 s |

- **The heaviest machine is another one.** The owner's colleague's machine, macOS with 73% of weekly quota, ran an
  800-turn main session, 25 subagents and one implementer of 322 turns. Its logs are not on this machine. Its
  figures come from that session's own report.

## 2. Platform facts that decide the options

From the official Claude Code docs:
[sub-agents](https://code.claude.com/docs/en/sub-agents.md), [hooks](https://code.claude.com/docs/en/hooks.md),
[prompt-caching](https://code.claude.com/docs/en/prompt-caching.md), [costs](https://code.claude.com/docs/en/costs.md),
[context-window](https://code.claude.com/docs/en/context-window.md) and [mcp](https://code.claude.com/docs/en/mcp.md).

- **Agent definitions** take `model`, `effort`, `maxTurns`, `omitClaudeMd`, `autoCompactWindow`, `tools` and
  `experimental.cacheTtl`. `maxTurns` is the only turn limit. No hook can stop a subagent after N turns.
- **Subagent model** comes first from the Agent call's `model`, then the definition, then
  `CLAUDE_CODE_SUBAGENT_MODEL` (a fallback only; `..._FORCE=1` overrides definitions), then the main model.
  - A general-purpose agent with no model therefore runs on the main session's model, usually Opus.
  - The owner's CLAUDE.md says the env var "forces every subagent to one model". That is true only with `_FORCE`.
  - The plugin's guard already sets `model` through `updatedInput` on Agent calls. The trace shows Sonnet reviews,
    so this works in practice.
- **Concurrency**: at least 20 subagents may run at once (`CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` changes it). There is
  no limit per session. The "at most 2" rule exists only in the owner's CLAUDE.md, on this machine.
- **Cache**:
  - The main session uses a 1-hour cache on a subscription. Its writes cost 2×, so it pays off after two reads.
  - Subagents use 5 minutes.
  - A subagent never reads the parent's cache. A fork does.
  - Changing the model, effort or MCP tools mid-session drops the cache.
- **Compaction** re-reads the whole history uncached if the cache has expired. It then re-injects skill bodies, up to
  25 k tokens.
- **MCP tool search** keeps only tool names and server instructions in context. Unused servers can be turned off per
  project with `/mcp` or `disabledMcpServers`.
- **The docs recommend**:
  - `/clear` between tasks;
  - Sonnet as the default model, with `model: haiku` for simple subagents;
  - lower `effort` for simple work;
  - CLAUDE.md under about 200 lines;
  - delegating verbose output;
  - turning off unused MCP servers;
  - `/usage` and `/context` to find the cost.

From practitioners. These are single-source figures, used for direction only:

- Agent teams use about 7× the tokens of one session
  ([openclawdc](https://openclawdc.com/blog/do-claude-code-subagents-burn-your-limit/)).
- Multi-agent runs use 3 to 10× the tokens of one session
  ([horadecodar](https://horadecodar.com.br/subagentes-claude-code/)). Adding agents trades main-window context for
  total volume ([Fowler, The Orchestrator's Tax](https://martinfowler.com/articles/orchestrator-tax.html)).
- One user's 722 subagent logs: a reviewer's first request had a median of 80 k tokens, mostly CLAUDE.md, against
  7.6 k for Explore ([Gravelle](https://dev.to/jgravelle/your-claude-code-subagents-pay-for-n98)). Here it is 9 k,
  because the CLAUDE.md files are small, 1 to 3 k tokens.
- Compact at task boundaries, near 60% of the window rather than at the limit
  ([SitePoint](https://www.sitepoint.com/claude-code-context-management/),
  [levelup](https://levelup.gitconnected.com/why-i-compact-my-ai-coding-agent-at-20-not-90-1a665c0c4e5d)).

## 3. Options, ranked by expected saving

The saving column applies the measurements above to a session like M4 or this one. "Who" says where the change
lives:
- **settings** is the owner's Claude Code settings, on each machine;
- **plugin** is this repo, and applies on every machine that installs it;
- **habit** is how sessions are run.

| # | Option | Who | Expected saving | Quality risk | Effort |
|---|---|---|---|---|---|
| A | Auto-compact window 400 k → 200 k (`/autocompact 200000`) | settings | Average context per turn roughly halves on long sessions: about 30 to 45% of a long main session | A compaction loses detail. Mitigated because the artifacts, `review.md` and git hold the state | 1 command per machine |
| B | `/clear` after each finished task (commit). The plugin's Stop hook says so when the context is over 150 k and the turn made a commit | plugin + habit | This session would have been 4 sessions. Each restarts at 92 k instead of carrying 250 k to 360 k: about 40 to 50% here | None: the state is in files | Small: read the last `usage` from the transcript at Stop |
| C | Shrink the fixed prefix (92 k): turn off connectors this project never uses, once per project with `disabledMcpServers`, and check `/context` for the rest | settings | Connector names and server instructions are about 10 k of the 92 k, so about 10% of an M4-sized main session. Most of the prefix is the host's system prompt and always-on tools, which settings cannot remove | None for coding work | Minutes, per machine |
| D | Default subagent model Sonnet: the guard sets `model: sonnet` on Agent calls with no model whose type has no model of its own; the R1 reviewer stays Opus | plugin | An Opus implementer becomes Sonnet: about 40% cheaper per token at current list prices (verify on the pricing page). This is the 322-turn agent's case | Sonnet on hard design work. Mitigated: the plan and the R1 review stay on Opus | Small: the guard already rewrites `model` |
| E | Ship an `sdlc:implementer` agent (Sonnet, `maxTurns` 60, `omitClaudeMd`, 5-minute cache), and have the skill send build delegation to it | plugin | Caps one runaway agent near 60 turns. A 322-turn run cost several times more than R1 | A capped agent stops mid-task. Its brief must name an exit condition, and the parent resumes it | Medium |
| F | Reviewer packages carry less: send the diff and rule cards, and let the reviewer Read the files it needs instead of inlining whole files. Cap R1 with `maxTurns` 30 | plugin | R1 grew to 136 k of context in 21 turns. Trimming the package by half cuts R1 by about 30 to 40% | The reviewer may miss context. It can still Read files | Medium |
| G | Fix the scoped round with 0 code lines that ran on Opus | plugin | One review round of about 20 to 40 k eq | None | Tiny |
| H | Cap concurrent subagents with `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=2` in the settings env | settings | Stops parallel fan-out, which the second machine's report blames | Slower wall-clock time on parallel work | 1 line per machine |
| I | Lower `effort` for routine turns (`high`, not `xhigh` or `max`); keep high effort for R1 and planning | settings / habit | Less thinking output, which costs 5× input. Size unknown, so measure it | Weaker reasoning on hard steps | 1 setting |
| J | Large tool output: read files with `offset`/`limit` and send logs and test output to `runner` (Haiku) | habit + skill text | The 118 k-character results here cost about 30 k tokens on each later turn | None | Skill text only |

What was rejected:

- **Turning off caching, or forcing a 5-minute cache on the main session.** The 1-hour cache wins whenever a turn
  comes more than 5 minutes after the last one, and that is the usual case for a person reviewing.
- **Dropping the R1 review or the review loop.** They caught real bugs: both of M4's Musts and the 0.7.0 Must. Their
  cost is 10 to 37% of a session, while one escaped bug costs a session.
- **`omitClaudeMd` on the reviewer.** Its prefix is already 9 k. The saving is about 1 to 3 k per turn, not worth
  losing the repo's rules.

## 4. Speed

| # | Option | Saving |
|---|---|---|
| S1 | Set `verifyFast` where `verify` is slow. In this repo, run the test files of the changed modules at Stop, and the full `npm test` once before handoff (the skill already asks for this). Do the same in wattprint-agent | About 45 s per Stop: 4 to 5 min in this session |
| S2 | B and A also make each turn faster, since a shorter context means less to process per request | Not measured |
| S3 | Parallel tool calls and fewer round trips: already the agent's default | Habit only |
| S4 | The hooks add 0.1 to 0.5 s per edit | Nothing to gain |

## 5. Plugin defects found in the wattprint trial and this session

1. **Shell edits skip the skill gate.** Edits made with `sed`, heredocs or scripts get only after-the-fact advice and
   no `gate` event, so M4 shows "gated 0". The bypass-permissions harness tells agents to edit through the shell.
   Fix: the after-Bash hook records a gate and asks for the skill to be loaded and the change re-checked. Stop blocks
   once if a gated skill is still not loaded.
2. **Agents cannot read the board.** An agent read the static "No trace yet" text and reported an empty board. Fix:
   `board` prints a short text summary, and the empty-state text is written only by the script.
3. **Board cost is wrong and partial.** Fix: sum the weighted usage of every turn. Record every subagent type, not
   only the reviewer. Show cost by agent type, plus the main session's cost per task.
4. **A scoped round with 0 code lines runs on Opus.** This is option G.
5. **`debt` pointing outside the repo is not warned.** wattprint-fastapi writes its debt into wattprint-nextjs.

### What the board itself reports (14 days, all repos, read from its data on 2026-12-03)

| Board says | What is behind it | Defect |
|---|---|---|
| 8 sessions | 4 of the 8 have only a `start` line, at 0 minutes, opened in pairs at the same minute (20:41, 02:23). They are not work sessions | 6. Sessions with no event after `start` inflate the count and fill the Sessions tab. They should be hidden and not counted |
| 9 reviews, 415,460 reviewer tokens | Two dispatches traced before 0.7.0 carry no id. Their two results come back as separate rounds marked `mode ?`, so 7 rounds count as 9. The results also carry the time of the Stop scan, not of the review | 7. Join an id-less dispatch to the next result of the same session and agent type. Date a result by the reviewer's last message |
| Review "good": 46,162 tokens per Must or Should issue | The tokens are last-turn context (defect 3). Weighted cost is about 3× higher: about 140 k eq per issue | 3. The verdict may change once the cost is right |
| Skills "warn": read 1 of 2 times | Only 2 gates in 14 days and 1 skill refusal, because shell edits are not gated (defect 1). A verdict on 2 samples is noise | 8. Below about 10 gates the verdict should be "not enough data" |
| Loads: `sdlc` 2 and `sdlc:sdlc` 4 | One skill under two names | 9. Group loads by the bare skill name |
| Plugins: `anthropic-skills` and `wattprint-expo` "not installed" | Desktop-app skills and repo skills are not in `installed_plugins.json`. Desktop plugins that never load a skill (engineering, design) cannot show as idle | 10. Say "not from a plugin install" instead of "not installed". List hook-only plugins (ponytail) under "Active through hooks (not traced)", not under "Installed, never loaded" |
| Scoped rounds: Sonnet 1, Opus 2 | One Opus round was the 0-line bug (defect 4). The other touched a risky path, which is correct | 4 |
| Verify p90 54.4 s, check p90 0.3 s | Matches section 4 | S1 |
| Nothing about the main session | The largest cost (63 to 88%) is invisible on the board | 11. Record each session's weighted main cost and its turn count at Stop, so the board can show cost per session and per task |

## 6. Recommendation

Do these now, outside the plugin, in a few minutes on each machine:
- A: `/autocompact 200000`;
- C: turn off unused connectors, then run `/context` once to see what is left of the 92 k;
- H: `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=2`;
- S1: set `verifyFast` in this repo and in wattprint-agent.

Then release one plugin version with B, D and G, and defects 1 to 11. Every change is small, and together they cover the
largest measured costs on every machine, including the colleague's. E and F come after, once the board's corrected
cost figures show how much implementers and R1 really cost. Without those figures their size would be a guess.

Expected result for a session like this one: about 50 to 65% less, almost all from A, B and C. The review loop is
unchanged.
