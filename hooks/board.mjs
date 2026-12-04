// `node hooks/sdlc.mjs board`: one self-contained page from the trace (~/.sdlc/trace*.jsonl). Loaded only by that mode,
// so the hooks never parse it. aggregate() is pure; board() does the reading and the writing.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { alsoOf, bareSkill, libraryGroups, loadConfig, loadStacks, loadState, readTrace, skillDirs, skillMap, userHome } from "./sdlc.mjs"

const DAY = 86_400_000
const WINDOW = 14 * DAY
const ALL = "" // the all-repos key: no folder has an empty name, so no repo can take it
const ENOUGH_GATES = 10 // below this the share of skills read is noise (research 2026-12-03: 2 gates in 14 days)
const LIMITS = { all: { sessions: 25, rounds: 14 }, repo: { sessions: 10, rounds: 8 } } // keeps the page under 160 KB with many repos

const count = (list, key) => list.reduce((m, x) => m.set(key(x), (m.get(key(x)) ?? 0) + 1), new Map())
const of = (list, ev) => list.filter((e) => e.ev === ev)
const quantile = (ms, q) => {
  if (!ms.length) return null
  const s = [...ms].sort((a, b) => a - b)
  return Math.round(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] / 100) / 10 // seconds, one decimal
}
const mean = (xs, digits = 0) => {
  const known = xs.filter((x) => typeof x === "number")
  return known.length ? Math.round((known.reduce((a, b) => a + b, 0) / known.length) * 10 ** digits) / 10 ** digits : null
}
const times = (n) => (n === 1 ? "once" : `${n} times`)
const minute = (t) => String(t).slice(0, 16) // ISO to the minute: enough for a session list, half the bytes
const modelName = (m) => String(m ?? "?").match(/sonnet|opus|haiku|fable/)?.[0] ?? String(m ?? "?")

/** Explicit loads plus skills the hook delivered whole: both put the text in that agent's context. */
const inContext = (evs) => [...of(evs, "load"), ...of(evs, "deliver").flatMap((e) => (Array.isArray(e.skills) ? e.skills : []).map((skill) => ({ ...e, skill })))]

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
  // A dispatch traced before 0.7.0 has no id: it takes the first result of its session after it that no dispatch claims.
  const loose = of(list, "reviewed").filter((e) => !e.id || !dispatched.has(e.id))
  const taken = new Set()
  const pairs = of(list, "review").map((d) => {
    const r = d.id ? reviewed.get(d.id) : loose.find((x) => !taken.has(x) && x.session === d.session && x.ms_t >= d.ms_t)
    if (r && !d.id) taken.add(r)
    return [d, r]
  })
  for (const e of loose) if (!taken.has(e)) pairs.push([{ ...e, t: e.at ?? e.t, mode: "?" }, e]) // timed by its last message, not the Stop scan
  return pairs.map(([d, r]) => ({ t: minute(d.t), repo: d.repo ?? null, session: d.session, mode: d.mode ?? "?", model: modelName(r?.model ?? d.model),
    lines: d.lines ?? null, cost: costOf(r), usd: usdOf(r), turns: costOf(r) === null ? null : r.turns ?? null, ms: r?.ms ?? null, must: r?.must ?? null, should: r?.should ?? null, minor: r?.minor ?? null }))
    .sort((a, b) => Date.parse(b.t) - Date.parse(a.t))
}
/** Weighted cost of a `main`, `agent` or `reviewed` line; null for lines before 0.7.5, whose `tokens` was last-turn context. */
const costOf = (e) => (typeof e?.cost === "number" ? e.cost : null)
const usdOf = (e) => (typeof e?.usd === "number" ? e.usd : null) // dollars at list price, written from 0.7.7; older lines have none
const COSTED = new Set(["main", "agent", "reviewed"])
const sum = (xs) => xs.reduce((n, x) => n + (x ?? 0), 0)
// A total of costs, or null when none is known (pre-0.7.5 lines only): unknown must not read as free.
const costSum = (xs) => (xs.some((x) => x !== null) ? sum(xs) : null)

/** One row per agent type, the main session first: runs (sessions for main), turns, total and mean cost. */
function costsOf(evs) {
  const rows = new Map()
  for (const e of evs) {
    if (!COSTED.has(e.ev)) continue
    const type = e.ev === "main" ? "main" : e.ev === "reviewed" ? "sdlc:reviewer" : String(e.type ?? "?")
    const r = rows.get(type) ?? { type, runs: new Set(), priced: new Set(), turns: 0, cost: 0, usd: null }
    const run = e.ev === "main" ? e.session : (e.id ?? `${e.session}|${e.t}`)
    r.runs.add(run)
    if (costOf(e) !== null) {
      r.priced.add(run)
      r.cost += e.cost
      if (usdOf(e) !== null) r.usd = (r.usd ?? 0) + e.usd
      r.turns += Number(e.turns) || 0
    }
    rows.set(type, r)
  }
  return [...rows.values()].map((r) => ({ type: r.type, runs: r.runs.size, turns: r.priced.size ? r.turns : null, cost: r.priced.size ? r.cost : null, usd: r.usd === null ? null : Math.round(r.usd * 100) / 100, mean: r.priced.size ? Math.round(r.cost / r.priced.size) : null }))
    .sort((a, b) => (b.type === "main") - (a.type === "main") || (b.cost ?? -1) - (a.cost ?? -1) || a.type.localeCompare(b.type))
}

function sessionSummary(id, list, reviewed, dispatched) {
  const f = follow(of(list, "gate"), inContext(list))
  const gated = [...new Set(f.gated.values())]
  const followedSkills = new Set([...f.gated].filter(([k]) => f.loaded.has(k)).map(([, s]) => s))
  const loaded = [...new Set(of(list, "load").map((e) => bareSkill(e.skill)))]
  const verifies = of(list, "verify")
  const reviews = roundsOf(list, reviewed, dispatched)
  const repos = [...count(list.filter((e) => e.repo), (e) => e.repo).entries()].sort((a, b) => b[1] - a[1])
  return {
    id, start: minute(list[0].t), end: minute(list.at(-1).t), repo: [...repos.slice(0, 2).map(([r]) => r), ...(repos.length > 2 ? [`${repos.length - 2} more`] : [])].join(" + ") || null,
    cost: sum(list.filter((e) => COSTED.has(e.ev)).map(costOf)), turns: sum(list.filter((e) => COSTED.has(e.ev) && costOf(e) !== null).map((e) => e.turns)),
    gated: gated.length, loaded: loaded.length, deny: of(list, "deny").length,
    blocks: verifies.filter((e) => e.blocked === true).length, reviews: reviews.length,
    // flags only when set, and no verify block when none ran: 40 sessions × 4 views is most of the page
    ...(verifies.at(-1)?.result === "fail" && { red: true }), ...(reviews.length >= 3 && { rounds3: true }),
    details: {
      // Only the actionable list, capped: counts above say the rest (page size with many sessions and skills).
      never: gated.filter((s) => !followedSkills.has(s)).slice(0, 12), neverCount: gated.filter((s) => !followedSkills.has(s)).length,
      deny: Object.fromEntries(count(of(list, "deny"), (e) => String(e.kind))),
      reviews: reviews.map(({ t, repo, session, ...r }) => r),
      verify: verifies.length ? runStats(verifies, (l) => ({ blocked: l.filter((e) => e.blocked === true).length })) : null,
    },
  }
}

const HOOK_ONLY = new Set(["ponytail"]) // works through hooks: never loads a skill, so "no load" says nothing about it

/** Skill loads grouped by the plugin in `plugin:skill`; installed plugins with no load are idle. */
function pluginUse(loads, installed, repos) {
  const by = new Map()
  for (const e of loads) {
    const name = String(e.skill).includes(":") ? String(e.skill).split(":")[0] : null
    // `folder:skill` is also how a host names a skill kept inside a repo or one of its folders: no plugin there
    if (!name || (!installed.includes(name) && (name.includes("/") || repos.includes(name)))) continue
    const row = by.get(name) ?? { name, loads: 0, skills: new Set(), last: e.t }
    row.loads++
    row.skills.add(bareSkill(e.skill))
    if (e.t > row.last) row.last = e.t
    by.set(name, row)
  }
  const used = [...by.values()].map((r) => ({ name: r.name, loads: r.loads, skills: [...r.skills].sort(), last: minute(r.last), installed: installed.includes(r.name) }))
    .sort((a, b) => b.loads - a.loads || a.name.localeCompare(b.name))
  const quiet = installed.filter((n) => !by.has(n)).sort()
  return { used, idle: quiet.filter((n) => !HOOK_ONLY.has(n)), hooks: quiet.filter((n) => HOOK_ONLY.has(n)) }
}

/** One sentence and a status per question the page answers. status: good | warn | bad | none (not enough data). */
function verdicts(v, { evs, rows }) {
  const gated = v.skills.reduce((n, s) => n + s.gated, 0)
  const read = v.skills.reduce((n, s) => n + s.loaded, 0)
  const pct = gated ? Math.round((100 * read) / gated) : null
  const never = v.skills.filter((s) => !s.loaded).map((s) => s.skill)
  const skills = pct === null
    ? { status: "none", text: "No skill was gated in 14 days, so there is nothing to judge yet." }
    : gated < ENOUGH_GATES ? { status: "none", text: `${gated} gate${gated === 1 ? "" : "s"} in 14 days; ${ENOUGH_GATES} are needed to judge (read ${read} of ${gated}).` }
    : { status: pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad", text: `Agents read the skill they were told to read ${read} of ${gated} times (${pct}%).`, facts: never.length ? [`never read: ${never.slice(0, 5).join(", ")}`] : [] }

  const counted = rows.filter((r) => r.must !== null && r.should !== null)
  const found = counted.reduce((n, r) => n + r.must + r.should, 0)
  // Per issue only over rounds that carry both a cost and counts: a pre-0.7.5 round would make the figure look cheap.
  const priced = counted.filter((r) => r.cost !== null)
  const pricedFound = priced.reduce((n, r) => n + r.must + r.should, 0)
  const cost = costSum(rows.map((r) => r.cost))
  const review = !rows.length ? { status: "none", text: "No review round in 14 days." }
    : !counted.length ? { status: "none", text: `${times(rows.length)} reviewed, but no round recorded its findings yet.` }
    : { status: found === 0 && counted.length >= 3 ? "warn" : found ? "good" : "none",
      text: found ? `${counted.length} rounds found ${found} must/should issues${pricedFound ? ` (${Math.round(sum(priced.map((r) => r.cost)) / pricedFound).toLocaleString("en-US")} eq of reviewer cost per issue)` : ""}.`
        : `${counted.length} rounds found no must/should issue${counted.length >= 3 ? ": the cost bought nothing yet" : ""}.`,
      facts: [cost === null ? "no reviewer cost recorded yet (rounds before 0.7.5 have none)" : `${cost.toLocaleString("en-US")} eq reviewer cost in total${rows.some((r) => r.cost === null) ? "; rounds before 0.7.5 have none" : ""}`] }

  const blocks = v.kpi.blocks.reduce((n, x) => n + (x ?? 0), 0)
  const refusals = v.kpi.refusals.reduce((n, x) => n + (x ?? 0), 0)
  const errors = v.kpi.errors.reduce((n, x) => n + (x ?? 0), 0)
  const checks = of(evs, "check")
  const p90 = quantile(checks.map((e) => e.ms).filter((x) => typeof x === "number"), 0.9)
  const way = !evs.length ? { status: "none", text: "No session in 14 days." }
    : { status: errors || blocks >= 3 ? "bad" : refusals >= 5 || (p90 ?? 0) > 10 ? "warn" : "good",
      text: errors || blocks || refusals ? `The plugin refused ${times(refusals)}, blocked Stop ${times(blocks)} and failed ${times(errors)} in 14 days.` : "No refusal, block or error in 14 days.",
      facts: p90 === null ? [] : [`after-edit check p90 ${p90} s`] }

  const { used, idle: quiet } = v.plugins
  const plugins = { status: quiet.length ? "warn" : used.length ? "good" : "none",
    text: used.length ? `${used.length} plugin${used.length === 1 ? "" : "s"} loaded a skill (${used.map((p) => `${p.name} ${p.loads}`).join(", ")}).` : "No plugin loaded a skill in 14 days.",
    facts: quiet.length ? [`installed, never used: ${quiet.join(", ")}`] : [] }
  return [{ q: "Are skills used?", tab: "skills", ...skills }, { q: "Is review worth its cost?", tab: "review", ...review }, { q: "Is the plugin in the way?", tab: "review", ...way }, { q: "Are installed plugins used?", tab: "skills", ...plugins }]
}

// Newest by number, not by last start: an old window still open must not move it.
const newestOf = (versions) => versions.map((x) => x.v).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1) ?? null

/** The page's data for one slice of events (all repos, or one). */
function view(evs, { now, lastKnown, missing, fresh, repo, reviewed, dispatched, installed, versions, repos }) {
  const split = now - 7 * DAY
  const weeks = [evs.filter((e) => e.ms_t > split), evs.filter((e) => e.ms_t <= split)]
  const known = (i, value) => (i && !lastKnown ? null : value)

  const kpiOf = (w) => {
    const { gated, loaded } = follow(of(w, "gate"), inContext(evs))
    const followed = [...gated.keys()].filter((k) => loaded.has(k)).length
    const rounds = roundsOf(w, reviewed, dispatched)
    return {
      sessions: new Set(w.map((e) => e.session)).size,
      gatedPct: gated.size ? Math.round((100 * followed) / gated.size) : null,
      reviews: rounds.length,
      cost: costSum(w.filter((e) => COSTED.has(e.ev)).map(costOf)),
      usd: costSum(w.filter((e) => COSTED.has(e.ev)).map(usdOf)),
      reviewCost: costSum(rounds.map((r) => r.cost)),
      refusals: of(w, "deny").length,
      blocks: of(w, "verify").filter((e) => e.blocked === true).length,
      errors: of(w, "error").length,
    }
  }
  const [k0, k1] = weeks.map(kpiOf)
  const kpi = Object.fromEntries(Object.keys(k0).map((k) => [k, [k0[k], known(1, k1[k])]]))

  const { gated, loaded } = follow(of(evs, "gate"), inContext(evs))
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
    cost: mean(g.map((r) => r.cost)), usd: mean(g.map((r) => r.usd), 3), turns: mean(g.map((r) => r.turns)), lines: mean(g.map((r) => r.lines)), must: mean(g.map((r) => r.must)), should: mean(g.map((r) => r.should)), minor: mean(g.map((r) => r.minor)) }))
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
  // Which plugin version each kind of issue happened on, so a later update can be judged: "now" counts it on the current version.
  const vAt = (e) => ([...versions].reverse().find((x) => Date.parse(x.from) <= e.ms_t) ?? versions[0] ?? {}).v ?? null
  const cur = newestOf(versions)
  const kind = (list) => ({ n: list.length, now: list.filter((e) => vAt(e) === cur).length, last: list.at(-1)?.t ?? null, lastV: list.length ? vAt(list.at(-1)) : null })
  friction.release = { current: cur, from: versions.find((x) => x.v === cur)?.from ?? null, versions, kinds: { errors: kind(of(evs, "error")), deny: kind(of(evs, "deny")), blocks: kind(of(evs, "verify").filter((e) => e.blocked === true)) } }

  const bySession = new Map()
  for (const e of evs) bySession.set(e.session, [...(bySession.get(e.session) ?? []), e])
  const cap = LIMITS[repo === ALL ? "all" : "repo"]
  const sessions = [...bySession].sort((a, b) => b[1].at(-1).ms_t - a[1].at(-1).ms_t).slice(0, cap.sessions).map(([id]) => id)

  // 14 UTC-day buckets (oldest first, today last): the charts' time axis. A day with no priced cost is null, never free.
  const ageOf = (ms) => Math.floor(now / DAY) - Math.floor(ms / DAY) // UTC days; 0 is today, still running
  const days = (pick) => Array.from({ length: 14 }, (_, i) => pick(13 - i))
  const at = (list, age, ms = (e) => e.ms_t) => list.filter((e) => ageOf(ms(e)) === age)
  const daily = {
    cost: days((a) => costSum(at(evs, a).filter((e) => COSTED.has(e.ev)).map(costOf))),
    usd: days((a) => costSum(at(evs, a).filter((e) => COSTED.has(e.ev)).map(usdOf))),
    reviews: days((a) => at(rows, a, (r) => Date.parse(r.t + "Z")).length),
    refusals: days((a) => at(of(evs, "deny"), a).length),
    sessions: days((a) => new Set(at(evs, a).map((e) => e.session)).size),
  }

  const mine = repo === ALL ? missing : missing.filter((m) => m.where.some((w) => w === "user map" || w === `repo ${repo}`))
  const loadCount = Object.fromEntries(count(of(evs, "load"), (e) => bareSkill(e.skill)))
  const v = { kpi, costs: costsOf(evs), skills, loads: loadCount, missing: mine, fresh, review: { summary, rounds: rows.slice(0, cap.rounds).map(({ session, ...r }) => r) }, friction, sessions, daily }
  v.plugins = pluginUse(of(evs, "load"), installed, repos)
  v.verdicts = verdicts(v, { evs, rows })
  const sug = suggest(v, { evs, rows, bySession })
  v.suggestions = sug.text
  v.suggestionTabs = sug.tabs
  return v
}

/** At most five lines, worst first, each carrying the numbers it rests on. Thresholds: spec req. 13. */
function suggest(v, { evs, rows, bySession }) {
  const out = []
  const tabs = [] // the board tab each line points at, chosen here, not guessed from the sentence
  const put = (tab, text) => (out.push(text), tabs.push(tab))
  const errModes = Object.entries(v.friction.errors).map(([m, [w0, w1]]) => [m, w0 + (w1 ?? 0)])
  const errs = errModes.reduce((n, [, c]) => n + c, 0)
  if (errs) put("review", `The hook failed ${times(errs)} (mode: ${errModes.map(([m, c]) => `${m} ×${c}`).join(", ")}). Checks did not run then: run the mode by hand.`)
  for (const m of v.missing) put("skills", `Map names ${m.skill}, which is not installed: install it or remove the entry.`)
  for (const s of v.skills) if (s.gated >= 3 && s.loaded === 0) put("skills", `${s.skill} was gated ${times(s.gated)} and never loaded: trim it from the map or narrow its glob.`)
  const red = [...bySession.values()].filter((l) => of(l, "verify").at(-1)?.result === "fail").length
  if (red >= 2) put("review", `${red} sessions ended with verify failing.`)
  const checks = of(evs, "check")
  const p90 = quantile(checks.map((e) => e.ms).filter((x) => typeof x === "number"), 0.9)
  const pending = checks.filter((e) => e.result === "pending").length
  if ((checks.length >= 5 || pending >= 3) && p90 > 10) put("review", `After-edit check p90 is ${p90} s (${pending} pending): make it faster or move it to verify.`)
  else if (pending >= 3) put("review", `${pending} after-edit checks were left pending (timed out or out of budget): find the slow one or move it to verify.`)
  for (const [kind, [w0, w1]] of Object.entries(v.friction.deny)) if (w0 >= 5 && w0 > (w1 ?? 0)) put("review", `${kind} refused ${times(w0)} (last week ${w1 ?? "—"}): review that rule.`)
  const scoped = (model) => rows.filter((r) => r.mode === "scoped" && r.model === model)
  const [son, opu] = [scoped("sonnet"), scoped("opus")]
  const counted = (l) => l.filter((r) => r.must !== null && r.should !== null)
  if (counted(son).length >= 5 && counted(opu).length >= 5) {
    const rate = (l) => counted(l).reduce((n, r) => n + r.must + r.should, 0) / counted(l).length
    const favour = rate(son) >= rate(opu) ? "sonnet finds as much for fewer tokens: the 60-line limit could rise" : "opus finds more: keep the 60-line limit or lower it"
    put("review", `Scoped rounds: sonnet ${son.length} (${rate(son).toFixed(1)} must+should, ${mean(son.map((r) => r.cost)) ?? "—"} eq per round), opus ${opu.length} (${rate(opu).toFixed(1)}, ${mean(opu.map((r) => r.cost)) ?? "—"}): ${favour}.`)
  }
  if (v.fresh.length === 1) put("skills", `New skill ${v.fresh[0]} is in no map.`)
  else if (v.fresh.length) put("skills", `${v.fresh.length} new skills are in no map: ${v.fresh.slice(0, 5).join(", ")}${v.fresh.length > 5 ? `, +${v.fresh.length - 5} more` : ""}.`)
  if (!out.length && son.length + opu.length) put("review", `Scoped rounds so far: sonnet ${son.length}, opus ${opu.length}; 5 of each before moving the 60-line limit.`)
  return { text: out.slice(0, 5), tabs: tabs.slice(0, 5) }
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
  const all = timed.filter((e) => e.ms_t > now - WINDOW && e.ms_t <= now).map((e) => ({ ...e, session: String(e.session ?? "nosession") }))
  const reviewed = new Map(of(all, "reviewed").filter((e) => e.id).map((e) => [e.id, e]))
  const versions = []
  for (const e of all) if (e.ev === "start" && e.v && versions.at(-1)?.v !== String(e.v)) versions.push({ v: String(e.v), from: e.t })
  // A hook error from before the newest version first started is taken as fixed and not shown; it comes back if that
  // version hits it.
  const newest = newestOf(versions)
  const updated = versions.some((x) => x.v !== newest) ? Date.parse(versions.find((x) => x.v === newest).from) : 0
  const live = all.filter((e) => !(e.ev === "error" && e.ms_t < updated))
  // A session with nothing but start lines (a window opened and closed, a host probing) is no work session.
  const worked = new Set(live.filter((e) => e.ev !== "start").map((e) => e.session))
  const evs = live.filter((e) => worked.has(e.session))
  const repos = [...count(evs.filter((e) => typeof e.repo === "string" && e.repo), (e) => e.repo).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([r]) => r)
  const dispatched = new Set(timed.filter((e) => e.ev === "review" && e.id).map((e) => e.id))
  const ctx = { now, lastKnown, missing, fresh, reviewed, dispatched, installed, versions, repos }
  const byRepo = { [ALL]: view(evs, { ...ctx, repo: ALL }) }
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
        const row = { globs: [].concat(k.glob), skill: bareSkill(k.skill), installed: local || dirs.has(bareSkill(k.skill)), also: alsoOf(k).map(bareSkill) }
        if (typeof k.label === "string") row.label = k.label
        ;(maps[name] ??= []).push(row)
      }
    } catch {} // the repo moved or its config is broken: nothing to say about its map
  }
  // On hand for a kind of work: what its entries name in `also`, plus the library section of each skill it requires.
  // A tiered index shows only `also` and 3 [P1] names; the rest of the section is counted.
  const groups = libraryGroups()
  const work = (m) => m.label ?? m.globs.join(", ")
  const hands = new Map() // row -> every skill on hand; the row itself keeps the few the page shows
  for (const rows of Object.values(maps)) {
    const byWork = Map.groupBy(rows, work)
    for (const list of byWork.values()) {
      const need = new Set(list.map((m) => m.skill))
      const hand = [...new Set(list.flatMap((m) => [...m.also, ...(groups.get(m.skill) ?? [])]))].filter((s) => !need.has(s)).sort()
      const named = list.flatMap((m) => m.also).filter((s) => !need.has(s)) // read before the rows are overwritten below
      const lead = [...new Set(list.flatMap((m) => groups.get(m.skill)?.lead ?? []))].filter((s) => !need.has(s)).slice(0, 3)
      const tiered = list.some((m) => groups.get(m.skill)?.lead)
      const shown = tiered ? [...new Set([...named, ...lead])] : hand.slice(0, 12) // untiered: a dozen of the section
      for (const m of list) {
        hands.set(m, hand)
        m.also = shown
        m.alsoMore = hand.length - shown.length
      }
    }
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
      uses.push({ repo, work: work(m) })
      for (const s of hands.get(m)) {
        const u = inventory.get(s)
        if (u && !u.some((x) => x.repo === repo && x.work === work(m))) u.push({ repo, work: work(m), onHand: true }) // only skills the user has
      }
    }
  // Each (repo, work) pair is written once in `works`; a skill points at it by index (`uses`: required, `hand`: on hand).
  const works = []
  const ref = (u) => { const i = works.findIndex((w) => w.repo === u.repo && w.work === u.work); return i < 0 ? works.push({ repo: u.repo, work: u.work }) - 1 : i }
  const list = [...inventory].map(([skill, uses]) => ({ skill, uses: uses.filter((u) => !u.onHand).map(ref), hand: uses.filter((u) => u.onHand).map(ref) }))
    .sort((a, b) => a.skill.localeCompare(b.skill))
  return { missing, fresh, maps, inventory: { works, list } }
}

/** Plugin names from Claude Code's installed_plugins.json ("name@marketplace" keys); none when the file is absent. */
function installedPlugins() {
  try {
    const j = JSON.parse(readFileSync(join(userHome(), ".claude", "plugins", "installed_plugins.json"), "utf8"))
    return Object.keys(j.plugins ?? {}).map((k) => k.split("@")[0])
  } catch { return [] }
}

const eq = (n) => (n == null ? "— eq" : `${Math.round(n).toLocaleString("en-US")} eq`)
const WORD = { good: "OK", warn: "LOOK", bad: "PROBLEM", none: "NO DATA" }
/** The page's answer as plain text, for an agent that cannot run the page's script. */
export function summaryText(data) {
  if (!data.starts) return "No trace yet. Work in a repo with the plugin, then run this again."
  const v = data.byRepo[data.pick ?? ALL] ?? data.byRepo[ALL]
  const k = v.kpi
  const n = k.sessions[0]
  return [
    `${data.pick ?? "all repos"}, last 14 days. ${n} session${n === 1 ? "" : "s"} this week, cost ${eq(k.cost[0])} (reviewer ${eq(k.reviewCost[0])}), ${k.reviews[0]} review round${k.reviews[0] === 1 ? "" : "s"}, gated skills put in context ${k.gatedPct[0] === null ? "—" : `${k.gatedPct[0]}%`}.`,
    v.costs.some((c) => c.cost !== null) ? `Cost by agent: ${v.costs.filter((c) => c.cost !== null).map((c) => `${c.type} ${eq(c.cost)} in ${c.turns} turns`).join("; ")}.` : "Cost by agent: none recorded yet (written at Stop from 0.7.5, Claude Code transcripts only).",
    ...v.verdicts.map((x) => `[${WORD[x.status]}] ${x.q} ${x.text}${x.facts?.length ? ` (${x.facts.join("; ")})` : ""}`),
    ...v.suggestions.map((s, i) => `Fix ${i + 1}: ${s}`),
  ].join("\n")
}

/** Writes ~/.sdlc/board.html (under SDLC_HOME when set) and returns its path, or { file, text } with `withText`.
 *  `repo` is the repo the page opens on. */
export function board({ now = Date.now(), repo = null, withText = false } = {}) {
  const home = userHome()
  const { events, bad } = readTrace(home)
  const { maps, inventory, ...health } = mapHealth(now)
  const data = { ...aggregate(events, { now, bad, installed: installedPlugins(), ...health }), maps, inventory, cmd: `node "${fileURLToPath(new URL("./sdlc.mjs", import.meta.url))}" board` }
  data.pick = data.repos.includes(repo) ? repo : null // the repo the page opens on; null is all
  const json = JSON.stringify(data).replaceAll("<", "\\u003c") // no "</script>" can close the data block
  const vendor = (f) => readFileSync(new URL(`./vendor/${f}`, import.meta.url), "utf8")
  const html = readFileSync(new URL("./board.html", import.meta.url), "utf8").replace("/*DATA*/null", () => json)
    .replace("/*UPLOT_CSS*/", () => vendor("uPlot.min.css")).replace("/*UPLOT_JS*/", () => vendor("uPlot.iife.min.js"))
  const file = join(home, ".sdlc", "board.html")
  mkdirSync(join(home, ".sdlc"), { recursive: true })
  writeFileSync(file, html)
  return withText ? { file, text: summaryText(data) } : file
}
