# Review: `approve[].preview`

- **Base:** `7d1af7c1dca0dd90b2205ec156307b80a1d6f945`
- **R1 Snapshot:** `989ac6665df5e36173b51ec138dfbba4b5cb123a`

## R1 (full)

**Verdict:** fix 1

1. **Should fix** — `hooks/sdlc.mjs:240-247` (`hooks/sdlc.test.mjs:330-346`): No test exercises a multi-repo `shellRoots` command (`cd ../there && ...`) where `there` defines `approve[].preview` to verify `preview` runs in `there` rather than `e.cwd`.
   - **Action:** Added multi-repo `shellRoots` test in `hooks/sdlc.test.mjs` verifying `pwd` runs in `there` (the owning repo).

**Declined to judge:**
- `hooks/sdlc.mjs:698`: `HOSTS.codex.guard` appends `. Ask the user, and retry only after they approve.` after `g.reason` (existing adapter formatting outside spec).

**Rulings:** None.

**Minors:** None.

## R2 (scoped, `--since 989ac6665df5e36173b51ec138dfbba4b5cb123a`)

**Verdict:** ship

1. Finding 1 (`hooks/sdlc.test.mjs:347-356`): **ADDRESSED**. No new issues.

