# WattPrint pilot follow-up

Base: `0f880f1`. [Pilot findings](../../pilot/wattprint-friction.md).

- R1 found two Should-fix items and one Minor. The PATH regression now uses a separate temporary
  prefix. FastAPI's instructions call for separate PostgreSQL instances for parallel runs because
  Alembic can change cluster-wide roles. The review loop consistently names the task's review cap.
- Scoped R2 confirmed both fixes and the wording. Verdict: ship.
- SDLC `npm test` on Windows passed all 76 tests in 47 seconds, including the Codex Stop fixture
  and the Git Bash regression.
- Agent `scripts/verify.sh`, Expo `pnpm format:check && pnpm check`, and Next.js's configured
  verify passed. Expo ran 505 tests. Next.js reused Turbo's local results.
- FastAPI Ruff lint, format and boundary checks passed under Python 3.14 in a scratch environment.
  The boundary checker also rejected a bad import in a UTF-8 fixture addressed by a Windows path.
  The Docker test suite was unavailable because the local Docker daemon was stopped.
- Pilot P4 still needs a measurement under shared-server load.
