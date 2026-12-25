# Spec: one approval gate, checks moved earlier (0.9.0)
Lane M (process rules, one area). Record: none. Base: bc54f63.

## Restatement
- Goal: the process waits for the user less and finds mistakes earlier. The independent review stays mandatory.
- Problem: the owner finds the process slow. In one tanstart-kit session the machine part (hooks, reviews, verifier) took
  about 26 minutes. The rest is documents and waits: `riskyPaths` sends any listed file to lane L, lane L stops three
  times, and the verifier must finish before R1 starts.
- Sources: that session, the pstack skills (`correct`, `blast-radius`, `maintain-verification-skill`), the mattpocock skills
  (`grilling`, `tdd`, `to-tickets`), Lauren Tan's talk, and shift-left testing.

## Requirements
Faster:
1. Lane L stops once, for the approval of `spec.md`, which opens with the intent. `plan.md` is written after it and
   built without a second approval. A provider's own stops (approach choice, plan review) fold into that one.
2. Size picks the lane. New logic in a `riskyPaths` file inside one area is lane M with a saved `spec.md` that the user approves
   before the build. The hooks' use of `riskyPaths` (the reviewer's model) does not change.
3. The verifier and R1 run at the same time on the same tree. Their findings enter one fix pass. The verifier also
   runs for a lane M change whose spec `riskyPaths` made the agent save, so auth and money keep it.
4. Questions go to the user in one round, each with a recommended answer. The agent looks up facts, and runs something
   when that settles the question.

Earlier:
5. Each spec requirement names the check that proves it, at the highest public interface that reaches it.
6. The spec names the one fact the change is safe because of, and how it was proven. An outside service's shape comes
   from a real response, not from memory.
7. A plan task is a slice that works end to end and passes its check before the next one starts.
8. A mistake corrected twice is fixed at the highest level that works: structure or types, then a lint whose message
   names the fix, then a test, then prose. The new check is seen failing on the old mistake.
9. The reviewer reports a workaround that hides a cause (a timer, a swallowed error, a comment that defends it).
10. The verifier uses the repo's own verification skill and feature map when there is one. The change updates the map.
11. `sdlc-init` offers a dependency vulnerability check in CI.

Removed at the owner's request:
12. The `business-map` skill, this repo's own map, the `map` key and the review package's flow sections. A leftover
    `map` key is reported at session start as unknown. Earlier records in `docs/work` stay.

## Not taken
- pstack `poteto-mode` and `arena`, mattpocock `implement` and ticket flow: a second workflow beside this one.
- Formal proofs, auto-merge: cost or authority this process does not have.

## Areas of concern
- Fewer gates: a wrong plan is now found by R1, not by the user. The plan still exists for the reviewer.
- R1 may read code that a verifier failure then changes. The scoped R2 covers that fix.
- These are prose rules: no hook counts approvals. The effect needs measuring on the next real changes.
