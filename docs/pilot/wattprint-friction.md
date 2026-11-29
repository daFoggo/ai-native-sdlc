# Friction log: sdlc 0.5.4 pilot on wattprint (from 2026-11-23)

Same columns as `docs/work/*/friction.md`. Kind: plugin, superpowers, ponytail, session, repo (a repo's own sdlc.json).
Hand-written task rows live in the user's sheet; this file holds what the agent hit and fixed or proposes.

| # | Kind | What happened | Cost | Proposed fix / status |
|---|---|---|---|---|
| P1 | plugin | `denyBash` regexes run over the whole command text, so a read-only command that only *mentions* a banned phrase is refused: the expo onboarding agent's grep, and the main session's own probe loop that listed `pnpm add …` inside a quoted string. | One retry each; the agent has to move test strings into a file | Fixed in 0.5.4: `runnable()` blanks quoted text and heredoc bodies before `denyBash`/`approve` match, keeping what a shell runs (`sh -c`, `bash -lc`, `eval`, `ssh host`, `bash <<EOF`); test covers both sides |
| P2 | plugin (sdlc-init) | The deny pattern sdlc-init wrote for wattprint-expo, `pnpm\s+(add\|install)\s+…`, also refused `pnpm install --frozen-lockfile`; caught only because the main session probed it. | Would block every reinstall in expo | Fixed in the repo (`pnpm\s+add`). sdlc-init step 10: prove each `denyBash` against one legit command beside the banned one |
| P3 | plugin (sdlc-init) | Skills turned off in `settings.local.json` (`skillOverrides: off`: `fastapi` in backend, `wattprint-base` in expo) can still be mapped in `skills`; the guard then refuses an edit the agent cannot satisfy by loading the skill. | One wasted turn per session per skill | Turned the two skills back on (user's choice). Fixed in 0.5.6: `start` reports a mapped skill that a settings layer turns off, and the skill gate skips it |
| P4 | plugin | On the shared server (load average ~500) expo's verify ran 15 min the first time and 3 jest tests timed out; alone it takes ~76 s. Over `verifyTimeout` the Stop hook only warns, so a slow box degrades to no verify. | Up to 9 min per Stop under load | Watch in the pilot with #9; candidate: a `verifyFast` per changed area |
| P5 | session | Backend `sdlc.json` pointed `debt` at `../wattprint-nextjs/docs/debt.md`, a folder renamed to `wattprint-web`; nothing reported the dead path. | Debt entries would land nowhere | Fixed (backend 6030490). Fixed in 0.5.6: `start` reports `debt`/`artifacts` whose folder is gone, a `map` with no map.json and unknown keys (docs/ARCHITECTURE.md, boundary 3) |
| P6 | plugin | `review-package` copied the real index for its snapshot, giving the copy a fresh mtime; git then trusted the stat cache of a file edited in the same second it was staged (racy git) and left that change out of the package. Showed as `review-package.test.mjs` failing 1-2 random tests per run on clean HEAD. | A reviewer could miss part of the change; flaky suite | Fixed in 0.5.4: the copy keeps the real index's mtime; 5 runs in a row green, suite 73/73 |
| P7 | plugin | `approve` gates answer the PreToolUse hook with `"ask"`, and Claude Code shows that prompt even in `bypassPermissions`: the user who turned prompts off still got asked for every `docker compose up/build` and migration edit in wattprint-backend. | One blocked turn per gated command; the user asked twice to stop the prompts | Fixed in 0.5.5: in `bypassPermissions` an `"ask"` yields to the session's mode (nothing emitted); `deny` (secrets, `denyBash`, `protect`) still blocks; test runs the hook in both modes |
| P8 | plugin | 0.5.6 `skillMap` accepted only a string `glob`, so wattprint-web (one skill mapped to `["apps/dashboard/**", "apps/web/**"]`) and backend were reported "malformed" at start, and the guard silently stopped enforcing those skills. `matches()` had always taken a list. | Skill gate off in web and backend; a false config warning every session | Fixed in 0.5.7: a glob is a string or a non-empty list of strings; test covers a list (start quiet, guard enforces) and bad lists (`[]`, mixed types) |

- **P9 (2026-11-24, 0.5.8)** "Minor goes to the debt list" let the agent park every R1 Minor and audit leftover in
  docs/debt.md and report done. The owner's rule is that debt is paid, not parked: Minors are now fixed in one pass
  after the loop (no extra round), and the debt file holds only user-deferred items and `shortcut:` limits.

- **P10 (2026-11-24, 0.5.9)** The reviewer agent defaulted to `opus`, so every call without a `model` ran on the
  most expensive tier: 58 of 78 opus reviews in the wattprint pilot, and the plugin was 11 % of the owner's usage.
  The default is now `sonnet`; the skill tells lane L R1 to pass `opus` (still the only round that needs it).

- **P11 (2026-11-30, 0.5.10)** On native Windows the hook resolved the WSL launcher and failed before
  running the repository check. The colon-separated `pathPrepend` was also invalid for Windows. The
  runner now uses the platform separator and puts standard Git Bash locations before the inherited PATH.
- **P12 (2026-11-30, 0.5.10)** WattPrint privacy requested one round to save time. SOA used a second
  scoped round to confirm two fixes. The task handoff now states the review budget, the rounds used and
  the outcome of each check so a temporary package is optional for reading the result.

- **P13 (2026-11-30, 0.5.11)** Expo's local pilot runs format checking at Stop (2.1 s measured)
  and the full verify at handoff (45.4 s with 505 tests passed). Hook checks have a 15-second command
  budget per edit. Launch failures get one verified Bash fallback, and timeouts or missing commands
  give a pending result. The shared-server load from P4 has not been retested.
