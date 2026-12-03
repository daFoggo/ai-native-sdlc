# Plan: redesign sdlc board

Record: none. Approval: delegated. Build: inline (the tasks share one file, so no subagents). Verifier: skipped, board checked live by hand in the browser pane (owner's rule).

Standards: rule cards bind `hooks/*.mjs` (see `node hooks/sdlc.mjs suggest hooks/board.html`); each task loads what it names before the first edit.

## T1 Vendor uPlot and a size test
Files: `hooks/vendor/uPlot.iife.min.js`, `uPlot.min.css`, `LICENSE` (from npm uplot@1.6.32); `hooks/board.mjs` replaces `/*UPLOT_JS*/` and `/*UPLOT_CSS*/` in `board.html`; `hooks/board.test.mjs` gets a budget test (B2 parts).
Test: generated HTML parts under their limits; no `http(s)://` request in `src`/`href` (uPlot's own comment URLs excluded).

## T2 Data: daily series and slim inventory
Files: `hooks/board.mjs` (`view` adds `daily`; `mapHealth` inventory slimmed), test.
Test first: events spread over 3 days give `daily.cost` with `null` on unpriced days and 14 buckets; inventory size drops and keeps skill names.

## T3 Overview
Files: `hooks/board.html`. Health strip, hero tiles + SVG sparkline, Fix next with links, uPlot chart with switch and fallback, stacked cost bar, KPI rows.
Check: open in browser pane, screenshot light/dark/360 px, console clean.

## T4 Other tabs and merge to 4
Files: `hooks/board.html`. Bars, dot matrix, rounds dots, range bars, session lines, top-5 + show all.
Check: same as T3; keyboard tab order; hash deep links.

## T5 Docs and measure
Files: spec 0.7.0 req 14 pointer, README board line, `ROADMAP.md`. Write numbers (size, DOM nodes, render ms) to `review.md`.

## Risks
Panel hidden when uPlot created (resize on select); budget overrun (trim caps); existing tests that assert old markup (update them with the change).
