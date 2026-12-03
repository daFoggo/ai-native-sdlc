---
description: Check every sdlc repo this machine knows for a stale or broken sdlc.json
allowed-tools: Bash(node:*)
---

Run this once with the Bash tool, from the current working directory:

`node "${CLAUDE_PLUGIN_ROOT}/hooks/sdlc.mjs" doctor`

Show the output as it is. It only reports: change no file unless the user asks.
