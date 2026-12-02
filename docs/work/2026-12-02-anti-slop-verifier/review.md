# Review: anti-slop checks, a verifier, lean tests

Base: `63719b950727ffb25a03b7916e9399577d11ce52`. Snapshot (R1 package): `67c13c3`.
Budget: R1 full + up to two scoped. Used: R1 only (opus, lane L). Verifier: not run (this change has no app surface;
it is skill text, a prompt and a packaging test).

## R1 (full, opus): Verdict ship

No Must or Should findings. Minor, fixed in one pass after the loop:
1. Rerun of the verifier on failed items contradicted "pass nothing else": the prompt now accepts the failed IDs on
   a rerun and checks only those (`references/verifier.md` Inputs; SKILL.md section 3 "rerun it with the failed IDs added").
2. Item IDs `R1` collided with review rounds R1–R3 in `review.md`: now `S<n>` for spec requirements, `T<n>` for plan tasks.
3. The business map's review flow had no verifier step: added `verify` before `r1` (evidence `SKILL.md:100`), map re-rendered.

Reviewer's Not checked: network facts (the packages and the `uvx scb-check check` command; both were confirmed by a
web check in the session before the build) and whether `disallowedTools` is honored for plugin agents (spec Areas of
concern; ROADMAP notes it).

## Verification
- `npm test`: 90 pass, 0 fail (~40 s), on the final tree after the Minor pass.
- `node skills/business-map/scripts/render.mjs docs/business-map`: rendered without problems.
