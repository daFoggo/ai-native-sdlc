# Review

Base: c9ac112. R1 snapshot: f3e4022cf87b2fcdd016693aa62c1e2820ae8c78.

- R1 (full): must 0, should 1, minor 3. All fixed: cutoff by newest version number; start-only sessions dropped;
  test for an error that stays; pending hint names timeouts.
- R2 (scoped): all addressed, verdict ship. Its out-of-scope note (page's "current" version used the last start) was
  fixed after the loop, with a test.
- Rulings: none.
- Accepted limits: a downgrade keeps the higher version's cutoff while its start is in the window; a version
  installed over 14 days ago is cut at its first start inside the window.
- Verification: `node --test hooks/*.test.mjs`.
- Not checked: the page in a browser.
