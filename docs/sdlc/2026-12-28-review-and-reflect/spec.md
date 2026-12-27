# Spec: review every fix, prove every PASS, learn from the user's words

Status: lane M (reviewer's copy)
Source: a two-day look back at one repo that uses this plugin (40 serious defects, 19 review records). Record: none

## Intent

Three faults came back there. A fix broke something else and nobody reviewed the fix. A `PASS` was written without anything that shows it. The user corrected the agent and the correction was never written down. Two hook messages also told agents to run `git checkout` on files that another session had changed.

## Requirements

1. The skill says: a fix pass that changes code always gets a scoped review, also one that only fixes Minors. Minors are fixed in the same pass as the Musts and Shoulds, so this rarely costs a round. The loop is done when the scoped review of the last fix pass has no Must and no Should. The cap of three rounds stays.
2. The skill says: a request that arrives while a change is open is the next change, unless the user wants it in this one.
3. The skill says: a new check is seen failing once on the fault it is for. A `PASS` names what was run and what came out.
4. Stop holds once per spec when `review.md` has a `## Proof` table with a `PASS` row that names no command, file or link after the `PASS`. The evidence is the column after the result, as the skill says; nothing before it counts, because a requirement names files too (changed after the third review, which found that guessing the column does not work). The message names the rows. A table without `PASS` rows is not held, and a missing table keeps its own message.
5. When a review closes with no Must and no Should, Stop shows the user's own messages since the last time, at most 30, each cut at 300 characters, and asks for one ledger line per correction. Not shown: hook output, notifications, tool results, a compaction summary, subagent prompts, mail of other agents. The first message of the session is the request, so a session with only that one is not held. Held once per closed review at most.
6. The two messages about protected files and tests no longer tell the agent to run `git checkout` straight away. They say to look at the diff first, to undo only what this command did, and to leave a change that somebody else made.
7. A `check` command with `{files}` in place of `{file}` runs once for all files that one tool call changed. `{file}` works as before. The 15 seconds stay shared.
8. Every requirement of 4 to 7 has a test that failed before the code.

## Areas of concern

- 4 reads text: a backtick, a link or a file name counts as evidence, and what it says is not checked. The reviewer still judges it.
- 5 reads the transcript format of Claude Code. On a host without one nothing is shown.
