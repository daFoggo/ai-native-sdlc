# Spec: board fixes, English labels, README rewrite (0.7.4)
Lane M. Base: 49958c9 (clean tree).

1. The board names no project: the Skills tab cut one project's prefix off repo names. It now shows the repo name.
2. A repo folder named `all` no longer replaces the all-repos view. The all-repos key is `""`, which no folder can
   have. The dropdown's first option reads "all repos".
3. A session that works in several repos names them, busiest first: two names, then "+ N more".
4. `label` in `sdlc.json` `skills` entries is documented in `sdlc-init` and the README: a few English words for the
   board, whatever language the conversation uses.
5. The README is rewritten from the code. An inventory of hooks, CLI modes, config keys and stored files was taken
   from the code without reading the old README. Only the install commands and the development notes came from the
   old README, because the code cannot show them.
6. The hook header comment lists the real CLI modes: it named a `read` mode that does not exist, and it left out
   `suggest` and `flush`.

Outside this repo: the 31 Vietnamese labels in the five `sdlc.json` files of the owner's pilot project are now English. Those files were already uncommitted in their repos, and they stay uncommitted.

Areas of concern: README claims about Antigravity and Gemini wiring come from the hook files and the old install
notes. They have not been run on those hosts in this change.
