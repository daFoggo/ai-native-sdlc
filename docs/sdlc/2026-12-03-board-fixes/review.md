# Review: board fixes, English labels, README rewrite (0.7.4)
Lane M. Base: 49958c9 (clean tree). Budget: R1 full (opus), up to two scoped rounds.

## Checked live
Board rebuilt from the real trace and opened in the browser pane (served from localhost), desktop and 375 px:
- the dropdown opens on "all repos";
- the Skills tab shows English labels and full repo names, with no non-ASCII text;
- the page has no horizontal overflow at 375 px, and the console shows no error.

The six-repo session read "a + b + 4 more" in the served file. The pane showed a cached copy, so this was checked
with a no-store fetch.

## R1 (full, opus)
Package: sdlc-review-49958c9-353fa2b (temporary). Snapshot: 353fa2b.
Verdict: fix 1, 2. Counts: must=2 should=0 minor=4. 164 s, 76,637 tokens.

1. Must: the README said the plugin has no rules of its own and that every refusal names an `sdlc.json` rule. The
   secret scan, stack routing and the subagent build gate are the plugin's own rules. Fixed: the README names all
   three, and the session table lists the subagent refusal.
2. Must: the README said verify blocks Stop at most three times per session. The count resets each user turn
   (`stop_hook_active === false`). Fixed in the README.
3. Minor: `providers` was missing `style` and `review`. Fixed.
4. Minor: the `state.json` row was missing the repos already offered `sdlc-init`. Fixed.
5. Minor: a test comment said six repos where the test uses four. Fixed.
6. Minor: the new test and the spec named the owner's project. Fixed: the guard now matches `repo.replace(`. The page
   at 49958c9 fails it, checked by hand.

A process slip: the "+ N more" cap was written with its test in the same step, so that test was never seen red.

## R2 (scoped)
Package: sdlc-review-353fa2b-b6a95fc (temporary). Snapshot: b6a95fc.
Verdict: ship. Counts: must=0 should=0 minor=0. All six R1 findings were addressed.

Outside scope, also fixed: a comment in `hooks/sdlc.test.mjs` named the same project.

## Done
Rounds used: R1 and R2.
- Full `npm test` before the R1 fixes: 156/156 pass, 55 s.
- After the fixes, `board.test.mjs` (25) and `sdlc.test.mjs` pass. Those fixes changed only the README, the spec, a
  test and test comments.
- Nothing is committed. The wattprint `sdlc.json` files are translated but uncommitted in their own repos.
