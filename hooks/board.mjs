// `node hooks/sdlc.mjs board`: one self-contained page from the trace (~/.sdlc/trace*.jsonl). Loaded only by that mode,
// so the hooks never parse it. aggregate() is pure; board() does the reading and the writing.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { bareSkill, loadConfig, loadStacks, loadState, readTrace, skillDirs, skillMap, userHome } from "./sdlc.mjs"

const DAY = 86_400_000
const WINDOW = 14 * DAY
const LIMITS = { all: { sessions: 60, rounds: 50 }, repo: { sessions: 20, rounds: 20 } } // keeps the page under 100 KB with many repos

const count = (list, key) => list.reduce((m, x) => m.set(key(x), (m.get(key(x)) ?? 0) + 1), new Map())
const of = (list, ev) => list.filter((e) => e.ev === ev)
const quantile = (ms, q) => {
  if (!ms.length) return null
  const s = [...ms].sort((a, b) => a - b)
  return Math.round(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] / 100) / 10 // seconds, one decimal
}
const mean = (xs) => {
  const known = xs.filter((x) => typeof x === "number")
  return known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null
}
const times = (n) => (n === 1 ? "once" : `${n} times`)
const minute = (t) => String(t).slice(0, 16) // ISO to the minute: enough for a session list, half the bytes
const modelName = (m) => String(m ?? "?").match(/sonnet|opus|haiku|fable/)?.[0] ?? String(m ?? "?")

/** Gate keys (session|agent|bare skill) -> skill, and the keys the same agent loaded. */
function follow(gates, loads) {
  const loaded = new Set(loads.map((e) => `${e.session}|${e.agent ?? "main"}|${bareSkill(e.skill)}`))
  const gated = new Map()
  for (const e of gates) for (const k of Array.isArray(e.skills) ? e.skills : []) gated.set(`${e.session}|${e.agent ?? "main"}|${bareSkill(k)}`, bareSkill(k))
  return { gated, loaded }
}

const runStats = (evs, extra) => {
  const ms = evs.map((e) => e.ms).filter((x) => typeof x === "number")
  return { runs: evs.length, fail: evs.filter((e) => e.result === "fail").length, ...extra(evs), p50: quantile(ms, 0.5), p90: quantile(ms, 0.9) }
}

/** Review rounds in `list`: each dispatch with its result (joined by tool_use id), plus results with no dispatch in the
 *  trace at all (another host). `dispatched` holds every traced dispatch id, so a result that lands across the week
 *  line, or whose dispatch fell out of the window, is not counted as a round of its own. One flat row per round. */
function roundsOf(list, reviewed, dispatched) {
  const ids = dispatched
  const pairs = [...of(list, "review").map((e) => [e, e.id ? reviewed.get(e.id) : undefined]),
    ...of(list, "reviewed").filter((e) => !e.id || !ids.has(e.id)).map((e) => [{ ...e, mode: "?", model: e.model }, e])]
  return pairs.map(([d, r]) => ({ t: minute(d.t), repo: d.repo ?? null, session: d.session, mode: d.mode ?? "?", model: modelName(r?.model ?? d.model), planned: d.model ?? null,
    lines: d.lines ?? null, tokens: r?.tokens ?? null, ms: r?.ms ?? null, must: r?.must ?? null, should: r?.should ?? null, minor: r?.minor ?? null }))
    .sort((a, b) => Date.parse(b.t) - Date.parse(a.t))
}

function sessionSummary(id, list, reviewed, dispatched) {
  const f = follow(of(list, "gate"), of(list, "load"))
  const gated = [...new Set(f.gated.values())]
  const followedSkills = new Set([...f.gated].filter(([k]) => f.loaded.has(k)).map(([, s]) => s))
  const loaded = [...new Set(of(list, "load").map((e) => bareSkill(e.skill)))]
  const verifies = of(list, "verify")
  const reviews = roundsOf(list, reviewed, dispatched)
  const repos = [...count(list.filter((e) => e.repo), (e) => e.repo).entries()].sort((a, b) => b[1] - a[1])
  return {
    id, start: minute(list[0].t), end: minute(list.at(-1).t), repo: repos[0]?.[0] ?? null,
    gated: gated.length, loaded: loaded.length, deny: of(list, "deny").length,
    blocks: verifies.filter((e) => e.blocked === true).length, reviews: reviews.length,
    red: verifies.at(-1)?.result === "fail", rounds3: reviews.length >= 3,
    details: {
      // Only the actionable list, capped: counts above say the rest (page size with many sessions and skills).
      never: gated.filter((s) => !followedSkills.has(s)).slice(0, 12), neverCount: gated.filter((s) => !followedSkills.has(s)).length,
      deny: Object.fromEntries(count(of(list, "deny"), (e) => String(e.kind))),
      reviews: reviews.map(({ t, repo, session, ...r }) => r),
      verify: runStats(verifies, (l) => ({ blocked: l.filter((e) => e.blocked === true).length })),
    },
  }
}

const HOOK_ONLY = new Set(["ponytail"]) // works through hooks: never loads a skill, so "no load" says nothing about it

/** Skill loads grouped by the plugin in `plugin:skill`; installed plugins with no load are idle. */
function pluginUse(loads, installed) {
  const by = new Map()
  for (const e of loads) {
    const name = String(e.skill).includes(":") ? String(e.skill).split(":")[0] : null
    if (!name) continue
    const row = by.get(name) ?? { name, loads: 0, skills: new Set(), last: e.t }
    row.loads++
    row.skills.add(bareSkill(e.skill))
    if (e.t > row.last) row.last = e.t
    by.set(name, row)
  }
  const used = [...by.values()].map((r) => ({ name: r.name, loads: r.loads, skills: [...r.skills].sort(), last: minute(r.last), installed: installed.includes(r.name) }))
    .sort((a, b) => b.loads - a.loads || a.name.localeCompare(b.name))
  const idle = installed.filter((n) => !by.has(n)).map((name) => ({ name, hook: HOOK_ONLY.has(name) })).sort((a, b) => a.name.localeCompare(b.name))
  return { used, idle }
}

/** One sentence and a status per question the page answers. status: good | warn | bad | none (not enough data). */
function verdicts(v, { evs, rows }) {
  const gated = v.skills.reduce((n, s) => n + s.gated, 0)
  const read = v.skills.reduce((n, s) => n + s.loaded, 0)
  const pct = gated ? Math.round((100 * read) / gated) : null
  const never = v.skills.filter((s) => !s.loaded).map((s) => s.skill)
  const skills = pct === null
    ? { status: "none", text: "No skill was gated in 14 days, so there is nothing to judge yet." }
    : { status: pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad", text: `Agents read the skill they were told to read ${read} of ${gated} times (${pct}%).`, facts: never.length ? [`never read: ${never.slice(0, 5).join(", ")}`] : [] }

  const counted = rows.filter((r) => r.must !== null && r.should !== null)
  const found = counted.reduce((n, r) => n + r.must + r.should, 0)
  const tokens = rows.reduce((n, r) => n + (r.tokens ?? 0), 0)
  const review = !rows.length ? { status: "none", text: "No review round in 14 days." }
    : !counted.length ? { status: "none", text: `${times(rows.length)} reviewed, but no round recorded its findings yet.` }
    : { status: found === 0 && counted.length >= 3 ? "warn" : found ? "good" : "none",
      text: found ? `${counted.length} rounds found ${found} must/should issues (${Math.round(tokens / found).toLocaleString("en-US")} reviewer tokens per issue).`
        : `${counted.length} rounds found no must/should issue${counted.length >= 3 ? ": the cost bought nothing yet" : ""}.`,
      facts: [`${tokens.toLocaleString("en-US")} reviewer tokens in total`] }

  const blocks = v.kpi.blocks.reduce((n, x) => n + (x ?? 0), 0)
  const refusals = v.kpi.refusals.reduce((n, x) => n + (x ?? 0), 0)
  const errors = v.kpi.errors.reduce((n, x) => n + (x ?? 0), 0)
  const checks = of(evs, "check")
  const p90 = quantile(checks.map((e) => e.ms).filter((x) => typeof x === "number"), 0.9)
  const way = !evs.length ? { status: "none", text: "No session in 14 days." }
    : { status: errors || blocks >= 3 ? "bad" : refusals >= 5 || (p90 ?? 0) > 10 ? "warn" : "good",
      text: errors || blocks || refusals ? `The plugin refused ${times(refusals)}, blocked Stop ${times(blocks)} and failed ${times(errors)} in 14 days.` : "No refusal, block or error in 14 days.",
      facts: p90 === null ? [] : [`after-edit check p90 ${p90} s`] }

  const { used, idle } = v.plugins
  const quiet = idle.filter((p) => !p.hook)
  const plugins = { status: quiet.length ? "warn" : used.length ? "good" : "none",
    text: used.length ? `${used.length} plugin${used.length === 1 ? "" : "s"} loaded a skill (${used.map((p) => `${p.name} ${p.loads}`).join(", ")}).` : "No plugin loaded a skill in 14 days.",
    facts: quiet.length ? [`installed, never used: ${quiet.map((p) => p.name).join(", ")}`] : [] }
  return [{ q: "Are skills used?", ...skills }, { q: "Is review worth its cost?", ...review }, { q: "Is the plugin in the way?", ...way }, { q: "Are installed plugins used?", ...plugins }]
}

/** The page's data for one slice of events (all repos, or one). */
function view(evs, { now, lastKnown, missing, fresh, repo, reviewed, dispatched, installed }) {
  const split = now - 7 * DAY
  const weeks = [evs.filter((e) => e.ms_t > split), evs.filter((e) => e.ms_t <= split)]
  const known = (i, value) => (i && !lastKnown ? null : value)
  const loads = of(evs, "load")

  const kpiOf = (w) => {
    const { gated, loaded } = follow(of(w, "gate"), loads)
    const followed = [...gated.keys()].filter((k) => loaded.has(k)).length
    const rounds = roundsOf(w, reviewed, dispatched)
    return {
      sessions: new Set(w.map((e) => e.session)).size,
      gatedPct: gated.size ? Math.round((100 * followed) / gated.size) : null,
      reviews: rounds.length,
      tokens: rounds.reduce((n, r) => n + (r.tokens ?? 0), 0),
      refusals: of(w, "deny").length,
      blocks: of(w, "verify").filter((e) => e.blocked === true).length,
      errors: of(w, "error").length,
    }
  }
  const [k0, k1] = weeks.map(kpiOf)
  const kpi = Object.fromEntries(Object.keys(k0).map((k) => [k, [k0[k], known(1, k1[k])]]))

  const { gated, loaded } = follow(of(evs, "gate"), loads)
  const bySkill = new Map()
  for (const [key, skill] of gated) {
    const row = bySkill.get(skill) ?? { skill, gated: 0, loaded: 0, never: 0 }
    row.gated++
    if (loaded.has(key)) row.loaded++
    else row.never++
    bySkill.set(skill, row)
  }
  const skills = [...bySkill.values()].sort((a, b) => b.never - a.never || b.gated - a.gated || a.skill.localeCompare(b.skill))

  const rows = roundsOf(evs, reviewed, dispatched)
  const groups = new Map()
  for (const r of rows) groups.set(`${r.mode}|${r.model}`, [...(groups.get(`${r.mode}|${r.model}`) ?? []), r])
  const summary = [...groups.values()].map((g) => ({ mode: g[0].mode, model: g[0].model, rounds: g.length,
    tokens: mean(g.map((r) => r.tokens)), lines: mean(g.map((r) => r.lines)), must: mean(g.map((r) => r.must)), should: mean(g.map((r) => r.should)), minor: mean(g.map((r) => r.minor)) }))
    .sort((a, b) => a.mode.localeCompare(b.mode) || a.model.localeCompare(b.model))

  const byKind = (ev, key) => {
    const names = [...count(of(evs, ev), (e) => String(e[key])).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k)
    return Object.fromEntries(names.map((k) => [k, weeks.map((w, i) => known(i, of(w, ev).filter((e) => String(e[key]) === k).length))]))
  }
  const friction = {
    deny: byKind("deny", "kind"),
    verify: weeks.map((w, i) => known(i, runStats(of(w, "verify"), (l) => ({ blocked: l.filter((e) => e.blocked === true).length })))),
    check: weeks.map((w, i) => known(i, runStats(of(w, "check"), (l) => ({ pending: l.filter((e) => e.result === "pending").length })))),
    errors: byKind("error", "mode"),
  }

  const bySession = new Map()
  for (const e of evs) bySession.set(e.session, [...(bySession.get(e.session) ?? []), e])
  const cap = LIMITS[repo === "all" ? "all" : "repo"]
  const sessions = [...bySession].sort((a, b) => b[1].at(-1).ms_t - a[1].at(-1).ms_t).slice(0, cap.sessions).map(([id]) => id)

  const mine = repo === "all" ? missing : missing.filter((m) => m.where.some((w) => w === "user map" || w === `repo ${repo}`))
  const loadCount = Object.fromEntries(count(of(evs, "load"), (e) => String(e.skill)))
  const v = { kpi, skills, loads: loadCount, missing: mine, fresh, review: { summary, rounds: rows.slice(0, cap.rounds).map(({ session, ...r }) => r) }, friction, sessions }
  v.plugins = pluginUse(of(evs, "load"), installed)
  v.verdicts = verdicts(v, { evs, rows })
  v.suggestions = suggest(v, { evs, rows, bySession })
  return v
}

/** At most five lines, worst first, each carrying the numbers it rests on. Thresholds: spec req. 13. */
function suggest(v, { evs, rows, bySession }) {
  const out = []
  const errModes = Object.entries(v.friction.errors).map(([m, [w0, w1]]) => [m, w0 + (w1 ?? 0)])
  const errs = errModes.reduce((n, [, c]) => n + c, 0)
  if (errs) out.push(`The hook failed ${times(errs)} (mode: ${errModes.map(([m, c]) => `${m} ×${c}`).join(", ")}). Checks did not run then: run the mode by hand.`)
  for (const m of v.missing) out.push(`Map names ${m.skill}, which is not installed: install it or remove the entry.`)
  for (const s of v.skills) if (s.gated >= 3 && s.loaded === 0) out.push(`${s.skill} was gated ${times(s.gated)} and never loaded: trim it from the map or narrow its glob.`)
  const red = [...bySession.values()].filter((l) => of(l, "verify").at(-1)?.result === "fail").length
  if (red >= 2) out.push(`${red} sessions ended with verify failing.`)
  const checks = of(evs, "check")
  const p90 = quantile(checks.map((e) => e.ms).filter((x) => typeof x === "number"), 0.9)
  const pending = checks.filter((e) => e.result === "pending").length
  if ((checks.length >= 5 && p90 > 10) || pending >= 3) out.push(`After-edit check p90 is ${p90} s (${pending} pending): make it faster or move it to verify.`)
  for (const [kind, [w0, w1]] of Object.entries(v.friction.deny)) if (w0 >= 5 && w0 > (w1 ?? 0)) out.push(`${kind} refused ${times(w0)} (last week ${w1 ?? "—"}): review that rule.`)
  const scoped = (model) => rows.filter((r) => r.mode === "scoped" && r.model === model)
  const [son, opu] = [scoped("sonnet"), scoped("opus")]
  const counted = (l) => l.filter((r) => r.must !== null && r.should !== null)
  if (counted(son).length >= 5 && counted(opu).length >= 5) {
    const rate = (l) => counted(l).reduce((n, r) => n + r.must + r.should, 0) / counted(l).length
    const favour = rate(son) >= rate(opu) ? "sonnet finds as much for fewer tokens: the 60-line limit could rise" : "opus finds more: keep the 60-line limit or lower it"
    out.push(`Scoped rounds: sonnet ${son.length} (${rate(son).toFixed(1)} must+should, ${mean(son.map((r) => r.tokens)) ?? "—"} tokens per round), opus ${opu.length} (${rate(opu).toFixed(1)}, ${mean(opu.map((r) => r.tokens)) ?? "—"}): ${favour}.`)
  }
  if (v.fresh.length === 1) out.push(`New skill ${v.fresh[0]} is in no map.`)
  else if (v.fresh.length) out.push(`${v.fresh.length} new skills are in no map: ${v.fresh.slice(0, 5).join(", ")}${v.fresh.length > 5 ? `, +${v.fresh.length - 5} more` : ""}.`)
  if (!out.length && son.length + opu.length) out.push(`Scoped rounds so far: sonnet ${son.length}, opus ${opu.length}; 5 of each before moving the 60-line limit.`)
  return out.slice(0, 5)
}

/** events: trace lines; missing: [{skill, where[]}]; fresh: skill names. Returns everything the page shows. */
export function aggregate(events, { now = Date.now(), missing = [], fresh = [], bad = 0, installed = [] } = {}) {
  const timed = events.map((e) => ({ ...e, ms_t: Date.parse(e.t) })).filter((e) => Number.isFinite(e.ms_t)).sort((a, b) => a.ms_t - b.ms_t)
  const first = timed[0]
  // Weeks are compared from the first `start` event: a 0.6.x trace has gates and loads but none of the other kinds, and
  // an unknown last week must read "—", not 0. A start inside last week gives a partial last week.
  const since = timed.find((e) => e.ev === "start")
  const lastKnown = Boolean(since) && since.ms_t <= now - 7 * DAY
  const partial = lastKnown && since.ms_t > now - WINDOW
  const evs = timed.filter((e) => e.ms_t > now - WINDOW && e.ms_t <= now).map((e) => ({ ...e, session: String(e.session ?? "nosession") }))
  const reviewed = new Map(of(evs, "reviewed").filter((e) => e.id).map((e) => [e.id, e]))
  const versions = []
  for (const e of evs) if (e.ev === "start" && e.v && versions.at(-1)?.v !== String(e.v)) versions.push({ v: String(e.v), from: e.t })
  const repos = [...count(evs.filter((e) => typeof e.repo === "string" && e.repo), (e) => e.repo).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([r]) => r)
  const dispatched = new Set(timed.filter((e) => e.ev === "review" && e.id).map((e) => e.id))
  const ctx = { now, lastKnown, missing, fresh, reviewed, dispatched, installed }
  const byRepo = { all: view(evs, { ...ctx, repo: "all" }) }
  for (const r of repos) byRepo[r] = view(evs.filter((e) => e.repo === r), { ...ctx, repo: r })
  // A session is shown whole whichever repo filter lists it; each is stored once.
  const listed = new Set(Object.values(byRepo).flatMap((v) => v.sessions))
  const bySession = new Map()
  for (const e of evs) if (listed.has(e.session)) bySession.set(e.session, [...(bySession.get(e.session) ?? []), e])
  const sessions = Object.fromEntries([...bySession].map(([id, list]) => [id, sessionSummary(id, list, reviewed, dispatched)]))
  return { generated: new Date(now).toISOString(), starts: first ? first.t : null, since: since ? since.t : null, lastKnown, partial, versions, repos, bad, byRepo, sessions }
}

/** Skills a user-owned map names that are not installed, and skills installed in the last 14 days that no map names.
 *  The shipped stacks.json names skills the user may never install: those are not "missing". */
function mapHealth(now) {
  const dirs = skillDirs()
  const localDirs = [".claude", ".agents"]
  const have = new Set() // repo-local skills: not missing, but still mapped
  const maps = {} // repo -> what each map entry attaches, for the page
  const named = new Map() // bare skill -> where
  const add = (skill, where) => named.set(bareSkill(skill), [...new Set([...(named.get(bareSkill(skill)) ?? []), where])])
  try {
    const user = JSON.parse(readFileSync(join(userHome(), ".agents", "skills-map.json"), "utf8"))
    for (const s of Array.isArray(user) ? user : []) for (const k of Array.isArray(s?.skills) ? s.skills : []) if (typeof k?.skill === "string") add(k.skill, "user map")
  } catch {} // no user map
  const repos = loadState().repos
  for (const [name, root] of Object.entries(repos && typeof repos === "object" ? repos : {})) {
    try {
      for (const k of skillMap(loadConfig(root))) {
        // a skill kept in the repo's own skills folder is installed for that repo
        const local = localDirs.some((d) => existsSync(join(root, d, "skills", bareSkill(k.skill))))
        if (local) have.add(bareSkill(k.skill))
        else add(k.skill, `repo ${name}`)
        const row = { globs: [].concat(k.glob), skill: bareSkill(k.skill), installed: local || dirs.has(bareSkill(k.skill)) }
        if (typeof k.label === "string") row.label = k.label
        ;(maps[name] ??= []).push(row)
      }
    } catch {} // the repo moved or its config is broken: nothing to say about its map
  }
  const missing = [...named].filter(([s]) => !dirs.has(s)).map(([skill, where]) => ({ skill, where })).sort((a, b) => a.skill.localeCompare(b.skill))
  const mapped = new Set([...named.keys(), ...have, ...loadStacks().flatMap((s) => s.skills.map((k) => bareSkill(k?.skill)))])
  // New = installed now but absent from the list the last session start recorded. File dates would flag every skill a sync touched.
  const seen = loadState().skills
  const cache = join(userHome(), ".claude", "plugins", "cache") // plugin folders are rewritten on every update: not "new"
  const fresh = Array.isArray(seen) ? [...dirs].filter(([n, d]) => !seen.includes(n) && !mapped.has(n) && !d.startsWith(cache)).map(([n]) => n).sort() : []
  // Every skill the user has (their own folders and each repo's), with the work it is mapped to; none = on demand.
  const inventory = new Map()
  for (const [n, d] of dirs) if (!d.startsWith(cache)) inventory.set(n, [])
  for (const [name, root] of Object.entries(repos && typeof repos === "object" ? repos : {}))
    for (const d of localDirs) {
      try {
        for (const e of readdirSync(join(root, d, "skills"), { withFileTypes: true })) if (e.isDirectory() && !inventory.has(e.name)) inventory.set(e.name, [])
      } catch {} // no skills folder in this repo
    }
  for (const [repo, rows] of Object.entries(maps))
    for (const m of rows) {
      const uses = inventory.get(m.skill) ?? []
      inventory.set(m.skill, uses)
      uses.push({ repo, work: m.label ?? m.globs.join(", ") })
    }
  return { missing, fresh, maps, inventory: [...inventory].map(([skill, uses]) => ({ skill, uses })).sort((a, b) => a.skill.localeCompare(b.skill)) }
}

/** Plugin names from Claude Code's installed_plugins.json ("name@marketplace" keys); none when the file is absent. */
function installedPlugins() {
  try {
    const j = JSON.parse(readFileSync(join(userHome(), ".claude", "plugins", "installed_plugins.json"), "utf8"))
    return Object.keys(j.plugins ?? {}).map((k) => k.split("@")[0])
  } catch { return [] }
}

/** Writes ~/.sdlc/board.html (under SDLC_HOME when set) and returns its path. `repo` is the repo the page opens on. */
export function board({ now = Date.now(), repo = null } = {}) {
  const home = userHome()
  const { events, bad } = readTrace(home)
  const { maps, inventory, ...health } = mapHealth(now)
  const data = { ...aggregate(events, { now, bad, installed: installedPlugins(), ...health }), maps, inventory, cmd: `node "${fileURLToPath(new URL("./sdlc.mjs", import.meta.url))}" board` }
  data.pick = data.repos.includes(repo) ? repo : null // the repo the page opens on; null is all
  const json = JSON.stringify(data).replaceAll("<", "\\u003c") // no "</script>" can close the data block
  const html = readFileSync(new URL("./board.html", import.meta.url), "utf8").replace("/*DATA*/null", () => json)
  const file = join(home, ".sdlc", "board.html")
  mkdirSync(join(home, ".sdlc"), { recursive: true })
  writeFileSync(file, html)
  return file
}
