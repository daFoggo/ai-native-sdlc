# Review: cheaper delivery (0.8.1)

Verifier skipped: checked live with the canary and hard-case evals.

## Change 1 (lane M, base 512e183): R1-R3
Budget 1 full + 2 scoped; used 1 + 1.
- R1 (full, snapshot 11841f4): must=0 should=1 minor=1.
  1. Should: a delivery of rule cards alone wrote no `deliver` event. Fixed, test failed first.
  2. Minor: an even split pointed at a long first skill while budget went unused. Fixed after the loop, test failed first; not rechecked.
- R2 (scoped, --since 11841f4): ship.

## Change 2 (lane M, base snapshot 1acaa52): R4-R5
- R1 (full): must=0 should=0 minor=1, ship. Minor (merged comments) fixed.
- Reviewer's unchecked case (no session id shares one budget): fixed, test failed first; not rechecked.

## Evals (followed / runs)
- Long skill (~16k) by prompt route, Haiku: cut at 9,000 1/5; pointer 5/5. Sonnet 3/3.
- 25k skill on a Claude refusal, Haiku, 10 runs: whole 10/10; pointer only 6/10. So 40,000 stays.
- Haiku multi 4/5, subagent 4/5; Sonnet 3/3, 3/3.

## Outside the repo
`~/.sdlc/routes.json` written on this machine (16 routes); replayed on 1,040 old prompts, fires on about 3%.
Repos here already map skills or are stack routed; none edited.
