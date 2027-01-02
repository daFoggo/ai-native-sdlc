# Review
Base: 73b4490. Rounds: at most three. Built inline by Opus 5.6.

## R1, full. Snapshot: 2369ad3
Three fresh agents: reviewer Opus 5.6 (must=1 should=2 minor=1), second opinion Gemini through Neon (must=3 should=2 minor=2), verifier Sonnet 5.6
(14 of 16 pass). Together, without the repeats: must=1 should=7 minor=3. The second opinion called the PowerShell gaps Must; they are Should here, since
before this release nothing of PowerShell was seen at all.
1. Must, a `fix` that ran out of time lost only its shell; the formatter lived on and wrote over the next edit: fixed, the whole process tree is ended.
2. Should, PowerShell: a ban did not see the command after `<# don't #>`, `;# don't` or an escaped quote outside a string, nor in `iex ("...")`,
   `iex -c "..."`, `powershell "..."` and `-Command:"..."`: fixed. `"..." | iex` is now named as not seen.
3. Should, `(Pop-Location)`, `Pop-Location|...`, `-Path:"..."` and `~\` were not followed: fixed.
4. Minor, `Select-String -Path ci.sh -SimpleMatch "npm install"` was refused: fixed.
5. Should (S10), `doctor` missed plain lines such as "Only the user merges": fixed.
6. Should (S16), README and workflow.html said there is no round four, also with `last-round` handed over: fixed.
7. Should, the spec left the Codex patch after `fix` `unproven` with no ruling: fixed, accepted with its reason.
8. Should, `sweepTemp` lists the whole temp folder before it looks at the clock: rejected. Listing 12,621 entries took 16 ms, and 40,000 old files
   took the whole start 1.2 s. Reading entry by entry would stop on the same foreign files each day and never reach its own.
9. Minor, no test that `doctor` names a dead glob of `verifyFull`: fixed.
10. Minor, a line with `spec.md` before "approved" was missed by `doctor`: fixed.

Every fix in the hooks was seen failing first. The whole suite on the result: 177 of 177.

## R2, scoped. Snapshot: b8b1259
Fresh reviewer Opus 5.6: must=1 should=1 minor=1. Findings 2 to 10 addressed, the rejection of 8 holds (listing 12,702 entries 19 ms, one by one 53 ms).
1. Must, finding 1 was not closed on Windows: a shim of npm or pnpm does `exec node`, Git Bash then loses the parent link, and `taskkill /T` missed the
   formatter in 5 of 7 command forms: fixed, `hooks/timed.mjs` ends the whole process group. Four forms in the test, three seen failing first.
2. Should, `powershell` as an argument (`gh pr create -l powershell -t '...'`, `git switch powershell` on the line before) made a mention count as a command:
   fixed, it counts only where a command starts.
3. Minor, `bash -ce`, `pwsh -cwa`, `pwsh -Command ('...')` were not seen: fixed.

## R3, scoped, the last. Snapshot: 7d9cfd4
Fresh reviewer Opus 5.6: must=0 should=1 minor=3. All three findings of R2 addressed.
1. Should, a formatter behind `timeout 60` or `set -m` gets a process group of its own and outlived the limit: fixed, by session instead of group (the
   reviewer had run that change), and with `pkill -s` on Linux and macOS. The form is in the test, seen failing first on Windows.
2. Minor, with a few milliseconds left the session is not known yet: fixed, `fix` does not start with less than a second left.
3. Minor, `bash -euxc` and `$x = powershell "..."` were hidden again: fixed. `sudo powershell "..."` and the like: named in ROADMAP.
4. Minor, `rg -t sh -ce '...'` is refused: Ruling: left, named in ROADMAP. Cost if wrong: one search written another way.
No reviewer read these last fixes, since three rounds are the limit; the tests and CI did.

Outside this change: in the Bash tool a ban written as `(^|[;&|\s])npm` does not match right after the quote of `bash -c 'npm ...'`. It was so before; a line
in ROADMAP, since closing it is a new hold for old configs.

## Proof
| Requirement | Result | Evidence |
|---|---|---|
| S1 delegated | PASS | start printed `The owner delegated in .: spec, merge, last-round`; a live session quoted it; a wrong word granted nothing |
| S2 upstream faults | PASS | read: finish first, at once only for security or loss of data |
| S3 release audit | PASS | read: two agents, five questions, linked from SKILL.md |
| S4 verifier, whole pages | PASS | `node --test hooks/hosts.test.mjs`: 3 pass, 0 fail; same states in the spec template |
| S5 no lesson count at start | PASS | start printed nothing of a ledger with repeated classes |
| S6 verifyFull | PASS | doctor printed `program not found: nosuchprogram` and `globs that match no file: nothing/**`; Stop left no file of it |
| S7 this skill decides | PASS | read in SKILL.md |
| S8 check.fix | PASS | a live session: three edits in a row succeeded, the file ended as `ALPHA\nBETA\nGAMMA`; killed late writer: see finding 1, the test reads `second` |
| S9 accounting cut | PASS | `metrics.mjs` is gone, no reference to it |
| S10 doctor reads CLAUDE.md | PASS | failed at first (finding 5); the test now reads `CLAUDE.md lines 2, 4, 5, 7, 8, 9, 10` |
| S11 ROADMAP | PASS | read |
| S12 temp files | PASS | 8 days old deleted, 6 days old and foreign files kept, second start that day deleted nothing |
| S13 PowerShell | PASS | a live call returned `Blocked by sdlc.json: use pnpm, never npm`; the forms of finding 2 and 3 are in the tests |
| S14 Looked at first | PASS | read in the template |
| S15 old configs | PASS | 0.14.1 and 0.15.0 gave the same start text, ban and Stop result; on two real projects only the lessons line is gone |
| S16 docs agree | PASS | failed at first (finding 6); `node --test hooks/docs.test.mjs`: 3 pass, 0 fail; five manifests at 0.15.0 |
