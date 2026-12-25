# Push skills, do not name them: Implementation Plan

**Goal:** the hook puts skill text into context when it is needed. **Spec:** [spec.md](spec.md). **Build:** inline (self-approved). No commits without the owner.
**Constraints:** no new dependency; one delivery ≤ 9000 chars (40000 in a Claude refusal); a refusal never repeats for the same skill and agent.
**Standards:** repo rule cards for `hooks/**`; `npm test` is verify.

## Tasks (each: failing test in hooks/sdlc.test.mjs, then code)
1. `deliver(found, budget=9000) -> {text, full: string[], cut: string[]}` in hooks/sdlc.mjs; used by `skillGate` (R1) and `skillAdvice` when it has a session (R2, R8). Test: gate reason contains the body, not the frontmatter; oversize is cut with its path and total ≤ 9500; a file with no frontmatter is named only.
2. Rule cards in the gate refusal (R3): `matchingRules` for the edited files, non-native hosts all cards, Claude only `.agents/rules`. Test per host flag.
3. Epoch on `start` with `source` compact|clear (R5). Test: gate, compact, gate refuses again with the body.
4. `prompt(input) -> string|null`, `hooks/routes.json`, `routes` in config, host adapter `prompt`, wiring in claude-codex.json and gemini.json (R4). Tests: bug prompt delivers the debug skill once; unrelated prompt null; `routes:false` null; bad regex ignored; wiring test.
5. Trace `deliver`, trace report line, board counts it (R6); doctor node check (R7).
6. SKILL.md section 2, README, ROADMAP, version 0.8.0.
7. Canary eval in evals/manual: 0.7.8 vs 0.8.0, live.

## Review Focus
- A skill folder or route entry that is malformed must not break the hook.
- A huge or CRLF SKILL.md: frontmatter still stripped, budget respected.
- Two skills, first one eats the budget: the second still gets its path.
- A subagent after the parent was delivered still gets its own copy.
- A prompt containing "bug" as a substring of another word must not route.
