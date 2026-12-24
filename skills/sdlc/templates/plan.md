# Plan: <short name>
Spec: <path to spec.md>. Record: <ticket ID, or none>

## Global constraints
<Project-wide values the spec fixes, one line each, verbatim.>

## Tasks
<Each task is a slice that works end to end and passes its check before the next one starts.>

### 1. <name>
- Files: <create/modify, exact paths>
- Interfaces: consumes <...>; produces <exact names and types later tasks use>
- Test that proves it: <test file and the assertion, failing first>
- Standards: <rule cards (.claude/rules or .agents/rules) that bind these files>

## Risks
<What this could break, the riskiest step, and how it is checked.>

## Review focus
<Inputs or failure modes the spec implies but no task's test exercises, most likely first.>
