---
description: Build the sdlc board for this machine and open it on the current repo
argument-hint: "[repo]"
allowed-tools: Bash(node:*)
---

Run this once with the Bash tool, from the current working directory:

`node "${CLAUDE_PLUGIN_ROOT}/hooks/sdlc.mjs" board $ARGUMENTS --open`

It writes the board, prints its path and opens it in the default browser, on the repo named in the arguments or else
the repo of the current folder. Reply with the printed path in one line. If the command fails, show its one-line error.
Do not read or summarize the page.
