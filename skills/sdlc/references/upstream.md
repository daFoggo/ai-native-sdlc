# A fault from upstream

Upstreams are the repos under `upstreams` in sdlc.json and always this plugin (`daFoggo/ai-native-sdlc`), except in its own repo. When the
cause of a mistake lies in one, do not only work around it here: write its line in `lessons.md`, finish the change at hand, then send a subagent to fix it there,
one per upstream with everything noted for it. Send it at once only for a security fault or a loss of data.

- **Where.** The upstream's own local clone: `path` from the root of this repo's main checkout, or a folder beside it with the upstream's
  name. Check that its `origin` is that repo and that the user can write to it (`gh repo view <repo> --json viewerPermission` says `WRITE`,
  `MAINTAIN` or `ADMIN`, or the user says so). No clone, or not theirs: clone nothing, change nothing, open no issue; report the
  fault with its evidence. Never edit an installed copy of a plugin (`plugins/cache`, `marketplaces`).
- **The brief.** The evidence (what happened, the input that shows it, file and line), not your fix. The subagent makes a git worktree on a new
  branch from the default branch, leaves the clone's own checkout alone, follows that repo's instructions and lane, and commits there. Nothing
  private to this repo (names, data, secrets) goes into those commits. It sends nobody further upstream: it reports that to you. You
  bring the user any approval its lane needs, and dispatch its reviewer if it cannot.
- **After.** The line in `lessons.md` names the result: `guard: <upstream's name>@<branch or commit>`, `none` until
  there is a commit. The report lists each waiting branch: repo, branch, commit, what it fixes. Pushing and merging there need
  the user's word, or `merge` in the `delegated` list of that repo's own sdlc.json; releasing always needs it. Once merged, remove its worktree and branch, as for
  any change.
- With no subagents: put the same brief in the report, for a new session in that clone.
