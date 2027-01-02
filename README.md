<img src="assets/icon.png" alt="" width="72">

# sdlc

**A development process for coding agents, with hooks that hold them to your repo's own rules.**

Agents skip tests, miss the rules in your docs, and call work done before it is. This plugin gives them a process to
follow, from request to handoff, and checks what they do along the way:

- **You approve once, before the build.** Large or risky changes start with a written spec. A second agent that has not
  seen the conversation reads it first, so a misreading shows up before any code exists.
- **Someone else reviews.** Changes with new logic go to a reviewer with a fresh context, for at most three rounds.
- **Your rules are enforced, not only suggested.** Hooks refuse forbidden edits and commands, check each edited file, and
  run your test command before the agent finishes.
- **The handoff shows proof.** Large or risky changes that somebody can use come back with PASS, FAIL or NOT RUN for each
  requirement, and what was run to find out.
- **Screens are compared with your design.** When the repo names a design reference, the agent puts pictures of each screen beside it
  while building, and the reviewer sees them.
- **Mistakes are remembered.** They are recorded in the repo, and one that comes back gets a type, a lint rule or a test
  to stop it. When the cause is in your starter kit or in this plugin, and you have a clone you can write to, a subagent
  fixes it there on a new branch, after the change at hand, and leaves the push to you.

It runs in Claude Code, Codex, Antigravity and Gemini CLI. Claude Code has every feature; see
[what differs on the other hosts](docs/REFERENCE.md#hosts). The process follows the
[AI-Native SDLC Playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook).

## Quick start

You need Node 26 or later, `git` and `bash`. On Windows, Git for Windows provides `bash`.

**1. Install the plugin.** In Claude Code:

```text
/plugin marketplace add daFoggo/ai-native-sdlc
/plugin install sdlc@ai-native-sdlc
```

For Codex, Antigravity and Gemini CLI, see [Install on other hosts](docs/REFERENCE.md#install-on-other-hosts).

**2. Set up your repo.** Open it and ask the agent:

```text
Set up sdlc in this repo
```

The `sdlc-init` skill reads your docs, lint config and CI, turns the rules it finds into checks, and writes `sdlc.json`.
Review what it changed and commit it.

**3. Work as usual.** Ask for a change in plain words. The agent picks the lane and says why; you can overrule it.

By default the process also uses skills from two other plugins, `superpowers` (spec, plan, debugging) and `ponytail`
(code style). They are optional: without them the agent does those steps from this plugin's own instructions.

## How a change moves

```mermaid
flowchart LR
    R([Your request]) --> L{Lane?}
    L -->|S: no new logic| E[Edit] --> C[Hooks check it] --> D([Done])
    L -->|M: one area| P[Short spec and<br/>plan in chat] --> B[Build,<br/>tests first]
    L -->|L, or M on<br/>a risky path| S[Write spec.md] --> F[Fresh agent<br/>reads it] --> A{{You approve}} --> B
    B --> V[Review, and a trial run<br/>for large or risky changes] --> X[Fix, and re-review what was serious,<br/>3 rounds at most] --> H([Handoff])
```

| Lane | For | What you get |
|---|---|---|
| **S** | Copy, config, styling, a rename | The edit, checked by the hooks. No review. |
| **M** | A feature or fix in one area | A short spec and plan in chat, tests, a review |
| **L** | Several modules, or a new subsystem | `spec.md` for you to approve, `plan.md`, tests, a review and a trial run |

- New logic is never lane S, however short it is.
- New logic in a path you list as risky (auth, money, migrations) needs a spec you approve, even in lane M.
- What is still open after round three goes to you, unless you handed over one more round (`last-round`, below).
- The agent commits, pushes and merges only when you ask.
- You can hand over three of these decisions for good: `"delegated": ["spec", "merge", "last-round"]` in `sdlc.json`. See [what each allows](docs/REFERENCE.md#what-you-can-hand-over).
- Before a release, two fresh agents audit the whole repo once, for what no single change shows.

For the full picture, open [docs/workflow.html](docs/workflow.html) in a browser. The rules the agent follows are in
[skills/sdlc/SKILL.md](skills/sdlc/SKILL.md).

## What the hooks enforce

You decide most of this in `sdlc.json`:

```json
{
  "verify": "pnpm test",
  "check": [{ "glob": "src/**/*.ts", "run": "pnpm exec eslint {file}" }],
  "protect": [{ "glob": "src/generated/**", "reason": "generated, run pnpm codegen instead", "via": "pnpm codegen" }],
  "denyBash": [{ "pattern": "\\byarn\\b", "reason": "this repo uses pnpm" }],
  "approve": [{ "glob": "migrations/**", "reason": "the owner approves migrations" }],
  "riskyPaths": ["src/auth/**", "migrations/**"]
}
```

With that file in place:

| The agent | What happens |
|---|---|
| edits `src/generated/api.ts` | Refused: `src/generated/api.ts is protected: generated, run pnpm codegen instead` |
| runs `yarn add lodash` | Refused: `Blocked by sdlc.json: this repo uses pnpm` |
| writes an API key into a tracked file | Refused for the common key formats. This scan is on by default. |
| edits a file in `migrations/` | You are asked first, unless the session bypasses permission prompts. |
| breaks a lint rule in `src/` | It gets the lint output back right after the edit. |
| tries to finish while `pnpm test` fails | It is sent back with the output, at most three times per turn. |

Hooks can also make the agent read a skill before it edits the files that skill covers. Without `sdlc.json`, that is the
main thing the plugin does: it matches installed skills to your stack and runs no checks.

**The limits.** The hooks guide an agent; they are not a sandbox. A shell command that writes to a protected path is
reported after it ran, not stopped. Commands in Claude Code's PowerShell tool are read like Bash commands, but one that is
[hidden in a string or a variable](docs/REFERENCE.md#powershell) is not seen. A syntax
error in `sdlc.json` turns its rules off until you fix it; the hooks report the error. An agent that stops again without changing anything is let through, and so is one
whose tests time out, with a warning. Keep the same checks in CI.

Every key is in the [reference](docs/REFERENCE.md#sdlcjson).

## Hand over a big goal

To have Claude Code work through several items while you are away, start it with `/goal`. Ask the agent to write the
line for you, or fill in this one:

```text
/goal Every item is done, each with its own commit, its review closed and the tests shown passing on the final tree; or it is written down as blocked, with the reason. Stop after 200 turns.
Items: (1) ... (2) ... (3) ...
I am away and will not answer. Decide everything yourself, including approving the specs. Treat each item as its own change and commit it when its review is closed. If one gets stuck, write down why and go on to the next. Do not push. End with a report of what was done, what you decided for me and what is blocked.
```

With `spec` and `merge` under `delegated` in `sdlc.json` you can leave out the words about approving, and the agent merges what CI passes.

Leave out work that `approve` covers: the agent would wait for you, or, with permission prompts bypassed, go ahead
without asking. This has been tried on three small items, not on a run of many hours.

## When something looks wrong

Run `/sdlc:doctor` in Claude Code. It lists stale paths, missing skills and programs, and hooks that cannot start, in
every repo the plugin has seen, and changes nothing.

To update, run these and restart Claude Code:

```text
claude plugin marketplace update ai-native-sdlc
claude plugin update sdlc@ai-native-sdlc
```

The plugin keeps a local log of what its hooks did and sends it nowhere. See
[what is stored](docs/REFERENCE.md#what-is-stored).

## More

- [Reference](docs/REFERENCE.md): every setting, hook, command and host
- [Architecture](docs/ARCHITECTURE.md): how the hooks are built, and when one may block
- [Eval results](evals/RESULTS.md): tests of the plugin with real agents
- [Roadmap](ROADMAP.md): open work and known gaps

## Contributing

Run the tests with `pnpm test`. There are no dependencies to install; `.node-version` and `packageManager` in
`package.json` name the versions to use.

Your session runs the hooks of the installed plugin, not of this checkout. To try a hook change, pipe a payload into it:

```sh
echo '{"tool_name":"Edit","tool_input":{"file_path":"<abs path>"},"cwd":"<repo>","session_id":"dev"}' | node hooks/sdlc.mjs guard
```

When you push a change to hooks or skills, raise the version in all five manifests, or installed copies will not update:
`package.json`, `gemini-extension.json`, and `plugin.json` in `.claude-plugin/`, `.codex-plugin/` and
`.antigravity-plugin/`.

## License

[MIT](LICENSE)
