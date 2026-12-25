# Learning loop, and six defects found by the audit

Source: audit of 0.9.0 on 2026-12-25. The owner rarely types commands and wants learning to be part of the process.

## Outcome

A mistake a review finds is written down, a mistake that comes back gets a guard, and a new session is told what is
still open, all without a command.

## Requirements (each proven in `hooks/sdlc.test.mjs`)

1. Stop holds once per full review with a Must or Should fix, in the reviewed repo, unless `<artifacts>/lessons.md` was written after the review ended.
2. A class with two or more lines whose newest names no existing guard holds Stop once per session in a repo that had a full review in it, also a clean one. The latest date is the newest line.
3. Session start names those classes. A guard that exists closes them.
4. `denyBash` of a command that starts with `cd <folder> &&` is the destination's, not the session's. `approve` keeps every repo's rule. Git Bash paths (`/d/x`) resolve on Windows. A command that still names the session's repo keeps its rules.
5. A plugin skill comes from the newest cached version.
6. `routes` is a known key; a route to a skill that is not installed is reported at start (once per version) and by `doctor`.
7. A routed skill of about 9,400 characters is shown whole and the reply stays under 10,000. Advice that had to cut a text no longer counts for the gate.
8. Opus 5.6 and Sonnet 5.6 have their own prices.
9. Skill text: read the history before changing code whose reason is unclear. It replaces the owner's `/why` command, which was hardly ever typed. No test: it is guidance.

## Areas of concern

- The ledger's modification time is the only sign the agent wrote it: another session writing it also counts.
- Only Claude Code records reviewer results; other hosts rely on the skill text.
- A correction by the user is not detected by a hook; the skill text asks for the line.
