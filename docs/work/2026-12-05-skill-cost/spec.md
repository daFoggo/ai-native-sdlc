# Spec: cheaper delivery without losing follow-through (lane M)

Base: 512e183. Approval: owner asked to keep quality while cutting token use and to fix this machine's problems.

## Requirements
- R1 A skill or rule card that does not fit its share of the delivery budget is not cut: its heading and a mandatory "Read <path> to the end before you change anything" are delivered instead. It is not marked loaded.
- R2 Each `deliver` trace event records `chars`; `trace` reports the characters put in context per session.
- R3 Prompt routing also reads `~/.sdlc/routes.json` (this machine, any folder), same shape as the shipped routes, between the shipped ones and the repo's. `"routes": false` still turns all off.

## Measured (Haiku, 5 runs, ~16k skill)
Before: cut at 9,000 followed 1/5 (prompt), 5/5 (gate). Pointer: 5/5 and 5/5, about $0.0072 a run against $0.0066.

## Areas of concern
- ~/.sdlc/routes.json is the user's own file: same trust as their settings. A broken file or pattern must cost only itself.

## Second pass (R1-R3 closed; base: snapshot 1acaa52)
- R4 Prompt routing ignores text the host wrote (task and system notices, command output, agent messages).
- R5 After 60,000 characters delivered into one agent's context, further skills are given as paths only; a compaction or clear resets it. Hosts without a session id are not capped.
