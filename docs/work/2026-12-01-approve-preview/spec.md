# Spec: Blast-radius `preview` for `approve` gates

- **Lane:** M
- **Base:** `7d1af7c1dca0dd90b2205ec156307b80a1d6f945`
- **Approved:** user delegated ("cứ theo hướng nào tốt nhất tự đề xuất ra để triển khai, làm theo đúng quy trình đi")

## Restatement

- **Goal:** Let any `approve` gate in `sdlc.json` (`pattern` or `glob`) optionally run a bounded dry-run `preview` command and append its output to the approval `reason` before asking the user.
- **Problem it solves:** Today `approve` gates only show a static `reason` string; inspired by `blast-radius` in `anthropics/claude-code-playground`, showing what a risky command or edit would actually touch (pending migrations, files/commits affected) helps the user decide without adding host-specific UI lock-in.
- **Assumptions:** `preview` commands are configured by the repo owner in `sdlc.json` and are read-only/dry-run; `run(cmd, cwd, config, timeoutMs)` handles cross-platform shell execution.
- **Open questions:** None.

## Requirements

1. Any `approve` entry in `sdlc.json` (both `pattern` shell gates and `glob` file gates) may optionally set:
   - `preview`: non-empty shell command string
   - `cwd`: optional working directory relative to repo root (default `"."`)
   - `timeout`: optional positive number in seconds (default `5`, capped at `10`)
2. When `guard(input)` matches an `approve` gate with a valid `preview`:
   - If `input.permission_mode === "bypassPermissions"`, skip executing `preview` (since `main()` discards `ask` in that mode) and return `Needs approval (sdlc.json): <reason>`.
   - Otherwise, run `gate.preview` in `join(root, gate.cwd ?? ".")` via `run(cmd, cwd, config, timeoutMs)` with `timeoutMs = Math.min(validPositiveTimeout ?? 5, 10) * 1000`.
   - If `r.ok` and `r.out`: append `\nPreview (\`${gate.preview}\`):\n${tail(r.out, 20)}`.
   - If `r.ok` and `!r.out`: append `\nPreview (\`${gate.preview}\`): (no output)`.
   - If `!r.ok` (command failed or `r.pending`): never throw and never downgrade `decision: "ask"`; append `\nPreview unavailable (${r.pending ?? "command failed"})${r.out ? ":\n" + tail(r.out, 10) : ""}`.
3. `configProblems(root, c)` reports an issue if any `approve` entry has `preview !== undefined && (typeof a.preview !== "string" || !a.preview.trim())`.
4. Entries without `preview` keep the exact existing `Needs approval (sdlc.json): <reason>` output.
5. Document `approve[].preview` concisely in `README.md`.

## Areas of concern

- **Multi-repo `shellRoots`:** `preview` must run in the `root` (and `config`) of the repo whose `sdlc.json` defined the matched `gate`, not a different repo's root.
- **Timeout / failure safety:** A failing or timed-out `preview` must never block `guard` longer than 10s, throw an unhandled error, or turn `ask` into `allow`.
- **`bypassPermissions`:** Must not execute `preview` commands unnecessarily when the host will discard the `ask`.
