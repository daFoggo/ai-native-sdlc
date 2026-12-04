# Board: stale errors and false reports (lane M)

Goal: the board and doctor stop reporting things that are not problems now.

1. The board does not show hook errors that happened before the last plugin update in its 14-day window.
   Refusals and Stop blocks stay: they are not plugin bugs.
2. "Installed plugins used" does not count a repo's or folder's own `folder:skill` loads as a plugin.
3. The pending-checks suggestion does not blame p90 when p90 is under 10 s.
4. Doctor and session start do not call a `dir/**` glob stale when the folder exists.
5. Doctor names a remembered repo whose folder is gone instead of skipping it.

## Areas of concern
- Versions are read from `start` events; sessions on mixed versions can alternate them.
- Requirement 1 also drops errors that no release fixed, until they recur.
