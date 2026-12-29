# Spec: undo each change, and see whether a test notices

Status: lane M (reviewer's copy)
Source: a request from the shop khanh-linh-furniture, 2026-12-29. Record: `check-weaker-than-claim` in its `lessons.md` and in the one of tanstart-kit

## Intent

A new test is said to guard something, but stays green when the thing breaks. Reviewers find it each time, which costs a
round. The request proposed to run the new tests on the code from before the change, and asked for another check if the evidence speaks for one.

## Evidence

The ledger of the shop names the mistake 51 times; one is the definition, so 50 lines. The kit has 30, mostly the same. Sorted by hand, by the one cause that fits best:

| Cause | Lines | What could find it |
| --- | --- | --- |
| The test covers fewer cases, states or places than it claims | 23 | a reader; the missing case is in neither code nor test |
| Green with the code broken or gone | 7 | undoing the change; three of the seven need a browser |
| Another environment: Node version, browser, ignored file | 7 | CI; one of them also a clean copy |
| Passes or fails by chance or speed | 6 | repeated runs; both projects now fail CI on a retry |
| Red for the wrong reason | 3 | two were red on good code too, which a clean run shows |
| Check not switched on, old proof, wrong port, guessed limit | 4 | a reader |

So a machine could have found about 10 of 50: the 7, and 3 by a run in a clean copy. Three of the 7 need a browser, which this check leaves out for speed, so it reaches about 7. No single check finds most of them.

New tests on the whole old code do worse than undoing one change at a time. On the real review snapshot `5309f30` of the kit,
10 of the new or edited cases stay green on the old code. Most are right to: they guard what already worked. None of them points to the
recorded fault, a timer that no test notices; its loss leaves every test green, and only undoing that line shows it.

## Requirements

1. `testRun` in sdlc.json, `[{glob, run, cwd?}]`, says how to run single test files. Without it nothing changes.
2. `review-package.mjs` then takes out each added line and puts the old lines back in each replaced block, one at a time, runs only the changed test files, and names what stays green, on stderr and in the package.
3. The user's checkout, index and installed packages are never written; the temporary worktree goes away, also after an error. A package of the repo is loaded from the copy.
4. Tests that are red in a clean copy or too slow, code that no changed test loads, and what the time did not reach are named, never counted as proof.
5. It ends after about 90 seconds, and ends every process it started. A failure here never stops the package.
6. The skill says what to do with a named line, that a change nobody can use needs no verifier, and that Minors alone never cost a round. R1 stays as it is.

## Design

Part of `review-package.mjs`, because every review needs that script, so nobody can forget it, and the author reads the result
before the reviewer starts. A Stop question would come at every stop and would ask for a claim, not a run.

Looked at first:

- Stryker: mutates line ranges, but its command runner knows nothing of tests or coverage, it is for JavaScript, and each project would need the dependency. Deleting statements alone is known to give most of the value of all mutations for a fifth of the runs (Deng, Offutt and Li), so that is the only kind here.
- `vitest related`: picks tests for a file, says nothing about what they notice. The changed files are the claim to test.
- "Fail before, pass after" (SWE-bench): right for one bug and its test, too coarse for a change with several parts. Putting old lines back per block keeps its use.
- `git worktree`: used.

## Areas of concern

- Links from the copy into `node_modules` of the checkout: a recursive delete that follows one would empty it. The links are removed one by one before the folder, and a test holds this. A process killed hard leaves the folder in the temp folder.
- The tests run with the same machine and environment, so tests that write to a shared database do so here too.
- A first review of hundreds of files is only sampled in 90 seconds.
