# ai-native-sdlc

`sdlc` is a plugin for coding agents (Claude Code, Codex, Antigravity, Gemini CLI). It does two jobs in a repo:

1. **It gives the agent a process.** The `sdlc` skill sorts each change into a lane by size and risk. It names the
   artifacts each lane writes (spec, plan), and it runs a review loop with a fresh reviewer, at most three
   rounds. It follows the [AI-Native SDLC Playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook).
2. **It enforces the repo's own rules with hooks.** The rules come from the repo: lint, tests, protected paths and
   commands that need approval. The hooks run the repo's checks after every edit and its verify command when the agent
   stops. They refuse edits the repo forbids, and they make the agent read the skills mapped to a file before it edits
   that file.

Most rules come from the repo. A repo opts in with an `sdlc.json` that lists its checks, and the `sdlc-init` skill
writes that file from the repo's docs. The plugin adds three rules of its own: a scan for secrets in new content (on by
default), skill routing by stack in repos with no `skills` list, and a gate on subagent-driven builds outside lane L.

## What happens in a session

| When | What the plugin does |
|---|---|
| Session start | Tells the agent the repo follows the `sdlc` skill, and names the artifacts folder, the debt file and the skills for each stage. It reports problems in `sdlc.json`, and names the mistakes made more than once that nothing stops yet. In a repo without one, it names the skills for the detected stack and offers `sdlc-init` once. |
| On your request | Matches it against routes (shipped: a bug brings the `debug` stage skill, a diagram brings `diagram-design`; add your own with `routes`, or for every folder on this machine in `~/.sdlc/routes.json`, a list of the same entries) and puts the matching skills' text into context, in order, once. Claude Code, Codex, Gemini CLI. |
| Before an edit or a shell command | Refuses edits to `protect` paths, secrets written into a tracked file, test edits while fix mode is on, and shell commands that match `denyBash`. It asks you before an edit or command that matches `approve`. It refuses the first edit of a file once if the agent has not loaded a skill mapped to that file; the refusal carries the skill's text (up to 40,000 characters in a Claude Code refusal, 9,000 elsewhere; one that does not fit is given as a path to Read, as is everything after 60,000 characters in one agent's context) and the rule cards the host would not load before the write. It refuses `superpowers:subagent-driven-development` unless a lane L `plan.md` was written in the last 24 hours, or `providers.build` names it. |
| After an edit | Runs the `check` commands that match the edited file. It is silent when they pass and hands the output back when they fail. |
| After a shell command, subagent or MCP tool | Runs the same checks on the files the tool changed, so a `sed` or a subagent cannot skip them. |
| When the agent stops | Runs `verify` in each repo the session changed. If it fails, the agent cannot stop and must fix it, at most three times per user turn and repo. After that it only warns. On a host that does not say when a turn starts, the three count for the whole session. A tree that has not changed since the last green run, or that changed only docs, is not run again. |
| When the agent stops after a full review that found something (Claude Code) | Holds it once to add a line per kind of mistake to `lessons.md` in the artifacts folder. A kind met twice with no guard holds it once more, for a type, a lint rule or a test that stops it. |
| When the agent stops with a spec nobody else read, or a reviewed change with no proof | Holds it once per spec: first for a `## Fresh read` by a new agent before the user approves, later for a `## Proof` table (PASS, FAIL or NOT RUN per requirement, with evidence) in `review.md`. A `Status: lane M` spec is left alone. The proof hold is Claude Code only. |
| When the agent stops after a reviewer reply with no `Counts:` line (Claude Code) | Holds it once per run: that review did not happen. The agent sends it once more, and tells the user if that fails too. |
| When a reviewer is dispatched | Picks the reviewer's model from the round: Opus for the full round, Sonnet for a small scoped round. |

Each refusal says why. A refusal from a repo rule quotes that rule's `reason`.

## Install

| Host | Install | Notes |
|---|---|---|
| Claude Code | `/plugin marketplace add daFoggo/ai-native-sdlc`, then `/plugin install sdlc@ai-native-sdlc` | Everything in this README works. |
| Codex (CLI, desktop) | `codex plugin marketplace add daFoggo/ai-native-sdlc`, then `codex plugin add sdlc@ai-native-sdlc`. Trust the hooks once with `/hooks`. | Same hooks as Claude Code. Codex plugins cannot ship an agent file, so the skill starts a fresh subagent with [references/reviewer.md](skills/sdlc/references/reviewer.md). Codex Cloud runs skills but not hooks. |
| Antigravity | `agy plugin install https://github.com/daFoggo/ai-native-sdlc` | Hooks come from `hooks.json`. A failed check is held and handed over before the next model call, because Antigravity's after-tool hook cannot reply. The snap build cannot find `node`: copy it to `~/snap/antigravity-cli/common/local/bin/node`. |
| Gemini CLI | `gemini extensions install https://github.com/daFoggo/ai-native-sdlc`, then merge `hooks/gemini.json` into `.gemini/settings.json` | Not yet run end to end. |

Requirements:
- Node 22.5 or later.
- `git` and `bash` on `PATH`. On Windows, install Git for Windows: the hooks find its `bash.exe` in the standard
  folders. For a custom location, add its `bin` folder to `pathPrepend`.

## Set up a repo

Run the `sdlc-init` skill in the repo. It reads the repo's docs and conventions, turns each rule a machine can check
into a lint rule or script, writes rule cards for the rest, and writes `sdlc.json` and `REVIEW.md`.

Without `sdlc.json`, the plugin only routes skills. Session start names the skills for the repo's stack, and the
first edit of a matching file asks the agent to load them. The stacks and their skills are in
[hooks/stacks.json](hooks/stacks.json). Your own entries in `~/.agents/skills-map.json` replace an entry with the
same `id`. No check, verify or secret scan runs.

## The process

The [sdlc skill](skills/sdlc/SKILL.md) holds the full process. In short:

| Lane | For | Steps |
|---|---|---|
| S | Copy, config, styling, a rename: no new logic | Edit. The hooks check it. No review. |
| M | A feature or fix in one area | Short spec and plan in chat, build, verify, review loop |
| L | Several modules or a new subsystem | `spec.md`, which you approve, then `plan.md`, build, verify and review together, fixes |

You approve once, at the spec. New logic in a `riskyPaths` file inside one area stays lane M, with a saved spec you approve first.

New logic is never lane S, however short the change.

The review loop has at most three rounds. R1 reviews the whole change. R2 and R3 review only the fixes for open
findings. A fourth round is not allowed: anything still open goes to you with the agent's rulings. Each stage can
use another skill, set in `providers`. The defaults are `superpowers:brainstorming` for intent and spec,
`superpowers:writing-plans` for the plan, and `superpowers:systematic-debugging` for bugs.

[docs/workflow.html](docs/workflow.html) draws the whole process: open it in a browser.

### Hand over a big goal

To have the agent work through several items while you are away, use `/goal` from Claude Code. After each turn a small
model checks your end condition and sends the agent back to work until it holds. The plugin has no mode of its own for
this. Say what you want done and the agent writes the line for you to paste, or fill in this one:

```text
/goal Every item is done, each with its own commit, its review closed and the tests shown passing on the final tree; or it is written down as blocked, with the reason. Stop after 200 turns.
Items: (1) ... (2) ... (3) ...
I am away and will not answer. Decide everything yourself, including approving the specs. Treat each item as its own change and commit it when its review is closed. If one gets stuck, write down why and go on to the next. Do not push. End with a report of what was done, what you decided for me and what is blocked.
```

Use the auto permission mode: with permission prompts bypassed, `approve` rules do not stop anything. In the other
modes a command under `approve` waits for you, so leave such work out of the goal. Keep the computer awake.

## `sdlc.json` reference

The file lives in `.agents/` or `.claude/`, and `.agents/` wins when both exist. An `sdlc.local.json` beside it holds
machine-only overrides: its lists are appended and its other values replace the shared ones. Keys that start with
`$`, `_` or `/` are comments. Session start reports any other key it does not know.

| Key | Type | Effect |
|---|---|---|
| `verify` | command | Full check run when the agent stops. |
| `verifyFast` | command | Quick check run at Stop instead of `verify`, at most 15 s. The agent still runs `verify` before handoff. |
| `verifyTimeout` | seconds | Time limit for `verify`. Default 540. |
| `verifyIgnore` | globs | Changes that do not need a verify run. Default `**/*.md` and the artifacts folder. |
| `check` | `[{glob, run, cwd?, timeout?}]` | Commands run after an edit of a matching file. `{file}` in `run` becomes the file's path. Default timeout 15 s; all checks of one edit share 15 s. |
| `protect` | `[{glob, reason, via?}]` | Paths the agent may not edit. `via` is a regex of commands that may write there, such as a generator. |
| `tests` | globs | Test files. They are read-only while fix mode is on. |
| `denyBash` | `[{pattern, reason}]` | Shell commands the agent may not run (regex). |
| `approve` | `[{glob or pattern, reason, preview?}]` | Edits (`glob`) or commands (`pattern`) that need your approval. `preview` is a command whose output is shown with the question. Not asked in a session that bypasses permission prompts. |
| `riskyPaths` | globs | New logic here needs a spec you approve before the build, whatever its size. A scoped review that touches one runs on Opus. |
| `skills` | `[{glob, skill, label?}]` | Skills the agent must load before it edits a matching file. `glob` is a string or a list. `label` names the work in a few English words for the board. A non-empty list replaces stack routing. |
| `stacks` | `false` | Turns off stack routing when there is no `skills` list. |
| `routes` | `[{when, skills, repo?}]` or `false` | Skills delivered when your request matches `when` (a case-insensitive regex), in reading order, at most 3. `@debug` and other `@role` names resolve through `providers`. `false` turns off all routes, shipped ones too. |
| `secrets` | `false` | Turns off the secret scan. |
| `providers` | object | The skill for each role: `intent`, `spec`, `plan`, `build`, `style`, `review`, `debug`, `ui-new`. The defaults are in the [sdlc skill](skills/sdlc/SKILL.md). |
| `models` | object | A model (`opus`, `sonnet`, `haiku`, `fable`) per subagent type. A `sdlc:reviewer` entry replaces the round-based choice. |
| `scopedReviewLines` | number | A scoped round with at most this many changed code lines runs on Sonnet. Default 60; `0` makes every round Opus. |
| `artifacts` | folder | Where lane L artifacts go. Default `docs/work`. |
| `debt` | file | Where deferred work is listed. Default `docs/debt.md`. |
| `pathPrepend` | folders | Added to `PATH` for checks and verify. |

Example:

```json
{
  "verify": "npm test",
  "check": [{ "glob": "src/**/*.ts", "run": "npx eslint {file}" }],
  "protect": [{ "glob": "src/generated/**", "reason": "generated by npm run codegen", "via": "codegen" }],
  "denyBash": [{ "pattern": "npm install", "reason": "this repo uses pnpm" }],
  "approve": [{ "glob": "migrations/**", "reason": "migrations need the owner" }],
  "skills": [{ "glob": "src/**/*.tsx", "skill": "vercel-react-best-practices", "label": "Edit React components" }]
}
```

## Commands

On Claude Code, `/sdlc:board [repo]` builds the board and opens it. Everything else is a mode of
`node <plugin-root>/hooks/sdlc.mjs`:

| Mode | What it does |
|---|---|
| `board [repo] [--open]` | Writes `~/.sdlc/board.html` and prints its path. The page opens on `repo`, else on the repo of the current folder, else on all repos. `--open` opens it in your browser. |
| `trace [--all \| <session>]` | Prints the skills gated, loaded and delivered, and the characters put in context, in the latest session, a named one, or the last five. |
| `suggest <file...>` | Prints the skills mapped to these files. |
| `skills` | Lists installed skills that no stack map names. |
| `doctor` | Checks every repo the plugin has seen for a stale `sdlc.json` and hooks that cannot run: a `node` that does not start there, mapped skills that are not installed, globs that match no file, programs in `verify` and `check` that are not found, and the config problems session start reports. A repo whose folder is gone is listed as not found. Changes nothing. Claude Code: `/sdlc:doctor`. Session start also runs the skill and glob checks, once per repo after the plugin version changes. |
| `fix on \| off` | Turns fix mode on or off for the repo: test files become read-only, so a bug is fixed in the code, not in its test. |

The `sdlc` skill also ships two scripts. [review-package.mjs](skills/sdlc/scripts/review-package.mjs) writes the
change since a base commit, with the rule cards that bind it, into one file for the reviewer.
[metrics.mjs](skills/sdlc/scripts/metrics.mjs) prints process indicators from git history, such as the time from
spec to plan and how often the plan changed during the build.

## The board

The board is one HTML file that answers four questions about the last 14 days, comparing this week with last week:

- Are skills used? It shows which skills the hook asked for, which the agent then loaded, and which map entries name
  a skill that is not installed.
- Is review worth its cost? It shows each reviewer run with its model, tokens, time and findings.
- Is the plugin in the way? It shows refusals by kind, how often verify kept the agent from stopping, and how long
  checks and verify took.
- Are installed plugins used? It shows the plugins whose skills no session loaded.

The Overview tab leads with a verdict chip per question, three tiles with a 14-day trend, what to fix next, and a
chart of the last 14 days (cost, review rounds, refusals, sessions); the other tabs hold the detail. Charts use
[uPlot](https://github.com/leeoniya/uPlot) 1.6.32 (MIT), vendored in `hooks/vendor/` and inlined, so the page stays one
file.

A hook error from before the last plugin update in the window is taken as fixed and not shown. It shows again if the
new version hits it.

It covers every repo on the machine, with a repo filter. It makes no network request and runs nothing in the
background, so run it again for fresh numbers. It suggests changes but never changes a file.

Next to each map row the board lists skills "on hand" for that work, taken from `~/.agents/skills-library/INDEX.md`.
Tag lines there `- **name** [P1]: when` or `[P2]` and a row shows its `also` skills and at most three P1 names, then a
count; with no tags it shows the first twelve of the section.

## What the plugin stores

All of it is on your machine.

| File | Contents |
|---|---|
| `~/.sdlc/trace.jsonl` | One line per event: session start, skill gated, loaded or delivered, refusal kind, check and verify times, review dispatch and result. Each line names the repo by folder name only. No code, prompt, transcript text or command output. Past 1 MB it moves to `trace.1.jsonl`. |
| `~/.sdlc/state.json` | Installed skills seen at the last session start, the absolute path of each repo with an `sdlc.json`, and the absolute paths of repos already offered `sdlc-init`. |
| `~/.sdlc/board.html` | The board. |
| `<gitdir>/sdlc-fix-mode` | Present while fix mode is on. |
| System temp folder | Per-session state for verify and markers, and the review packages. A review package holds the full diff. |

Set `SDLC_HOME` to keep `~/.sdlc` somewhere else.

## What is inside

| Path | Purpose |
|---|---|
| `skills/sdlc` | The process: lanes, artifacts and their templates, the review loop, the definition of done |
| `skills/sdlc-init` | Sets a repo up: checks, rule cards, review policy, `sdlc.json` |
| `claude/agents/reviewer.md` | The fresh-context reviewer (Opus at medium effort, read-only) |
| `claude/agents/spec-reader.md` | Reads the spec once before it is approved: what it means, what is false, what it leaves open (Opus at medium effort, read-only) |
| `claude/agents/verifier.md` | Checks the behavior of lane L and `riskyPaths` changes through the app, API or CLI, alongside R1 (Sonnet at medium effort, changes nothing) |
| `commands/board.md` | `/sdlc:board` |
| `commands/doctor.md` | `/sdlc:doctor` |
| `hooks/sdlc.mjs` | Every hook and every CLI mode |
| `hooks/board.mjs`, `hooks/board.html` | The board |
| `hooks/stacks.json` | Stack detection and the skills for each stack |
| `hooks/claude-codex.json`, `hooks.json`, `hooks/gemini.json` | Hook wiring for Claude Code and Codex, Antigravity, and Gemini CLI |
| `evals/` | Behavior tests of the plugin with real agents; results in [evals/RESULTS.md](evals/RESULTS.md) |

## Development

```
npm test
```

This repo follows its own process: [.claude/sdlc.json](.claude/sdlc.json) sets `npm test` as the verify command.

A session runs the hooks of the installed plugin, not of this checkout. To try a hook change before you release it,
pipe a payload into the checkout's script:

```
echo '{"tool_name":"Edit","tool_input":{"file_path":"<abs path>"},"cwd":"<repo>","session_id":"dev"}' | node hooks/sdlc.mjs guard
```

Bump the version in all five manifests (`package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`,
`.antigravity-plugin/plugin.json`, `gemini-extension.json`) with every pushed change to hooks or skills. Plugin
updates compare versions, so a change pushed under the installed version never arrives.

MIT license.
