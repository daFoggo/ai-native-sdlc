# Lessons

- 2026-12-25 `loose-text-match` a hold read a phrase or a heading anywhere in the spec as the answer, so prose and the template's placeholder turned it off (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-25 `path-shape-missed` a path with a space, parentheses or a leading `./` was not recognised, and nothing said so (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-25 `rule-only-in-prose` agents took a reviewer reply with no `Counts:` line for a review, though the skill said not to (skills/sdlc/SKILL.md) | guard: hooks/sdlc.mjs
- 2026-12-28 `loose-text-match` a filter dropped every message that starts with `<`, so the request behind a slash command was lost and the first correction was taken for it; the proof check missed Windows line ends and bare links (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-28 `test-depends-on-speed` a test left a file less than a second older than the command it checks, so a fast run counted that file too (hooks/sdlc.test.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-28 `docs-behind-code` two new holds had no word in the README, and the skill allowed a round that its own cap forbids (README.md, skills/sdlc/SKILL.md) | guard: none
- 2026-12-28 `fix-broke-other` the fix for a filter that dropped too much let mail of other agents through, and evidence was then looked for in the requirement itself (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-28 `spec-left-open` the spec did not say where evidence stands in the table, the code guessed, and two fix passes guessed wrong (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-28 `path-shape-missed` a repo name was compared as raw text, so `owner/name` in a guard and a URL in the config were not recognised as the same repo, though the message and the reference offer both (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `others-work-blamed` Stop held a session for the lessons of an old worktree, and files from a cherry-pick or merge were reported as its edits (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `loose-text-match` a PASS counted as shown when it only named a command or a file, with no result (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `fix-broke-other` skipping every unmerged path also skipped the ones the same command had resolved, a protected file among them (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `marked-before-shown` the fresh-read line was marked as said and then dropped when verify failed, and on one host it held the agent it should not hold (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `loose-text-match` two command names, or a file with a line number, still counted as a result (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `others-work-blamed` rows of a proof table from an earlier change were held against the session that only edited the file (hooks/sdlc.mjs) | guard: hooks/sdlc.test.mjs
- 2026-12-30 `scope-added` a hand-off rule nobody asked for went into the change and silenced the "no fresh read" line for committed drafts (skills/sdlc/references/rare-cases.md) | guard: none
