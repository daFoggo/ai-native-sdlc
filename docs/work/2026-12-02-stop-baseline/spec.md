# Stop gate: judge the session's own work

Record: none. Source: a wattprint-fastapi session, 2026-12-02. Base: e0063f9.

Goal: Stop blocks a turn only for code the session changed and that its checks can judge.

## Observed

1. The repo had about 40 untracked files (scripts, tests) before the session. The session wrote only under `docs/work`. Stop still ran verify and blocked, again after each notes edit: `fingerprint` counts every dirty path.
2. Verify could not run: `uv run` tried to build `pyyaml==6.0.3` from source without a compiler. Stop reported it as a code failure.

## Requirements

1. The first `start` of a session records each repo's dirty paths with size and mtime. A resume or compaction keeps that record. A state without the record judges every dirty path, as before.
2. Verify is skipped when every path changed since that record is docs. A recorded file that is edited, deleted or reverted counts as changed. Committed work always counts.
3. A failed build of a registry dependency (`name==version`) is pending, unless the session changed a dependency manifest. A failed build of the project itself still blocks.

## Areas of concern

- Size and mtime, not content: `start` has 10 seconds. A rewrite that keeps both is missed.
- The session state lives in the temp folder; a wiped folder starts a new record on resume.
- The uv text is matched as uv 0.13.1 prints it; a later wording blocks as today.
- `run` also serves after-edit checks, where the same failure becomes pending.
