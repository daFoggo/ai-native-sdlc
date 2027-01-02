# Reference

Every setting, hook, command and host of the `sdlc` plugin. Start with the [README](../README.md).

- [sdlc.json](#sdlcjson)
- [Hooks](#hooks)
- [Skills](#skills)
- [Hosts](#hosts)
- [Commands](#commands)
- [What is stored](#what-is-stored)
- [Files in this repo](#files-in-this-repo)

## sdlc.json

The file lives in `.agents/` or `.claude/`; `.agents/` wins when both exist. Put machine-only values in
`sdlc.local.json` beside it and gitignore that file: its lists are added to the shared ones, its other values replace them. `delegated` counts only in the shared file.

Keys that start with `$`, `_` or `/` are comments. Session start reports any other key it does not know. A syntax error turns every rule off until it is
fixed, and each hook reports it. Patterns are
JavaScript regular expressions, and globs are relative to the repo root.

### Checks

| Key | Type | Effect |
|---|---|---|
| `verify` | command | The full check. Runs when the agent stops, if the session changed the repo. |
| `verifyFast` | command | Runs at Stop instead of `verify`, for at most 15 seconds. The agent is told to run `verify` itself before handoff. |
| `verifyFull` | `[{glob, run}]` | Slow checks that `verify` leaves out, such as browser tests. The agent runs those whose `glob` matches a changed file once the review is closed, before the first push, and names each one that did not run. No hook runs them. |
| `verifyTimeout` | seconds | Limit for `verify`. Default and maximum 540, shared by all repos of the session. |
| `verifyIgnore` | globs | Changes that need no verify run. Default: `**/*.md` and the artifacts folder. |
| `check` | `[{glob, run, fix?, cwd?, timeout?}]` | Commands run after a matching file changes. `fix` runs first and may rewrite the file, as a formatter does, so only what it leaves is reported. It skips files that are protected, staged, just committed, or tests in fix mode, and when `fix` runs out of time it is ended with all it started, and the file gets its text back; with less than a second left it does not start. `{file}` in `run` is one file; `{files}` is every matching file of the tool call, in one run. Default timeout 15 seconds for each command; all checks of one tool call share 15 seconds. |
| `pathPrepend` | folders | Added to the front of `PATH` for these commands. |

### Guards

| Key | Type | Effect |
|---|---|---|
| `protect` | `[{glob, reason, via?}]` | Paths the agent may not edit. `via` is a pattern for the shell commands that may write there; give it for a generated file, or each build is reported. |
| `denyBash` | `[{pattern, reason}]` | Shell commands the agent may not run. Quoted text is ignored, so a commit message may mention one. |
| `approve` | `[{glob or pattern, reason, preview?, cwd?, timeout?}]` | Edits (`glob`) or commands (`pattern`) that need your approval. `preview` is a command whose output is shown with the question; it gets 5 seconds, or `timeout` up to 10. Skipped when the session bypasses permission prompts. |
| `tests` | globs | Test files, read-only while [fix mode](#commands) is on. |
| `secrets` | `false` | Turns off the secret scan. It looks for private keys and for AWS, GitHub, Slack, Google and `sk-` API keys, and skips files git ignores. |

### Process

| Key | Type | Effect |
|---|---|---|
| `riskyPaths` | globs | New logic here needs an approved spec, whatever its size. A scoped review that touches one runs on Opus. |
| `delegated` | `["spec", "merge", "last-round"]` | What you hand over to the agent. See [below](#what-you-can-hand-over). Default: nothing. |
| `artifacts` | folder | Where specs, plans, reviews and `lessons.md` go. Default `docs/sdlc`. |
| `debt` | file | Where deferred work is listed. Default `docs/debt.md`. |
| `upstreams` | `[{repo, path?}]` | The repos this one is built from, such as its starter kit. When a lesson's cause lies in one, the agent [fixes it there](#faults-from-upstream). `repo` is `owner/name` or a URL. `path` is its probable clone, from the repo root; default `../<name>`. This plugin always counts, listed or not, except in its own repo. An entry in `sdlc.local.json` replaces the one with the same `repo`: put an absolute path only there. |
| `providers` | object | The skill for each role, or `"inline"` for none. See [Roles](#roles). |
| `models` | object | A model (`opus`, `sonnet`, `haiku` or `fable`) per subagent type. Claude Code only. An entry for `sdlc:reviewer` replaces the choice by round. |
| `scopedReviewLines` | number | The most changed code lines a scoped review may have to run on Sonnet. Default 60; `0` keeps every round on Opus. |

### What you can hand over

Each entry of `delegated` allows the agent one thing:

- **`spec`**: approve a spec after a fresh agent has read it. A spec nobody could read still comes to you.
- **`merge`**: push a branch, open a pull request, and merge it when its review is closed, the `verifyFull` checks are done and CI is green. Never push to the default branch. Without CI the pull request waits for you, and so does a change to what `approve` lists.
- **`last-round`**: have a Must that it fixed after round three reviewed once more.

Session start tells the agent what you handed over. These are instructions, not guards: no hook can see who approved something. The agent is told never to add an
entry without your word; put `sdlc.json` under `protect` if you want that enforced. Where your `CLAUDE.md` is stricter, it wins.

### Skill routing

| Key | Type | Effect |
|---|---|---|
| `skills` | `[{glob, skill}]` | Skills to read before editing a matching file. `glob` is a string or a list. A non-empty list replaces routing by stack. |
| `stacks` | `false` | Turns off routing by stack. |
| `routes` | `[{when, skills, repo?}]` or `false` | Skills to add when your message matches the pattern `when` (case-insensitive), in reading order. `@debug` and other `@role` names use `providers`. `false` turns off all routes, the shipped ones too. |

## Hooks

Hooks print nothing when all is well. Each refusal gives its reason.

| When | What runs |
|---|---|
| **Session start** | Points the agent to the process, the artifacts folder and the debt file. Names what you [handed over](#what-you-can-hand-over). Reports problems in `sdlc.json`. Once a day, deletes the plugin's own old [temp files](#what-is-stored). Without `sdlc.json`, names the skills for the stack and offers `sdlc-init` once. |
| **Your message** | Adds the text of the skills it matches, at most three. Shipped routes: a bug brings the `debug` role's skill, a diagram brings `diagram-design`. |
| **Before an edit** | Refuses `protect` paths, secrets, and tests in fix mode. Asks for `approve` paths. Holds the first edit of a file once if a skill or rule card for it has not been read, and hands over the text. |
| **Before a shell command** | Refuses `denyBash` matches and asks for `approve` matches, in Bash and in [PowerShell](#powershell). |
| **Before a subagent** (Claude Code) | Sets its model from `models`, or, for the reviewer, from the round. Refuses the `superpowers:subagent-driven-development` skill unless a `plan.md` was written in the last 24 hours or `providers.build` names it. |
| **After an edit** | Runs the matching `check` commands, each after its `fix`, and the secret scan, and hands back what failed. |
| **After a shell command, subagent or MCP tool** | Finds the files it changed and runs the same checks, up to 20 files. Reports protected paths and, in fix mode, tests that it changed. What a merge, cherry-pick, checkout or rebase brings in is no edit, and a file with conflict markers is not checked. |
| **When the agent stops** | Runs `verify`, then looks for the two things below. |

### PowerShell

Claude Code's PowerShell tool gets the same bans, questions and checks as Bash. Its quotes and comments are read by PowerShell's rules, `Set-Location` and its
aliases count as `cd`, and a string handed to another shell (`pwsh -Command "..."`, `cmd /c "..."`, `iex "..."`) is read as a command. Not seen: a
string piped to a shell (`"..." | iex`), a program called by a quoted name (`& 'npm' install`), a command inside `"$(...)"`, one put together from variables, `-EncodedCommand`, and a folder that only
a variable names. Files written by such a command are still checked afterwards.

### Verify at Stop

- It covers the repo the session was opened in, or each repo of a parent folder, when the session changed it. It skips a tree that already passed or changed only in `verifyIgnore` paths.
- A failure sends the agent back at most three times per user turn. On a host that does not say when a turn starts, the
  three count for the whole session.
- A second stop on the same failing tree is let through.
- A command that times out or cannot start gives a warning and does not hold the agent.

### Other reasons to hold at Stop

Each one sends the agent back once. Only the session's own reviews and the files it wrote count.

| Reason | When | Hosts |
|---|---|---|
| No review | A reviewer replied with no `Counts:` line, so the review did not happen | Claude Code |
| No proof | A PASS in the `## Proof` table of a `review.md` names no picture, and not what was run with its result. Rows that were there before the session are left alone | All |

A new `spec.md` that nobody but its author has read holds nothing: you get one line that says so, once nothing else holds the agent.
Antigravity has no way to show you a line, so nothing is said there. Specs marked `Status: lane M` are left out.

### Faults from upstream

When the cause of a mistake lies in a repo under [`upstreams`](#process), or in this plugin, the skill has the agent note it, finish the change at hand, and
then send a subagent to the upstream's own clone; at once only for a security fault or a loss of data. It works in a separate worktree and branch, by that repo's rules, and commits there. It never pushes, merges or
releases without your word, or `merge` under `delegated` in that repo; the final report lists the branches that wait for you, and the line in `lessons.md` names the branch:
`guard: tanstart-kit@fix/slow-page`. 

An upstream with no clone on this machine, or that you cannot write to, is left alone: the report names the fault. No hook checks any of
this. On a host without subagents the report holds the brief for a new session.

### What git brings in

Files that a merge, cherry-pick, checkout or rebase writes are not treated as the session's edits. Three commands still are, because
git records their result like any other edit: `git merge --squash` followed by `git commit`, `git cherry-pick -n` followed by `git commit`,
and `git restore --source=<branch>`. Expect a warning too many there. The same goes for a conflict without markers (a binary file, or one side deleted the file).

## Skills

### Roles

| Role | Default | Without that skill |
|---|---|---|
| `intent`, `spec` | `superpowers:brainstorming` | The agent asks, then fills in [spec.md](../skills/sdlc/templates/spec.md) |
| `plan` | `superpowers:writing-plans` | The agent fills in [plan.md](../skills/sdlc/templates/plan.md) |
| `build` | inline | The agent works through the plan |
| `style` | `ponytail:ponytail` | The repo's `CLAUDE.md` or `AGENTS.md` |
| `debug` | `superpowers:systematic-debugging` | Reproduce, failing test, root cause, fix |
| `review` | This plugin's reviewer | |
| `ui-new` | none | The repo's design docs |

`intent`, `spec`, `plan` and `build` skills run in lane L only; lanes S and M do those steps inline.

### Routing by stack

A repo with no `skills` list is routed by the stacks its manifests show, using skills already on your machine. The
shipped map is [hooks/stacks.json](../hooks/stacks.json). An entry in `~/.agents/skills-map.json` replaces the shipped
entry with the same `id`. This works in repos without `sdlc.json` too.

Routes for every repo on this machine go in `~/.sdlc/routes.json`, a list in the same form as `routes`. There,
`"repo": true` limits an entry to folders with an `sdlc.json`.

### How much text is added

A skill that fits is shown whole; one that does not is named, with its path, for the agent to read. The limits, in
characters:

| Where | Limit |
|---|---|
| Refusal in Claude Code | 40,000 |
| Refusal on other hosts, and advice after a tool | 9,000 |
| With your message | 9,800 |
| Total for one agent's context | 60,000 |

## Hosts

| | Claude Code | Codex | Antigravity | Gemini CLI |
|---|---|---|---|---|
| Edit and shell guards, checks, `verify` | Yes | Yes | Yes | Wired, not tested |
| `approve` | Asks you | Refuses, and tells the agent to ask you | Uses the normal permission prompt | Wired, not tested |
| Skills from your message | Yes | Yes | No | Wired, not tested |
| Checks after subagents and MCP tools | Yes | MCP tools only | No | No |
| Reviewer, spec reader, verifier | Shipped agents | A fresh subagent with the same instructions | Same as Codex | Same as Codex |
| Model set by review round | Yes | No | No | No |
| Hold for a review that did not run | Yes | No | No | No |

### Install on other hosts

**Codex**

```text
codex plugin marketplace add daFoggo/ai-native-sdlc
codex plugin add sdlc@ai-native-sdlc
```

Then run `/hooks` once in Codex to trust the hooks. Codex Cloud runs the skills but not the hooks, so CI is the only
gate there.

**Antigravity**

```text
agy plugin install https://github.com/daFoggo/ai-native-sdlc
```

A failed check reaches the agent just before its next model call. The snap build cannot find your `node`: copy it to
`~/snap/antigravity-cli/common/local/bin/node`, and keep repos out of hidden folders.

**Gemini CLI**

```text
gemini extensions install https://github.com/daFoggo/ai-native-sdlc
```

Then merge [hooks/gemini.json](../hooks/gemini.json) into the repo's `.gemini/settings.json`. This host has not been run
end to end.

**Windows.** The hooks find Git for Windows in its standard folders. If yours is elsewhere, add its `bin` folder to
`pathPrepend`.

## Commands

Run each as `node <plugin-root>/hooks/sdlc.mjs <command>`.

| Command | What it does |
|---|---|
| `doctor` | Checks every repo the plugin has seen for config problems, globs that match nothing, and missing skills or programs. Also names generated files without `via`, and lines of `CLAUDE.md` or `AGENTS.md` (in English) about approving and merging that `delegated` can hold. Changes nothing. In Claude Code: `/sdlc:doctor`. |
| `fix on`, `fix off` | Fix mode for the current repo: test files become read-only, so a bug is fixed in the code and not in its test. |
| `suggest <file...>` | Lists the skills mapped to these files. |
| `skills` | Lists installed skills that no stack maps. |
| `trace [--all \| <session>]` | Shows which skills were held for, loaded and added, in the latest session, the last five, or the one named. |

One script in `skills/sdlc/scripts/`, run inside a repo:

| Script | What it does |
|---|---|
| `review-package.mjs <base>` | Writes the change since `<base>`, and the rule cards that apply, to one file for the reviewer. `--since <snapshot>` packages only the fix; `--snapshot` marks a start on a dirty tree. |

## What is stored

Everything stays on your machine.

| File | Contents |
|---|---|
| `~/.sdlc/trace.jsonl` | One line per hook event: skills, refusals, check and verify times, review results, and token use and cost. Repos appear by folder name, and held edits by their path in the repo. It holds no code or prompts; a hook that fails logs its error message. Past 1 MB it moves to `trace.1.jsonl`. |
| `~/.sdlc/state.json` | Installed skill names, and the full paths of repos the plugin has seen or offered to set up, with the plugin version that last checked them |
| `sdlc-fix-mode` in the git folder | Present while fix mode is on |
| System temp folder | Files named `sdlc-...`: session state, and the review packages, which hold the full diff. Deleted after seven days; marks that a review or transcript was handled, after 60 |

Set `SDLC_HOME` to use another folder in place of your home folder. The plugin then also looks there for your skills and
Claude settings.

## Files in this repo

| Path | Purpose |
|---|---|
| `skills/sdlc/` | The process, its templates and scripts |
| `skills/sdlc-init/` | Sets up a repo |
| `claude/agents/` | The reviewer and spec reader (Opus) and the verifier (Sonnet) for Claude Code. Other hosts use `skills/sdlc/references/`. |
| `commands/` | `/sdlc:doctor` |
| `hooks/sdlc.mjs` | Every hook and command |
| `hooks/stacks.json`, `hooks/routes.json` | The shipped skill maps |
| `hooks/claude-codex.json`, `hooks.json`, `hooks/gemini.json` | Hook wiring for Claude Code and Codex, Antigravity, and Gemini CLI |
| `skills/sdlc/templates/ci/` | CI jobs a repo can copy: review of pull requests, agent evals, build triage |
| `evals/` | Tests of the plugin with real agents |
