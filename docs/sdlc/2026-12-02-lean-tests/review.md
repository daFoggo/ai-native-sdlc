# Review: fast, lean test suites

Base: `ce0d842`. R1 snapshot: `424d6639d1dd5c378389a698968daf62770f4000`. R2 package: `--since 424d663`.
Budget: R1 full + up to two scoped. Used: R1 (sonnet, lane M) and R2 (scoped). Verifier: not applicable (lane M, no app).

## R1 (full): Verdict fix 1
1. Should fix: the `verifyFast` advice left out the hook's 15 s per-repo cap (`CHECK_BUDGET_MS`); affected tests plus
   lint and types can exceed it and every Stop would end pending. Fixed: the text names the cap, says to time it on a
   core-module change, and to keep only what fits.
2. Minor: the spec's "compare with the Stop budget" was missing. Covered by the fix for 1.

## R2 (scoped): Verdict ship
Finding 1 ADDRESSED; the reviewer confirmed 15 s against `hooks/sdlc.mjs:28` and `:598`. No new breakage.

## Verification
- `npm test`: 90 pass, 0 fail, on the final tree.
- Business map re-rendered; its `SKILL.md` line evidence moved by one line (101, 107, 120, 122, 123) and was checked by R1.
