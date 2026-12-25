# WattPrint skill routing audit

Baseline: snapshot `608713a` (local SDLC 0.5.11). Review budget: full R1 and a scoped R2.

## Decision

Use native skill discovery for task intent and path-based advice when the agent knows where work belongs.
The agent chooses the relevant skills, can revisit that choice as scope changes, and uses repo instructions when
a skill is unavailable. SDLC still checks results and enforces its protected paths, secrets, and approval policy.
Expo keeps its full skill in one place and exposes a repo-scoped entry point for Codex. The Agent repo points
Text2SQL and data changes to the relevant handbook pages.

Research: [Codex skill guidance](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra),
[skill eval design](https://developers.openai.com/blog/eval-skills), and
[Claude's on-demand loading](https://code.claude.com/docs/en/how-claude-code-works#manage-context-with-skills-and-subagents).

## Evidence

| Trial | Result |
| --- | --- |
| Same three-file patch payload using Next.js, Expo and FastAPI paths | Baseline denied it three times for skill reminders. Candidate had zero skill denials and suggested six skills in three file groups. No project file was edited. |
| Expo lockfile payload | Both guards denied the protected path. |
| Expo and Agent documentation paths | No path-based suggestions. |
| Claude, Codex, Gemini and Antigravity adapter payloads | Each allowed the edit and emitted one after-tool hint. Repeating the payload in the same session did not duplicate the hint. |
| Codex native skills list | Expo's `.agents/skills/wattprint-base/SKILL.md` resolved as enabled at repo scope. |
| Native Codex read-only Expo refresh-error task | Selected WattPrint base, Expo overview and Graphify. Read the canonical WattPrint skill and found the cached-data behavior, typed errors and regression test path. A single sample does not establish selection precision. |
| SDLC full test suite on Windows | 84 passed, exit 0. |
| Expo documentation tests and formatting | 73 link and documentation checks passed; both skill entry files passed Prettier. |
| Agent documentation conventions | Passed for the updated `AGENTS.md`. |
| Native Claude read-only task | Authentication expired before model execution. Adapter tests still exercised the hook outputs. |

R1 verified that enforcement was intact and suggested keeping qualified provider identities distinct and showing
repo-local skill paths. R2 verified both changes. A follow-up regression covers disabling one qualified provider
without hiding another with the same short name.
