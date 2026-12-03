# Skill survey brief (shared by every batch agent)

Goal: decide, from the **full text** of each skill, what it is for, which category and priority tier it belongs in, and whether to keep it. A previous pass judged from frontmatter plus a skim and got it wrong, so reading is the point of this job.

## Rules
- Read every assigned `SKILL.md` **completely** (use Read with no limit; for files over 2000 lines read all parts). Skim `references/` only when the SKILL.md leans on it for its core job.
- Do not judge from the description alone. Every row needs an `evidence` field: one concrete detail from the body (a step, a rule, a script name, a line number) that you could only know by reading it.
- Read-only on skills. Write exactly one file: your batch report (path in your prompt). No other edits.
- Max ~150 tool calls. If you run out, say which skills you did NOT finish; never guess rows.

## Facts about the user (use for the `fit` column)
- Repos: wattprint-expo (Expo 58, RN 0.88, Reanimated 4.7, Gluestack core 5 + Uniwind, expo-router, Zustand), wattprint-nextjs (Next 16, Tailwind 4, shadcn, house "hairline-ui" + design-system skills, Keycloak theme), wattprint-fastapi (FastAPI, Supabase/Postgres, Alembic), wattprint-agent (text2sql, FastAPI + Next), wattprint-video (Remotion). Auth is Keycloak, not Better Auth; DB is Supabase/Postgres, not Neon; no Payload CMS.
- Process: sdlc plugin (lanes S/M/L, review loop on `sdlc:reviewer`, artifacts in docs/work). The user's global rules win over any skill: commit only when asked, no TDD for copy/config, no "MUST invoke / mandatory first" gates, no skill-owned plan/review/commit loops, full test suite once per milestone, replies short.
- Goal of the whole job: agents find the right skill fast, read fewer skills, spend fewer tokens.

## Fixed categories (pick one; propose a new one only with a reason)
mobile-build, mobile-ship, web-ui-build, ui-design (taste, polish, critique, new pages), animation, seo, docs-and-diagrams, review-and-verify, backend-and-data, auth, agent-process (principles, reflection, prompting hygiene), tooling-meta (skills, MCP, browser/desktop automation), office-files, none (irrelevant to the user).

## Tiers
- P0 pin: must be read whenever its glob/work matches (belongs in a repo's sdlc.json).
- P1 lead: first skill to read once the category matches; at most 1-3 per category.
- P2 specialist: read only when the task names its narrow topic.
- P3 archive: not relevant to the user's stack/process; out of the index.

## Row format (one markdown table row per skill, in this order)
`skill | real purpose (from the body, 1 sentence) | description alone can trigger it? (y/n + one-line fix) | overlaps with (names) | conflicts (greeting gate / mandatory-first / own plan-review-commit loop / own paths / style clash with house UI / none) | fit to the user's repos | category | tier | action (KEEP / ARCHIVE / DELETE / MERGE-into-<name>) | evidence`

## After the table, add three short sections
1. **Duplicates and overlaps inside this batch**: which skills to merge or drop, and which one stays as lead.
2. **Lead order per category**: the order an agent should read them in, with the trigger that moves it to the next.
3. **Surprises**: anything the description hides (needs a paid key, needs a network call, rewrites files, spawns subagents, runs a Stop hook, asks the user questions first).
