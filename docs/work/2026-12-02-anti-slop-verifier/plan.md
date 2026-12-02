# Plan: anti-slop checks, a verifier, lean tests
Spec: docs/work/2026-12-02-anti-slop-verifier/spec.md. Approved by: dafoggo (delegated), 2026-12-02. Record: none

> Build role: inline (this repo's sdlc.json names no `build` provider).

## Global constraints
- No new dependency in this repo; versions go to 0.5.15 in `package.json` and the four manifests.
- The verifier changes no tracked file and commits nothing; its Claude agent body equals `skills/sdlc/references/verifier.md`.
- Anti-slop rule sets ship only through `sdlc-init` step 2 (measure, then fix or waive): never a rule that fails on day one.

## Tasks

### 1. Verifier prompt, agent and packaging test
- Files: modify `hooks/hosts.test.mjs`; create `skills/sdlc/references/verifier.md`, `claude/agents/verifier.md`;
  modify `.claude-plugin/plugin.json` (`agents` gets `./claude/agents/verifier.md`).
- Interfaces: produces agent type `sdlc:verifier`; prompt inputs `spec`, `plan` paths; output lines
  `<id>: PASS|FAIL|NOT RUN — <evidence>` and `Verdict: pass` | `Verdict: fail <ids>`.
- Test that proves it: in `hosts.test.mjs`, replace the reviewer-only test with
  `test("every Claude agent is its shared prompt plus frontmatter")`: for each path in
  `json(".claude-plugin/plugin.json").agents`, the body after the frontmatter equals
  `skills/sdlc/references/<basename>` trimmed. Fails first because `verifier.md` is listed but missing.
- Frontmatter: `name: verifier`, `description`, `disallowedTools: Edit, Write, NotebookEdit`, `model: sonnet`
  (no `tools` list: it needs the session's browser tools).
- Standards: none (`.claude/rules/` does not exist).

### 2. sdlc skill: verifier step and lean-test line
- Files: modify `skills/sdlc/SKILL.md` (section 2 test bullet; a new paragraph in section 3 before "1. **R1, full.**";
  section 4 UI line points at it).
- Test that proves it: none (instructions). Checked by reading and by `node skills/business-map/scripts/validate.mjs`
  if it exists, otherwise `npm test`.
- Then update `docs/business-map/map.json` evidence lines that cite `skills/sdlc/SKILL.md` so each points at the text
  it names.

### 3. sdlc-init: anti-slop rule sets
- Files: modify `skills/sdlc-init/SKILL.md` step 3 (one bullet group, per spec requirement 1).
- Test that proves it: none (instructions).

### 4. Docs and release
- Files: `README.md` ("What is inside" row for the verifier), `ROADMAP.md` (tick the verifier item, note what it does
  not enforce), version bump to 0.5.15.
- Test that proves it: `npm test` (the manifest-version test).

## Risks
- Line shifts in SKILL.md stale the business map's evidence (task 2 fixes them).
- An agent with inherited tools can edit; held by `disallowedTools` plus the prompt (reported unenforced for Bash/MCP).

## Review focus
- A plan with no "Test that proves it" lines, or a repo with no documented way to start the app: the verifier must
  report `NOT RUN` with the reason, not guess or pass.
- A verifier that starts a dev server must stop it and must not kill a server the user already runs.
- The lane rule: verifier only on lane L with runnable behavior; it never counts as a review round.
- `sdlc-init` must not tell a repo to install an unmaintained package as a dependency.
