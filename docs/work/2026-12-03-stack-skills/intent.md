# Intent: skills by stack, and proof of what was loaded
Author: dafoggo. Status: accepted (the user delegated: "nghiên cứu kỹ để xử lý ... bản plugin tốt nhất").
Source: the skill-inventory audit (docs/work/2026-12-03-skill-inventory) and the session's follow-up questions. Record: none.

## Problem
- The skill gate (0.5.17/0.5.18) works only in repos that have an sdlc.json with a `skills` map. A repo not yet
  initialised is blind: the agent does not learn which of the ~140 library skills fit the code it edits.
- Library skills are not listed by the host, so the agent must Read their SKILL.md; nothing records whether it did.
  The user cannot see which skills an agent decided to use, and asking the agent to self-report is unverifiable.

## Outcome
1. A repo with no sdlc.json (or one without `skills`) gets skill routing from its stack: detected from its manifests,
   mapped by a shipped default map plus an optional user map, only to skills that exist on disk.
2. Every skill decision is traced (gate refused, Skill tool call, Read of a SKILL.md) to a local file, and
   `sdlc trace` prints, per session, what was gated, what was loaded and what was gated but never loaded.
3. Token cost stays near zero: one start line for a repo without a curated map, refusals once per skill per session.

## Touches
hooks/sdlc.mjs, new hooks/stacks.json, hooks/claude-codex.json (a Read matcher), tests, skills/sdlc and sdlc-init
text, README/ARCHITECTURE/ROADMAP, five manifests (0.6.0).

## Constraints
No dependency. A repo's own `skills` list wins over the stack map (curated beats guessed); `"stacks": false` opts out.
Never suggest a skill that is not on disk. A broken map or unwritable trace file must not wedge a session.
Out of scope: business map; trace on Gemini/Antigravity (their wiring has no Read hook) beyond Skill and gate events.

## Open questions
None: the user delegated the calls.
