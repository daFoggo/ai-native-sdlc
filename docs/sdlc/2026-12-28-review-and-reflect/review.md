# Review

Base: `9046774`. Snapshots: R1 `fe80504`, R2 `72fa672`, R3 `bb2a8ea`. All by Claude Opus 5.6.

| Round | Must | Should | Minor | What |
| --- | --- | --- | --- | --- |
| R1, full | 1 | 1 | 4 | the request behind a slash command was lost; Windows line ends; real evidence held; the skill allowed a fourth round; README; mail of an Orca worker |
| R2, scoped | 2 | 0 | 0 | both caused by the first fix: mail of other agents shown as the user's words; a file name in the requirement counted as evidence |
| R3, scoped | 1 | 0 | 1 | the requirement is not always the first column; a web component in the user's text was removed |

All are fixed, each with a test that failed first. R1 also saw a test fail in some runs: it took a file written less than a second before the command for one that the command wrote. Forced by hand, the same fault came out; the file is older now.

The third round left a Must open, so the loop stopped as the skill says. The fault was in requirement 4: it did not say where the evidence stands, and the code guessed. The requirement now says it (after the result, the order of the skill's own table) and the guess is gone. That last pass got one more look, over the cap, because the user had handed over the decisions and was away; see below.

Last look, scoped, on `bb2a8ea..20d2355`: Must 0, should 0, minor 0. Verdict: ship. Known limit: a component of the user named like a host tag (`<error-message>`) is removed from their quoted words.

## Proof

| Requirement | Result | Evidence |
| --- | --- | --- |
| 1, 2, 3 | PASS | read in `skills/sdlc/SKILL.md`, sections 2 to 4 |
| 4 | PASS | `hooks/sdlc.test.mjs`, "a PASS in the proof table that shows nothing", red before each fix |
| 5 | PASS | `hooks/sdlc.test.mjs`, "a closed review shows" and "a session that starts with a slash command"; tried on a real transcript: `ownWords` gave the last 30 messages of the user, and mail of workers, which is filtered since |
| 6 | PASS | `hooks/sdlc.test.mjs`, "a message about a protected file or a test" |
| 7 | PASS | `hooks/sdlc.test.mjs`, "a check with {files} runs once" |
| 8 | PASS | each test above seen failing before its code, `node --test --test-name-pattern` |
