# Spec: after the first whole project (0.15.0)
Status: approved by the agent on 2027-01-02, as the owner asked, after the fresh read below. Source: two messages of the owner, and an audit of the project handed over by the thread that relayed them. Record: none

## Intent
> dựa trên các skills và plugin này, audit lại toàn bộ mọi thứ sau quy trình làm dự án kl funiture thì có thấy codebase tanstack-kit và plugin
> sdlc (https://github.com/daFoggo/tanstart-kit/tree/main, https://github.com/daFoggo/ai-native-sdlc) có cần cải thiện gì không.

The owner, 2027-01-02. Then, the same day:

> nghiên cứu xong thì cứ chủ động đề xuất xử lý loop đến hết triệt để các project luôn nhá. t sẽ treo máy nên m tự động làm tới hết, ko cần hỏi
> xin gì cả t cấp all quyền

A shop site was the first whole project built with this plugin: 37 pull requests, 36 review loops. The review loop earned its place. Around it,
the plugin could not be told what the owner had handed over, never looked at the whole product, did not ask for whole pages at several widths,
said something false at every session start, and closed reviews before the checks that then failed in CI. The thread that relayed the request
settled the shape of each answer. The release should end smaller than it began where it can.

Out of scope: tanstart-kit and the shop's repo (other agents); a machine that finds tests that prove nothing; superpowers as opt-in (the owner works
with it on purpose); a hold for reviews sent through another tool (requirement 11).

## Requirements
1. **What the owner handed over.** `"delegated"` in sdlc.json is a list of `spec`, `merge`, `last-round`. Absent or empty: as today.
   - `spec`: the agent approves the spec after its fresh read and says so in `Status:`. A spec that nobody else could read still goes to the user. One that
     turns out wrong in the build is corrected, read again and approved again, unless it no longer does what the request asks.
   - `merge`: push a branch, open a pull request, merge it when the review is closed and CI is green. Closed: R1 ran and no Must or Should is open (lane S
     needs none), and no `verifyFull` command failed or is missing without a reason. Green: CI ran and every check passed; with no CI the pull request waits.
     Never push to the default branch or merge on red. What `approve` lists still needs the owner's word, also when prompts are bypassed.
   - `last-round`: a Must fixed after R3 gets one more scoped review; what is open after that goes to the user.
   Session start names the valid entries in one sentence, for each repo; another entry is a config problem and grants nothing. Only the shared file
   counts: `sdlc.local.json` is ignored by git, so nobody would see an entry there. An agent never adds to the list without the owner's word. Where
   CLAUDE.md says otherwise, the stricter of the two holds. Proved by: a test of `start` and `configProblems`; the places in the docs that say "only the user".
2. **Upstream faults wait by default.** Note it, finish the change at hand, then fix it there. At once only for a security fault or loss of data.
   Merging there follows that repo's own `delegated`. Proved by: reading upstream.md.
3. **An audit before a release**: two fresh agents, quality and security, read the whole repo with five questions, once, for the last change before a
   release: how slow is each page with a year of data; what does the user see when a script, image or service does not load; what can one person do
   with many addresses or requests; what if two people edit the same thing; do the guides match the code and do public files say too much. Not at
   every stage: three such audits in one day found no Must or Should. A Must or a security fault is fixed before the release, as a change with its own
   review; the rest goes to the debt file. Proved by: reading the skill and the reference it names.
4. **The verifier looks at whole pages** of a changed screen at 320, 390, 768, 1280 and 1920 px, with large text and long content, and in the states
   loading, empty, failed, no answer, changed by someone else, session ended, Back, pressed twice. Sizes the repo names win. A fault
   that no requirement covers is reported as `W1`, `W2`, so a rerun can name it. The Design line
   of the spec template lists the same states. Proved by: reading both; the test that keeps the two verifier files equal.
5. **The "no guard yet" sentence, its function and its tests are gone.** The skill says: search `lessons.md` for the files you will change.
   Proved by: a start test with a ledger that the old version reported.
6. **`verifyFull`**, `[{glob, run}]`: when the review is closed and before the first push, the agent runs each command whose glob matches a changed
   file; the proof table has a NOT RUN row for each that did not run. A failure counts as a Must: fix it, with a scoped round if one is left. Stop never runs it. Session start reports a malformed one; `doctor` finds its
   dead globs and missing programs. Proved by: tests of both, and one that Stop leaves it alone.
7. **One rule for superpowers**: where one of its skills and this one disagree, this one decides: approval, where files go, when a test is needed,
   review and commits. It stands in SKILL.md, since those skills also load in lane M; the sentence and the
   bullets of providers.md that it replaces are cut. Proved by: reading providers.md.
8. **Generated files and formatting.**
   - `doctor`, not session start, names a `protect` entry with "generated" in its reason or `.gen.` in its path, and no `via`; `sdlc-init` writes `via` for each.
   - `check[].fix`: a command that runs on the changed file before `run`; only what is left is reported. Not on a file that is protected, staged,
     committed by the same command, in conflict, or a test in fix mode. Killed by the time limit, it gets the file's old text back. Proved by: tests, and a live session whose later edits succeed after the file changed under it.
9. **Less accounting.** `used: M` goes, the reader and its `Points: N` stay; Fresh read says what changed in the spec. `metrics.mjs` and its test go. A
   fixed finding gets one line in `review.md`. Proved by: a search for both names.
10. **One place for each rule.** `doctor` names the English lines of CLAUDE.md and AGENTS.md that say who approves, who merges or what follows the
    last round, which `delegated` can hold. `sdlc-init` keeps such lines out. Proved by: a test with lines of the kind that project had.
11. **Left out, in ROADMAP.md**: a hold for a `review.md` with a round and no `Counts:`. It would be a hold for a missing line in a record, which
    ARCHITECTURE.md section 2 rules out after seven of them. Also there: what `feat/tests-on-old-code` was, measured, and why it stays out.
12. **Cleaning up.** The skill ends a merged change with removing the worktree and branch the agent made for it, once the pull request shows
    as merged and the worktree is clean; never with force over work that is nowhere else. Session start deletes the plugin's own temp files that
    are older than seven days, at most once a day and for at most a second. Marks that say a review or transcript was already handled stay 60 days, so
    that a session resumed later is not held for an old review. Nothing else in the temp folder is touched. Proved by: a test with old, new and foreign files.
13. **PowerShell** is guarded and checked like Bash: `denyBash`, `approve`, and the checks after a command. Quotes are read by PowerShell's rules, and
    `Set-Location` and its like count as `cd`. A string handed to a shell (`pwsh -Command "..."`, `cmd /c "..."`, `iex "..."`) is read as a command. Proved by: tests on the captured payload, seen failing before; the ban that the shop's
    config missed.
14. **The spec template** has a line "Looked at first": the framework, installed libraries, skills, official docs, and what was taken or refused.
15. A sdlc.json of 0.14.1 gives no new error, line or hold in a session, except that PowerShell commands now meet the bans already written there. `doctor`, which somebody runs on purpose, may say more.
16. README, REFERENCE, ARCHITECTURE, workflow.html, the five manifests and the other hosts' files agree with the code.

## Design
Looked at first: Claude Code's hooks and tools pages of today (the PowerShell tool sends `tool_input.command` like Bash; the Monitor tool already comes
in as `Bash`), a payload captured from 2.1.358, and the code here. Taken: the matcher `Bash|PowerShell` the docs recommend. Refused: PowerShell's own
parser, which costs a PowerShell start (about half a second) for each command.

- `normalize()` learns the tool name. It gives `moves`, the command with PowerShell's words for changing folder written as `cd`, for the code that
  follows `cd`; `runnable()` gets PowerShell's quoting (a backtick escapes, a backslash does not, `@'...'@` blocks).
- `delegated`, `verifyFull` and `check[].fix` are validated in `configProblems`. Prose in the skill does the rest: no hook can know who approved.
- The two copies of "run one check" in the hooks become one function, which also runs `fix`.
- The advice that only `doctor` gives stays out of `driftProblems`, which session start repeats after each update.

## Approaches considered
- An object with four keys for what is delegated: refused, a list is smaller and each entry is a yes.
- A command that prints which `verifyFull` entries match: left out; the list is short and the agent knows its changed files. Add it if runs are missed.
- `verifyFull` at Stop: refused, that hook already took 3.3 hours in a week.

## Safe because
- The `fix` of an open file: run live on Claude Code 2.1.358, three edits in a row with a hook rewriting the file after the first two; all three succeeded
  without a new read, and the file held all three changes.
- PowerShell payload: captured live, see `hooks/fixtures/claude/`.
- Who could abuse it: `delegated` widens what an agent does unasked, so only known words count, nothing is granted by default, and `denyBash` still holds. `approve` asks
  nobody when prompts are bypassed, so the skill says that `merge` does not cover it. Only the file in git counts, so an entry is seen in review. An agent that
  ignores the skill can write the entry itself: `unproven, accepted`, the hooks are no sandbox and an owner can put sdlc.json under `protect`.

## Areas of concern
- PowerShell text that is not seen: a program called by a quoted name (`& 'npm' install`), a command inside `"$(...)"`, one put together from variables, an encoded
  command, and a folder given by a variable. The docs say so.
- Line ends and quotes differ between PowerShell 5.1 and 7 in nothing used here.
- Other hosts: PowerShell only reaches Claude Code. `fix` runs on all of them, but the live run was on Claude Code; on Codex a patch whose context a formatter
  changed may be refused and written again: `unproven, accepted`, it costs one more try and only in a repo that sets `fix`.
- `fix` after a shell command may format a file that another session in the same checkout wrote in that moment. Work in separate worktrees avoids it.

## Fresh read
Understood as: three things an owner can hand over, slower checks before a push, a formatter inside `check`, an audit before a release, a stricter verifier,
PowerShell guarded, old temp files deleted, and the lessons line and `metrics.mjs` gone. Points: 21, all checked; each changed the text above. The ones that
changed the design: the local config can no longer grant anything; `approve` is no safety net when prompts are bypassed; old marks keep a resumed session from
being held twice; a formatter that is killed gives the old text back and leaves tests alone in fix mode; "closed" and "green" are defined.
Different from what was asked: finding 9 is left out, the brief allowed it. Added: nothing.

## Open questions carried forward
