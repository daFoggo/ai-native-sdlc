# Intent: sdlc board
Author: repo owner. Status: accepted (the owner delegated the open calls on 2026-12-03: "tự đề xuất những gì tốt nhất, rồi xem triển khai theo quy trình").
Source: conversation, 2026-12-03. Record: none

## Problem
"Tôi không thấy plugin đang làm gì trong các session." The trace holds skill gates, loads and reviewer dispatches, but
`sdlc.mjs trace` prints one session at a time, and nothing records refusals, verify runs, after-edit checks, hook
errors, reviewer tokens or findings. The owner cannot answer three questions without reading transcripts:

1. Are skills used? Gated, then loaded what share; skills gated and never loaded; map entries naming a skill that is
   gone; new skills no map names.
2. Is review worth its cost? Per round: model, tokens, findings by severity, to decide sonnet or opus for scoped
   rounds and whether to move the 60-line threshold.
3. Is the plugin in the way? Refusals by kind, how often verify blocks Stop and how long it takes.

## Proposed outcome
`node hooks/sdlc.mjs board` writes `~/.sdlc/board.html` and prints its path. Opened over `file://`, it shows the last
7 days against the 7 before, for the whole machine with a repo filter, a session list that opens to details, and at
most five short suggestions, each with the numbers behind it. Nothing runs in the background.

Added by the agent, accepted under the delegation: hook errors, after-edit check time, sessions that end with verify
still failing or that used all three review rounds, and the plugin version in effect (so a week that spans a release
says so).

## Affected users and systems
The owner on one machine. `hooks/sdlc.mjs` (new trace events, trace rotation, the `board` mode), the reviewer prompt
(`skills/sdlc/references/reviewer.md`: one machine-readable count line), README, docs/ARCHITECTURE.md, ROADMAP.md,
the five manifests (0.7.0).

## Constraints
- No dependency. One self-contained HTML file: no external request, font or library.
- Hooks never throw and stay cheap: each event is one append inside try/catch; no new hook per Read.
- The trace holds no code, prompt or reply text: skill names, relative paths, event kinds, numbers, repo folder names.
- Out of scope for v1: per-repo health, a statusline, the business map, tokens of subagents other than the reviewer,
  cost in money.

## Open questions
None. Decided under the delegation: the week is a rolling 7 days; the reviewer adds a `Counts:` line.
