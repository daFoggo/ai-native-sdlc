# Spec: anti-slop checks, a verifier, lean tests
Intent: docs/work/2026-12-02-anti-slop-verifier/intent.md. Status: approved (delegated by the user). Record: none.

- **Lane:** L (sdlc-init, sdlc skill, a new agent and its shared prompt, manifests)
- **Base:** `63719b950727ffb25a03b7916e9399577d11ce52`

## Requirements

1. `skills/sdlc-init/SKILL.md` step 3 offers anti-slop rule sets for the repo's languages, each treated as a set of
   checkable rules (step 2 measures them; only rules with no violations, or with violations fixed or waived, ship):
   - TypeScript/JavaScript with Oxlint: `dmmulroy/anti-slop` (vendored rules, not a dependency; its README names
     the config it prefers, check that first).
   - Python: `scb-check` (the SlopCodeBench authors' ast-grep rules; `uvx scb-check check {file}` exits 1 on findings).
   - `@factory/eslint-plugin` is named only as an example of writing the repo's own rules (its README says it is not
     maintained).
   - A pattern the agent repeated in this repo becomes a rule of its own, the same as the "second mistake" rule.
2. A verifier prompt at `skills/sdlc/references/verifier.md` and a Claude agent `claude/agents/verifier.md` whose
   body equals it (frontmatter: `name: verifier`, read-and-run tools, `model: sonnet`). It:
   - gets the spec and plan paths (and nothing else from the author), starts or reuses the app the way the repo's
     README or CLAUDE.md/AGENTS.md says, and exercises each requirement and each plan task's "Test that proves it"
     through the running app (browser, curl, CLI), not by reading code;
   - changes no tracked file, commits nothing, stops what it started;
   - reports one line per requirement: `PASS`, `FAIL` (with the observed vs expected and the step to reproduce) or
     `NOT RUN` (with why), then `Verdict: pass` or `Verdict: fail <ids>`.
3. `.claude-plugin/plugin.json` lists the new agent.
4. `skills/sdlc/SKILL.md`:
   - Section 2 test bullet adds: test behavior that can break; no test for a constant, a pass-through, or one that
     restates the implementation.
   - A step before R1 on lane L when the change has runnable behavior (a UI, an API, a CLI): dispatch the verifier
     (Claude Code: `sdlc:verifier`; elsewhere a fresh subagent with `references/verifier.md`); fix every FAIL before
     R1 and save its report to `review.md`. Lane M keeps the author's own run (section 4).
5. `hooks/hosts.test.mjs` checks that every Claude agent file is its shared prompt plus frontmatter.
6. README "What is inside" names the verifier; ROADMAP ticks the verifier item; versions go to 0.5.15.

## Design
The verifier copies the reviewer's packaging: one host-neutral prompt in `skills/sdlc/references/`, one Claude agent
that is that prompt plus frontmatter, kept equal by `hosts.test.mjs`. It runs before R1 so behavior failures are the
author's to fix and never spend a review round. No hook change: the guard's model floor applies to the reviewer only.

## Approaches considered
- Verifier as a step the main agent does itself: already the case (section 4), and the author grades its own work.
- Verifier inside the reviewer: the reviewer is read-only and would need to run servers, mixing two jobs and models.
- Separate fresh agent before R1 (chosen): independent, runs only on lane L, costs one subagent per lane L change.

## Areas of concern
- `docs/business-map/map.json` cites `skills/sdlc/SKILL.md` by line for the review steps; new lines shift them.
- `disallowedTools` in agent frontmatter is reported as not enforced for Bash/MCP in some Claude Code versions; the
  "change nothing" rule must hold as an instruction as well.
- The verifier inherits the session's tools (it needs browser MCP tools); an agent with every tool can edit.
