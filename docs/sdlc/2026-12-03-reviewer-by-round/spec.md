# Spec (lane M): the reviewer's model follows the round
Request (owner, 2026-12-03): R1 on opus; the later rounds on sonnet only if that keeps quality; save tokens.
Goal: stop paying opus for follow-ups that only check named fixes, without letting a follow-up that carries new logic through on a cheaper tier.
Requirements:
1. `sdlc:reviewer` dispatch with `mode: full` (or no mode) -> opus, whatever model the call passes.
2. `mode: scoped` -> sonnet when the package named in the prompt changes <= `scopedReviewLines` (default 60) code lines (files other than .md/.txt, docs/, tests, fixtures, *.test.*), none matching `riskyPaths`; else opus. An unreadable or unparsable package, or no package path -> opus.
3. `models["sdlc:reviewer"]` in sdlc.json still wins; `scopedReviewLines: 0` makes every round opus.
4. No model passed and the result is opus -> no rewrite (the agent's default is opus).
5. Each dispatch writes a `review` trace event (mode, model, lines) so tiers can be compared later.
Areas of concern: the line count is a proxy (a 20-line change can still be risky); stat file names can be truncated in a package; the prompt format (`mode:`, package path) is a convention the skill text states.
