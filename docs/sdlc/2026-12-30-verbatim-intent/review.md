# Review
Base: 1c384a9. Rounds: at most three.

## Before the build
The idea was judged by an independent agent (Opus 5.6, high): build the quote inside `spec.md`, not a separate `intent.md`. Taken. It also asked for
a run on a correct spec with a replaced quote (three runs, no false finding about the request) and for the reviewer with inline quotes (3/3).

## R1, full. Snapshot: 4a9376d
must=0 should=1 minor=2
1. Should, the hand-off bullet in `rare-cases.md` silences the "no fresh read" line once the draft is committed, and nobody asked for it: fixed, bullet dropped.
2. Minor, the template says nothing on long issues and on what is left out: fixed.
3. Minor, no word on what to quote when an alert starts the work: fixed, in `SKILL.md` and the template.

## R2, scoped. Snapshot: 31c0337
must=0 should=0 minor=0. All three addressed, verdict ship. Tests on the final text: 171 of 171 pass. Three more writer runs with the final
wording: 5 of 5 parts word for word each time.

## Proof
| Requirement | Result | Evidence |
|---|---|---|
| all | NOT RUN | no verifier: text that agents read, no page, API or command. The measurements are in `spec.md` |
