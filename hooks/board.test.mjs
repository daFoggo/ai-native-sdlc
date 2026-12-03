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
const NOW = Date.parse("2026-12-03T12:00:00.000Z")
const at = (days) => new Date(NOW - days * DAY).toISOString()
const ev = (days, o) => ({ t: at(days), session: "s1", repo: "app", ...o })
const opts = (o = {}) => ({ now: NOW, missing: [], fresh: [], ...o })
const view = (events, o, key = "all") => aggregate(events, opts(o)).byRepo[key]

test("aggregate: an empty trace gives an all view with zeros and no sessions", () => {
  const d = aggregate([], opts())
  assert.deepEqual(d.repos, [])
  assert.equal(d.starts, null)
  const v = d.byRepo.all
  assert.deepEqual(v.kpi.sessions, [0, null])
  assert.deepEqual(v.sessions, [])
  assert.deepEqual(v.suggestions, [])
})

test("aggregate: this week against last week, and last week null before the trace starts", () => {
  const full = [ev(13, { ev: "start", session: "a" }), ev(9, { ev: "start", session: "b" }), ev(2, { ev: "start", session: "c" }), ev(1, { ev: "start", session: "d" })]
  assert.deepEqual(view(full).kpi.sessions, [2, 2])
  const late = [ev(5, { ev: "start", session: "a" }), ev(1, { ev: "start", session: "b" })]
  const d = aggregate(late, opts())
  assert.deepEqual(d.byRepo.all.kpi.sessions, [2, null])
  assert.equal(d.starts, at(5))
  assert.deepEqual(view([ev(20, { ev: "start", session: "old" })]).kpi.sessions, [0, 0]) // older than 14 days: dropped, but last week is known
})

test("aggregate: interleaved sessions stay apart", () => {
  const d = aggregate([
    ev(1, { ev: "gate", skills: ["x"], agent: "main", session: "a" }),
    ev(1, { ev: "gate", skills: ["x"], agent: "main", session: "b" }),
    ev(1, { ev: "load", skill: "plug:x", agent: "main", session: "a" }),
  ], opts())
  const v = d.byRepo.all
  assert.deepEqual(v.skills, [{ skill: "x", gated: 2, loaded: 1, never: 1 }])
  assert.deepEqual(v.kpi.gatedPct, [50, null]) // the trace starts this week: last week unknown
  const s = Object.fromEntries(v.sessions.map((id) => [id, [d.sessions[id].gated, d.sessions[id].loaded, d.sessions[id].details.never]]))
  assert.deepEqual(s, { a: [1, 1, []], b: [1, 0, ["x"]] })
})

test("aggregate: old events without repo count under all only", () => {
  const d = aggregate([ev(1, { ev: "deny", kind: "protect", repo: undefined }), ev(1, { ev: "deny", kind: "protect" })], opts())
  assert.deepEqual(d.repos, ["app"])
  assert.deepEqual(d.byRepo.all.kpi.refusals[0], 2)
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
    ev(1, { ev: "reviewed", id: "u1", model: "claude-opus-5-5", tokens: 60000, ms: 120000, must: 1, should: 2, minor: 3 }),
    ev(1, { ev: "review", mode: "scoped", model: "sonnet", lines: 40, id: "u2" }),
    ev(1, { ev: "reviewed", id: "u2", model: "claude-sonnet-5-5", tokens: 20000, ms: 60000, must: null, should: null, minor: null }),
    ev(1, { ev: "review", mode: "scoped", model: "sonnet", lines: 30 }), // a host with no transcript: no result
  ])
  const byMode = Object.fromEntries(v.review.summary.map((r) => [`${r.mode}/${r.model}`, r]))
  assert.deepEqual(byMode["full/opus"], { mode: "full", model: "opus", rounds: 1, tokens: 60000, lines: null, must: 1, should: 2, minor: 3 })
  assert.deepEqual(byMode["scoped/sonnet"], { mode: "scoped", model: "sonnet", rounds: 2, tokens: 20000, lines: 35, must: null, should: null, minor: null })
  assert.deepEqual(v.kpi.reviews, [3, null])
  assert.deepEqual(v.kpi.tokens, [80000, null])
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
  const quiet = view([ev(1, { ev: "review", mode: "scoped", model: "sonnet", lines: 10 })]).suggestions
  assert.deepEqual(quiet, ["Scoped rounds so far: sonnet 1, opus 0; 5 of each before moving the 60-line limit."])
  const rising = view([ev(13, { ev: "start", session: "first" }), ...[1, 2, 3, 4, 5].map((i) => ev(1, { ev: "deny", kind: "denyBash", session: `d${i}` })), ev(10, { ev: "deny", kind: "denyBash" })]).suggestions
  assert.deepEqual(rising, ["denyBash refused 5 times (last week 1): review that rule."])
})

test("aggregate: 60 newest sessions only, newest first, with versions in order", () => {
  const events = Array.from({ length: 70 }, (_, i) => ev(i / 10, { ev: "start", session: `s${i}`, v: i < 30 ? "0.7.0" : "0.6.2" }))
  const d = aggregate(events, opts())
  assert.equal(d.byRepo.all.sessions.length, 60)
  assert.equal(d.byRepo.all.sessions[0], "s0")
  assert.equal(Object.keys(d.sessions).length, 60)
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

test("board: writes board.html under SDLC_HOME and the CLI prints its path", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start", v: "0.7.0" }))])
  const out = spawnSync("node", [SCRIPT, "board"], { encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
  assert.equal(out.status, 0, out.stderr)
  assert.equal(out.stdout.trim(), join(home, ".sdlc", "board.html"))
  assert.match(readFileSync(out.stdout.trim(), "utf8"), /<title>sdlc board<\/title>/)
})

test("board: an empty trace still renders the no-trace sentence", () => {
  const html = readFileSync((homeWith([]), board({ now: NOW })), "utf8")
  assert.match(html, /No trace yet\. Work in a repo with the plugin, then run this again\./)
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

test("board: a 2 MB trace renders under 100 KB in under 300 ms", () => {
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
    if (i % 25 === 0) lines.push(JSON.stringify(ev(d, { ev: "review", mode: i % 50 ? "scoped" : "full", model: "opus", lines: 40, id: `u${i}`, ...s })), JSON.stringify(ev(d, { ev: "reviewed", id: `u${i}`, model: "claude-opus-5-5", tokens: 50000, ms: 90000, must: 1, should: 0, minor: 2, ...s })))
  }
  homeWith(lines)
  const t0 = performance.now()
  const file = board({ now: NOW })
  const ms = performance.now() - t0
  const size = readFileSync(file).length
  console.log(`2 MB trace: ${Math.round(ms)} ms, ${size} bytes`)
  assert.ok(size < 100_000, `${size} bytes`)
  assert.ok(ms < 300, `${ms} ms`)
})

test("board: new skills come from the user's own folders, not the plugin cache; a user-map skill not installed is missing", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start" }))])
  for (const d of [".agents/skills-library/new-one", ".claude/plugins/cache/mk/plug/1.0/skills/plugin-skill"]) mkdirSync(join(home, d), { recursive: true })
  writeFileSync(join(home, ".sdlc/state.json"), JSON.stringify({ skills: ["old-one"] })) // what the last session start saw
  writeFileSync(join(home, ".agents/skills-map.json"), JSON.stringify([{ id: "mine", when: ["package.json"], skills: [{ skill: "gone-skill", glob: "**" }] }]))
  const html = readFileSync(board({ now: NOW }), "utf8")
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  assert.deepEqual(data.byRepo.all.fresh, ["new-one"])
  assert.deepEqual(data.byRepo.all.missing, [{ skill: "gone-skill", where: ["user map"] }])
})

test("board: a repo map skill that lives in the repo's own skills folder is not missing, and the page gets the map rows", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start" }))])
  const repo = mkdtempSync(join(BASE, "repo-"))
  mkdirSync(join(repo, ".claude/skills/local-skill"), { recursive: true })
  writeFileSync(join(repo, ".claude/sdlc.json"), JSON.stringify({ skills: [{ glob: "**", skill: "local-skill" }, { glob: "**", skill: "gone-skill" }] }))
  writeFileSync(join(home, ".sdlc/state.json"), JSON.stringify({ repos: { demo: repo } }))
  const html = readFileSync(board({ now: NOW }), "utf8")
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1])
  assert.deepEqual(data.byRepo.all.missing, [{ skill: "gone-skill", where: ["repo demo"] }])
  assert.deepEqual(data.maps.demo.map((m) => [m.skill, m.installed]), [["local-skill", true], ["gone-skill", false]])
})

test("aggregate: after an upgrade from 0.6.x, last week is unknown until the first start event is a week old", () => {
  const events = [ev(10, { ev: "gate", skills: ["x"], agent: "main", session: "old" }), ev(3, { ev: "start", v: "0.7.0", session: "new" }),
    ...[1, 2, 3, 4, 5].map((i) => ev(1, { ev: "deny", kind: "denyBash", session: `d${i}` }))]
  const d = aggregate(events, opts())
  assert.equal(d.lastKnown, false)
  assert.equal(d.since, at(3))
  assert.equal(d.starts, at(10)) // the page is not empty: old lines still show
  assert.deepEqual(d.byRepo.all.kpi.refusals, [5, null])
  assert.deepEqual(d.byRepo.all.suggestions, ["denyBash refused 5 times (last week —): review that rule."])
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
  const { used, idle } = view(events, { installed: ["modern-web-guidance", "superpowers", "ponytail"] }).plugins
  assert.deepEqual(used.map((p) => [p.name, p.loads, p.installed]), [["modern-web-guidance", 2, true]]) // a bare skill name is no plugin
  assert.deepEqual(idle, [{ name: "ponytail", hook: true }, { name: "superpowers", hook: false }])
})

test("aggregate: verdicts answer the four questions with a status", () => {
  const empty = view([ev(1, { ev: "start" })]).verdicts
  assert.deepEqual(empty.map((x) => x.q), ["Are skills used?", "Is review worth its cost?", "Is the plugin in the way?", "Are installed plugins used?"])
  assert.equal(empty[0].status, "none")
  assert.equal(empty[2].status, "good")
  const events = [
    ev(1, { ev: "gate", skills: ["a"], agent: "main", session: "x" }), ev(1, { ev: "load", skill: "a", agent: "main", session: "x" }),
    ev(1, { ev: "gate", skills: ["b"], agent: "main", session: "x" }),
    ev(1, { ev: "review", mode: "full", model: "opus", id: "r1" }), ev(1, { ev: "reviewed", id: "r1", tokens: 3000, must: 1, should: 2, minor: 0 }),
    ev(1, { ev: "error", mode: "check" }),
  ]
  const v = view(events, { installed: ["superpowers"] }).verdicts
  assert.equal(v[0].status, "warn") // 1 of 2 read = 50%
  assert.match(v[0].text, /1 of 2 times \(50%\)/)
  assert.equal(v[1].status, "good")
  assert.match(v[1].text, /found 3 must\/should issues \(1,000 reviewer tokens per issue\)/)
  assert.equal(v[2].status, "bad") // a hook error
  assert.equal(v[3].status, "warn")
  assert.match(v[3].facts[0], /superpowers/)
})

test("board: run inside a repo, the page opens on that repo; elsewhere, or for a repo with no data, on all", () => {
  const home = homeWith([JSON.stringify(ev(1, { ev: "start", v: "0.7.3", repo: "app" })), JSON.stringify(ev(1, { ev: "start", v: "0.7.3", repo: "web", session: "s2" }))])
  const repo = join(BASE, "app")
  mkdirSync(join(repo, ".git"), { recursive: true })
  mkdirSync(join(repo, "src"), { recursive: true })
  const run = (cwd, ...args) => {
    const out = spawnSync("node", [SCRIPT, "board", ...args], { cwd, encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
    assert.equal(out.status, 0, out.stderr)
    return readFileSync(out.stdout.trim(), "utf8")
  }
  assert.match(run(join(repo, "src")), /"pick":"app"/)
  assert.match(run(home, "web"), /"pick":"web"/) // named on the command line
  assert.match(run(home), /"pick":null/) // not inside a repo
  const empty = join(BASE, "quiet")
  mkdirSync(join(empty, ".git"), { recursive: true })
  assert.match(run(empty), /"pick":null/) // a repo with no events yet is not in the list
})
