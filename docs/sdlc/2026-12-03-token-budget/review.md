# Review: 0.7.5 batch A (board)

Base: 93980970f41971f50eb394f0593ea88bef24f944 (snapshot of the dirty 0.7.4 tree, so the package holds only 0.7.5).
R1 package snapshot: db5430d2e3eeef7bc2adf7f62dce32a8e76b3dc4.
Budget: R1 full (Opus) + up to two scoped rounds; Minor fixed after the last round. Verifier skipped by the owner (board
checked in the browser by hand, below).

## Skills loaded per stage (`node hooks/sdlc.mjs trace`)

| Stage | Skill | Trace |
|---|---|---|
| Lane, process | `sdlc:sdlc` | loaded (skill) |
| Intent, spec | `superpowers:brainstorming` | loaded (skill) |
| Plan | `superpowers:writing-plans` | loaded (skill) |
| Build | inline (sdlc `build` role); style `ponytail` through hooks | gated 0 (no mapped skill for `hooks/**`) |

Trace line at the end of the build: `session 86bdbffa…: gated 0, loaded 3 — sdlc:sdlc, superpowers:brainstorming,
superpowers:writing-plans`.

## Browser check (built-in browser, worst-case data)

Data: a copy of the real trace plus this session's own transcript run through the 0.7.5 Stop scan (main: 1,991,889 eq
in 68 turns), plus synthetic worst case: 40 subagents with 90-character type names and costs near 10^12, an emoji and
Cyrillic/Japanese repo name, a 100-character repo name, an id-less dispatch, 12 gates of 55-character skill names.

- 375 px, dark: no horizontal page scroll (scrollWidth 375); tables scroll inside their region. Found and fixed: the
  "repo" label broke one letter per line (text node shrank to 0 in the flex row; now a `flex: none` span).
- Skills tab: wattprint-nextjs "Build React components" lists 12 on-hand skills from the library's "React, UI & Design"
  section, +1 more. Found and fixed: the on-hand cell was 10rem wide and made rows very tall; now 22rem.
- Desktop, light: renders; Overview shows the cost tiles and "Where the cost went".
- Console: no message in either mode.
- Size and time: the 2 MB trace test gives 94,520 bytes in 82 ms; the real board CLI ran in 0.15 s.
- Found and fixed before review: pre-0.7.5 data printed "0 eq"; unknown cost now reads "—" (test added first).

## Verify

- Before R1: `npm test` 163 of 163 pass, 65 s.

## Not checked

- Cost figures against Anthropic's usage page: not re-measured in this session (owner's instruction).
- The Plugins tab "not from a plugin install" with the real installed_plugins.json: the check home had none, so every
  row said so; the unit test covers both cases.
- Codex, Gemini, Antigravity: they write no usage, so their cost stays "—" (by design, spec Areas of concern).

## R1 (full, sdlc:reviewer on opus): Counts must=1 should=1 minor=2, verdict fix 1, 2

1. Must, `board.mjs` mapHealth: the inventory marked on-hand skills from the list already cut to 12; a library section
   of 34 left 21 skills "on demand". Fixed: the full list is kept per row (`hands`), only the page's `also` is cut.
   Test first: a 15-skill section, `also` 12 + 2 more, all 14 on hand in the inventory (failed on big-13, big-14).
2. Should, `board.test.mjs`: no test for two id-less dispatches in one session. Added: both dispatches before both
   results; each takes its own result and the review cost is 550, not 1,000. The code was already right (the `taken`
   set); the test pins it.
3. Minor: "—%" in the text summary when nothing was gated. After the last round.
4. Minor: a session's cost includes subagents while its turns count only main. After the last round.

Reviewer also noted, not judged: the session-summary flags written only when set (page size) and the `repo` label span
(the 375 px fix above). Not checked by the reviewer: resumed or forked transcripts copying earlier lines (7
transcripts, no id in two files).

R2 package: snapshot 3b71e501939082786eeb331bb05966ae070cb079 (`--since db5430d`), 4 code lines.

## R2 (scoped, sdlc:reviewer, 4 code lines): Counts must=0 should=0 minor=0, verdict ship

Both findings addressed; no new breakage in the fix diff.

## Minor pass (after the last round)

- 3: the text summary prints "—" alone, not "—%", when nothing was gated. Copy, no test.
- 4: a session's turns now count the same runs as its cost (main plus priced subagents). Test first: main 10 + scout 3
  gave 10, now 13.

## Result

- Rounds used: 2 of 3 (R1 full, R2 scoped). No ruling, nothing deferred, no debt added.
- Final `npm test`: 163 of 163 pass, 54 s.

## Not done in batch A, by decision

- Request item 9 (`/clear` reminder at Stop over 150 k): dropped by the owner's word, spec D1. It belongs to batch B and
  stays out of it.
- The on-hand list uses the library's INDEX sections. A section is broad ("React, UI & Design" holds `pptx` and
  `data-visualization` beside `impeccable`), and work whose skill is in no section (wattprint-nextjs "Styles, tokens and
  theme" → `design-system`, repo-local) gets none. The exact list per work is the entry's `also` in that repo's
  sdlc.json, which only the owner should set.
