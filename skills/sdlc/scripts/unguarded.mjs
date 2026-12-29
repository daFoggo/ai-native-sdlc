// Finds what a change does that none of its changed tests notice: each added line is taken out, and each replaced block
// gets its old lines back, one at a time in a temporary worktree, and the changed test files run again. Still green
// means that nothing in them guards it.
// Called by review-package.mjs when sdlc.json has `testRun`; the repo's own checkout is only read.
import { execFileSync, spawn } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, isAbsolute, join, matchesGlob, posix, relative, resolve } from "node:path"

import { env, isTestRun, quote } from "../../../hooks/sdlc.mjs"

const BUDGET_MS = 90_000 // for everything here; an agent's shell call often ends at 120 seconds
const CODE = /\.([cm]?[jt]sx?|vue|svelte|py|rb|php|go|rs|java|kt|cs|swift|sh)$/
// Taking these out breaks the file or changes nothing: a run on them says nothing about the tests.
const SILENT = /^\s*($|\/\/|\/?\*|#|--|import\b|from\b)/ // comments and imports: undoing only these proves nothing
const SKIP = /^\s*($|\/\/|\/?\*|#|--|["']use |@|<\w[^/]*>$|(export|import|from|package|use|using|const|let|var|val|type|interface|enum|function|async function|class|def|async def|func|fn|struct|declare|namespace)\b)/
const DECIDES = /^\s*(if|else|elif|throw|raise|return|&&|\|\||and|or|\?|:)(\b|\s)/ // tried first when time is short
const matches = (file, globs) => [globs ?? []].flat().some((g) => matchesGlob(file, g))

/** The numbers (from 0) of the added lines that can be taken out on their own. */
export function removable(text, added) {
  const out = []
  let depth = 0 // open brackets inside a type, whose lines no test can notice
  let inType = false
  text.split(/\r?\n/).forEach((line, i) => {
    let open = 0
    let low = 0
    for (const c of line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "")) {
      if ("([{".includes(c)) open++
      else if (")]}".includes(c)) low = Math.min(low, --open)
    }
    if (!inType && /^\s*(export\s+)?(declare\s+)?(interface\s+\w|type\s+\w+.*=)/.test(line)) [inType, depth] = [true, 0]
    if (inType) {
      depth += open
      if (depth <= 0 && !/[=|&]\s*$/.test(line)) inType = false
    } else if (added.has(i) && open === 0 && low === 0 && !SKIP.test(line)) out.push(i)
  })
  return out
}

/** What can be undone in one file, from its `git diff -U0`: a replaced block gets its old lines back, and an added line is
 *  taken out. A replaced block of up to three lines is only undone whole. */
export function undoable(text, diff) {
  const added = new Set()
  const blocks = []
  for (const hunk of diff.split(/^(?=@@ )/m).slice(1)) {
    const [, start, count] = hunk.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/)
    const [at, n] = [Number(start) - 1, Number(count ?? 1)]
    const now = hunk.split(/\r?\n/).filter((l) => l.startsWith("+")).map((l) => l.slice(1))
    const old = hunk.split(/\r?\n/).filter((l) => l.startsWith("-")).map((l) => l.slice(1))
    const says = (lines) => lines.map((l) => l.trim()).filter((l) => !SILENT.test(l)).join("")
    if (n && old.length && says(now) !== says(old)) blocks.push({ at, n, old })
    if (!old.length || n > 3) for (let i = at; i < at + n; i++) added.add(i)
  }
  return [...blocks, ...removable(text, added).map((at) => ({ at, n: 1, old: [""] }))]
}

function killTree(pid) {
  if (!pid) return
  try {
    if (process.platform !== "win32") process.kill(-pid, "SIGKILL")
    else execFileSync("taskkill", ["/T", "/F", "/PID", String(pid)], { stdio: "ignore" })
  } catch {} // it ended by itself in the meantime
}

/** Runs one command without blocking, and ends everything it started when the time is over. */
function runTests(cmd, cwd, config, ms, setStop) {
  return new Promise((done) => {
    const unix = process.platform !== "win32"
    const child = spawn("bash", ["-c", cmd], { cwd, env: env(config), detached: unix, windowsHide: true })
    let out = ""
    let late = false
    let settled = false
    const stop = () => killTree(child.pid)
    setStop?.(stop)
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (out = (out + d).slice(-20_000)))
    const timer = setTimeout(() => {
      late = true
      stop()
    }, Math.max(1, ms))
    const end = (ok, text = out) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      setStop?.(null)
      done({ ok, late, out: text.trim() })
    }
    child.on("error", (e) => end(false, e.message))
    child.on("close", (code) => end(code === 0 && !late))
  })
}

/** Gives `dir` the installed packages of `root` without copying them. A package of this repo is linked to its copy in
 *  `dir`, or the tests would load the untouched code. Returns the links, which must go before the folder does. */
function linkPackages(root, dir, folder, links) {
  const from = join(root, folder)
  mkdirSync(join(dir, folder), { recursive: true })
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.name.startsWith(".") && ![".bin", ".pnpm"].includes(e.name)) continue // caches and state stay apart
    const src = join(from, e.name)
    if (e.name.startsWith("@") && e.isDirectory()) {
      linkPackages(root, dir, join(folder, e.name), links)
      continue
    }
    if (!existsSync(src)) continue // a link to nothing
    const real = realpathSync.native(src)
    if (!statSync(real).isDirectory()) {
      copyFileSync(real, join(dir, folder, e.name))
      continue
    }
    const inRepo = relative(root, real)
    const own = !isAbsolute(inRepo) && !inRepo.startsWith("..") && resolve(root, inRepo) === real && !/(^|[\\/])node_modules([\\/]|$)/.test(inRepo)
    symlinkSync(own && existsSync(join(dir, inRepo)) ? join(dir, inRepo) : real, join(dir, folder, e.name), "junction")
    links.push(join(dir, folder, e.name))
  }
}

/** The section for the review package, "" when the repo has no `testRun` or the change has no code. `git` runs in `root`. */
export async function unguarded({ root, config, from, to, git, budget = BUDGET_MS }) {
  const deadline = Date.now() + budget
  const suites = (Array.isArray(config.testRun) ? config.testRun : []).filter(isTestRun)
  if (!suites.length) return ""
  const files = git("diff", "--name-only", "-z", "--no-renames", "--diff-filter=AM", `${from}..${to}`).split("\0").filter(Boolean)
  const isTest = (f) => matches(f, config.tests) || suites.some((s) => matches(f, s.glob))
  const sources = files.filter((f) => CODE.test(f) && !isTest(f) && !matches(f, (config.protect ?? []).map((p) => p.glob)))
  if (!sources.length) return ""
  const list = (names) => names.slice(0, 20).join(", ") + (names.length > 20 ? ` and ${names.length - 20} more` : "")
  const section = (...lines) => ["## Lines no changed test notices", ...lines].join("\n")
  const normCwd = (cwd) => (cwd ?? ".").replaceAll("\\", "/").replace(/^(\.\/)+/, "").replace(/\/+$/, "") || "."
  const commands = suites
    .map((s) => ({ ...s, cwd: normCwd(s.cwd), files: files.filter((f) => matches(f, s.glob)) }))
    .filter((s) => s.files.length)
    .map((s) => ({ cwd: s.cwd, run: s.run.replaceAll("{files}", () => s.files.map((f) => quote(relative(s.cwd, f).replaceAll("\\", "/"))).join(" ")), files: s.files }))
  const skipped = files.filter((f) => isTest(f) && !suites.some((s) => matches(f, s.glob)))
  if (!commands.length) {
    if (skipped.length) return section("Nothing was tried.", `Left out, outside testRun: ${list(skipped)}`)
    return section("This change adds code and changes no test file.")
  }

  const real = realpathSync.native(root)
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "sdlc-lines-")))
  const links = []
  let stopChild = null
  const cleanUp = () => {
    stopChild?.()
    stopChild = null
    // Links first and one by one: a recursive delete that follows one would empty the repo's own packages.
    while (links.length) {
      try { unlinkSync(links.pop()) } catch (e) { if (e.code !== "ENOENT") throw e }
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    try { git("worktree", "prune") } catch {}
  }
  const stopped = () => {
    cleanUp()
    process.exit(130)
  }
  process.once("SIGINT", stopped).once("SIGTERM", stopped)
  try {
    git("-c", "core.hooksPath=/dev/null", "worktree", "add", "--quiet", "--detach", dir, to)
    for (const f of git("ls-tree", "-r", "--name-only", "-z", to).split("\0").filter((p) => p === "package.json" || p.endsWith("/package.json"))) {
      const folder = join(dirname(f), "node_modules")
      if (existsSync(join(real, folder)) && existsSync(join(dir, dirname(f)))) linkPackages(real, dir, folder, links)
    }
    const run = async (c, ms) => {
      const left = deadline - Date.now()
      if (left <= 0) return { ok: false, late: true, budgetEnded: true, out: "" }
      const r = await runTests(c.run, join(dir, c.cwd), config, Math.min(ms, left), (fn) => (stopChild = fn))
      return { ...r, budgetEnded: r.late && left < ms }
    }
    const usable = []
    const notes = skipped.length ? [`Left out, outside testRun: ${list(skipped)}`] : [] // what this could not look at
    const notRun = []
    let cost = 0
    for (const c of commands) {
      const began = Date.now()
      const r = await run(c, budget / 3)
      if (r.ok) {
        usable.push({ ...c, ms: Date.now() - began })
        cost += Date.now() - began
      } else if (r.budgetEnded) notRun.push(...c.files)
      else if (r.late) notes.push(`Left out, slower than ${Math.round(budget / 3000)} seconds: ${c.files.join(", ")}`)
      else notes.push(`Left out, red in a clean copy of this change (red here too, or they lean on a file git does not have): \`${c.run}\` in ${c.cwd}\n${r.out.split("\n").slice(-15).join("\n")}`)
    }
    if (!usable.length) {
      if (notRun.length) notes.push(`Not tried, the time ended: ${list(notRun)}`)
      return section("Nothing was tried.", ...notes)
    }
    const limit = cost * 3 + 10_000 // a line whose loss makes the code hang is noticed
    let runs = 0
    /** Are the tests still green with these texts in these files? null: the time ended first. */
    const greenWith = async (texts) => {
      if (Date.now() >= deadline) return null
      const before = texts.map(([f]) => [f, readFileSync(join(dir, f))])
      for (const [f, text] of texts) writeFileSync(join(dir, f), text)
      runs++
      let ok = true
      let ended = false
      // The tests beside the file first, then the fastest: the first red one ends the run.
      const far = (c) => (texts[0][0].startsWith(`${c.cwd}/`) ? 0 : 1)
      for (const c of usable.toSorted((a, b) => far(a) - far(b) || a.ms - b.ms)) {
        const r = await run(c, limit)
        if (r.budgetEnded) {
          ended = true
          break
        }
        if (!(ok = r.ok)) break
      }
      for (const [f, bytes] of before) writeFileSync(join(dir, f), bytes)
      return ended ? null : ok
    }

    const bare = (f) => f.replace(/(\.[cm]?[jt]sx?)?$/, "")
    const imported = new Set(usable.flatMap((c) => c.files).flatMap((f) =>
      [...readFileSync(join(dir, f), "utf8").matchAll(/["'](\.\.?\/[^"'\n]+)["']/g)].map(([, to]) => bare(posix.join(posix.dirname(f), to)))))
    const undosOf = new Map()
    for (const f of sources) {
      const text = readFileSync(join(dir, f), "utf8")
      const undos = undoable(text, git("diff", "-U0", "--no-renames", `${from}..${to}`, "--", `:(literal)${f}`))
      if (undos.length) undosOf.set(f, { text, undos })
    }
    const tries = []
    const unloaded = []
    const unknown = []
    const take = (f) => {
      const { text, undos } = undosOf.get(f)
      const lines = text.split(/\r?\n/)
      undos.forEach((u, i) => tries.push({ ...u, f, lines, rank: i / undos.length, later: !lines.slice(u.at, u.at + u.n).some((l) => DECIDES.test(l)) }))
    }
    // A file that a changed test imports is loaded. For the others, breaking them shows it, which spares a run for each
    // line of a file no test loads: one run for a whole group of those, halves of it otherwise.
    const others = [...undosOf.keys()].filter((f) => !imported.has(bare(f)) || (take(f), false))
    const third = Date.now() + (deadline - Date.now()) / 3 // the rest is for the lines
    const queue = others.length ? [others] : []
    for (let group; (group = queue.shift()); ) {
      const ok = Date.now() < third ? await greenWith(group.map((f) => [f, ")](\n"])) : null
      if (ok === null) unknown.push(...group)
      else if (ok) unloaded.push(...group)
      else if (group.length > 1) queue.push(group.slice(0, group.length / 2), group.slice(group.length / 2))
      else take(group[0])
    }
    // Lines that decide something first, then evenly over all files, so a short run still sees each of them.
    tries.sort((a, b) => a.later - b.later || a.rank - b.rank)
    const alone = []
    let tried = 0
    for (const { f, at, n, old, lines } of tries) {
      const still = await greenWith([[f, lines.toSpliced(at, n, ...old).join("\n")]])
      if (still === null) break
      tried++
      if (still) alone.push(`- ${f}:${at + 1} ${n === 1 && old.length === 1 && !old[0] ? "without" : `with the old lines back in place of ${n} from here,`} \`${lines[at].trim()}\``)
    }
    if (unloaded.length) notes.unshift(`No changed test loads: ${list(unloaded.toSorted((a, b) => matches(b, config.riskyPaths) - matches(a, config.riskyPaths)))}`)
    const unreached = [...new Set([...notRun, ...unknown, ...tries.slice(tried).map((t) => t.f)])]
    if (unreached.length) notes.push(`Not tried, the time ended: ${list(unreached)}`)
    return section(
      `${tried} of ${tries.length} changes were undone, one at a time, in ${runs} runs of the changed tests.`,
      ...(alone.length ? ["The tests stay green:", ...alone.toSorted((a, b) => a.localeCompare(b, "en", { numeric: true }))] : []),
      ...notes,
    )
  } finally {
    process.off("SIGINT", stopped).off("SIGTERM", stopped)
    cleanUp()
  }
}
