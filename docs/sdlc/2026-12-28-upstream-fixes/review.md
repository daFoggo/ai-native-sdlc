# Review

Base: `836200c`. Snapshots: R1 `4e78843`, R2 `ee70811`. Budget: three rounds, two used. Both by the `sdlc:reviewer` agent.

| Round | Must | Should | Minor | What |
| --- | --- | --- | --- | --- |
| R1, full | 1 | 1 | 1 | see below |
| R2, scoped | 0 | 0 | 0 | the three fixes hold, nothing new broken |

1. Must, fixed: a guard with the full repo name (`me/kit@fix/x`) was not counted, though the message prints that name. Test: "a guard may name a branch or commit there".
2. Should, fixed: one repo written as `owner/name` and as a URL counted as two. Both are compared as `owner/name` now. Test: "one repo written in two ways is one upstream".
3. Minor, fixed: the skill and the reference left out "except in its own repo". R2 named one more place in the reference, fixed too.

No ruling, nothing deferred. Two repos of the same `owner/name` on different hosts count as one.

## Checks

- The tests of requirements 1, 2 and 5, and the cases for findings 1 and 2, were seen failing before their code.
- The full suite, run as five parts side by side (every test once): 169 pass, 0 fail, 57 s.
- Not run: the flow with a real subagent in a real clone, and the `gh` permission check. The next lesson with a cause upstream is the first real use.
