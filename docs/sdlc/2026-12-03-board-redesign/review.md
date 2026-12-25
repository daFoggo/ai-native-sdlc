# Review: board redesign
Lane L. Base: b8c9f50477f6eb66ad1d20c5f081cd4413cf0b12 (snapshot; tree held only the research doc). Budget: R1 full (opus), up to two scoped rounds.
Approvals: owner delegated the calls (2026-12-03), no gate stops. Verifier skipped: checked live by hand in the browser pane (owner's rule).

## Live check (browser pane, local http server, real trace)
- Dark and light, 360 px: no sideways scroll (scrollWidth 360), no console error after the fix below.
- DOMContentLoaded 37 ms, 885 DOM nodes (budget 400 ms, 3000).
- Found by looking: a top-level `const top` blanked the page (window.top owns the name); renamed, test added.
- HTML 143 KB on the real trace; 2 MB test trace 157 KB (limit 160). Own JS 22 KB, CSS 7 KB, uPlot 53 KB.
- uPlot is 51 KB min, not the 45 KB estimated in research.md; budget set from the measured file.
- Not done: contrast of the chart palette (--c1..c5) was not run through dataviz validate_palette.js.

## R1 (full, opus): 0 must, 2 should, 4 minor. Verdict: fix 1, 2
1. Fix-next tab links guessed by regex: fixed. `suggest()` now returns `{text, tabs}`; the board gets `suggestionTabs`. Test: every suggestion names its tab.
2. Spec items built differently (R2 tile, R3 length, R4 sessions metric, T2 bar, T3 dots, T1 label): R3 fixed in code (3 lines + fold); the rest ruled, spec updated.
   Ruling: tile shows refusals, not refusals+blocks — blocks are in the Also rows — cost if wrong: one number less on the tile.
   Ruling: T2 map and T3 rounds stay tables — cost if wrong: less visual than the owner's rule 1; both go to the layout audit.
3. Dark/light listener on an empty page: guarded (`cur &&`).
4. Dead `stat`: removed.
5. Rolling 24 h buckets misaligned with uPlot ticks: now UTC days, x at UTC noon, labels "dd-mm (UTC)". Test with fixed dates.
6. `daily.reviews` untested: added.
Also after R1: chart palette replaced by the dataviz reference slots; validator: all checks pass in dark, pass in light with a WARN (aqua 2.74:1, yellow 2.11:1 on the light surface), relief is the legend with names and the table view.
Declined to judge by the reviewer: chip/tile links scroll to an element id. Left as is.

## Final numbers (usd/units/visual map/copy-prompt/borders pass)
Full suite 171/171. Real board 157 KB (budget 160, cap 200). Own JS ~28 KB (≤30), CSS ~8.8 KB (≤9). Checked at 390 px light: Overview, Skills (injected demo map), Review; no horizontal scroll; copy prompt text read from the textarea, clipboard fallback message shown in the pane.

## R1 on the usd/V1–V5 change (reviewer: 1 must, 2 should, 3 minor), all fixed in one pass
1. Must: a round without usd showed a bare dash once any round had usd: now falls back to the eq cost (board.html `bar`).
2. Should: JS budget raise recorded in usd-units spec item 7.
3. Should: test added that rounds and the summary mean carry usd (0.0149/0.0299 → 0.022).
4. Minor: copy fallback opens the preview fold before select(). 5. Opus-4-2 price entry commented. 6. Footer double space removed.
Declined by reviewer, not done: sessions in dollars; Sonnet 4.x >200k tier; msg not shown on the board. No R2: fixes are one-liners with a test for the logic one; say if you want a scoped round.

## R2 (scoped, sonnet/opus per hook) on the R1 fixes and V6: verdict ship, 0 must, 0 should, 2 minor, both fixed
- release() returns nothing when no start line carried a version (no "on null").
- "By plugin version" says events are attributed by the last start before them (session spanning an update may be misattributed).
