# The audit before a release

Once, when the last change before a release is merged or ready. Not at every stage: a review reads one change against its own spec and has found its
faults by then; three such audits in one day found no Must or Should. What is left are faults that no spec asks about, and they show only
in the finished whole: one audit at the end of a project found eight that had each passed two or three rounds.

Dispatch two fresh agents beside each other, told to change nothing: one for quality, one for security. Each gets the path of the repo, how to run it,
and these questions, each to be answered with what was run or read:

1. How slow is each page with the amount of data expected in a year?
2. What does the user see when one script, image or service does not load, and can they get out of it?
3. What can one person do with many addresses, or with many requests?
4. What happens when two people edit the same thing?
5. Do the guides still match the code, and do public files say too much?

Each finding has a concrete case, its place and a severity, as in [reviewer.md](reviewer.md). Check each in the code before you believe it. A Must, and every
security fault, is fixed before the release, as one change with its own lane and review: the fix of an audit breaks things like any other. The
rest goes to the debt file.
