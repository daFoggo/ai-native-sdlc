# Spec: redesign sdlc board

Record: none. Approval: delegated by owner (see intent.md).

## Requirements

### Budgets (replace spec 0.7.0 req 14; measured by a test)
B1. Zero external request or dependency. uPlot 1.6.32 (MIT) is vendored in `hooks/vendor/` and inlined.
B2. Generated HTML ≤ 160 KB with the repo's real trace and fixtures (hard cap 200 KB). Parts: uPlot JS+CSS ≤ 54 KB; board JS (collapsed whitespace) ≤ 30 KB (raised from 26 after the visual map, rounds and copy-prompt; the 160 KB total still binds); board CSS ≤ 9 KB; data JSON ≤ 62 KB.
B3. Render under 400 ms from `file://`; DOM nodes ≤ 3000 on the real trace.

### Data (aggregate, `board.mjs`)
D1. Each repo view gets `daily`: 14 UTC-day buckets (oldest first, today last and still running) of `cost`, `reviews`, `refusals`, `sessions`. A day with no priced cost is `null`, never 0.
D2. `inventory` shrinks: no per-skill repeated strings; page rebuilds the text. Data stays ≤ B2 limit.
D3. Existing fields stay, so `summaryText` and tests keep working.

### Reading flow (Overview tab, top to bottom)
R1. Health strip: one chip per verdict (glyph + word + 3-word question), worst first. Colour only encodes state and always has a glyph/word.
R2. Hero row: 3 tiles (cost, review rounds, refusals; verify blocks sit in the Also rows, decided after R1) each with big number, ▲▼ delta vs last week, SVG sparkline of `daily`. One emphasis level on the page: the worst verdict or the hero row; everything else flat. Each tile links (`#tab`) to its detail tab.
R3. Fix next: 3 lines, the other two behind "Show more", each with the tab link its rule chose (`suggestionTabs`); empty state is one short line.
R4. uPlot chart "last 14 days" with a metric switch (cost / reviews / refusals), plus a table fallback inside `details`. Series colours come from CSS variables and re-read on `prefers-color-scheme` change.
R5. Cost split: one horizontal stacked bar (SVG/CSS) by agent type with direct labels; the old table moves into `details`.
R6. Remaining KPIs (sessions, gated then loaded, hook errors, reviewer cost) as small keyed rows, not tiles.

### Other tabs
T1. Tabs: Overview / Skills (skills + plugins) / Review & friction / Sessions. Deep link `#skills`, `#review`, `#sessions`; old hashes (`#plugins`, `#friction`) map to the new tabs.
T2. Skills: per-skill 2-segment bar (read / never read; not-needed skills are not gated, so they have no row), map stays a table whose status cell carries the glyph and word (● read, ▲ skipped, ○ not needed, ✕ not installed) (decided after R1); on-demand list keeps the family chips and search; plugins as bars (used) and chips (idle).
T3. Review & friction (tab label "Review"): rounds stay a top-5 table with a "Show all" fold (dots by model are in the layout audit); verify and check as p50–p90 range bars this week vs last; refusals as small bars.
T4. Sessions: one line each (time, repo, cost bar, flags `!`); details opens the rest. Session line has ≤ 4 fields.
T5. Any table over 5 rows shows top 5 and "show all".

### Look
L1. Tokens at `:root` for every colour; one radius (6 px); inner radius = max(8px, outer − padding) for nested boxes; row gap = 2 × column gap in tile grids; no card inside a card; labels sentence case. `text-box: trim` where supported.
L2. Light and dark, 360 px wide with no sideways page scroll, `:focus-visible`, `prefers-reduced-motion`, contrast ≥ 4.5:1 for text. Charts have a text alternative.
L3. Empty or missing data: tiles keep their height and say "not enough data".

## Areas of concern
- uPlot draws on canvas: colours do not follow CSS automatically (R4 re-reads variables), and a11y needs the table fallback.
- `hidden="until-found"` panels have zero size: create uPlot only when its panel is visible (resize on tab select).
- Budget B2 is tight (about 146 KB of parts); if the real trace pushes the data over 62 KB, the repo cap on sessions/rounds shrinks first.
- Delta ▲▼ colour only where direction means something (kept from 0.7.0).

## Approaches
A. SVG by hand only (smallest, no chart interactions). B. uPlot for the time chart + SVG/CSS for the rest (chosen by owner). C. Chart.js/ECharts (rejected: size). Owner picked B on 2026-12-03.

## Out of scope
Hook trace format, `summaryText`, the CLI.
