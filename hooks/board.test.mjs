import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { fileURLToPath } from "node:url"

import { aggregate, board } from "./board.mjs"

const SCRIPT = fileURLToPath(new URL("./sdlc.mjs", import.meta.url))
const BASE = mkdtempSync(join(tmpdir(), "sdlc-board-"))
after(() => rmSync(BASE, { recursive: true, force: true }))

const DAY = 86_400_000
const NOW = new Date().setUTCHours(12, 0, 0, 0) // today: the CLI tests read the real clock, so a fixed day expires
const at = (days) => new Date(NOW - days * DAY).toISOString()
const ev = (days, o) => ({ t: at(days), session: "s1", repo: "app", ...o })
const opts = (o = {}) => ({ now: NOW, missing: [], fresh: [], ...o })
const view = (events, o, key = "") => aggregate(events, opts(o)).byRepo[key]

test("aggregate: an empty trace gives an all view with zeros and no sessions", () => {
  const d = aggregate([], opts())
  assert.deepEqual(d.repos, [])
  assert.equal(d.starts, null)
  const v = d.byRepo[""]
  assert.deepEqual(v.kpi.sessions, [0, null])
  assert.deepEqual(v.sessions, [])
  assert.deepEqual(v.suggestions, [])
})

// A session counts once it does something besides start (start-only sessions are hidden).
const worked = (days, o) => [ev(days, { ev: "start", ...o }), ev(days, { ev: "check", result: "ok", ms: 1, ...o })]

test("aggregate: this week against last week, and last week null before the trace starts", () => {
  const full = [worked(13, { session: "a" }), worked(9, { session: "b" }), worked(2, { session: "c" }), worked(1, { session: "d" })].flat()
  assert.deepEqual(view(full).kpi.sessions, [2, 2])
  const late = [worked(5, { session: "a" }), worked(1, { session: "b" })].flat()
  const d = aggregate(late, opts())
  assert.deepEqual(d.byRepo[""].kpi.sessions, [2, null])
  assert.equal(d.starts, at(5))
  assert.deepEqual(view([ev(20, { ev: "start", session: "old" })]).kpi.sessions, [0, 0]) // older than 14 days: dropped, but last week is known
})

test("aggregate: interleaved sessions stay apart", () => {
  const d = aggregate([
    ev(1, { ev: "gate", skills: ["x"], agent: "main", session: "a" }),
    ev(1, { ev: "gate", skills: ["x"], agent: "main", session: "b" }),
    ev(1, { ev: "load", skill: "plug:x", agent: "main", session: "a" }),
  ], opts())
  const v = d.byRepo[""]
  assert.deepEqual(v.skills, [{ skill: "x", gated: 2, loaded: 1, never: 1 }])
  assert.deepEqual(v.kpi.gatedPct, [50, null]) // the trace starts this week: last week unknown
  const s = Object.fromEntries(v.sessions.map((id) => [id, [d.sessions[id].gated, d.sessions[id].loaded, d.sessions[id].details.never]]))
  assert.deepEqual(s, { a: [1, 1, []], b: [1, 0, ["x"]] })
})

test("aggregate: old events without repo count under all only", () => {
  const d = aggregate([ev(1, { ev: "deny", kind: "protect", repo: undefined }), ev(1, { ev: "deny", kind: "protect" })], opts())
  assert.deepEqual(d.repos, ["app"])
  assert.deepEqual(d.byRepo[""].kpi.refusals[0], 2)
  assert.deepEqual(d.byRepo.app.kpi.refusals[0], 1)
})

test("aggregate: repo filter keeps only that repo's sessions and figures", () => {
  const d = aggregate([
    ev(1, { ev: "verify", result: "fail", blocked: true, ms: 4000, session: "a", repo: "web" }),
    ev(1, { ev: "verify", result: "ok", ms: 2000, session: "b", repo: "api" }),
    ev(2, { ev: "verify", result: "ok", ms: 1000, session: "c", repo: "api" }),
  ], opts())
  assert.deepEqual(d.repos, ["api", "web"]) // most events first
  assert.deepEqual(d.byRepo.web.sessions, ["a"])
  assert.deepEqual(d.byRepo.web.kpi.blocks, [1, null])
  assert.deepEqual(d.byRepo.api.friction.verify[0], { runs: 2, fail: 0, blocked: 0, p50: 1, p90: 2 })
  assert.equal(d.sessions.a.red, true)
})

test("aggregate: a reviewed line joins its review by id; missing counts stay null", () => {
  const v = view([
    ev(1, { ev: "review", mode: "full", model: "opus", lines: null, id: "u1" }),
    ev(1, { ev: "reviewed", id: "u1", model: "claude-opus-5-5", cost: 60000, turns: 20, ms: 120000, must: 1, should: 2, minor: 3 }),
    ev(1, { ev: "review", mode: "scoped", model: "sonnet", lines: 40, id: "u2" }),
    ev(1, { ev: "reviewed", id: "u2", model: "claude-sonnet-5-5", cost: 20000, turns: 6, ms: 60000, must: null, should: null, minor: null }),
    ev(1, { ev: "review", mode: "scoped", model: "sonnet", lines: 30, session: "other" }), // a host with no transcript: no result
  ])
  const byMode = Object.fromEntries(v.review.summary.map((r) => [`${r.mode}/${r.model}`, r]))
  assert.deepEqual(byMode["full/opus"], { mode: "full", model: "opus", rounds: 1, cost: 60000, usd: null, turns: 20, lines: null, must: 1, should: 2, minor: 3 })
  assert.deepEqual(byMode["scoped/sonnet"], { mode: "scoped", model: "sonnet", rounds: 2, cost: 20000, usd: null, turns: 6, lines: 35, must: null, should: null, minor: null })
  assert.deepEqual(v.kpi.reviews, [3, null])
  assert.deepEqual(v.kpi.reviewCost, [80000, null])
  assert.equal(v.review.rounds.length, 3)
})

test("aggregate: suggestions follow the thresholds, worst first, at most five", () => {
  const events = [
    ev(1, { ev: "error", mode: "verify" }), ev(1, { ev: "error", mode: "verify" }), ev(1, { ev: "error", mode: "guard" }),
    ...[1, 2, 3].map((i) => ev(1, { ev: "gate", skills: ["never-used"], agent: "main", session: `g${i}` })),
    ...["r1", "r2"].map((s) => ev(1, { ev: "verify", result: "fail", blocked: true, ms: 1000, session: s })),
    ...[1, 2, 3].map((i) => ev(1, { ev: "check", result: "pending", ms: 15000, session: `c${i}` })),
    ...[1, 2, 3, 4, 5].map((i) => ev(1, { ev: "deny", kind: "approve", session: `d${i}` })),
    ev(10, { ev: "deny", kind: "approve", session: "old" }),
  ]
  const s = view(events, { missing: [{ skill: "gone", where: ["user map"] }], fresh: ["shiny"] }).suggestions
  assert.equal(s.length, 5)
  assert.equal(s[0], "The hook failed 3 times (mode: verify ×2, guard ×1). Checks did not run then: run the mode by hand.")
  assert.equal(s[1], "Map names gone, which is not installed: install it or remove the entry.")
  assert.equal(s[2], "never-used was gated 3 times and never loaded: trim it from the map or narrow its glob.")
  assert.equal(s[3], "2 sessions ended with verify failing.")
  assert.match(s[4], /^After-edit check p90 is 15(\.0)? s \(3 pending\)/)
  const quick = view([1, 2, 3].map((i) => ev(1, { ev: "check", result: "pending", ms: 300, session: `q${i}` }))).suggestions
  assert.match(quick[0], /^3 after-edit checks were left pending \(timed out or out of budget\)/) // a fast p90 is not the complaint
  const quiet = view([ev(1, { ev: "review", mode: "scoped", model: "sonnet", lines: 10 })]).suggestions
  assert.deepEqual(quiet, ["Scoped rounds so far: sonnet 1, opus 0; 5 of each before moving the 60-line limit."])
  const rising = view([ev(13, { ev: "start", session: "first" }), ...[1, 2, 3, 4, 5].map((i) => ev(1, { ev: "deny", kind: "denyBash", session: `d${i}` })), ev(10, { ev: "deny", kind: "denyBash" })]).suggestions
  assert.deepEqual(rising, ["denyBash refused 5 times (last week 1): review that rule."])
})

test("aggregate: 25 newest sessions only, newest first, with versions in order", () => {
  const events = Array.from({ length: 70 }, (_, i) => worked(i / 10, { session: `s${i}`, v: i < 30 ? "0.7.0" : "0.6.2" })).flat()
  const d = aggregate(events, opts())
  assert.equal(d.byRepo[""].sessions.length, 25)
  assert.equal(d.byRepo[""].sessions[0], "s0")
  assert.equal(Object.keys(d.sessions).length, 25)
  assert.deepEqual(d.versions.map((x) => x.v), ["0.6.2", "0.7.0"])
})

// ---- board(): the file -----------------------------------------------------------------------------------------
const homeWith = (lines) => {
  const home = mkdtempSync(join(BASE, "home-"))
  mkdirSync(join(home, ".sdlc"), { recursive: true })
  writeFileSync(join(home, ".sdlc/trace.jsonl"), lines.join("\n") + (lines.length ? "\n" : ""))
  process.env.SDLC_HOME = home // board() reads the trace and the skill folders of this home only
  return home
}

test("board: the CLI prints the page path, then the verdicts and the main numbers as text", () => {
  const home = homeWith([...worked(1, { v: "0.7.5" }), ev(1, { ev: "main", cost: 12345, turns: 9 })].map((e) => JSON.stringify(e)))
  const out = spawnSync("node", [SCRIPT, "board"], { encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
  assert.equal(out.status, 0, out.stderr)
  const [path, ...rest] = out.stdout.trim().split(/\r?\n/)
  assert.equal(path, join(home, ".sdlc", "board.html"))
  assert.match(readFileSync(path, "utf8"), /<title>sdlc board<\/title>/)
  const text = rest.join("\n")
  for (const q of ["Are skills used?", "Is review worth its cost?", "Is the plugin in the way?", "Are installed plugins used?"]) assert.ok(text.includes(q), q)
  assert.match(text, /1 session this week, cost 12,345 eq/)
  assert.match(text, /main 12,345 eq in 9 turns/)
})

test("board: with no trace the CLI says so, and only the page script writes the no-trace sentence", () => {
  const home = homeWith([])
  const out = spawnSync("node", [SCRIPT, "board"], { encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
  assert.match(out.stdout, /\nNo trace yet\./)
  const html = readFileSync(board({ now: NOW }), "utf8")
  // an agent that reads the file outside the script must not see an empty board on a full trace
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ""), /No trace yet/)
  assert.match(html, /No trace yet\. Work in a repo with the plugin, then run this again\./) // in the script only
})

test("board: names are escaped", () => {
  const bad = "</script><b>x"
  const html = readFileSync((homeWith([JSON.stringify(ev(1, { ev: "gate", skills: [bad], repo: bad, agent: "main" }))]), board({ now: NOW })), "utf8")
  assert.equal(html.includes(bad), false)
})

test("board: unreadable lines are counted in the footer", () => {
  const html = readFileSync((homeWith([JSON.stringify(ev(1, { ev: "start" })), "{cut", "[1]"]), board({ now: NOW })), "utf8")
  assert.match(html, /"bad":2/)
})

test("board: a 2 MB trace renders within the size budget in under 300 ms", () => {
  const kinds = ["protect", "secret", "denyBash", "approve", "skill"]
  const lines = []
  for (let i = 0; lines.join("\n").length < 2_000_000; i++) {
    const s = { session: `sess-${i % 400}-${"x".repeat(20)}`, repo: `repo-${i % 5}` }
    const d = (i % 1400) / 100
    lines.push(JSON.stringify(ev(d, { ev: "gate", skills: [`skill-${i % 40}`, `plugin:skill-${(i + 7) % 40}`], agent: "main", file: "src/a/b/c.tsx", ...s })))
    lines.push(JSON.stringify(ev(d, { ev: "load", via: "skill", skill: `skill-${i % 40}`, agent: "main", ...s })))
    lines.push(JSON.stringify(ev(d, { ev: "check", result: i % 9 ? "ok" : "pending", ms: 300 + (i % 50) * 100, ...s })))
    lines.push(JSON.stringify(ev(d, { ev: "deny", kind: kinds[i % 5], ...s })))
    if (i % 10 === 0) lines.push(JSON.stringify(ev(d, { ev: "verify", result: i % 30 ? "ok" : "fail", blocked: !(i % 30), ms: 20000, ...s })))
    if (i % 25 === 0) lines.push(JSON.stringify(ev(d, { ev: "review", mode: i % 50 ? "scoped" : "full", model: "opus", lines: 40, id: `u${i}`, ...s })), JSON.stringify(ev(d, { ev: "reviewed", id: `u${i}`, model: "claude-opus-5-5", cost: 150000, turns: 20, at: at(d), ms: 90000, must: 1, should: 0, minor: 2, ...s })), JSON.stringify(ev(d, { ev: "main", cost: 90000, turns: 12, ...s })), JSON.stringify(ev(d, { ev: "agent", type: `type-${i % 7}`, id: `g${i}`, cost: 9000, turns: 4, ...s })))
  }
  homeWith(lines)
  const t0 = performance.now()
  const file = board({ now: NOW })
  const ms = performance.now() - t0
  const size = readFileSync(file).length
  console.log(`2 MB trace: ${Math.round(ms)} ms, ${size} bytes`)
  assert.ok(size < 160_000, `${size} bytes`)
  assert.ok(ms < 300, `${ms} ms`)
})

test("board: new skills come from the user's own folders, not the plugin cache; a user-map skill not installed is missing", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start" }))])
  for (const d of [".agents/skills-library/new-one", ".claude/plugins/cache/mk/plug/1.0/skills/plugin-skill"]) mkdirSync(join(home, d), { recursive: true })
  writeFileSync(join(home, ".sdlc/state.json"), JSON.stringify({ skills: ["old-one"] })) // what the last session start saw
  writeFileSync(join(home, ".agents/skills-map.json"), JSON.stringify([{ id: "mine", when: ["package.json"], skills: [{ skill: "gone-skill", glob: "**" }] }]))
  const html = readFileSync(board({ now: NOW }), "utf8")
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  assert.deepEqual(data.byRepo[""].fresh, ["new-one"])
  assert.deepEqual(data.byRepo[""].missing, [{ skill: "gone-skill", where: ["user map"] }])
})

test("board: each map row lists the skills on hand for its work: the library section of its skill, plus `also`", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start" }))])
  mkdirSync(join(home, ".agents/skills-library/impeccable"), { recursive: true })
  writeFileSync(join(home, ".agents/skills-library/INDEX.md"), "# Index\n\n## React, UI & Design (3)\n- **impeccable**: x\n- **vercel-react-best-practices**: y\n- **taste-skill**: z\n\n## SEO (1)\n- **seo-audit**: s\n")
  const repo = mkdtempSync(join(BASE, "repo-"))
  mkdirSync(join(repo, ".claude"), { recursive: true })
  writeFileSync(join(repo, ".claude/sdlc.json"), JSON.stringify({ skills: [
    { glob: "**/*.tsx", skill: "vercel-react-best-practices", also: ["emil-design-eng", "impeccable"] },
    { glob: "**/*.tsx", skill: "taste-skill" },
    { glob: "**/*.py", skill: "fastapi", also: "not-a-list" },
  ] }))
  writeFileSync(join(home, ".sdlc/state.json"), JSON.stringify({ repos: { demo: repo } }))
  const data = JSON.parse(readFileSync(board({ now: NOW }), "utf8").match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  // the same work's required skills (taste-skill, vercel-react-best-practices) are not repeated as on hand
  assert.deepEqual(data.maps.demo.map((m) => m.also), [["emil-design-eng", "impeccable"], ["emil-design-eng", "impeccable"], []])
  assert.ok(data.inventory.list.find((x) => x.skill === "impeccable").hand.some((i) => data.inventory.works[i].repo === "demo"))
  // R1-1: a section larger than the 12 the page shows: every on-hand skill still counts as tied in the inventory
  const big = Array.from({ length: 15 }, (_, i) => `big-${String(i).padStart(2, "0")}`)
  for (const s of big) mkdirSync(join(home, ".agents/skills-library", s), { recursive: true })
  writeFileSync(join(home, ".agents/skills-library/INDEX.md"), `## Big (15)\n${big.map((s) => `- **${s}**: x`).join("\n")}\n`)
  writeFileSync(join(repo, ".claude/sdlc.json"), JSON.stringify({ skills: [{ glob: "**", skill: "big-00" }] }))
  const wide = JSON.parse(readFileSync(board({ now: NOW }), "utf8").match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  assert.deepEqual([wide.maps.demo[0].also.length, wide.maps.demo[0].alsoMore], [12, 2])
  assert.deepEqual(big.slice(1).filter((s) => !wide.inventory.list.find((x) => x.skill === s).hand.length), [])
  rmSync(join(home, ".agents/skills-library/INDEX.md"))
  writeFileSync(join(repo, ".claude/sdlc.json"), JSON.stringify({ skills: [{ glob: "**/*.tsx", skill: "vercel-react-best-practices", also: ["emil-design-eng", "impeccable"] }] }))
  const bare = JSON.parse(readFileSync(board({ now: NOW }), "utf8").match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  assert.deepEqual(bare.maps.demo[0].also, ["emil-design-eng", "impeccable"]) // no index: only what the entry names
})

test("board: with a tiered index, a row shows `also` plus at most 3 P1 skills and only counts the rest", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start" }))])
  const names = ["req", "lead-d", "lead-c", "lead-b", "lead-a", "spec-1", "other-req", "other-lead", "only-req", "only-2"]
  for (const s of names) mkdirSync(join(home, ".agents/skills-library", s), { recursive: true })
  const line = (s, t) => `- **${s}** [${t}]: x`
  writeFileSync(join(home, ".agents/skills-library/INDEX.md"), [
    "## one (6)", line("req", "P1"), line("lead-d", "P1"), line("lead-c", "P1"), line("lead-b", "P1"), line("lead-a", "P1"), line("spec-1", "P2"),
    "## two (2)", line("other-req", "P2"), line("other-lead", "P1"),
    "## no lead (2)", line("only-req", "P2"), line("only-2", "P2"),
  ].join("\n"))
  const repo = mkdtempSync(join(BASE, "repo-"))
  mkdirSync(join(repo, ".claude"), { recursive: true })
  writeFileSync(join(repo, ".claude/sdlc.json"), JSON.stringify({ skills: [
    { glob: "**/*.tsx", skill: "req", also: ["lead-c"] },
    { glob: "**/*.tsx", skill: "other-req" },
    { glob: "**/*.py", skill: "only-req" },
  ] }))
  writeFileSync(join(home, ".sdlc/state.json"), JSON.stringify({ repos: { demo: repo } }))
  const data = JSON.parse(readFileSync(board({ now: NOW }), "utf8").match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  const [tsx, , py] = data.maps.demo
  // `also` first, then P1 in index order, 3 at most across both sections and never twice
  assert.deepEqual([tsx.also, tsx.alsoMore], [["lead-c", "lead-d", "lead-b"], 3])
  assert.deepEqual([py.also, py.alsoMore], [[], 1])
  // counted skills are still tied to the work
  for (const s of ["lead-a", "spec-1", "other-lead", "only-2"]) assert.ok(data.inventory.list.find((x) => x.skill === s).hand.length > 0, s)
})

test("board: a repo map skill that lives in the repo's own skills folder is not missing, and the page gets the map rows",() => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start" }))])
  const repo = mkdtempSync(join(BASE, "repo-"))
  mkdirSync(join(repo, ".claude/skills/local-skill"), { recursive: true })
  writeFileSync(join(repo, ".claude/sdlc.json"), JSON.stringify({ skills: [{ glob: "**", skill: "local-skill" }, { glob: "**", skill: "gone-skill" }] }))
  writeFileSync(join(home, ".sdlc/state.json"), JSON.stringify({ repos: { demo: repo } }))
  const html = readFileSync(board({ now: NOW }), "utf8")
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  assert.deepEqual(data.byRepo[""].missing, [{ skill: "gone-skill", where: ["repo demo"] }])
  assert.deepEqual(data.maps.demo.map((m) => [m.skill, m.installed]), [["local-skill", true], ["gone-skill", false]])
})

test("aggregate: after an upgrade from 0.6.x, last week is unknown until the first start event is a week old", () => {
  const events = [ev(10, { ev: "gate", skills: ["x"], agent: "main", session: "old" }), ev(3, { ev: "start", v: "0.7.0", session: "new" }),
    ...[1, 2, 3, 4, 5].map((i) => ev(1, { ev: "deny", kind: "denyBash", session: `d${i}` }))]
  const d = aggregate(events, opts())
  assert.equal(d.lastKnown, false)
  assert.equal(d.since, at(3))
  assert.equal(d.starts, at(10)) // the page is not empty: old lines still show
  assert.deepEqual(d.byRepo[""].kpi.refusals, [5, null])
  assert.deepEqual(d.byRepo[""].suggestions, ["denyBash refused 5 times (last week —): review that rule."])
  const later = aggregate([...events, ev(9, { ev: "start", v: "0.7.0", session: "first" })], opts())
  assert.equal(later.partial, true) // started inside last week
})

test("aggregate: a count of one reads as one, not \"1 times\"", () => {
  const s = view([ev(1, { ev: "error", mode: "guard" })]).suggestions
  assert.equal(s[0], "The hook failed once (mode: guard ×1). Checks did not run then: run the mode by hand.")
  const html = readFileSync(new URL("./board.html", import.meta.url), "utf8")
  assert.doesNotMatch(html, /\$\{d\.verify\.runs\} runs/)
})

test("aggregate: a review whose result lands across the week line counts once", () => {
  const v = view([ev(13, { ev: "start", session: "s0" }), ev(7.001, { ev: "review", mode: "scoped", model: "sonnet", lines: 10, id: "edge" }),
    ev(6.999, { ev: "reviewed", id: "edge", model: "claude-sonnet-5-5", tokens: 100, ms: 1, must: 0, should: 0, minor: 0 })])
  assert.deepEqual(v.kpi.reviews, [0, 1])
  const old = view([ev(14.001, { ev: "review", mode: "full", model: "opus", id: "old" }), ev(13.999, { ev: "reviewed", id: "old", model: "claude-opus-5-5", tokens: 1 })], undefined)
  assert.equal(old.review.rounds.length, 0) // its dispatch is older than the window: the result alone is not a new round
})

test("board: a failure is one line on stderr and exit 1, not a stack trace", () => {
  const home = mkdtempSync(join(BASE, "home-"))
  writeFileSync(join(home, ".sdlc"), "a file where the folder should be")
  const out = spawnSync("node", [SCRIPT, "board"], { encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
  assert.equal(out.status, 1)
  assert.match(out.stderr, /^sdlc board failed: /)
  assert.doesNotMatch(out.stderr, /\n\s+at /)
})

test("aggregate: plugin use counts plugin:skill loads and flags installed plugins never loaded", () => {
  const events = [ev(1, { ev: "load", skill: "modern-web-guidance:modern-web-guidance", via: "skill" }), ev(2, { ev: "load", skill: "modern-web-guidance:modern-web-guidance", via: "skill" }),
    ev(1, { ev: "load", skill: "dataviz", via: "skill" })]
  const { used, idle, hooks } = view([...events, ev(1, { ev: "load", skill: "anthropic-skills:pdf", via: "skill" })], { installed: ["modern-web-guidance", "superpowers", "ponytail"] }).plugins
  // a bare skill name is no plugin; a desktop-app plugin is used but not from a plugin install
  assert.deepEqual(used.map((p) => [p.name, p.loads, p.installed]), [["modern-web-guidance", 2, true], ["anthropic-skills", 1, false]])
  assert.deepEqual(idle, ["superpowers"])
  assert.deepEqual(hooks, ["ponytail"]) // works through hooks: apart from the idle ones
  const scoped = view([ev(1, { ev: "load", skill: "my-api:deploy", repo: "my-api" }), ev(1, { ev: "load", skill: "apps/web:deploy" })]).plugins
  assert.deepEqual(scoped.used, []) // a folder's own skill, not a plugin
})

test("aggregate: loads count by bare skill name", () => {
  const v = view([ev(1, { ev: "load", skill: "sdlc" }), ev(1, { ev: "load", skill: "sdlc:sdlc" })])
  assert.deepEqual(v.loads, { sdlc: 2 })
})

test("aggregate: a session with only start lines is neither counted nor listed", () => {
  const v = view([ev(1, { ev: "start", session: "s1" }), ev(1, { ev: "gate", skills: ["a"], session: "s1" }), ev(1, { ev: "start", session: "s2" }), ev(1, { ev: "start", session: "s2" })])
  assert.deepEqual(v.kpi.sessions, [1, null])
  assert.deepEqual(v.sessions, ["s1"])
})

test("aggregate: an id-less dispatch joins the next result of its session; a result alone is timed by its last message", () => {
  const v = view([
    ev(2, { ev: "review", mode: "full", model: "opus" }), // traced before 0.7.0: no id
    ev(1, { ev: "reviewed", id: "x1", model: "claude-opus-5-5", cost: 900, turns: 9, at: at(1.9), must: 1, should: 0, minor: 0 }),
    ev(1, { ev: "reviewed", id: "x2", model: "claude-sonnet-5-5", cost: 100, turns: 2, at: at(1.5), session: "s9", must: 0, should: 0, minor: 0 }),
  ])
  assert.equal(v.review.rounds.length, 2)
  const [alone, joined] = v.review.rounds
  assert.deepEqual([joined.mode, joined.cost, joined.turns, joined.t], ["full", 900, 9, at(2).slice(0, 16)])
  assert.deepEqual([alone.mode, alone.cost, alone.t], ["?", 100, at(1.5).slice(0, 16)])
  // R1-2: two id-less dispatches in one session, both before both results: each takes its own result
  const two = view([
    ev(3, { ev: "review", mode: "full", model: "opus" }), ev(2.9, { ev: "review", mode: "scoped", model: "sonnet" }),
    ev(2.5, { ev: "reviewed", id: "y1", cost: 500, turns: 5 }), ev(2, { ev: "reviewed", id: "y2", cost: 50, turns: 1 }),
  ])
  assert.deepEqual(two.review.rounds.map((r) => [r.mode, r.cost]).sort(), [["full", 500], ["scoped", 50]])
  assert.deepEqual(two.kpi.reviewCost, [550, null])
})

test("aggregate: cost by agent type, the main session first; old token lines are not cost", () => {
  const v = view([
    ev(1, { ev: "main", cost: 1000, turns: 10 }), ev(1, { ev: "main", cost: 500, turns: 5 }),
    ev(1, { ev: "agent", type: "scout", id: "a", cost: 200, turns: 3 }),
    ev(1, { ev: "review", mode: "full", model: "opus", id: "r" }), ev(1, { ev: "reviewed", id: "r", cost: 700, turns: 7, must: 1, should: 0, minor: 0 }),
    ev(1, { ev: "review", mode: "full", model: "opus", id: "old" }), ev(1, { ev: "reviewed", id: "old", tokens: 50000, must: 0, should: 0, minor: 0 }),
  ])
  assert.deepEqual(v.costs, [
    { type: "main", runs: 1, turns: 15, cost: 1500, usd: null, mean: 1500 },
    { type: "sdlc:reviewer", runs: 2, turns: 7, cost: 700, usd: null, mean: 700 },
    { type: "scout", runs: 1, turns: 3, cost: 200, usd: null, mean: 200 },
  ])
  assert.deepEqual(v.kpi.cost, [2400, null])
  assert.deepEqual(v.kpi.reviewCost, [700, null])
  assert.equal(v.review.rounds.find((r) => r.cost === null).turns, null)
  // only pre-0.7.5 lines: no cost is unknown, not 0
  const old = view([ev(1, { ev: "review", mode: "full", model: "opus", id: "o" }), ev(1, { ev: "reviewed", id: "o", tokens: 9000, must: 0, should: 0, minor: 0 })])
  assert.deepEqual(old.costs, [{ type: "sdlc:reviewer", runs: 1, turns: null, cost: null, usd: null, mean: null }])
  assert.deepEqual([old.kpi.cost[0], old.kpi.reviewCost[0]], [null, null])
  const s = aggregate([ev(1, { ev: "main", cost: 1000, turns: 10 }), ev(1, { ev: "agent", type: "scout", cost: 200, turns: 3 })], opts()).sessions.s1
  assert.deepEqual([s.cost, s.turns], [1200, 13]) // turns over the same runs as cost: main 10 + scout 3
})

test("aggregate: verdicts answer the four questions with a status", () => {
  const empty = view([ev(1, { ev: "start" })]).verdicts
  assert.deepEqual(empty.map((x) => x.q), ["Are skills used?", "Is review worth its cost?", "Is the plugin in the way?", "Are installed plugins used?"])
  assert.equal(empty[0].status, "none")
  assert.equal(empty[2].status, "none") // a start-only session is no session
  const events = [
    ev(1, { ev: "gate", skills: ["a"], agent: "main", session: "x" }), ev(1, { ev: "load", skill: "a", agent: "main", session: "x" }),
    ev(1, { ev: "gate", skills: ["b"], agent: "main", session: "x" }),
    ev(1, { ev: "review", mode: "full", model: "opus", id: "r1" }), ev(1, { ev: "reviewed", id: "r1", cost: 3000, turns: 4, must: 1, should: 2, minor: 0 }),
    ev(1, { ev: "error", mode: "check" }),
  ]
  const v = view(events, { installed: ["superpowers"] }).verdicts
  assert.equal(v[0].status, "none") // 2 gates are noise, not a verdict
  assert.match(v[0].text, /2 gates in 14 days; 10 are needed to judge/)
  const ten = view(Array.from({ length: 10 }, (_, i) => [ev(1, { ev: "gate", skills: [`k${i}`], agent: "main", session: "x" }), ...(i % 2 ? [] : [ev(1, { ev: "load", skill: `k${i}`, agent: "main", session: "x" })])]).flat()).verdicts
  assert.equal(ten[0].status, "warn")
  assert.match(ten[0].text, /5 of 10 times \(50%\)/)
  assert.equal(v[1].status, "good")
  assert.match(v[1].text, /found 3 must\/should issues \(1,000 eq of reviewer cost per issue\)/)
  assert.equal(v[2].status, "bad") // a hook error
  assert.equal(v[3].status, "warn")
  assert.match(v[3].facts[0], /superpowers/)
})

test("board: run inside a repo, the page opens on that repo; elsewhere, or for a repo with no data, on all", () => {
  const home = homeWith([...worked(1, { v: "0.7.3", repo: "app" }), ...worked(1, { v: "0.7.3", repo: "web", session: "s2" })].map((e) => JSON.stringify(e)))
  const repo = join(BASE, "app")
  mkdirSync(join(repo, ".git"), { recursive: true })
  mkdirSync(join(repo, "src"), { recursive: true })
  const run = (cwd, ...args) => {
    const out = spawnSync("node", [SCRIPT, "board", ...args], { cwd, encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
    assert.equal(out.status, 0, out.stderr)
    return readFileSync(out.stdout.split(/\r?\n/)[0], "utf8")
  }
  assert.match(run(join(repo, "src")), /"pick":"app"/)
  assert.match(run(home, "web"), /"pick":"web"/) // named on the command line
  assert.match(run(home), /"pick":null/) // not inside a repo
  const empty = join(BASE, "quiet")
  mkdirSync(join(empty, ".git"), { recursive: true })
  assert.match(run(empty), /"pick":null/) // a repo with no events yet is not in the list
})

test("aggregate: a session that works in two repos names both, busiest first", () => {
  const d = aggregate([ev(1, { ev: "start", repo: "web" }), ev(1, { ev: "gate", skills: ["x"], agent: "main", repo: "web" }), ev(1, { ev: "deny", kind: "protect", repo: "api" })], opts())
  assert.equal(d.sessions.s1.repo, "web + api")
  assert.deepEqual(d.byRepo.api.sessions, ["s1"])
  const wide = aggregate(["a", "a", "b", "c", "d"].flatMap((repo) => worked(1, { repo })), opts())
  assert.equal(wide.sessions.s1.repo, "a + b + 2 more") // a session across four repos still fits one summary line
})

test("aggregate: a repo named all does not replace the all-repos view", () => {
  const d = aggregate([...worked(1, { repo: "all", session: "a" }), ...worked(1, { repo: "web", session: "b" })], opts())
  assert.deepEqual(d.repos, ["all", "web"])
  assert.equal(d.byRepo[""].kpi.sessions[0], 2)
  assert.equal(d.byRepo.all.kpi.sessions[0], 1)
})

test("board: the page shows repo names as they are, with no project prefix cut off", () => {
  assert.doesNotMatch(readFileSync(new URL("./board.html", import.meta.url), "utf8"), /repo\.replace\(/)
})

test("aggregate: daily gives 14 UTC-day buckets, oldest first; a day with no priced cost is null, not 0", () => {
  // NOW is 12:00Z: 0.1 day back is still today (bucket 13), 2.1 days back is two days ago (bucket 11), 13.5 days back is bucket 0
  const events = [
    ev(0.1, { ev: "main", cost: 100, turns: 2 }), ev(0.2, { ev: "agent", type: "x", id: "a", cost: 50, turns: 1 }),
    ev(2.1, { ev: "deny", kind: "skill" }), ev(2.1, { ev: "deny", kind: "skill" }), ev(2.2, { ev: "start", session: "s2" }),
    ev(2.1, { ev: "review", mode: "full", model: "opus", lines: 5, id: "r1" }),
    ev(13.5, { ev: "main", tokens: 5 }), // pre-0.7.5 line: no cost
  ]
  const d = view(events).daily
  for (const k of ["cost", "reviews", "refusals", "sessions"]) assert.equal(d[k].length, 14, k)
  assert.equal(d.cost[13], 150)
  assert.equal(d.cost[12], null)
  assert.equal(d.cost[0], null)
  assert.equal(d.refusals[11], 2)
  assert.equal(d.reviews[11], 1)
  assert.equal(d.sessions[11], 1) // the start-only session is hidden, as everywhere
})

test("aggregate: every suggestion names the tab it belongs to, chosen by the rule that wrote it", () => {
  const v = view([
    ...worked(1, { session: "a" }),
    ev(1, { ev: "gate", skills: ["tdd"], agent: "main", session: "a" }), ev(1, { ev: "gate", skills: ["tdd"], agent: "main", session: "b" }), ev(1, { ev: "gate", skills: ["tdd"], agent: "main", session: "c" }),
  ], { missing: [{ skill: "foo", where: ["user map"] }] })
  assert.equal(v.suggestionTabs.length, v.suggestions.length)
  const at = (re) => v.suggestionTabs[v.suggestions.findIndex((x) => re.test(x))]
  assert.equal(at(/not installed/), "skills")
  assert.equal(at(/never loaded/), "skills") // a skill whose name has "review" in it would still be a skills line
})

test("board: parts stay inside the budget and the page asks for nothing outside", () => {
  const src = readFileSync(new URL("./board.html", import.meta.url), "utf8")
  const js = src.split("<script>")[1].split("</script>")[0].replace(/\s+/g, " ")
  const css = src.split("<style>")[1].split("</style>")[0].replace(/\s+/g, " ")
  assert.ok(js.length <= 30_000, `board js ${js.length} bytes`)
  assert.ok(css.length <= 9_000, `board css ${css.length} bytes`)
  const vendor = ["uPlot.iife.min.js", "uPlot.min.css"].reduce((n, f) => n + readFileSync(new URL(`./vendor/${f}`, import.meta.url)).length, 0)
  assert.ok(vendor <= 54_000, `uPlot ${vendor} bytes`)
  homeWith([])
  const page = readFileSync(board({ now: NOW }), "utf8")
  assert.ok(!page.includes("/*UPLOT_"), "vendor placeholders are replaced")
  assert.deepEqual(page.match(/\b(?:src|href)="https?:/g), null)
  assert.ok(!/<link[^>]+stylesheet|@import|<script[^>]+src=/.test(page))
})

test("board: the page script declares no top-level name a window property already owns (a blank page in the browser)", () => {
  const src = readFileSync(new URL("./board.html", import.meta.url), "utf8")
  const js = src.split("<script>")[1].split("</script>")[0]
  const taken = /^(?:const|let|class|var|function)\s+(top|window|document|location|self|parent|frames|opener|history|navigator|screen|length|name|status|closed|event|origin)\b/m
  assert.equal(js.match(taken), null)
})

test("aggregate: dollars are summed only from lines that carry them; older lines leave the total null, not zero", () => {
  const none = view([ev(1, { ev: "main", cost: 1000, turns: 10 })])
  assert.deepEqual([none.kpi.usd[0], none.daily.usd[13]], [null, null])
  const v = view([
    ev(0.1, { ev: "main", cost: 1000, usd: 1.5, turns: 10 }), ev(0.1, { ev: "agent", type: "scout", id: "a", cost: 200, usd: 0.25, turns: 3 }),
    ev(0.1, { ev: "main", cost: 500, turns: 5 }), // an old line: its dollars are unknown and left out
  ])
  assert.equal(v.kpi.usd[0], 1.75)
  assert.equal(v.daily.usd[13], 1.75)
  assert.deepEqual(v.costs.map((c) => [c.type, c.usd]), [["main", 1.5], ["scout", 0.25]])
})

test("aggregate: rounds and the per-type mean carry dollars when the line has them", () => {
  const v = view([
    ev(1, { ev: "review", mode: "full", model: "opus", lines: 10, id: "a" }),
    ev(1, { ev: "reviewed", id: "a", model: "claude-opus-5-5", cost: 1000, usd: 0.0299, turns: 2, ms: 1000, must: 0, should: 0, minor: 0 }),
    ev(1, { ev: "review", mode: "full", model: "opus", lines: 10, id: "b" }),
    ev(1, { ev: "reviewed", id: "b", model: "claude-opus-5-5", cost: 1000, usd: 0.0149, turns: 2, ms: 1000, must: 0, should: 0, minor: 0 }),
  ])
  assert.deepEqual(v.review.rounds.map((r) => r.usd).sort(), [0.0149, 0.0299])
  assert.equal(v.review.summary[0].usd, 0.022)
})

test("aggregate: old errors go at the first start of the newest version; a session left with only its start goes too", () => {
  const d = aggregate([
    ev(9, { ev: "start", v: "0.7.9", session: "old" }), ev(9, { ev: "error", mode: "guard", session: "old" }),
    ev(6, { ev: "start", v: "0.7.10" }), ev(5, { ev: "error", mode: "check" }),
    ev(2, { ev: "start", v: "0.7.10" }), ev(1, { ev: "start", v: "0.7.9" }), // an old window still open
  ], opts())
  assert.equal(d.byRepo[""].friction.release.kinds.errors.n, 1) // the newest version's own error stays
  assert.equal(d.sessions.old, undefined)
  assert.equal(d.byRepo[""].friction.release.current, "0.7.10") // not the old window that started in between
})

test("aggregate: each issue is tied to the plugin version it happened on, with what has happened since the update", () => {
  const d = aggregate([
    ev(6, { ev: "start", v: "0.7.5" }), ev(6, { ev: "error", mode: "guard" }), ev(5, { ev: "error", mode: "guard" }), ev(5, { ev: "deny", kind: "skill" }),
    ev(2, { ev: "start", v: "0.7.6" }), ev(1, { ev: "deny", kind: "skill" }), ev(1, { ev: "verify", blocked: true }),
  ], opts())
  const r = d.byRepo[""].friction.release
  assert.equal(r.current, "0.7.6")
  assert.deepEqual(r.kinds.errors, { n: 0, now: 0, last: null, lastV: null }) // none since 0.7.6: taken as fixed, not shown
  assert.deepEqual(d.byRepo[""].kpi.errors[0], 0)
  assert.ok(!d.byRepo[""].suggestions.some((s) => /hook failed/.test(s)))
  assert.deepEqual(r.kinds.deny, { n: 2, now: 1, last: at(1), lastV: "0.7.6" }) // still happening on the current version
  assert.deepEqual(r.kinds.blocks, { n: 1, now: 1, last: at(1), lastV: "0.7.6" })
  assert.deepEqual(d.byRepo[""].friction.release.versions.map((x) => x.v), ["0.7.5", "0.7.6"])
})
