# Review: push skills, do not name them (0.8.0)

Base: 3e4ccc2. Budget: 1 full + 2 scoped; used 1 + 2 (cap reached). Verifier skipped: checked live with the canary eval.

## R1 (full): must=0 should=2 minor=3 (snapshot 23ba06e)
1. Should: rule-card seen key had no agent. Fixed, test failed first.
2. Should: compaction transcript offset untested. Test added; fails with the offset removed.
3. Minor: a skill over the 3-per-prompt cap was marked and never sent. Fixed.
4. Minor: shipped debug route matched "write a failing test". Narrowed.
5. Minor: doctor node check untested. Test added.

## R2 (scoped, `--since 23ba06e`): both Should addressed, verdict ship.
Minors 3-5 were fixed after the loop and are not independently reviewed.

## Evidence on the final tree
- `npm test`: 186 pass, 0 fail.
- `evals/manual/skill-canary.sh`, Haiku, followed/runs:

| case | 0.7.8 | 0.8.0 before Minors | 0.8.0 final |
|---|---|---|---|
| edit | 3/3 | 3/3 | 3/3 |
| shell | 1/5 | 5/5 | 2/3 |
| bug | 0/5 | 5/5 | 3/3 |

- `doctor` here: all repos ok; one recorded repo folder no longer exists.

## R3 (scoped, last round; 4d3985d..bddf699): previous findings addressed, verdict fix 1 (must=1 should=0 minor=3)
Change under review: after R2, live hard cases showed a skill cut at 9,000 was not followed, so a Claude refusal now carries up to 40,000 with mandatory wording.
1. Must: debug route missed "tests fail". Fixed, test failed first.
2. Minor: stale "9k" in spec.md and plan.md. Fixed.
3. Minor: reason said "text below" with no text. Fixed, test failed first.
4. Minor: canary had no long-skill case. Added `long`.
- Also (outside scope): board text summary label now matches board.html.
The four fixes above are **not independently rechecked**: no fourth round.

## Hard cases, Haiku (scratch eval, final code before the R3 fixes)
cut 4/5, multi 5/5, sub 3/5. At a 9,000 budget: 0/5, 1/5, 3/5. A Haiku subagent still ignores a delivered skill about 2 in 5.

## After the R3 fixes
- `npm test`: 187 pass, 0 fail.
- canary `long` (about 16k skill): 0.8.0 5/5, 0.7.8 4/5 (the agent loads the skill itself after the refusal; the sample is too small to separate them). canary `edit`: 1/1.

## Not checked
Live runs on Codex, Antigravity, Gemini. Subagent delivery and post-compaction delivery in a live session.
