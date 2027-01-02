# Rare cases

- **The tree is dirty at the start.** `node <skill folder>/scripts/review-package.mjs --snapshot` prints the `<base>` that keeps earlier work out of
  the review.
- **Several repos.** One `<base>` and one review package per repo, all in one review round.
- **A new request while a change is open.** It is a new change with its own lane and rounds: write it down, finish this one first,
  and say so in one line, unless the user wants it in here. A change that is pushed with its review closed is finished enough: do not wait for its CI. Ask for the commit of the first change, or the new review reads it again.
  A fix for a finding, or for what its review missed, is never a new request and never restarts the count.
- **The owner sets fewer rounds.** R1 still runs. Name the Must and Should items whose recheck was cut.
- **A ticket, an incident, a failed CI run.** The spec's `Source:` line names it with the evidence, and each artifact's `Record:` line its ID. The report
  ends with one line per ID: fixed, deferred or not reproduced, the commit or `uncommitted`, and how. Update the tracker only when asked.
- **The user is away with several items.** On Claude Code write a `/goal` line for them to paste: the items, the end condition (each committed
  with its review closed and tests passing, or written down as blocked), a turn limit, "decide everything, approve the specs, commit
  each item, do not push" (leave out what `delegated` in sdlc.json already says), and a closing report.
- **An edit check is reported as pending.** Checks share 15 seconds per tool call. Go on with other work and run it before the handoff.
- **The user moves on to something unrelated.** Suggest a fresh session once, in one line: the artifacts and git carry what is needed.
