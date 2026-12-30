# Spec: trim the plugin (0.14.0)
Status: lane M (the owner ordered the change and delegated the approval). Source: conversation of 2026-12-30, after two audits. Record: none

## Intent
The plugin grew faster than what it gives: in 40 days the hooks file became 11.5 times and SKILL.md 4.5 times as long, Stop had eight reasons
to hold a session, and products built with it still shipped slowly, with unpolished pages. The result must be clearly smaller than 0.13.0.

## Requirements
1. A fix pass that fixes only Minors costs no extra review round. Proved by: reading SKILL.md section 4.
2. No verifier for a change nobody can use yet. Proved by: the same.
3. SKILL.md can be followed in one read. It keeps the lanes, one stop, R1 by a fresh reader, at most three rounds, the verifier for usable
   changes, and verify before the claim. The rest moves to files read only when their case comes up. Proved by: `wc`, and a reader who follows it.
4. When a repo names a design reference, full-page pictures of each built screen are put beside it before e2e tests and records; each
   difference is fixed or written down with its reason; the reviewer gets the pictures. Proved by: SKILL.md section 3, reviewer.md.
5. Stop judges only what this session changed. Proved by: `Stop says nothing about the lessons of a worktree this session only reviewed`.
6. Files changed by git itself are no edits. Proved by: `files that git itself brings in are no edits`, with `the session's own change beside a git
   command is still an edit` for the other side.
7. No project check on a file with open merge conflicts. Proved by: `a file with an open merge conflict is not checked; once resolved it is`.
8. A PASS in a proof table names what was run and its result, or a picture. Proved by: the test of that name.

## Reasons to hold at Stop
| Reason in 0.13.0 | Decision |
|---|---|
| `verify` fails | Kept: a real fault |
| A reviewer reply with no `Counts:` line | Kept: the review did not happen |
| A PASS that shows nothing | Kept, and repaired. A command or file name alone passed; now it needs a result. It ran only after a Claude Code reviewer subagent; now it reads each `review.md` the session wrote, on every host |
| A spec without a fresh read | One plain line to the user, no hold: it also caught drafts. Not on Antigravity, where a line would hold the agent |
| No `## Proof` table | Removed: a row that says NOT RUN satisfied it |
| `lessons.md` not updated after a review | Removed: bookkeeping. The skill still asks for the line |
| A repeated mistake with no guard | Removed: it caught worktrees the session never changed. Session start still names them |
| A closed review with user messages | Removed: it fired in nearly every session with a conversation |

An open Must and a missing review for new logic were never reasons to hold, in 0.13.0 either; none was added.

## Safe because
What git wrote is read from git, not guessed: commits from the reflog (`commit:` and `commit (amend):` since the old HEAD), files from the index.
A command that also stages files (`git add`, `mv`, `rm`, `apply`) keeps the old, stricter reading. Proved by the tests of requirement 6.

## Areas of concern
- With the reflog turned off, a commit made in the same shell command is not attributed, so its files are not checked until `verify`.
- These still count as the session's edits, a warning too many: `git merge --squash up && git commit`, `git cherry-pick -n up && git commit`,
  `git restore --source=up ...`, any git command joined with `git add`, and a conflict without markers (a binary file, one side deleted).
- The evidence rule reads form, not truth. On 154 real PASS rows of one repo it finds 16: 15 name only files, commands or a commit, and one gives its
  result in words before the name, which it does not see (held once, by mistake).
- With the three lesson holds gone, only the skill's text asks for a line in `lessons.md`.
