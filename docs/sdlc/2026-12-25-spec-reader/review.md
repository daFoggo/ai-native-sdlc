# Review: spec reader and proof (0.11.0)

Budget: R1 full, at most two scoped follow-ups. Base `5ccf415`.

## R1, full (Opus): must=2 should=1 minor=1
1. Must: `Status: lane M` anywhere in the text turned both holds off. Fixed: only the first Status line counts.
2. Must: the template's own `## Fresh read` heading turned the hold off. Fixed: the section must hold a result.
3. Should: a path with a space or parentheses was not recognised in a review prompt. Fixed for specs and for packages.
4. Minor: `artifacts: "./docs/work"` turned the spec hold off. Fixed with the same test.

## Verifier, first run: S4, S5, S9, S12 FAIL, S11 NOT RUN
- S4: one of three approval messages left the reader's understanding in the file. The skill now asks for an
  `Understood as:` line in the message.
- S5, S9: the same causes as findings 1 to 3.
- S12: with no `Counts:` line, 3 of 3 sessions called the review done. Now a Stop hold; none of the 139 real reviewer
  runs traced on this machine lacks the line, so it should not fire on a healthy one.
- Also changed: the verifier may not pass a screen on HTML from a request alone.

## R2, scoped (Opus): must=1 should=0 minor=1
R1 snapshot `bd6f684218a433adc2707ba5063bd0d4029d7f0b`, R2 snapshot `eef49e7c5add9fb480d7c919e4381595ab5e524a`. All six
open findings addressed. New:
1. Must: `docs/spec.md`, one folder above the artifacts, was held as a change spec. Fixed, test seen failing first.
2. Minor: a path in tags, `<spec>docs/…</spec>`, lost its folder. Fixed in the same test.

Verifier, second run: S4, S5, S9, S12 PASS. It saw that an agent which meets only the Stop hold left the reader's
understanding and the differences out of `## Fresh read`. The hold now names them.

## R3, scoped (Opus): must=0 should=0 minor=1, verdict ship
1. Minor: the hold did not ask for the reason of each unused point. Fixed after the round, test seen failing first.

Rounds used: 3 of 3. No finding was rejected. No `plan.md` was written: the spec was built inline.

## Proof
| # | Requirement | Result | Evidence |
|---|---|---|---|
| 1-4 | The spec is read once by a fresh agent, and the approval message shows what it understood | PASS | verifier: live sessions on scratch repos; S4 failed one of three first, passed after the fix |
| 5 | Stop holds an unread spec once | PASS | `hooks/sdlc.test.mjs`, "spec hold" and "spec and proof holds"; verifier S5 |
| 6 | `Status: lane M` is not held | PASS | the same tests |
| 7 | The verifier's evidence can be looked at | PASS | verifier, first run |
| 8 | `review.md` gets a proof table | PASS | verifier, first run |
| 9 | Stop holds a full review without proof once | PASS | the same tests; verifier S9 |
| 10 | An `unproven` fact names its check | PASS | verifier, first run |
| 11 | A rejected finding cites evidence the reviewer could read | NOT RUN | guidance only, no finding was rejected here |
| 12 | A review without `Counts:` did not run | PASS | `hooks/sdlc.test.mjs`, "a reviewer reply with no Counts: line"; verifier S12 |

Not checked: a live session that sees the last wording of the hold; the holds on Codex, Gemini and Antigravity; a live
Stop while a reader runs in the background (simulated only).

Board speed test: fails on this machine before and after this change (base 432 and 451 ms, now 449 and 433 ms, limit 300).
