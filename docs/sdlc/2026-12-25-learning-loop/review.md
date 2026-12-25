# Review

Base: `f8c501d`. Budget: R1 full, up to two scoped rounds.

## R1, full (snapshot `f0e4b84`): must 1, should 3, minor 2

| # | Finding | Fix |
|---|---|---|
| 1 | Must: a review of a repo without sdlc.json put its lesson in the session's repo | The session's repo stands in only when no package can be read |
| 2 | Should: the last line in the file decided, not the latest date | Dates compared; on a tie the lower line |
| 3 | Should: a clean full review never asked for a missing guard | Every full review marks its repo |
| 4 | Minor: a `cd` that fails dropped the session repo's ban | The target must be a folder |
| 5 | Minor: `guard: path:12` counted as missing | Line number stripped |
| 6 | Should: the "read its history" rule was not in the spec | Requirement 9 |

The reviewer declined to judge a destructive command that leaves with `cd` and still names the session's repo. It is
fixed too: such a command keeps that repo's rules. The new tests failed first for 1 to 5 and for this case.

## R2, scoped (snapshot `29d60e7`): must 0, should 0, minor 1. Verdict: ship

All six closed. The new Minor (the repo name was matched as a substring and by case) is fixed after the round: a whole
path segment, any case on Windows, with a test. Still open by design: a command that reaches the session's repo without
naming it (`cd .. && rm -rf *`).
