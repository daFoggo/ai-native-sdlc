# What the owner handed over

`delegated` in sdlc.json lists it, and session start names it. Each entry changes one rule of the skill; without it that rule holds as written. Never add
an entry without the owner's word. Where CLAUDE.md or AGENTS.md says otherwise, follow the stricter of the two and say so in the report.

- `spec`: you approve the spec after its fresh read, and `Status:` says so. One that nobody else could read goes to the user. One that turns out wrong in the
  build is corrected, read and approved again, unless it no longer does what the request asks.
- `merge`: push a branch, open a pull request, and merge it when all of this is true. Never push to the default branch.
  - The review is closed: R1 ran and no Must or Should is open. Lane S needs none.
  - No `verifyFull` command failed, and each that did not run has its reason.
  - CI ran on the last commit and every check passed. With no CI the pull request waits for the user.
  - Nothing in it is what `approve` lists. That waits for the user, also when permission prompts are bypassed and nothing asked you.
- `last-round`: a Must that was fixed after R3 gets one more scoped review. What is open after that goes to the user.
