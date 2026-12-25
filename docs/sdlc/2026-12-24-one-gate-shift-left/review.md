# Review: one approval gate, checks moved earlier (0.9.0)
Budget: R1 full, up to two scoped rounds. Base: bc54f63. R1 Snapshot: 093ce2722b6336c04c2189acf9dfff43367d1cde (for the next round: review-package.mjs bc54f63 --since 093ce2722b6336c04c2189acf9dfff43367d1cde)

## R1 (full): must 1, should 1, minor 7
| # | Finding | Fix |
|---|---|---|
| 1 Must | A fix for a verifier `FAIL` could ship unreviewed when R1 was clean | Such a fix always gets a scoped R2, with the failed IDs in its list |
| 2 Should | The metrics script still read `intent.md`, which nothing writes now | Column, test value and text removed; the test failed first |
| 3 Minor | The `superpowers-L` eval no longer forced lane L | The task now spans several modules |
| 4 Minor | The plan template still named an approver | Field removed |
| 5 Minor | The README said `riskyPaths` gates any change | Now says new logic |
| 6 Minor | Lane M text could overwrite an approved `spec.md` | An already saved spec is kept |
| 7 Minor | The skill accepted a published contract as proof of an outside shape | That is now written `unproven` |
| 8 Minor | A ROADMAP item relied on `intent.md` | Reworded |
| 9 Minor | Unused `rmSync` import | Removed |

The reviewer left one point to the owner: a `riskyPaths` change in lane M lost its verifier run. The verifier now runs for
those changes too, beside R1.

## R2 (scoped): verdict ship, must 0, should 0, minor 1
All ten points addressed. New Minor, fixed after the round: `claude/agents/verifier.md` and `README.md` still said the
verifier is for lane L only.

## Checks
- `hooks/sdlc.test.mjs`: 127 of 127 pass, run in four parallel groups (58 s). `hosts` 3, `metrics` 1, `review-package` 11 pass.
- `hooks/board.test.mjs`: 36 of 39. Two failures come from a fixed date in the tests and are fixed in the next commit.
  The third is the 300 ms timing test, already in the ROADMAP.
- Not run: the manual evals, and any measurement of the new process on real work.
