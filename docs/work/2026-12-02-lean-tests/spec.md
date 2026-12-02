# Spec: fast, lean test suites
Status: approved (the user delegated: "đọc hiểu kĩ các tài liệu đi xong xem phát triển theo quy trình tiếp"). Record: none.

- **Lane:** M (test guidance in the skills and the reviewer prompt; no hook code)
- **Base:** `ce0d842`

## Restatement
- **Goal:** Put what large teams do to keep a test suite fast and small into the sdlc guidance.
- **Problem:** A repo with ~1000 tests makes every Stop wait for the whole suite; agents also write brittle,
  redundant tests.
- **Assumptions:** `verifyFast` (Stop) plus full `verify` (handoff) already gives two tiers; only the guidance on
  what goes in each is missing.
- **Open questions:** none.

## Sources (all opened in this session)
Software Engineering at Google ch11 (test sizes; small = one process, no sleep or I/O), ch12 (test through public
APIs, test behavior), ch13 (prefer real objects, then fakes, over mocks), ch23 (presubmit runs only fast, reliable
tests; affected tests run after submit, slow and flaky ones post-submit); Meta predictive test selection; runner docs:
Vitest `vitest related`, `--changed`; Jest `--findRelatedTests`, `--onlyChanged`; Nx `nx affected -t`.

## Requirements
1. `skills/sdlc/SKILL.md` section 2 test bullet adds: test through the public interface, and prefer the real
   object, then a fake, over a mock.
2. `skills/sdlc-init/SKILL.md` step 5:
   - Inventory measures the suite: total time and the slowest tests (the runner's duration report).
   - `verifyFast`, when the full suite takes longer than the Stop budget, runs only the tests affected by the
     working tree, with the runner's own option: Vitest `vitest run --changed`, Jest `jest --onlyChanged`, Nx
     `nx affected -t test`; full `verify` still runs at handoff, and CI runs everything.
   - Slow, flaky or service-bound tests run in CI only and are named there, as today.
3. `skills/sdlc/references/reviewer.md` (and the agent copy) Lean item adds: a test that restates the implementation,
   or asserts on internals or mock calls where the visible result could be checked.

## Not adopted (why)
- Predictive test selection: needs a model trained on test history; the runners' dependency-based selection is enough.
- Mutation testing, property-based tests, contract tests, CI sharding and remote caching: per-repo tooling choices,
  not process rules; a repo that wants them adds them to its own `verify` or CI.

## Areas of concern
- `--changed` picks tests through the import graph; a test bound by config or fixtures (not imports) may be missed.
  The full `verify` at handoff and CI cover that gap.
- The reviewer gains a Lean case; it must stay Minor and must not reopen the loop.
