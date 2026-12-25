# Active skill inventory (2026-12-03)

Scope: user skills, plugin skills (newest cache), claude.ai-synced skills, repo skills under `D:/Dev_Projects`, settings and the global CLAUDE.md. `~/.agents/skills-library` is not covered.
Stage key: intent / spec / plan / build / review / debug / verify / done / none. Lines = `wc -l` of SKILL.md. Flags column: `-` means no `disable-model-invocation` and no `user-invocable: false`.
Token figures are chars/4 estimates.

## 0. Headline findings

1. The global CLAUDE.md contradicts itself and the process: ponytail "ultra" vs "full, not ultra"; "R1 Opus only for risky lane L, rest Sonnet" vs the process "every round on Opus"; "only one heavy process plugin" vs sdlc by design driving superpowers.
2. `using-superpowers` is injected at every SessionStart as `<EXTREMELY_IMPORTANT>` ("invoke a skill BEFORE ANY response", 1% rule). It contradicts lane S (no skill) and lane M (inline). Nothing in sdlc or CLAUDE.md overrides it.
3. Superpowers skills bring their own paths, loop caps, model rules and commit steps that disagree with sdlc (details in section 7). sdlc says its rules win, but only the sdlc hook enforces that for `sdlc:reviewer`, `subagent-driven-development` and artifact paths. `requesting-code-review` dispatches a `general-purpose` agent that nothing pins to Opus.
4. Expo has no Expo/RN skills at all: 34 `skillOverrides` entries switch off skills that no longer exist on disk, and `wattprint-expo/AGENTS.md` still routes to 9 of them (`expo-router`, `expo-data-fetching`, `uniwind`, `vercel-react-native-skills`, ...). Dead references.
5. `wattprint-agent` (text2sql) has an sdlc.json with zero `skills` mappings and no skills dir. `wattprint-video` has no sdlc.json, no CLAUDE.md, no skills; the 15 Remotion skills sit in `project-wattprint/.claude/skills` (a folder with no `.git`), unmapped.
6. Several descriptions cannot trigger: 12 of 15 Remotion skills ("Router for all Remotion skills", "Preview a Remotion video"), `unslop` ("Cut AI tells from any writing." 30 chars).
7. `modern-web-guidance` says "MANDATORY: Execute FIRST for all HTML/CSS and clientside JS tasks" and runs `npx -y modern-web-guidance@latest` (network) on each UI task; it ignores lanes and is not in any sdlc.json `skills` mapping.

## 1. User skills (`~/.agents/skills`, linked into `~/.claude/skills`)

| Skill | What it does (from body) | Should trigger | Stage / area | Description quality | Lines | Flags | Status |
|---|---|---|---|---|---|---|---|
| break-ui | Feeds worst-case realistic data to a UI via the fixture boundary, adds dev-only Demo/Worst toggle, reports breaks, fixes only on request. First reply is a fixed one-liner | "stress test / break / edge cases of a component" | verify (UI), nextjs/expo | Good: says when, names sibling skills; 517 chars (long) | 177 | - | enabled |
| caveman | Terse "caveman voice" for all replies until "stop caveman" | only on /caveman | none | OK when; but body refers to `ultracave`/`megacave` skills that do not exist here | 89 | - | OFF (skillOverrides) |
| deep-code-review | PR review for `github.com/expo/expo` only (URL regex hard-coded), bun scripts `.claude/skills/deep-code-review/*.ts` | never for these repos | review | Says nothing about expo/expo-only | 156 | - | OFF; unusable for the user's repos |
| emil-design-eng | Emil Kowalski UI-polish philosophy: animation decision framework, springs, clip-path, gestures, review as Before/After table | building or reviewing component interaction polish | build/review (UI), nextjs/expo | Good, but 375 chars; no "not for" against hairline/design-system | 684 | - | enabled |
| find-skills | Searches/installs skills with `npx skills find/add` | "find a skill for X", "how do I do X" | none | Good (when-list); 303 chars | 141 | - | enabled (also copied, differently, into wattprint-nextjs) |
| graphify | Builds a knowledge graph (AST + semantic extraction via general-purpose subagents), query/path/explain commands | `/graphify`, or ANY question about a codebase when `graphify-out/` exists | plan/debug (explore), any repo | Over-broad: "any question about a codebase" competes with sdlc and scout agents; 353 chars | 836 | - | enabled; body orders "You MUST use the Agent tool" with `general-purpose` (not Haiku scout) |
| hallmark | Design system for NEW pages: asks 4 questions, deals a theme, builds, runs `sloplint`; floor rules (tokens, no `transition: all`, no eyebrows) | new site/page; never on an existing design unless named | spec/build, role `ui-new`; new pages only | Very good (explicit exclusion); 252 chars | 154 + refs | - | enabled |
| security-audit | Source-first vulnerability review; guidance mode by default, full 6-phase audit only on explicit request; sandbox rules for running targets | security questions, audits, pen tests | review/verify, riskyPaths (auth, money, migrations) | Good (mode split in description); 359 chars | 192 + 14 refs | - | enabled |
| skill-router | Points to `~/.agents/skills-library/INDEX.md`, load 1-3 skills | task needs a specialist skill not active | any stage | Lists domains (Expo, Neon...), says when. Does not say how to match to sdlc `skills` | 18 | - | enabled |
| technical-writing | Diataxis + Google style + STE rules; says apply `unslop` to every doc | writing docs, RFCs, readmes, PR text, commits | done (PR text), docs | Good | 69 | - | enabled |
| unslop | 30 numbered rules to strip AI writing tells | writing/editing prose | done | Cannot trigger by itself: "Cut AI tells from any writing." (30 chars, no when) | 39 | - | enabled |

`~/.claude/skills/.trash` holds 3 timestamped folders (`1796229750692-228408-...-iGoLyw`, `-JAWhdy`, `-pAADaU`) and 3 `<uuid>_<uuid>` folders; no skill names visible, content not read. All 11 symlinks in `~/.claude/skills` resolve (no dead links).

## 2. Plugin skills

Enabled in settings: ponytail, sdlc, superpowers, modern-web-guidance. `neon-postgres` 3.0.10 is in the cache but has `.orphaned_at` and is not in `installed_plugins.json` (inactive). Cache also keeps sdlc 0.5.13, 0.5.14, 0.5.16, 0.5.17 (stale folders). Installed: sdlc 0.5.18, superpowers 7.0.2, ponytail 5.3.3, modern-web-guidance 1.0.3.

### 2a. sdlc 0.5.18

| Skill | What it does | Trigger | Stage | Description | Lines | Flags | Status |
|---|---|---|---|---|---|---|---|
| sdlc:sdlc | Lanes S/M/L, artifacts, skill gate, build rules, R1-R3 review loop on Opus, done checklist, role to provider table | start of any code change in a repo with sdlc.json | all | Good: says when, once per session; 402 chars | 198 (17 KB, about 4.3k tokens) | - | enabled |
| sdlc:sdlc-init | Turns docs/conventions into checks, rule cards, REVIEW.md, sdlc.json | "set up sdlc", "onboard repo" | none (setup) | Good; 351 | 103 | - | enabled; not shown in this session's skill list |
| sdlc:business-map | Builds `map.json` + HTML of business flows with evidence | `/business-map` only | spec/review | Good; 369 | 75 | disable-model-invocation | manual only |

Agents shipped (not skills): `sdlc:reviewer` (opus), `sdlc:verifier` (sonnet). User agents `reviewer` (opus), `planner` (opus), `implementer` (sonnet), `scout`/`runner` (haiku) overlap with them.

### 2b. superpowers 7.0.2

| Skill | What it does | Trigger | sdlc stage | Desc chars | Lines | Status / note |
|---|---|---|---|---|---|---|
| using-superpowers | "1% chance a skill applies, you MUST invoke it"; injected at SessionStart | any conversation start | none | 154 | 65 | Injected, CONFLICT (section 7) |
| brainstorming | Looks before asking, plays back in chunks, lays out approaches, writes design doc to `docs/superpowers/specs/`, builder-check subagent, HARD-GATE before build, visual companion | "MUST use before any creative work" | intent + spec (lane L) | 213 | 316 | role provider; description is broader than lane L |
| writing-plans | Bite-sized TDD plan to `docs/superpowers/plans/`, Review Focus, self-review, then asks which execution method | spec exists, multi-step | plan (lane L) | 84 (no verbs for lane) | 204 | role provider |
| subagent-driven-development | Implementer per task + task review + final review, ledger in `.superpowers/sdd/`, fix-loop up to 5 rounds | independent tasks in a saved plan | build (lane L only) | 85 | 339 | hook-gated by sdlc |
| executing-plans | Inline execution with ledger, commits per plan step, one final review | inline execution of a plan | build | 170 | 323 | not the default build (inline sdlc is) |
| systematic-debugging | Four phases, Iron Law: no fix without root cause | any bug, test failure | debug | 91 | 283 | role provider |
| test-driven-development | Iron Law: no production code without failing test; delete code written first | any feature or bugfix | build | 79 | 330 | overlaps sdlc test policy; says config files need asking |
| verification-before-completion | No completion claim without fresh run of the command | before "done" | verify/done | 225 | 120 | good fit with sdlc done |
| requesting-code-review | Dispatch `general-purpose` reviewer with `code-reviewer.md` template, after each task | after tasks/major features | review | 107 | 95 | duplicates `sdlc:reviewer`, loses Opus pin |
| receiving-code-review | Verify feedback before implementing, no performative agreement | when review arrives | review | 234 | 205 | compatible |
| finishing-a-development-branch | Test, then menu: merge / PR / keep / discard; worktree cleanup | work complete | done | 101 | 225 | conflicts with "commit/push only when asked" only if auto-invoked |
| using-git-worktrees | Asks consent, creates `.worktrees/`, edits .gitignore and commits | feature work needing isolation | build | 196 | 167 | not needed on a shared server with dev servers |
| dispatching-parallel-agents | One agent per independent failure | 2+ independent tasks | debug | 106 | 167 | competes with the "max 2 subagents" rule in CLAUDE.md |
| writing-skills | TDD for skill authoring | create/edit skills | none | 97 | 399 | fine |
| diagnosing-superpowers | Reads transcripts to explain a bad session | a superpowers session went wrong | none | 375 | 120 | fine |

### 2c. ponytail 5.3.3

| Skill | What it does | Trigger | Stage | Desc chars | Lines | Status |
|---|---|---|---|---|---|---|
| ponytail | Smallest-change rules; levels lite/full/ultra (ultra: also question the request) | any coding task | build (role `style`) | 366 | 52 | enabled; flag file `~/.claude/.ponytail-active` = `ultra` |
| ponytail-review | Review a change (bug, risk, scale, test, speed, lean) in plain English | "review this" | review | 370 | 101 | overlaps `sdlc:reviewer`, `code-review`, `engineering:code-review` |
| ponytail-audit | Whole-repo audit, report only | "audit the repo" | none | 346 | 103 | overlaps `security-audit` partly |
| ponytail-debt | Lists `shortcut:` comments | /ponytail-debt | done | 201 | 44 | fits sdlc debt rule |
| ponytail-gain | Shows benchmark savings | /ponytail-gain | none | 160 | 52 | noise |
| ponytail-help | Reference card | /ponytail-help | none | 141 | 76 | noise |

### 2d. modern-web-guidance 1.0.3 (no hooks)

| Skill | What it does | Trigger | Stage / area | Desc chars | Lines | Status |
|---|---|---|---|---|---|---|
| modern-web-guidance | Runs `npx modern-web-guidance search/retrieve` for platform-feature guides; optional `legacy-scan` | "MANDATORY: Execute FIRST for all HTML/CSS and clientside JS tasks" | build (web UI), nextjs dashboard/web | 855 (long) | 83 | enabled; network dependency, ignores lanes |
| chrome-extensions | MV3 extension build/publish rules | extension work | none for these repos | 858 | 530 | enabled, irrelevant to the stack (about 215 tokens per session for nothing) |

### 2e. neon-postgres 3.0.10: orphaned, 7 skills (neon, neon-auth, neon-functions, neon-postgres, neon-realtime, neon-object-storage, neon-ai-gateway, 2552 lines total) plus an MCP server config. Not active. The user's stack uses Postgres/Supabase, so correct to leave it off.

### 2f. Plugin hooks that inject text

| Source | Event | What is injected | Size |
|---|---|---|---|
| sdlc `hooks.json` -> `sdlc.mjs start` | SessionStart (startup/resume/clear/compact) | one paragraph: workspace follows sdlc, repos, artifact/debt folders, lane S rule, stage skills | about 0.2-0.3k tokens (grows with repos) |
| sdlc `guard`/`check`/`bash`/`verify` | PreToolUse (Edit/Write/Bash/Agent/Skill/mcp), PostToolUse, Stop | block-or-message only | 0 unless fired |
| superpowers `session-start` | SessionStart (startup/clear/compact) | full `using-superpowers` text in `<EXTREMELY_IMPORTANT>` | about 0.85k tokens |
| ponytail `ponytail-activate.js` | SessionStart | ruleset filtered to current level | ultra about 1.2k tokens |
| ponytail `ponytail-subagent.js` | SubagentStart | same ruleset again into every subagent except `sdlc:reviewer` (env `PONYTAIL_SUBAGENT_MATCHER`) | about 1.2k tokens per subagent incl. scout, runner, verifier |
| ponytail `ponytail-mode-tracker.js` | UserPromptSubmit | tracks `/ponytail` commands; no text injected | 0 |
| user `settings.json` | SessionStart | `sync-skills.ps1 -Apply` (output discarded) | 0 |
| user `settings.json` | PreToolUse Bash | `block-dangerous.py`; `filter-test-output.py` rewrites `npm/pnpm/yarn test`, `pytest`, `go test` to `... 2>&1 \| grep -A 5 -E '(FAIL\|ERROR...)' \| head -100` | 0 tokens, but see conflicts |

## 3. claude.ai-synced skills (`~/.claude/skills/synced/*`)

Three folders: `63c36195..._9339e23f...` (older, `lastUpdated` 1793687740194), `ba808266..._094a990b...` and `bb2c2d26..._ae38d654...` (identical, `lastUpdated` 1796229628311 and 1796229750695). `synced` has no SKILL.md and sits two levels below `~/.claude/skills/<name>/`, and `sync-skills.ps1` skips it ("plugin-managed"). The live session lists these as `anthropic-skills:*` (17 skills, including `consolidate-memory`, `explain-usage`, `setup-claude` which are NOT on disk). So the disk copies are a cache; the live source is the account sync. Treat the three copies as duplicates and stale.

| Skill | What it does | Trigger | Stage | Desc chars | Lines | Copies / status |
|---|---|---|---|---|---|---|
| artifact-emulator | Opens an artifact in the cloud viewer, screenshots it | cloud sessions only | none | 686 | 298 | 2 identical; useless locally |
| built-in-browser | How to use the Claude desktop browser pane tools | before using `mcp__Claude_Browser__*` | verify (UI) | 819 | 48 | 3 (2 versions) |
| chrome-browser | How to use Claude in Chrome tools | before `mcp__claude-in-chrome__*` | verify (UI) | 751 | 64 | 3 identical |
| computer-use | Desktop control rules | desktop apps | none | 936 | 82 | 3 (2 versions) |
| deep-research | Coordinator that spawns research subagents | multi-source research | none | 570 | 146 | 3 identical; conflicts with "max 2 subagents" |
| docs | "Docs connector first, create the doc before any search" | any document/report/proposal/plan to keep | none | 1005 | 6 | 3 identical; could hijack lane L `spec.md`/`plan.md` if the agent reads them as "documents" |
| docx / pdf / pptx / xlsx | File-format skills (Word, PDF, PowerPoint, Excel) | only for those files | none | 934 / 437 / 960 / 950 | 94-98 / 314 / 271-272 / 99-105 | 2-3 copies, versions differ |
| google-workspace | Google Docs/Sheets/Slides connector rules | editing Google files | none | 958 | 101 | 2 identical |
| import-memory | Import another assistant's memory | explicit | none | 139 | 89 | 3 (2 versions) |
| morning | Morning brief HTML artifact | `/morning` | none | 339 | 152 | 3 identical |
| skill-creator | Create/evaluate skills | skill authoring | none | 319 | 506-507 | 3 (2 versions) |
| word-document-writer | Vietnamese .docx writer, asks max 1 question | Word docs | none | 339 | 45 | 2 identical |
| learn | Tutoring mode (diagnose before teaching) | "teach me why" | none | n/a | 78 | only in the old copy |
| book-to-learning-roadmap | Study plan from a book | study planning | none | n/a | 80 | only in the old copy |
| web-artifacts-builder | React + Tailwind + shadcn artifacts | complex artifacts | none | n/a | 73 | only in the old copy |

Also in the live list, not on disk: Cowork plugin skills `engineering:*` (10) and `design:*` (7), plus built-ins (`code-review`, `simplify`, `security-review`, `init`, `run`, ...). They add listing text and overlap `debug`, `review`, `testing`, `design` roles.

## 4. Repo skills (`D:/Dev_Projects`)

### 4a. project-wattprint (root `.claude/skills`, no `.git` at root)

Root `.claude/skills` = 5 junctions to child repos + 15 real remotion skills + 1 junction (`wattprint-base`). Junction targets all resolve.

| Skill | Location (resolves to) | What it does | Trigger | Stage / area | Desc quality | Lines | Status |
|---|---|---|---|---|---|---|---|
| design-system | root junction -> wattprint-nextjs/.agents/skills/design-system (real copy also in nextjs `.claude/skills`) | Tailwind default scale, no arbitrary values, 7-tier spacing, base-nova sizes; router to docs/design-system.md | any className/layout/theme work | build, nextjs `.tsx/.css` | Very good (long, 560 chars, lists user phrasing) | 121 | enabled, mapped in sdlc |
| hairline-ui | same pattern | "Hairline first, shadcn fallback", vendored-file rules, MCP use | UI/motion work | build, `apps/dashboard`, `ui-patterns` | Good, long | 67 | enabled, mapped |
| next-mono-base | same pattern | Decision router for Next.js 16.4 + Turborepo (DAL, `use cache`, actions, Zustand) | routes, pages, queries, auth | plan/build, dashboard and web | Very good | 65 | mapped |
| shadcn | same pattern | shadcn CLI usage; body runs `!npx shadcn@latest info --json` on load | components.json, shadcn add | build, `packages/ui` | Good | 296 | `user-invocable: false`, mapped to `packages/ui/src/**`; dynamic network command on load |
| vercel-react-best-practices | same pattern | 70 React/Next perf rules | React/Next code | build/review, `.tsx` | Generic but OK | 149 | mapped |
| vn-law-check | same pattern | Vietnamese law audit of web/app (NĐ 356/2025 etc.), no definitive legal claims | audit/compliance request | review, nextjs/expo | Good (Vietnamese) | 27 | not mapped (fine, on demand) |
| fastapi | root junction -> wattprint-fastapi/.agents/skills/fastapi | Official FastAPI conventions, SSE, `app.frontend()`, FastAPI Cloud | FastAPI/Pydantic work | build, `services/core/app` routes/schemas | Good | 358 | mapped in fastapi; mentions FastAPI Cloud and `app.frontend()` that the project may not use |
| supabase-postgres-best-practices | junction -> wattprint-fastapi | Postgres rules (schema, RLS, indexes, migrations) | any DB change | build/review, alembic, models, repos | Very good ("load BEFORE") | 64 | mapped |
| wattprint-base | root junction -> wattprint-expo/.agents/skills (9-line stub pointing to the real 106-line one in `.claude/skills`) | Decision router for Expo app docs | Expo routes, API, auth, components, state | plan/build, wattprint-expo | Good | 9 stub / 106 real | mapped for all `src/**/*.{ts,tsx}` |
| find-skills | in wattprint-nextjs only (differs from the user copy) | same as user skill | skill discovery | none | Good | 141 | same-name duplicate across scopes; unmapped |
| remotion-best-practices | root real | Router: load other remotion REFERENCE.md files | Remotion work | build, wattprint-video | Cannot trigger: "Router for all Remotion skills" (31 chars) | 119 | enabled only when session cwd is project-wattprint |
| remotion-markup | root real | Markup/animation/effects best practices | writing compositions | build | Cannot trigger ("Content, animation and effects best practices") | 330 | same |
| remotion-interactivity | root real | Studio-editable markup structure | new composition | build | OK, 158 chars | 341 | same |
| remotion-elements | root real | Installs Element libraries | adding elements | build | Good, 356 chars | 99 | same |
| remotion-create / captions / docs / license / maps / multimedia / render / saas / studio / upgrade | root real | create video, captions, docs search, license, maps, mediabunny, render/export, SaaS app, studio preview, upgrade | various | build/done | Cannot trigger (25-76 chars, no "when") | 15-84 | same; `skills-lock.json` pins them to `remotion-dev/skills` commit a3f4098 |

Triple copies: nextjs `.agents/skills` (source), `.claude/skills` (real copy, checked by `diff -rq` in verify), root `.claude/skills` (junction). Sessions started at the root see the junctions; sessions in a child repo see that repo's copies. Same name, same content, no conflict, but three places to keep in sync.

### 4b. sdlc.json `skills` and `providers`

| Repo | `skills` mapping | `providers` | `models` | Notes |
|---|---|---|---|---|
| wattprint-nextjs | `apps/{dashboard,web}/**/*.{ts,tsx}` -> next-mono-base; `*.tsx` + ui-patterns -> vercel-react-best-practices; dashboard `*.{tsx,css}`, ui-patterns, ui styles -> design-system; dashboard `*.tsx`, ui-patterns, `ui/hairline` -> hairline-ui; `packages/ui/src/**` -> shadcn | `{}` | none | First edit of a dashboard `.tsx` forces 4 skills: about 33 KB, about 8.4k tokens, on top of sdlc 4.3k. `apps/keycloak-theme`, `packages/auth` (riskyPath) and server `.ts` (actions, queries) get only next-mono-base or nothing. No i18n or modern-web mapping. |
| wattprint-expo | `src/**/*.{ts,tsx}` and config files -> wattprint-base | `{}` (+ `sdlc.local.json`: `verifyFast: pnpm format:check`) | none | One skill covers everything. No RN-perf, Uniwind or security skill mapped though `riskyPaths` lists auth files. Root junction points at the 9-line stub. |
| wattprint-fastapi | route/schema files -> fastapi; alembic, models, repositories -> supabase-postgres-best-practices | `build: inline` | implementer sonnet, scout/runner haiku | `services/copilot/**` (riskyPath, LLM code), `modules/*/services/**`, `tests/**` unmapped. `reviewer` not listed, so default Opus applies (correct). |
| wattprint-agent | none | none | none | No skills mapping at all. Python text2sql: `sql_guard.py`, `pii_masker.py`, migrations are riskyPaths with no skill. `frontend/**` (Next) unmapped. Cannot use fastapi or postgres skills even though `backend/` is FastAPI + alembic. |
| wattprint-video | no sdlc.json | n/a | n/a | Not under sdlc. No CLAUDE.md, no `.claude`. |

Project settings: `wattprint-nextjs/.claude/settings.json` enables `hallmark@hallmark` (marketplace `Nutlope/hallmark`) which is not in `known_marketplaces.json`; the user-level `hallmark` skill already exists, so this is a duplicate source with a missing install.

### 4c. Other repos (outside the sdlc setup)

| Repo | Skills | Issue |
|---|---|---|
| noi-that-khanh-linh-v2 | animate-ui (171), khanh-linh-design-system (120), next-mono-base (63, differs from wattprint copy), shadcn (296); `.agents` = `.claude` copies | no sdlc.json; shadcn duplicates wattprint's |
| SurfSense | codebase-design (114), frontend-workflow (111), illustration-isometric-mono (174), shadcn (281), tdd (38), translate (88), fastapi | **fastapi is a BROKEN symlink** -> `surfsense_local/backend/.venv/lib/python3.12/site-packages/fastapi/.agents/skills/fastapi` (venv missing). `tdd` duplicates superpowers TDD. No `.claude/skills` there (only settings.json + skills dir listing: `codebase-design`, `fastapi`, `frontend-workflow`...). |
| other repos (Agentx-Chat, smartcom*, keycloak-idp, ytdlp-wrapper, Suffiency Engineering, ai-native-sdlc) | none found at depth 4 | - |

## 5. Settings

- `enabledPlugins`: ponytail, sdlc, superpowers, modern-web-guidance. `extraKnownMarketplaces` also lists `cursor-plugins` (nothing installed from it).
- `skillOverrides`: 36 entries, all `off`. Only `caveman`, `deep-code-review` exist on disk. The other 34 (6 better-auth/auth, 7 `eas-*`, 19 `expo-*`, `cms-migration`, `gluestack-ui-v5`) refer to skills moved to the library: harmless, but they hide nothing and mislead (the Expo repo's AGENTS.md still names them).
- `env`: `PONYTAIL_SUBAGENT_MATCHER=^(?!sdlc:reviewer$)` (good: keeps ponytail text out of the reviewer), `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`. No `CLAUDE_CODE_SUBAGENT_MODEL` (matches the rule).
- `model: sonnet`, `permissions.defaultMode: bypassPermissions`, `attribution` empty (matches the no-attribution rule). Note sdlc says approve-paths are not enforced in bypass mode.
- CLAUDE.md (global, about 0.7k tokens): process notes, model-by-role, ponytail ultra, git, token budget.

## 6. Overlaps and who should win

| Job | Competing skills | Winner under the process |
|---|---|---|
| Review a change | `sdlc:reviewer` agent (+ reference reviewer.md), user agent `reviewer`, `superpowers:requesting-code-review`, `ponytail:ponytail-review`, built-in `code-review`, `engineering:code-review`, `deep-code-review` (off) | `sdlc:reviewer` on Opus, R1-R3. Others only on explicit request. `security-audit` for riskyPaths as a second lens, not a round. |
| Intent / spec | `superpowers:brainstorming`, `engineering:architecture`, `engineering:system-design`, built-in plan mode | `brainstorming`, lane L only; lane M inline in chat |
| Plan | `superpowers:writing-plans`, plan mode, `engineering:testing-strategy` | `writing-plans` on lane L |
| Build discipline | `ponytail` (style), `superpowers:test-driven-development`, sdlc test policy, `executing-plans` | sdlc test policy, ponytail style. TDD skill only as reference; `executing-plans` not used (inline is default) |
| Debug | `systematic-debugging`, `engineering:debug`, sdlc bug-fix rule (`fix on`) | `systematic-debugging` + sdlc `fix on` |
| Done / verify | `verification-before-completion`, sdlc Done section + Stop hook, `sdlc:verifier` (lane L), `finishing-a-development-branch`, `engineering:deploy-checklist` | sdlc Done + Stop hook; `verification-before-completion` is consistent and can stay; skip `finishing-a-development-branch` unless asked |
| UI new page | `hallmark`, `design:*`, `web-artifacts-builder` | `hallmark` (role `ui-new`) |
| UI in existing app (Next) | `hairline-ui`, `design-system`, `shadcn`, `emil-design-eng`, `modern-web-guidance`, `vercel-react-best-practices` | Order: `hairline-ui` (what to use), `design-system` (rules), `shadcn` (fallback), `emil-design-eng` only for polish/motion requests, `modern-web-guidance` only for platform features (dialog, popover, a11y) |
| UI stress/QA | `break-ui`, `design:accessibility-review`, `design:design-critique` | `break-ui` at verify |
| Writing | `technical-writing`, `unslop`, `design:ux-copy` | `technical-writing` (it loads `unslop`) |
| Codebase questions | `graphify`, `scout` agent (Haiku), `Explore` agent, `skill-router` | `scout` for one-off, `graphify` only when `graphify-out/` exists |
| Subagent code execution | `subagent-driven-development`, `dispatching-parallel-agents`, `implementer` agent | sdlc rule: SDD only lane L with a saved plan |
| Remotion/React Native/Expo specialist | `skill-router` -> library | missing from active set; needs a mapping, see section 8 |
| Docs/files | `anthropic-skills:docs`, `docx`, `pdf`, repo `docs/work` md | repo markdown for sdlc artifacts, `docs` only on explicit request |

## 7. Conflicts (exact lines)

| # | File | Line | Contradicts |
|---|---|---|---|
| 1 | `superpowers/7.0.2/skills/using-superpowers/SKILL.md` (injected at SessionStart) | "If you think there is even a 1% chance a skill might apply to what you are doing, you ABSOLUTELY MUST invoke the skill." and "Invoke relevant or requested skills BEFORE any response or action — including clarifying questions" | sdlc lane S "no skill" and lane M "inline"; sdlc SessionStart line "Lane S ... needs no skill" |
| 2 | `brainstorming/SKILL.md` description | "You MUST use this before any creative work - creating features, building components, adding functionality, modifying behavior" | sdlc: brainstorming only on lane L; lane M restates in four lines |
| 3 | `brainstorming/SKILL.md` | "`docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`, committed" and a "builder check" subagent dispatch | sdlc artifacts folder; sdlc says it overrides, but the builder-check subagent adds an unpinned subagent per spec |
| 4 | `writing-plans/SKILL.md` | "Save plans to: `docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md`"; plan steps include "Step 5: Commit"; header "REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended)"; ends by asking the user "Which execution approach would you prefer?" | sdlc: plan saved in artifact folder; "Commit, push and merge only when the user asks"; SDD gated; "the answer is this repo's build role ... never a choice put to the user again" |
| 5 | `subagent-driven-development/SKILL.md` | "Use the least powerful model that can handle each role"; "Scoped re-reviews of small fix diffs take a cheap-to-mid tier"; "Fix-loop escalation (rounds 4-5)"; "Do not pause to check in with your human partner between tasks" | "Every review round runs on Opus" (the user's rule, sdlc "most capable model ... every lane and round"); sdlc "A fourth round does not converge"; sdlc loop cap of 3 |
| 6 | `requesting-code-review/SKILL.md` | "Dispatch a `general-purpose` subagent, filling the template" ; "Mandatory: After each task in subagent-driven development" ; "Review early, review often" | sdlc reviewer is `sdlc:reviewer` (Opus guard rewrite applies only to that type); lanes S/M review rules |
| 7 | `test-driven-development/SKILL.md` | "NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST"; "Always: New features, Bug fixes, Refactoring"; "Exceptions (ask your human partner): ... Configuration files" ; "Write code before the test? Delete it." | sdlc: "Copy, config and styling need none"; lane S no tests |
| 8 | `using-git-worktrees/SKILL.md` | "Add to .gitignore, commit the change, then proceed" and SDD "Never start implementation on a main/master branch" | "Commit ... only when the user asks"; repos are used on a shared server with live dev servers |
| 9 | `executing-plans/SKILL.md` | "Commit as the plan's commit steps say" | same commit rule |
| 10 | `~/.claude/CLAUDE.md` | "Luon lam viec theo ponytail o muc `ultra` cho ca session." vs "ponytail o muc full, khong ultra, tru khi user yeu cau." (same file) | itself; flag file says ultra, plugin default is full |
| 11 | `~/.claude/CLAUDE.md` | "Review: R1 Opus chi cho lane L co riskyPaths; con lai Sonnet. R2/R3 Sonnet co pham vi." | process "every review round on Opus"; sdlc SKILL.md "the guard rewrites any other `model` passed to it to `opus`"; repo AGENTS "every review round on Opus". The line is dead text but will mislead the main agent into passing `sonnet`. |
| 12 | `~/.claude/CLAUDE.md` | "Moi session chi bat 1 plugin quy trinh nang (sdlc lane L hoac superpowers subagent-driven), khong chong ca hai" | sdlc's providers table requires superpowers (brainstorming, writing-plans, systematic-debugging); both are enabled |
| 13 | `~/.claude/CLAUDE.md` | "Khi skill superpowers goi subagent: ... review cuoi task/phase -> `reviewer` (Opus)" vs sdlc | duplicate role: user agent `reviewer` and `sdlc:reviewer` |
| 14 | `~/.claude/CLAUDE.md` | "Toi da 2 subagent chay cung luc" | `dispatching-parallel-agents`, `deep-research`, `graphify` (parallel chunk subagents) each fan out wider |
| 15 | `~/.claude/hooks/filter-test-output.py` | rewrites `pnpm test` / `pytest` to `| grep -A 5 -E '(FAIL|ERROR|error:|Error)' | head -100` | `verification-before-completion`: "READ: Full output, check exit code, count failures"; the file's own comment: "pipe qua grep lam mat exit code". A passing run prints nothing, exit code lost. |
| 16 | `modern-web-guidance/SKILL.md` description | "MANDATORY: Execute FIRST for all HTML/CSS and clientside JS tasks. Do NOT skip" | lane S copy/config/styling needs no skill; user's "without wandering" goal |
| 17 | `graphify/SKILL.md` body | "**MANDATORY: You MUST use the Agent tool here ... Always use `subagent_type="general-purpose"`**" | token-budget: exploration to Haiku `scout`/`runner`; sonnet-session general-purpose subagents are costly |
| 18 | `ponytail` ultra, injected into every non-reviewer subagent | "Also question the request: before building, push back on any part the need does not justify." | `scout`, `runner`, `sdlc:verifier`, `implementer` should not push back on the task; also +1.2k tokens each |
| 19 | `wattprint-expo/AGENTS.md` | "Work records: `docs/superpowers/HANDOFF.md`, `specs/`, `plans/`, `reports/`, `backlog/`" and "Open items go to `docs/superpowers/backlog/`" | its own `sdlc.json` `"artifacts": "docs/work"` |
| 20 | `wattprint-expo/AGENTS.md` skill column | `expo-project-structure`, `expo-router`, `expo-data-fetching`, `vercel-composition-patterns`, `gluestack-ui-v5`, `uniwind`, `expo-design-system`, `vercel-react-native-skills`, `expo-dev-client` ("global ones, installed in `~/.claude/skills`") | not installed; `settings.json` skillOverrides sets most of them `off` |
| 21 | `anthropic-skills:docs` description | "create the doc ... before any search, file read or plan, even with files attached" | sdlc artifacts are local markdown; risk on "write the spec/plan" |
| 22 | `hallmark/SKILL.md` | Step 1 "Ask once: ... four things", plus subagent finish review | sdlc `ui-new` fine for new pages, but lane L brainstorming also asks questions: two question rounds for a new page |
| 23 | `skill-router` + `skillOverrides` | router tells the agent to Read library skills; many of them are marked `off` | harmless for Read, but a Skill-tool call on those names fails; the sdlc skill gate would refuse an edit if sdlc.json mapped one |

Not conflicting (checked): `caveman` is off, so the ponytail vs caveman style clash is not live. sdlc and ponytail agree (`shortcut:` format, test policy). `technical-writing` rule "Indent code snippets with tabs" is an unrelated style detail.

## 8. Per-session cost

| Item | Estimate |
|---|---|
| SessionStart: superpowers | about 0.85k tokens |
| SessionStart: ponytail (ultra) | about 1.2k tokens |
| SessionStart: sdlc | about 0.25k tokens |
| Global CLAUDE.md | about 0.7k tokens |
| Fixed total at start (excl. repo CLAUDE.md, MCP) | about 3k tokens |
| Skill description listing, file-backed sources: user 9 on (2.8k chars), sdlc 3 (1.1k), superpowers 15 (2.3k), ponytail 6 (1.6k), modern-web 2 (1.7k) | about 9.5k chars |
| Skill description listing, account-synced `anthropic-skills:*` (17, about 10-11k chars) + `engineering:*`/`design:*` (17) + built-ins | about 20k chars |
| Skill listing total | about 30k chars, about 7-8k tokens (my estimate; the live list is the authority) |
| Loaded on use: `sdlc` skill 17 KB | about 4.3k tokens, once per session |
| Reviewer reference + package per round | about 1k + package size |
| First edit of a dashboard `.tsx` (4 mapped skills) | about 8.4k tokens (`next-mono-base` 8.7 KB, `design-system` 9.5 KB, `hairline-ui` 8.0 KB, `vercel-react-best-practices` 7.4 KB) |
| First edit in Expo `src` | `wattprint-base` 7.8 KB, about 1.9k tokens |
| First edit of a FastAPI route | `fastapi` 13.5 KB, about 3.4k tokens |
| Each subagent | +1.2k tokens ponytail (not for `sdlc:reviewer`) |

Cheap wins: 12 Remotion skills + `chrome-extensions` + `ponytail-gain/help` + 20 desc-heavy cloud skills are listed every session and never serve the user's stack; about 3-4k tokens.

## 9. Broken things

| Thing | Where | Detail |
|---|---|---|
| Broken symlink | `SurfSense/.agents/skills/fastapi` | target inside missing `.venv` |
| Dead references | `wattprint-expo/AGENTS.md` skill column | 9 skills not installed (conflict 20) |
| Stale overrides | `~/.claude/settings.json` skillOverrides | 34 names with no skill on disk |
| Unmapped repo | `wattprint-agent/.claude/sdlc.json` | no `skills` key; riskyPaths without skills |
| No process at all | `wattprint-video` | no sdlc.json, CLAUDE.md, `.claude` |
| Skills outside any git root | `project-wattprint/.claude/skills/remotion-*` | only visible from sessions started at the root; unmapped in every sdlc.json |
| Non-triggering descriptions | 12 remotion skills, `unslop`, `anthropic-skills:docs` is the opposite (1005 chars) | see tables |
| Phantom references | `caveman` -> `ultracave`/`megacave`; `deep-code-review` -> `.claude/skills/deep-code-review/*.ts` path and `expo/expo` only | skills are off |
| Stub indirection | `wattprint-expo/.agents/skills/wattprint-base` is 9 lines pointing at `.claude/skills/wattprint-base`; root junction points at the stub, so a gate-loaded skill from the root shows only a pointer | one more Read per load |
| Name duplicates across scopes | `find-skills` (user + wattprint-nextjs, content differs), `next-mono-base` (wattprint-nextjs vs noi-that, differ), `shadcn` (3 repos), `fastapi`, `tdd` vs `test-driven-development` | harmless if one wins, but drifting |
| Missing install | `hallmark@hallmark` enabled in `wattprint-nextjs/.claude/settings.json`, marketplace unknown | teammates get an install prompt; user already has `hallmark` skill |
| Stale plugin cache | sdlc 0.5.13/14/16/17, neon-postgres (orphaned) | disk only |
| Synced triplicate | `~/.claude/skills/synced/*` | 3 copies, 2 identical, not loaded by name, on-disk set differs from the live `anthropic-skills:*` set |
| Dynamic command on load | `shadcn/SKILL.md` ``!`npx shadcn@latest info --json` `` | runs a network `npx` command when the skill loads |

## 10. Suggested stage-to-skill map (for the next step, not applied)

| Stage | Always | By code area |
|---|---|---|
| intent/spec (L) | `brainstorming` | `modern-web-guidance` only if spec names a platform feature |
| plan (L) | `writing-plans` | repo router skill (`next-mono-base`, `wattprint-base`, `fastapi`) read at plan time |
| build | ponytail (style), sdlc test policy | nextjs: next-mono-base, then design-system + hairline-ui for UI, shadcn for `packages/ui`; expo: `wattprint-base` (+ library RN/Uniwind via `skill-router` on demand); fastapi: `fastapi`, `supabase-postgres-best-practices`; agent: map `fastapi` to `backend/**`, `supabase-postgres-best-practices` to migrations; video: add sdlc.json and map `remotion-best-practices` |
| debug | `systematic-debugging` | - |
| verify | sdlc Stop hook; `sdlc:verifier` (L) | UI: `break-ui`, built-in/Chrome browser skills |
| review | `sdlc:reviewer` Opus | riskyPaths: `security-audit` as lens |
| done | sdlc Done, `technical-writing` for PR text | - |

Highest-value fixes in order: (1) one CLAUDE.md edit resolving lines 10-14 plus an explicit "using-superpowers applies only on lane L" line; (2) delete stale `skillOverrides`, fix `wattprint-expo/AGENTS.md` skill column and `docs/superpowers` paths; (3) give `wattprint-agent` and `wattprint-video` `skills` mappings; (4) pin a model on `requesting-code-review` dispatches or turn that skill off; (5) rewrite 12 Remotion descriptions, and set `graphify`/`modern-web-guidance` to manual invocation if `skillOverrides` supports it (verify the accepted values before relying on it).

## 11. Not checked

Bodies of `emil-design-eng`, `graphify` (836 lines), `security-audit` references, `break-ui` after Phase 1, `fastapi`, `vercel-react-best-practices`, `shadcn`, Remotion bodies and `chrome-extensions` were read only in part (head, structure, grep for process-conflicting lines). `superpowers` bodies after the first 45 lines for 10 of 15 skills were grep-scanned, not read. Not run: `block-dangerous.py`. The claim that `synced/` is not loaded from disk is inferred from the directory depth and the `anthropic-skills:` namespace, not observed. `.trash` contents were not opened.
