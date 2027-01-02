---
name: sdlc-init
description: Set up a repo for the sdlc process: turn its docs and conventions into machine checks, path-scoped rule cards, a review policy and sdlc.json, for every agent host the team uses (Claude Code, Codex, Antigravity, Gemini CLI). Use when asked to "set up sdlc", "onboard this repo", or when a repo has docs and skills but agents keep missing its standards.
---

# Set up a repo for sdlc

Goal: every standard the repo's docs state is enforced by the cheapest thing that cannot be skipped. Order of
preference for each rule: **linter or type rule → check script → protect/deny/approve in sdlc.json → rule card →
CLAUDE.md or AGENTS.md line**. A rule written as prose is the last resort, because prose is advisory.

Read before writing: the repo's CLAUDE.md / AGENTS.md, every doc they point to, its own skills, its lint and
test config, and recent git history. Do not ask what the repo already answers.

Several repos: one subagent per repo is fine, on a mid-tier model (Claude Code: `model: sonnet`). Onboarding is
reading and mechanical edits; a subagent with no model inherits the session's, often the most expensive, and each
one runs for dozens of turns.

## Steps (audit each before the next)

1. **Inventory.** List every rule the docs and skills state, one line each, with its source. Mark each:
   already enforced (name the lint rule), checkable (a linter or script could catch it), or judgment.
2. **Measure before enforcing.** For each checkable rule, count today's violations (grep or a trial lint run).
   Each one is either fixed to the rule or waived inline with the reason and the doc that allows it. Never ship
   a rule that fails on day one, and never loosen a rule to make it pass.
3. **Make the checkable rules real**, in the repo's own lint config so CI and humans get them too. Keep changes
   to existing code to the fixes from step 2, and restore anything a formatter reflowed that the change did not need.
   **Anti-slop rules.** Agents repeat patterns no doc forbids (chained type assertions, `range(len(x))`, defensive
   guards on values that cannot be missing). Offer the published set for each language the repo uses, and put each
   rule through step 2 like a doc's rule: only the rules the repo passes, or passes after fixes and cited waivers, ship.
   - TypeScript/JavaScript on Oxlint: `dmmulroy/anti-slop`, vendored into the repo (not a dependency); read its
     README first, which names the config it prefers.
   - Python: `scb-check` from the SlopCodeBench authors, as a per-file check (`uvx scb-check check {file}`, exit 1 on
     findings).
   - `@factory/eslint-plugin` shows how to write such rules; its README says it is not maintained, so copy ideas into
     the repo's own rules instead of installing it.
   A slop pattern found in this repo's own history (a review finding that recurs) becomes a repo rule the same way.
4. **Rule cards** for the judgment rules: `.claude/rules/<area>.md` (or `.agents/rules/`) with `paths:` globs
   (template: `../sdlc/templates/rule.md`). Claude Code loads them when it touches a matching file; on the other
   hosts the check hook hands them over after the first edit of a matching file, and the review package always
   includes them. Ten lines or fewer each:
   the rules agents miss, and the doc section to open. Never copy a whole doc.
5. **`sdlc.json`** in `.claude/` (Claude-only teams) or `.agents/` (any host; it wins when both exist). Template:
   `../sdlc/templates/sdlc.json`.
   - `verify`: one command, under a few minutes, that never disturbs running dev servers, and that runs every
     fast step the repo's CI runs (read `.github/workflows/` or the CI config: lint, format check, types, i18n or
     other repo scripts, tests). Prefer the script CI itself calls, so the two cannot drift. It runs at every Stop
     that changed the repo, so it must stay fast: a test suite of several minutes belongs in CI, with a fast
     subset here (the Stop hook gives all repos nine minutes together and only warns when they run out). A CI step left out
     (too slow, needs services) goes into `verifyFull` when this machine can run it, else into CLAUDE.md or AGENTS.md as run by CI only. A failure the agent only
     meets in CI is a missing step here.
   - `verifyFast`, when the test suite is too slow for every Stop: first time the suite and list its slowest
     tests (the runner's duration report); a test that sleeps, does I/O or starts a service is the usual cost. Then
     run only the tests the working tree affects, with the runner's own option (Vitest `vitest run --changed`, Jest
     `jest --onlyChanged`, Nx `nx affected -t test`), plus the fast lint and type steps. The Stop hook gives it 15
     seconds per repo: time it on a change to a core module, and if it does not fit, keep only what does (lint and
     types, or the affected tests) and leave the rest to `verify`. Full `verify` still runs at
     handoff and CI runs everything, which covers a test the import graph does not link to the change.
   - `verifyFull`: `[{glob, run}]`, the slow checks of CI (browser tests, an image build) with the files each is for. The agent runs the ones that match
     before the first push; no hook does. Look at which CI steps turned red in the last weeks, and read why. When the cause is mostly that CI is another system than
     this machine (Linux text and fonts, a missing local file, a browser only CI has) or a commit nobody tried as it was pushed, offer the repo (it needs Docker or another container runtime on the machine) one command that checks out the last commit in the
     container image CI uses, runs the commands CI runs and repeats the changed browser tests three times, and a pre-push hook that refuses code it did not see. An example:
     [khanh-linh-furniture](https://github.com/daFoggo/khanh-linh-furniture/blob/69c3b99bf9e378603de1672b7a4e3f0e94a20cfc/tooling/rehearse.ts).
   - `delegated`: what the owner hands to the agent, from `spec`, `merge` and `last-round`. Ask once, and write only what they say; otherwise leave it out.
   - `artifacts` and `debt`: where this repo already keeps plans or specs and its debt or TODO list (look in docs/
     and the history). Ask only when it has none, then use the defaults (`docs/sdlc`, `docs/debt.md`).
   - `upstreams`: the project this repo was started from (a template, a starter kit, a shared base), when it has one: look
     in the README and the first commits. `path` is its clone from the repo root, never an absolute path (that goes in
     `sdlc.local.json`). A fault that comes from there is then fixed there. This plugin counts without being listed; remove
     the key when there is nothing to list.
   - `check`: per-file checks fast enough to run after every edit (a single-file lint is ~2 s). A formatter's
     check mode and a line-length rule belong here, so they fail on the edit rather than at the end. Put the formatter's write mode in `fix`
     beside `run`: it mends the file first, and only what is left costs the agent a turn.
   - `protect` for vendored or generated paths (a generated one always with `via`, the pattern of every command that writes it: build, dev, tests), `denyBash` for commands the docs forbid, `approve` for the paths and
     commands that need a named person (migrations, infra, production deploys), `tests` globs for fix mode,
     `riskyPaths` whose new logic needs an approved spec (auth, money, migrations: keep it to
     those, since each entry adds a stop). Secret scanning is on unless `"secrets": false`.
   - Without `skills`, the repo is routed by its detected stack (`hooks/stacks.json`, skills found on this machine): set
     `"stacks": false` to opt out, or write `skills` to curate (a non-empty list replaces the stack map).
   - `skills` maps code paths to the skills the repo installs for them (`{ "glob": "apps/**/*.tsx", "skill":
     "vercel-react-best-practices" }`): the guard refuses the first edit of a
     matching file once, naming every skill of that edit the agent has not loaded. Map only skills the model can invoke (no
     `disable-model-invocation: true`; those are refused by the host), and only where the skill's own description
     names that code. Keep repo skills in `.agents/skills/` (with `.claude/skills/` pointing at it): the refusal
     gives that path to Read when a session opened in a parent folder does not list them. A skill from a shared
     library the host does not load (an on-demand archive) is linked into the repo's `.agents/skills/` to be mapped.
   - A web frontend (HTML, CSS, client-side JS in any framework) maps its UI files to `modern-web-guidance`
     (Google's plugin: `claude plugin marketplace add GoogleChrome/modern-web-guidance`, then
     `claude plugin install modern-web-guidance@googlechrome`; other hosts: `npx skills add
     GoogleChrome/modern-web-guidance`). Put the repo's Baseline target in CLAUDE.md / AGENTS.md as one line ("This
     project's Baseline target is Widely available", or the year its browser support allows). Run
     `npx modern-web-guidance@latest legacy-scan <src> --json` once here and list what it finds as debt; it has no
     CI exit codes yet, so it is not a `check`.
   - Machine-only values (a PATH prefix such as `"pathPrepend": ["~/.local/node/bin"]`) go in
     `sdlc.local.json` beside it, gitignored.
6. **`REVIEW.md`** at the root from `../sdlc/templates/REVIEW.md`, with the repo's vendored paths and what its
   linters already own.
7. **CLAUDE.md / AGENTS.md** stays under a page: commands with an example of healthy output, the verify command,
   a pointer to the sdlc skill and to the docs table. Remove lines that a check from step 3 now enforces, and
   lines that repeat the sdlc skill or what sdlc.json holds (who approves and merges, the rounds, which checks run when): two places drift apart. When
   the team uses several hosts, keep one file and point the other at it (`@AGENTS.md` in CLAUDE.md).
8. **Each host the team uses** (the hooks are the same script; only the wiring differs):
   - Claude Code: `/plugin marketplace add daFoggo/ai-native-sdlc`, then enable `sdlc@ai-native-sdlc` in the repo's
     `.claude/settings.json` (`extraKnownMarketplaces` + `enabledPlugins`) so teammates get it too.
   - Codex: `codex plugin marketplace add daFoggo/ai-native-sdlc`, `codex plugin add sdlc@ai-native-sdlc`, then
     `/hooks` once to trust them. Codex Cloud and ChatGPT run skills but no hooks: there CI (step 9) is the gate.
   - Antigravity: `agy plugin install https://github.com/daFoggo/ai-native-sdlc`. The snap build runs hooks in its
     own sandbox without your `node`: copy it to `~/snap/antigravity-cli/common/local/bin/node`, and keep repos out
     of hidden folders (snap cannot read them).
   - Gemini CLI: `gemini extensions install https://github.com/daFoggo/ai-native-sdlc`, then merge the plugin's
     `hooks/gemini.json` into the repo's `.gemini/settings.json` (Gemini reads extension hooks only from a path the
     other hosts also auto-load, so they ship as this template).
9. **CI**, the gate no agent can skip and the only one for cloud agents: run the `verify` command in the repo's
   CI if it is not already there. Offer a dependency vulnerability check beside it, with the package manager's own
   command (`npm audit`, `pnpm audit --prod`, `pip-audit`), after a run that shows what it reports today. Offer the playbook's other jobs from `../sdlc/templates/ci/`: `pr-review.yml`
   (review against REVIEW.md, @claude fixes), `agent-evals.yml` (real tasks as evals, run when agent config
   changes) and `build-triage.yml`. Closing the loop from production uses `../sdlc/templates/maintain/bands.yaml`.
10. **Prove it.** Run `verify`, and list each CI step beside the part of `verify` that covers it. Trigger each hook once on each host in use: an edit that breaks a check, an edit to
   a protected path, a denied command. Report what fired, and what each host could not do.
