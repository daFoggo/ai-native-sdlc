# Review: trim the plugin

Base: 97a3e9a
Snapshot (R1): fc67dde

## R1, full: must=1 should=5
The findings as the orchestrator handed them over; the reviewer's full reply is in its own thread.

1. **Must.** `bashCheck` skipped every unmerged path, also when the same command had resolved it (`git merge up; echo 'bad resolved' > a.ts;
   echo mine > vendor/x.ts`): no failed check, no warning for a protected file. **Fixed**: skipped only while the file has conflict markers.
   Test: `a conflict the same command resolved is the session's edit; one still open is not`.
2. **Should.** The "no fresh read" line was marked as said before it was shown, and lost when verify failed or something else held. **Fixed**: unread specs are
   looked for, and marked, only when nothing holds this Stop. Test: `a spec nobody else read: the line waits until nothing holds the agent ...`.
3. **Should.** On Antigravity that line held the agent. **Fixed**: not sent there; REFERENCE.md says so. Same test.
4. **Should.** Two names with no result passed as evidence. **Fixed**: every command, link, file name (with its line) and joining word is taken out first;
   output in backticks after a command still counts. Test: `a PASS in a proof table this session wrote ...`, new rows in the bare list.
5. **Should.** A `review.md` already in HEAD was judged whole. **Fixed**: rows that were bare in the HEAD before the session's first write are ignored, so a
   commit by the session itself does not hide its rows. Test: `proof rows from an earlier change are left alone ...`.
6. **Should.** `git merge --squash` and `git cherry-pick -n` followed by a commit, and `git restore --source`, still count as edits. **Fixed as asked**: named in
   REFERENCE.md and in Areas of concern; no code.

## Proof

| Requirement | Result | Evidence |
| --- | --- | --- |
| All | NOT RUN | No verifier: hooks and skill text with no page or API. The tests in the spec cover 5 to 8 |
