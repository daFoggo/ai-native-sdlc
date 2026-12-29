#!/usr/bin/env node
// sdlc hooks. One script, one mode per hook event, for every agent host:
//   start   SessionStart  one line telling the agent this repo follows the sdlc skill (skills trigger unreliably alone)
//   guard   before a tool deny edits to protected paths, secrets in new content, test edits in fix mode, banned
//                         shell commands; ask for approval on gated paths and commands
//   check   after an edit run the project's fast check on the edited files; silent when it passes. Hosts without
//                         path-scoped rules also get the matching rule cards the first time a file needs them
//   bash    after a shell, subagent or MCP tool: the same check on files it changed (guard marks the start),
//                         so writes that bypass the file tools (sed, a subagent, an MCP server) are checked too
//   verify  Stop          run the project's verify command when the tree changed since the last green run
//   trace [--all|id]      print what skills were gated and loaded, per session (Reads of SKILL.md come from the Stop scan)
//   skills                list installed skills that no stack map names
//   fix on|off            mark the repo as fixing a bug: tests become read-only until `fix off`
//   suggest <file...>     print the skills the repo maps to these files
//   flush   PostInvocation Antigravity only: hand over the check text its PostToolUse could not
// Usage: node sdlc.mjs <mode> [host]. Hosts: claude (also Codex, which speaks the same JSON), gemini, antigravity.
// A repo opts in with .agents/sdlc.json or .claude/sdlc.json (machine-only overrides in sdlc.local.json beside it).
// Without one the process modes exit 0 and print nothing. Skill routing by stack (hooks/stacks.json) and the skill trace
// (`trace` mode) work in any repo: they only suggest skills found on this machine, once per skill and session.

import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { basename, delimiter, dirname, isAbsolute, join, matchesGlob, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { configDir, loadConfig, matchingRules } from "../skills/sdlc/scripts/review-package.mjs"

// Paths in messages, globs and git commands use "/" on every OS (Windows' relative() gives "\").
export const userHome = () => process.env.SDLC_HOME || homedir() // SDLC_HOME: tests and sandboxes
const posixRelative = (from, to) => relative(from, to).replaceAll("\\", "/")

const CHECK_BUDGET_MS = 15000 // Shared by all file checks from one edit or bulk tool call.
const VERIFY_BUDGET = 540 // seconds for all repos together: the Stop hook is killed at 600 (hooks/claude-codex.json)
const MAX_BLOCKS = 3 // Stop blocks per session and repo before verify only warns: the review-loop cap.

export function findRoot(start) {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (configDir(dir)) return dir
    if (dirname(dir) === dir) return null
  }
}

export { loadConfig }

/** The folder name of the git repo holding `dir`, or null: walks up for `.git` (no git process). Trace lines name
 *  repos this way, never by absolute path. */
export function repoOf(dir) {
  try {
    for (let d = resolve(dir); ; d = dirname(d)) {
      if (existsSync(join(d, ".git"))) return basename(d)
      if (dirname(d) === d) return null
    }
  } catch {
    return null
  }
}

const matches = (rel, globs) => [globs].flat().some((g) => matchesGlob(rel, g))

/** The repo above `dir`, or, from a folder that holds several repos, each child repo with an sdlc.json. */
const rootsFor = (dir) => (findRoot(dir) ? [findRoot(dir)] : verifyRoots(dir))

/** The folder a shell word names: unquoted, `~` expanded, and Git Bash's `/d/x` as `d:/x` on Windows. */
function shellDir(cwd, word) {
  const dir = word.replace(/^["']|["']$/g, "").replace(/^~(?=\/|$)/, homedir())
  return resolve(cwd, process.platform === "win32" ? dir.replace(/^\/([a-z])(?=\/|$)/i, "$1:/") : dir)
}

/** Whether a command has `name` as a whole path segment (Windows paths ignore case). */
const names = (command, name) => {
  const fold = (x) => (process.platform === "win32" ? x.toLowerCase() : x)
  return fold(command).split(/[\s"'=;&|()\\/]+/).includes(fold(name))
}

/** The repos whose `denyBash` binds a command: one that starts with `cd <folder> &&` runs in that folder, so the
 *  session's own repo has no say in it. A later move, a cd that would fail, or a command that still names one of the
 *  session's repos keeps every repo's rules. */
function banRoots(cwd, command = "") {
  const m = command.match(/^\s*cd\s+(?:--\s+)?("[^"]*"|'[^']*'|[^\s;&|()]+)\s*(?:&&|;|\n)/)
  const rest = m && command.slice(m[0].length)
  if (!m || /\b(cd|pushd|popd)\b/.test(rest) || !statSync(shellDir(cwd, m[1]), { throwIfNoEntry: false })?.isDirectory() ||
    rootsFor(cwd).some((root) => names(rest, basename(root)))) return shellRoots(cwd, command)
  return shellRoots(shellDir(cwd, m[1]), rest)
}

/** rootsFor(cwd), plus every repo a shell command moves into (`cd`, `pushd`, `git -C`): the rules go where it goes. */
function shellRoots(cwd, command = "") {
  const roots = new Set(rootsFor(cwd))
  for (const m of command.matchAll(/(?:\b(?:cd|pushd)|\bgit\s+-C)\s+(?:--\s+)?("[^"]*"|'[^']*'|[^\s;&|()]+)/g)) {
    const root = findRoot(shellDir(cwd, m[1]))
    if (root) roots.add(root)
  }
  return [...roots]
}
export const stateFileFor = (session) => join(tmpdir(), `sdlc-${session}.json`)
// One empty file per session and repo, written by check/bash when this session changes the repo: the Stop hook
// verifies only those, not repos other sessions or agents are changing. A file, not the state JSON, so parallel
// hooks cannot lose each other's mark.
const touchedFile = (session, root) => join(tmpdir(), `sdlc-touched-${session}-${createHash("sha1").update(root).digest("hex").slice(0, 12)}`)
export const markTouched = (session, root) => writeFileSync(touchedFile(session, root), "")
const readState = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {})

function gitBashDirs() {
  if (process.platform !== "win32") return []
  const { ProgramFiles, LOCALAPPDATA } = process.env
  return [ProgramFiles, process.env["ProgramFiles(x86)"], LOCALAPPDATA && join(LOCALAPPDATA, "Programs")]
    .filter(Boolean).map((dir) => join(dir, "Git", "bin"))
    .filter((dir) => existsSync(join(dir, "bash.exe")))
}

export function env(config) {
  const extra = (config.pathPrepend ?? []).map((p) => p.replace(/^~(?=\/|$)/, homedir()))
  return { ...process.env, PATH: [...extra, ...gitBashDirs(), process.env.PATH].filter(Boolean).join(delimiter) }
}

function launchFailed(cwd, r) {
  return existsSync(cwd) && !r.pid && ["ENOENT", "EACCES", "ENOEXEC", "UNKNOWN"].includes(r.error?.code)
}

const DEPENDENCY_BUILD = "a dependency could not be built on this machine"
const MANIFEST = /(^|\/)(pyproject\.toml|uv\.lock|requirements[^/]*\.txt)$/

function run(cmd, cwd, config, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  const options = { cwd, env: env(config), encoding: "utf8", timeout: timeoutMs, killSignal: "SIGKILL" }
  let r = spawnSync("bash", ["-c", cmd], options)
  if (launchFailed(cwd, r)) {
    const candidates = process.platform === "win32" ? gitBashDirs().map((dir) => join(dir, "bash.exe")) : ["/bin/bash"]
    const alternate = candidates.find(existsSync)
    const remaining = deadline - Date.now()
    if (alternate && remaining > 0) r = spawnSync(alternate, ["-c", cmd], { ...options, timeout: remaining })
  }
  const out = [r.stdout, r.stderr, r.error?.message].filter(Boolean).join("\n").trim()
  if (r.status === 0) return { ok: true, pending: null, out }
  let pending = null
  if (r.error?.code === "ETIMEDOUT") pending = "command timed out"
  else if (r.error) pending = "runner could not complete the command"
  else if (process.platform === "win32" && !r.stdout && /WSL .*CreateProcessCommon:.*execvpe\(\/bin\/bash\) failed/.test(r.stderr ?? ""))
    pending = "WSL could not launch Bash"
  else if (r.status === 127 && /(?:^|\n)(?:[^\n]*[/\\])?bash(?:\.exe)?: line \d+: [^\n]+: command not found(?:\r?\n|$)/.test(r.stderr ?? ""))
    pending = "check command not found"
  // uv builds a registry dependency (name==version) from source when this machine has no wheel for it.
  else if (/Failed to build `[^`\s]+==[^`]+`[\s\S]*The build backend returned an error/.test(r.stderr ?? "")) pending = DEPENDENCY_BUILD
  return { ok: false, pending, out }
}

const tail = (text, n = 30) => text.split("\n").slice(-n).join("\n")
export const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`

function gitDir(root) {
  try {
    return resolve(root, execFileSync("git", ["rev-parse", "--git-dir"], { cwd: root, encoding: "utf8" }).trim())
  } catch {
    return null
  }
}
const fixFlag = (root) => join(gitDir(root) ?? configDir(root), "sdlc-fix-mode")

function gitIgnored(root, abs) {
  return spawnSync("git", ["check-ignore", "-q", abs], { cwd: root }).status === 0
}

// ---- input: one shape for every host ----------------------------------------------------------

const SHELL_TOOLS = /^(Bash|run_shell_command|run_command|shell|exec_command)$/i
// File-writing tools: Claude, Codex (apply_patch), Gemini CLI, Antigravity. Reads are never guarded or checked.
const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|apply_patch|write_file|replace|write_to_file|replace_file_content|multi_replace_file_content|edit_file)$/i
const PATH_KEYS = ["file_path", "notebook_path", "path", "Path", "filePath", "absolute_path", "TargetFile", "targetFile"]
const OLD_TEXT = (k) => k.startsWith("old") || k === "Target" // the text an edit replaces, never new content

/** Absolute paths a file tool will write: path fields, plus every file a Codex `apply_patch` touches. */
export function editedFiles(ti, cwd) {
  const files = PATH_KEYS.map((k) => ti[k]).filter((v) => typeof v === "string")
  const patch = [ti.command, ti.patch, ti.input].find((v) => typeof v === "string") ?? ""
  for (const m of patch.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)) files.push(m[1].trim())
  return [...new Set(files.map((f) => resolve(cwd, f)))]
}

export function normalize(input) {
  // Claude/Codex/Gemini: tool_name, tool_input, cwd. Antigravity: toolCall {name, args}, workspacePaths[].
  const ti = input.tool_input ?? input.toolCall?.args ?? {}
  const tool = input.tool_name ?? input.toolCall?.name ?? ""
  const cwd = input.cwd ?? input.workspacePaths?.[0] ?? process.cwd()
  const shell = SHELL_TOOLS.test(tool)
  return {
    tool,
    ti,
    cwd,
    shell,
    command: shell ? String(ti.command ?? ti.CommandLine ?? ti.commandLine ?? "") : "",
    files: EDIT_TOOLS.test(tool) ? editedFiles(ti, cwd) : [],
    session: input.session_id ?? input.sessionId ?? input.conversationId ?? "nosession",
    agent: input.agent_id ?? "main", // Claude sets agent_id inside a subagent, whose context is its own
    toolUse: input.tool_use_id ?? input.toolUseId ?? input.toolCallId ?? "x",
  }
}

// ---- secrets ---------------------------------------------------------------------------------

const SECRETS = [
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/, "a private key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/, "a GitHub token"],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, "a Slack token"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "a Google API key"],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/, "an API secret key"],
]

/** The kind of the first secret found in text, or null. */
export function findSecret(text) {
  return SECRETS.find(([re]) => re.test(text))?.[1] ?? null
}

// New content a file tool is about to write: its input minus path fields and the text being replaced (old_*),
// nested values included (MultiEdit's edits[]).
const newContent = (ti) =>
  Object.entries(ti)
    .filter(([k]) => !PATH_KEYS.includes(k) && !OLD_TEXT(k))
    .map(([, v]) => (typeof v === "string" ? v : JSON.stringify(v, (k, x) => (OLD_TEXT(k) ? undefined : x))))
    // A Codex patch carries removed lines too ("-..."): removing a leaked key must stay possible.
    .map((v) => (v.includes("*** Begin Patch") ? v.split("\n").filter((l) => !l.startsWith("-")).join("\n") : v))
    .join("\n")

// ---- guard -----------------------------------------------------------------------------------

const SDD = /(^|:)subagent-driven-development$/
const MODEL_ALIASES = ["sonnet", "opus", "haiku", "fable"]

const LANE_L_PLAN_MS = 24 * 3600 * 1000

/** A lane L change in progress: a `plan.md` in the artifacts folder written within the last day.
 *  shortcut: mtime stands in for "this change's plan"; read the session's own artifacts if an old plan gets touched. */
function laneLPlan(root, config) {
  const dir = join(root, config.artifacts ?? "docs/sdlc")
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return false
  }
  return names.some((n) => {
    try {
      return Date.now() - statSync(join(dir, n, "plan.md")).mtimeMs < LANE_L_PLAN_MS
    } catch {
      return false
    }
  })
}

const SCOPED_LINES = 60 // changed code lines up to which a scoped follow-up round runs on sonnet

/** The round a reviewer prompt asks for: the first `mode:` in it (a quoted "mode: scoped" later is not the round). */
const reviewMode = (prompt) => prompt.match(/\bmode:\s*(full|scoped)\b/i)?.[1].toLowerCase() ?? "full"
/** The files a prompt names: for each match of `name`, the longest text before it on its line that makes a path that
 *  exists, so a folder with a space or parentheses is found, quoted or not. None exists: the match itself. */
const namedFiles = (prompt, name, roots = ["."]) => [...new Set(prompt.split("\n").flatMap((line) => [...line.matchAll(name)].map((m) => {
  const end = m.index + m[0].length
  for (const start of [0, ...[...line.slice(0, end).matchAll(/[\s"'`<>(=:]+/g)].map((d) => d.index + d[0].length)].filter((i) => i < end && end - i < 1000))
    for (const root of roots) {
      const f = resolve(root, line.slice(start, end))
      if (existsSync(f)) return f
    }
  return m[0]
})))]
const reviewPackages = (prompt) => namedFiles(prompt, /[^\s"'`<>]*sdlc-review-[^\s"'`<>]*\.md/g)

/** The reviewer's model: opus for the full round (R1) and for any follow-up that is not a small, plain fix; sonnet for a
 *  scoped round whose package changes at most `scopedReviewLines` (default 60) code lines, none on a risky path. A package
 *  that cannot be read or parsed is opus: a missed defect costs more than the round. [model, why] */
function reviewerModel(e, roots, configs, pinned) {
  const prompt = String(e.ti.prompt ?? "")
  const limit = configs.map((c) => c.scopedReviewLines).find((n) => Number.isInteger(n) && n >= 0) ?? SCOPED_LINES
  const mode = reviewMode(prompt)
  let result = ["opus", "the full round runs on opus"]
  let lines = null
  if (mode === "scoped") {
    // One package per repo the change touches: add them up, and any one that cannot be read makes the round opus.
    const pkgs = reviewPackages(prompt)
    const risky = roots.flatMap((r, i) => [configs[i].riskyPaths ?? []].flat())
    let readable = pkgs.length > 0
    let hitsRisk = false
    lines = 0
    for (const pkg of pkgs) {
      let stat = ""
      try {
        stat = readFileSync(pkg, "utf8").slice(0, 20000).split("## Stat")[1]?.split(/\n\s*\n/)[0] ?? ""
      } catch {} // no package to measure
      if (!stat) readable = false
      for (const m of stat.matchAll(/^ (\S.*?)\s+\|\s+(\d+)/gm)) {
        if (/\.(md|txt)$|(^|\/)(docs|tests?|fixtures)\/|\.test\.|\.spec\./i.test(m[1])) continue // prose and tests do not count
        lines += Number(m[2])
        // git shortens a long path at the front ("..."): it cannot be matched, so with risky paths set it counts as one
        if (risky.length && (m[1].startsWith(".../") || matches(m[1].trim(), risky))) hitsRisk = true
      }
    }
    result =
      readable && lines > 0 && lines <= limit && !hitsRisk
        ? ["sonnet", `a scoped round of ${lines} changed code lines (limit ${limit}), no risky path`]
        : ["opus", readable ? `a scoped round of ${lines} changed code lines or a risky path: opus` : "no readable package: opus"]
  }
  trace({ ev: "review", mode, model: pinned ?? result[0], lines, pinned: Boolean(pinned) || undefined, id: e.toolUse === "x" ? undefined : e.toolUse, session: e.session, repo: repoOf(e.cwd) })
  return pinned ? [pinned, "sdlc.json"] : result
}

/** Claude's Skill and Agent calls: the build role and the model of each subagent come from sdlc.json and the
 *  owner's rules, not from what the agent remembers. {decision, reason, updatedInput?} or null. */
function guardDispatch(e) {
  const roots = rootsFor(e.cwd)
  const configs = roots.map(loadConfig)
  if (!configs.length) return null
  if (e.tool === "Skill" && SDD.test(String(e.ti.skill ?? ""))) {
    if (configs.some((c) => SDD.test(String(c.providers?.build ?? "")))) return null
    if (roots.some((r, i) => laneLPlan(r, configs[i]))) return null
    return {
      decision: "deny",
      kind: "sdd",
      reason:
        "sdlc: build is inline unless the change is lane L with a saved plan.md (none written in the last day) or sdlc.json providers.build names subagent-driven-development. Work the plan here; the review is the sdlc loop. " +
        "A subagent per task re-reads the code and the startup context for every task.",
    }
  }
  if (e.tool !== "Agent" && e.tool !== "Task") return null
  const type = String(e.ti.subagent_type ?? "")
  let model = configs.map((c) => c.models?.[type]).find(Boolean)
  let why = "sdlc.json"
  if (type === "sdlc:reviewer") {
    ;[model, why] = reviewerModel(e, roots, configs, model)
    if (model === "opus" && !e.ti.model) return null // the agent's own default is opus
  }
  // The Agent tool takes aliases only; a typo here would make that subagent type unable to start, so it is skipped.
  if (!MODEL_ALIASES.includes(model) || model === e.ti.model) return null
  return { decision: "allow", reason: `sdlc: ${type || "subagent"} runs on ${model} (${why})`, updatedInput: { ...e.ti, model } }
}

/** The command as the shell will run it: quoted text and heredoc bodies blanked, so a grep or commit message that only
 *  mentions a banned command passes. Text a shell runs (`sh -c`, `bash -c`, `eval`, `ssh host`, `bash <<EOF`) is kept. */
export function runnable(command) {
  const RUNS = /(?:\b(?:ba|z|da)?sh\s+(?:-\w+\s+)*-\w*c\w*|\beval|\bssh(?:\s+-\S+)*\s+\S+)\s*$/
  let out = command.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n([\s\S]*?)\n\s*\2(?=\s|$)/g, (all, _q, tag, rest, body, at, s) =>
    /\b(?:ba|z|da)?sh\s*$/.test(s.slice(0, at)) ? all : `<<${tag}${rest}\n${tag}`)
  out = out.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (q, at, s) => (RUNS.test(s.slice(0, at)) ? q : q[0] + q[0]))
  return out
}

const PREVIEW_DEFAULT_MS = 5000
const PREVIEW_MAX_MS = 10000

/** Reason for an `approve` gate, enriched with bounded dry-run `preview` output when configured. */
function approvalReason(gate, root, config, input) {
  const base = `Needs approval (sdlc.json): ${gate.reason}`
  if (input.permission_mode === "bypassPermissions" || typeof gate.preview !== "string" || !gate.preview.trim()) return base
  const timeoutMs = Math.min(typeof gate.timeout === "number" && gate.timeout > 0 ? gate.timeout * 1000 : PREVIEW_DEFAULT_MS, PREVIEW_MAX_MS)
  const r = run(gate.preview, join(root, gate.cwd ?? "."), config, timeoutMs)
  if (r.ok) return `${base}\nPreview (\`${gate.preview}\`):${r.out ? `\n${tail(r.out, 20)}` : " (no output)"}`
  return `${base}\nPreview unavailable (${r.pending ?? "command failed"})${r.out ? `:\n${tail(r.out, 10)}` : ""}`
}

/** {decision: "deny" | "ask" | "allow", reason, updatedInput?} or null. */
export function guard(input, opts) {
  const e = normalize(input)
  if (e.tool === "Skill" && typeof e.ti.skill === "string" && (rootsFor(e.cwd).length || inStackMap(bareSkill(e.ti.skill)))) {
    for (const name of new Set([e.ti.skill, bareSkill(e.ti.skill)])) seenOnce(e.session, `skill:${e.agent}:${name}`)
  }
  if (e.tool === "Skill" && typeof e.ti.skill === "string") trace({ ev: "load", via: "skill", skill: e.ti.skill, session: e.session, agent: e.agent, repo: repoOf(e.cwd) })
  if (e.tool === "Skill" || e.tool === "Agent" || e.tool === "Task") return guardDispatch(e)
  if (e.shell) {
    // From a multi-repo parent folder the command may `cd` into any child repo: apply all of theirs.
    const entries = shellRoots(e.cwd, e.command).map((root) => ({ root, config: loadConfig(root) }))
    const runCmd = runnable(e.command)
    const ban = banRoots(e.cwd, e.command).flatMap((root) => loadConfig(root).denyBash ?? []).find((b) => new RegExp(b.pattern).test(runCmd))
    if (ban) return { decision: "deny", kind: "denyBash", reason: `Blocked by sdlc.json: ${ban.reason}` }
    for (const { root, config } of entries) {
      const gate = (config.approve ?? []).find((a) => a.pattern && new RegExp(a.pattern).test(runCmd))
      if (gate) return { decision: "ask", kind: "approve", reason: approvalReason(gate, root, config, input) }
    }
    return null
  }
  for (const abs of e.files) {
    const root = findRoot(dirname(abs))
    if (!root) continue
    const config = loadConfig(root)
    const rel = posixRelative(root, abs)
    const p = (config.protect ?? []).find((x) => matches(rel, x.glob))
    if (p) return { decision: "deny", kind: "protect", reason: `${rel} is protected: ${p.reason}` }
    if (existsSync(fixFlag(root)) && matches(rel, config.tests ?? []))
      return {
        decision: "deny",
        kind: "testfix",
        reason: `Fix mode: ${rel} is a test. Fix the code, not the test. If the test itself is wrong, say so and ask; the user ends fix mode with \`sdlc fix off\`.`,
      }
    const secret = config.secrets !== false && !gitIgnored(root, abs) && findSecret(newContent(e.ti))
    if (secret)
      return {
        decision: "deny",
        kind: "secret",
        reason: `This edit would put ${secret} into ${rel}, a tracked file. Read it from the environment or a gitignored file instead.`,
      }
    const gate = (config.approve ?? []).find((a) => a.glob && matches(rel, a.glob))
    if (gate) return { decision: "ask", kind: "approve", reason: approvalReason(gate, root, config, input) }
  }
  return skillGate(e, input, opts) // last, so a real block above is never hidden behind a nudge
}

const bareSkill = (name) => String(name ?? "").split(":").pop() // `plugin:name` and `name` are one skill
// The one reader of `skills`: a malformed entry is dropped (start reports the shape), never thrown in a hook.
const isGlob = (g) => typeof g === "string" || (Array.isArray(g) && g.length > 0 && g.every((x) => typeof x === "string"))
const skillMap = (c) => (Array.isArray(c.skills) ? c.skills.filter((s) => isGlob(s?.glob) && typeof s?.skill === "string") : [])

/** Skills a Claude Code settings layer turns off (`skillOverrides: { name: "off" }`), later layers winning: a
 *  mapping to one can never be satisfied, so suggestions omit it and `start` reports it.
 *  shortcut: reads the repo's and the user's settings only, not a parent folder's; add it if a multi-repo folder sets them. */
export function skillsOff(root, home = userHome()) {
  const off = new Set()
  for (const f of [join(home, ".claude", "settings.json"), join(root, ".claude", "settings.json"), join(root, ".claude", "settings.local.json")]) {
    let o
    try {
      o = JSON.parse(readFileSync(f, "utf8")).skillOverrides
    } catch {
      continue // missing or broken: the host reports its own settings
    }
    for (const [k, v] of Object.entries(o ?? {})) v === "off" ? off.add(k) : off.delete(k)
  }
  return off
}

// ---- stacks: skill routing for repos with no curated `skills` list -----------------------------------------

const STACKS_FILE = join(dirname(fileURLToPath(import.meta.url)), "stacks.json")
const readList = (f) => {
  try {
    const j = JSON.parse(readFileSync(f, "utf8"))
    return Array.isArray(j) ? j : []
  } catch {
    return [] // missing or broken: the shipped map still works
  }
}
/** Shipped defaults, replaced by id from the user's `~/.agents/skills-map.json` (same shape). */
function loadStacks() {
  const byId = new Map()
  for (const s of [...readList(STACKS_FILE), ...readList(join(userHome(), ".agents", "skills-map.json"))])
    if (typeof s?.id === "string" && Array.isArray(s.when) && Array.isArray(s.skills)) byId.set(s.id, s)
  return [...byId.values()]
}
/** The folders above a file, up to and including the first repo root (`.git`): a monorepo package and its repo each count. */
const stackDirs = (file) => {
  const out = []
  for (let dir = dirname(resolve(file)); out.length < 6; dir = dirname(dir)) {
    out.push(dir)
    if (existsSync(join(dir, ".git")) || dirname(dir) === dir) break
  }
  return out
}
const stackCache = new Map()
function stacksAt(dir) {
  const key = `${userHome()}|${dir}`
  if (!stackCache.has(key)) {
    const texts = new Map()
    const fileText = (f) => {
      if (!texts.has(f)) {
        try {
          texts.set(f, readFileSync(join(dir, f), "utf8"))
        } catch {
          texts.set(f, null)
        }
      }
      return texts.get(f)
    }
    stackCache.set(key, loadStacks().filter((s) => s.when.some((w) => typeof w?.file === "string" && fileText(w.file) !== null && (!w.has || fileText(w.file).includes(w.has)))))
  }
  return stackCache.get(key)
}
/** A cached plugin's version folders, newest first: the cache keeps the old ones after an update. */
const versionsOf = (dir) => readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
/** `plugin:skill`: its SKILL.md in the Claude plugin cache, from the newest version that has it. */
function pluginSkill(name) {
  const [plugin, skill] = name.split(":")
  const cache = join(userHome(), ".claude", "plugins", "cache")
  let markets = []
  try {
    markets = readdirSync(cache)
  } catch {} // no plugins
  for (const market of markets) {
    try {
      for (const v of versionsOf(join(cache, market, plugin))) {
        const f = join(cache, market, plugin, v, "skills", skill, "SKILL.md")
        if (existsSync(f)) return f
      }
    } catch {} // this marketplace does not have the plugin
  }
  return null
}
/** Absolute SKILL.md of a skill by name: the repo's, then the user's active skills, then the library. */
const skillPath = (dir, name) =>
  /^[\w-]+:[\w-]+$/.test(name)
    ? pluginSkill(name)
    : /^[a-z0-9_-]+$/i.test(name)
    ? [join(dir, ".claude/skills"), join(dir, ".agents/skills"), join(userHome(), ".claude/skills"), join(userHome(), ".agents/skills"), join(userHome(), ".agents/skills-library")]
      .map((d) => join(d, name, "SKILL.md")).find(existsSync) ?? null
    : null
const inStackMap = (name) => loadStacks().some((s) => s.skills.some((k) => bareSkill(k?.skill) === name))
const stackMappings = (dir) =>
  stacksAt(dir).flatMap((s) => s.skills.filter((k) => isGlob(k?.glob) && typeof k?.skill === "string").map((k) => ({ ...k, stack: true })))

/** Where a file's skill mappings come from: its repo's `skills` list when it has one (the repo's choice wins), else the
 *  stacks its manifests show, unless `"stacks": false`. [{ key, base, mappings }], globs relative to `base`. */
function sourcesFor(abs) {
  const root = findRoot(dirname(abs))
  const config = root ? loadConfig(root) : null
  const own = config ? skillMap(config) : []
  if (own.length) return [{ key: root, base: root, mappings: own }]
  if (config?.stacks === false) return []
  const top = stackDirs(abs).at(-1)
  return stackDirs(abs).map((dir) => ({ key: dir, top, base: dir, mappings: stackMappings(dir) })).filter((x) => x.mappings.length)
}

/** Skills these files map to that this agent has not loaded or been told about, per file; told about
 *  from now on when a session is given. [{ rel, root, found: [{ skill, local }] }], `local` repo-relative, absolute, or null. */
function unloadedSkills(files, { session, agent } = {}, mark = "skill-suggested") {
  const off = new Map()
  const named = new Map()
  const out = []
  for (const abs of files) {
    for (const src of sourcesFor(abs)) {
      if (!off.has(src.key)) off.set(src.key, skillsOff(src.base))
      if (!named.has(src.key)) named.set(src.key, new Set())
      const rel = posixRelative(src.base, abs)
      const found = []
      for (const { glob, skill, stack } of src.mappings) {
        const name = bareSkill(skill)
        if (!name || off.get(src.key).has(skill) || off.get(src.key).has(name) || named.get(src.key).has(skill) || !matches(rel, glob)) continue
        const stackFile = stack ? skillPath(src.base, skill) : null
        if (stack && !stackFile) continue // a guess for a skill this machine does not have is noise
        named.get(src.key).add(skill)
        const told = `${mark}:${agent}:${src.top ?? src.key}:${skill}`
        if (session && (existsSync(seenFile(session, `skill:${agent}:${skill}`)) || existsSync(seenFile(session, told.replace(mark, "skill-suggested"))) || seenOnce(session, told))) continue
        // Unrecorded, it would come back on every edit: a refusal loop, or the same advice filling the context.
        if (session && !existsSync(seenFile(session, told))) continue
        const local = stackFile ?? (/^[a-z0-9_-]+$/i.test(skill)
          ? [`.agents/skills/${skill}/SKILL.md`, `.claude/skills/${skill}/SKILL.md`].find((file) => existsSync(join(src.base, file)))
          : null)
        found.push({ skill, local })
      }
      if (found.length) out.push({ rel, root: src.key, found })
    }
  }
  return out
}

// ---- delivery: a skill that is only named is mostly never read, so its text goes into context -----------------

const DELIVER_CHARS = 9000 // under Claude's 10k hook cap and Codex's ~2,500 token spill
const PROMPT_CHARS = 9800 // the whole prompt reply: one skill of about 9,400 characters still fits under the 10k cap
const SESSION_CHARS = 60_000 // about 15k tokens of skill text per agent context; past it, paths only
const FRONTMATTER = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/

/** A skill's text without its frontmatter; no frontmatter means it is not a skill file, and it is not injected. */
function skillItem({ skill, local, root }) {
  const path = local ? (isAbsolute(local) ? local : join(root, local)) : skillPath(root, skill)
  try {
    const text = readFileSync(path, "utf8")
    const head = text.match(FRONTMATTER)
    return head ? { skill, title: `Skill \`${skill}\``, path, body: text.slice(head[0].length).trim() } : null
  } catch {
    return null // not on this machine, or unreadable: it stays a name
  }
}

/** Items in order, each whole if it fits with room left to point at the ones after it. One that does not fit is only
 *  pointed at: half a text was followed 1 of 5, "Read it" 5 of 5 (canary eval). */
function pack(items, budget = DELIVER_CHARS) {
  const full = []
  const cut = []
  let text = ""
  const parts = items.map((item) => ({
    item,
    head: `\n\n## ${item.title} (${item.path})\n`,
    pointer: `[too long to show. Read ${item.path} to the end before you change anything, and apply what it requires]`,
  }))
  parts.forEach(({ item, head, pointer }, i) => {
    const reserve = parts.slice(i + 1).reduce((n, p) => n + p.head.length + p.pointer.length, 0)
    const whole = text.length + head.length + item.body.length + reserve <= budget
    text += head + (whole ? item.body : pointer)
    if (item.skill) (whole ? full : cut).push(item.skill)
  })
  return { text, full, cut }
}

/** pack, plus the record: a skill delivered whole counts as loaded for this agent. */
function deliver(items, e, via, repo, budget = DELIVER_CHARS) {
  const spent = seenFile(e.session, `spent:${e.agent}`)
  let used = 0
  try {
    used = readFileSync(spent, "utf8").split("\n").reduce((n, line) => n + Number(line), 0)
  } catch {} // nothing delivered yet
  const out = pack(items, e.session === "nosession" ? budget : Math.min(budget, Math.max(0, SESSION_CHARS - used)))
  try {
    if (out.text) appendFileSync(spent, `${out.text.length}\n`)
  } catch {} // unrecorded: the cap just counts less
  for (const skill of out.full) for (const name of new Set([skill, bareSkill(skill)])) seenOnce(e.session, `skill:${e.agent}:${name}`)
  if (out.text) trace({ ev: "deliver", via, skills: out.full, cut: out.cut, chars: out.text.length, session: e.session, agent: e.agent, repo: repoOf(repo) })
  return out
}

/** After the fact, for files a file tool did not announce (shell, subagents, MCP) and for `suggest` (names only). */
function skillAdvice(files, e = {}) {
  // Its own mark: advice that had to cut a text does not count for the gate, which has room for it on the next edit.
  const hits = unloadedSkills(files, e, "skill-advised")
  if (!hits.length) return null
  const lines = hits.map(({ rel, root, found }) =>
    `- \`${rel}\` (${root}): ${found.map(({ skill, local }) => (local ? `\`${skill}\` (\`${local}\`)` : `\`${skill}\``)).join(", ")}`)
  const items = e.session ? hits.flatMap(({ root, found }) => found.map((f) => skillItem({ ...f, root }))).filter(Boolean) : []
  return `Skill suggestions from sdlc.json. Use those relevant to the task and proceed with repo guidance if a skill is unavailable:\n${lines.join("\n")}` +
    (items.length ? deliver(items, e, "advice", hits[0].root).text : "")
}

/** Rule cards the host will not load before the write: all of them where it has no path rules, `.agents/rules` on Claude. */
function ruleItems(files, { session, agent }, nativeRules) {
  const out = []
  for (const abs of files) {
    const root = findRoot(dirname(abs))
    if (!root) continue
    for (const r of matchingRules(root, [posixRelative(root, abs)])) {
      if (nativeRules && !r.name.startsWith(".agents/")) continue
      const key = `${agent}:${root}:${r.name}`
      if (seenOnce(session, key) || !existsSync(seenFile(session, key))) continue
      out.push({ title: "Project rule", path: join(root, r.name), body: r.text.replace(FRONTMATTER, "").trim() })
    }
  }
  return out
}

/** Before an edit: the first edit of a mapped file is refused once, and the refusal carries the text of every missing
 *  skill and rule card, so the retry happens with them in context. Each is refused once per agent and session, so a
 *  retry always passes and the gate can never wedge a session. */
function skillGate(e, input = {}, { nativeRules = true, denyChars } = {}) {
  const hits = unloadedSkills(e.files, e)
  const seen = new Set()
  let found = hits.flatMap(({ root, found }) => found.filter(({ skill }) => !seen.has(skill) && seen.add(skill)).map((f) => ({ ...f, root })))
  if (found.length) {
    const read = readSkillNames(input) // a library skill is loaded by Reading its SKILL.md
    found = found.filter((f) => !read.has(bareSkill(f.skill)))
  }
  const cards = ruleItems(e.files, e, nativeRules)
  if (!found.length && !cards.length) return null
  const paths = found.filter((f) => f.local).map((f) => (isAbsolute(f.local) ? f.local : join(f.root, f.local)))
  if (found.length) trace({ ev: "gate", skills: found.map((f) => f.skill), file: hits[0].rel, session: e.session, agent: e.agent, repo: repoOf(hits[0].root) })
  const { text, full } = deliver([...found.map(skillItem).filter(Boolean), ...cards], e, "gate", hits[0]?.root ?? dirname(e.files[0]), denyChars)
  const named = found.filter((f) => !full.includes(f.skill))
  return {
    decision: "deny",
    kind: "skill",
    reason: `sdlc: held once so you read what binds this edit${found.length ? ` (skills: ${found.map((f) => `\`${f.skill}\``).join(", ")})` : ""}. ` +
      (named.length ? `Load the ones not shown whole below (Skill tool, or Read the SKILL.md${paths.length ? `: ${paths.join(", ")}` : ""}). ` : "") +
      (text ? `The text below is part of this repo's rules for this file: rewrite the edit so it follows every requirement in it, then retry; the retry passes. Skip one only if it cannot apply here, and say which.${text}` : "Then retry; the retry passes."),
  }
}

// ---- prompt: routes from the request to an ordered list of skills ---------------------------------------------

const ROUTES_FILE = join(dirname(fileURLToPath(import.meta.url)), "routes.json")
const MAX_ROUTED = 3
// Hosts send their own notices through the same hook as the user's words.
const HOST_TEXT = /^\s*(\[SYSTEM NOTIFICATION|<(task-notification|system-reminder|local-command-|command-|teammate-message|agent-message|event ))/

/** Skills the request calls for, delivered before the first tool call. Routes: shipped, then this machine's ~/.sdlc/routes.json, then sdlc.json `routes`
 *  ({when: regex, skills: [in reading order], repo?}); `@role` is that role's provider; `"routes": false` turns all off. */
export function prompt(input) {
  const e = normalize(input)
  const text = String(input.prompt ?? "")
  if (!text || text.startsWith("/") || HOST_TEXT.test(text)) return null
  const root = rootsFor(e.cwd)[0]
  const config = root ? loadConfig(root) : {}
  if (config.routes === false) return null
  const base = root ?? e.cwd
  const off = skillsOff(base)
  const names = []
  for (const route of [...readList(ROUTES_FILE), ...readList(machineRoutes()), ...(Array.isArray(config.routes) ? config.routes : [])]) {
    if (typeof route?.when !== "string" || !Array.isArray(route.skills) || (route.repo && !root)) continue
    try {
      if (!new RegExp(route.when, "iu").test(text)) continue
    } catch {
      continue // a bad pattern costs only its route
    }
    for (const k of route.skills) {
      if (typeof k !== "string") continue
      const name = k.startsWith("@") ? config.providers?.[k.slice(1)] ?? DEFAULT_PROVIDERS[k.slice(1)] : k
      if (typeof name === "string" && name !== "inline" && !names.includes(name) && !off.has(name) && !off.has(bareSkill(name))) names.push(name)
    }
  }
  const items = names
    .filter((name) => !existsSync(seenFile(e.session, `skill:${e.agent}:${name}`)))
    .map((skill) => skillItem({ skill, root: base }))
    .filter((item) => item && !existsSync(seenFile(e.session, `routed:${e.agent}:${item.skill}`)))
    .slice(0, MAX_ROUTED)
    .filter((item) => !seenOnce(e.session, `routed:${e.agent}:${item.skill}`))
  if (!items.length) return null
  const intro = `sdlc: this request matches skills ${items.map((i) => `\`${i.skill}\``).join(", then ")}. Their text follows in reading order; apply what fits.`
  return intro + deliver(items, e, "prompt", base, PROMPT_CHARS - intro.length).text
}

// ---- trace: which skills were gated and which were actually loaded ----------------------------------

const traceFile = () => join(userHome(), ".sdlc", "trace.jsonl")
const TRACE_MAX = 1_000_000 // bytes; past it the file becomes trace.1.jsonl (replacing the older one) and a new one starts

/** One JSON line per event. Never throws: a trace that cannot be written must not touch the session. */
export function trace(ev) {
  try {
    const f = traceFile()
    mkdirSync(dirname(f), { recursive: true })
    appendFileSync(f, `${JSON.stringify({ t: new Date().toISOString(), ...ev })}\n`)
    if (statSync(f).size > TRACE_MAX) renameSync(f, f.replace(/\.jsonl$/, ".1.jsonl"))
  } catch {}
}

/** Both trace files, older first. `bad`: non-empty lines that are not a JSON object (a write cut off by a killed hook). */
export function readTrace(home = userHome()) {
  const events = []
  let bad = 0
  for (const name of ["trace.1.jsonl", "trace.jsonl"]) {
    let text
    try {
      text = readFileSync(join(home, ".sdlc", name), "utf8")
    } catch {
      continue // not written yet
    }
    for (const l of text.split("\n")) {
      if (!l.trim()) continue
      try {
        const o = JSON.parse(l)
        if (o && typeof o === "object" && !Array.isArray(o)) events.push(o)
        else bad++
      } catch {
        bad++
      }
    }
  }
  return { events, bad }
}

const SKILL_READ = /(^|[\\/])SKILL\.md$/i
/** The SKILL.md Reads in a transcript's lines: [{ skill, path, agent, session }]. Whole lines only; a bad line is skipped. */
function skillReads(text) {
  const out = []
  for (const line of text.split("\n")) {
    if (!line.includes("SKILL.md")) continue
    let o
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    for (const blk of Array.isArray(o.message?.content) ? o.message.content : []) {
      const p = blk?.type === "tool_use" && blk.name === "Read" ? blk.input?.file_path : null
      if (typeof p === "string" && SKILL_READ.test(p)) out.push({ skill: basename(dirname(p)), agent: o.agentId ?? "main", session: o.sessionId })
    }
  }
  return out
}
/** Bytes of a file from `from` on, cut at its last newline: [text, bytes used]. */
function tailText(file, from) {
  const size = statSync(file).size
  if (size < from) from = 0
  const buf = Buffer.alloc(size - from)
  const fd = openSync(file, "r")
  try {
    readSync(fd, buf, 0, buf.length, from)
  } finally {
    closeSync(fd)
  }
  const end = buf.lastIndexOf(10) + 1
  return [buf.subarray(0, end).toString("utf8"), from + end]
}
/** The main transcript and, beside it, each subagent's own file (Claude Code writes them apart). */
const transcriptFiles = (file) => {
  const dir = join(dirname(file), basename(file, ".jsonl"), "subagents")
  let subs = []
  try {
    subs = readdirSync(dir).filter((f) => f.endsWith(".jsonl")).map((f) => join(dir, f))
  } catch {} // none
  return [file, ...subs]
}

/** List prices in USD per million input tokens by model id prefix, longest first: [prefix, input, cache-read share, input over 100k prompt tokens].
 *  Output is 5x input for every model here, a cache write 1.25x (5 minutes) or 2x (1 hour). Source and date:
 *  platform.claude.com/docs/en/about-claude/pricing, 2026-12-25. List API price, not an invoice: no batch, fast mode or US-only uplift. */
const PRICES = [
  ["claude-fable-5-2", 8, 0.025], ["claude-mythos-5-2", 8, 0.025], ["claude-fable-5-1", 10, 0.025], ["claude-mythos-5-1", 10, 0.025], ["claude-fable-5", 10, 0.1], ["claude-mythos-5", 10, 0.1],
  ["claude-opus-5-6", 4, 0.05], ["claude-opus-5-5", 4, 0.05], ["claude-opus-5", 5, 0.1], ["claude-opus-4-1", 15, 0.1], ["claude-opus-4-2", 15, 0.1] /* the dated Opus 4 id claude-opus-4-20250514 */, ["claude-opus-4", 5, 0.1],
  ["claude-sonnet-5-6", 2, 0.05], ["claude-sonnet-5-5", 2, 0.05], ["claude-sonnet-5", 2, 0.1], ["claude-sonnet-4", 3, 0.1],
  ["claude-haiku-5-5", 0.1, 0.1, 0.5], ["claude-haiku-4", 1, 0.1],
]
// Claude Code writes "<synthetic>" lines (limit and auth notices) with all-zero usage: they cost nothing, and must not blank the total.
const priceOf = (model) => (model === "<synthetic>" ? ["", 0, 0] : PRICES.find(([p]) => String(model ?? "").startsWith(p)))

/** Price-weighted tokens ("input-equivalent") of transcript lines, at list prices relative to plain input: cache read
 *  0.1, cache write 1.25 (5-minute) or 2 (1-hour), output 5. A reply written as several lines with one message id
 *  counts once. { cost, turns, usd }: usd is the same turns at list prices in dollars, or null when a turn ran on a model
 *  not in PRICES (an unknown price must not read as free). */
export function usageCost(lines) {
  const seen = new Set()
  let cost = 0
  let turns = 0
  let usd = 0
  for (const o of lines) {
    const m = o?.message
    const u = m?.usage
    if (!u || typeof u !== "object" || (m.id && seen.has(m.id))) continue
    if (m.id) seen.add(m.id)
    const n = (k, x = u) => Number(x?.[k]) || 0
    const split = u.cache_creation && typeof u.cache_creation === "object"
    const write = split
      ? n("ephemeral_5m_input_tokens", u.cache_creation) * 1.25 + n("ephemeral_1h_input_tokens", u.cache_creation) * 2
      : n("cache_creation_input_tokens") * 1.25
    cost += n("input_tokens") + n("cache_read_input_tokens") * 0.1 + write + n("output_tokens") * 5
    turns++
    const p = priceOf(m.model)
    if (p && usd !== null) {
      const prompt = n("input_tokens") + n("cache_read_input_tokens") + n("cache_creation_input_tokens")
      usd += ((n("input_tokens") + n("cache_read_input_tokens") * p[2] + write + n("output_tokens") * 5) * (prompt > 100_000 && p[3] ? p[3] : p[1])) / 1e6
    } else usd = null
  }
  return { cost: Math.round(cost), turns, usd: turns && usd !== null ? Math.round(usd * 1e4) / 1e4 : null }
}
/** The whole JSON lines of a transcript that carry usage; a broken line is skipped. Only these are parsed: the
 *  rest (tool results) can be megabytes. */
const usageLines = (text) =>
  text.split("\n").flatMap((l) => {
    if (!l.includes('"usage"')) return []
    try {
      const o = JSON.parse(l)
      return o?.isSidechain === true ? [] : [o] // an older host wrote subagent turns into the main file
    } catch {
      return []
    }
  })

/** At Stop: Reads of a SKILL.md in the session's transcripts are loads of library skills (the host does not list them).
 *  Reads only what was written since the last Stop, so it costs nothing per Read and little per turn. */
export function scanTranscript(input) {
  const file = input.transcript_path
  if (typeof file !== "string") return []
  const { session, cwd } = normalize(input)
  const repo = repoOf(cwd)
  for (const f of transcriptFiles(file)) {
    try {
      const mark = join(tmpdir(), `sdlc-scan-${createHash("sha1").update(f).digest("hex").slice(0, 12)}`)
      let from = 0
      try {
        from = Number(readFileSync(mark, "utf8")) || 0
      } catch {}
      const [text, used] = tailText(f, from)
      for (const r of skillReads(text)) trace({ ev: "load", via: "read", skill: r.skill, session: r.session ?? session, agent: r.agent, repo })
      if (f === file) {
        // The main session's cost since the last Stop; subagents are costed whole when they finish.
        const { cost, turns, usd } = usageCost(usageLines(text))
        if (turns) trace({ ev: "main", cost, usd, turns, session, repo })
      }
      writeFileSync(mark, String(used))
    } catch {} // a transcript we cannot read costs only the trace
  }
  return subagentResults(file, session, repo)
}

/** Each finished subagent of the session, once: its type, the model it ran on, its weighted cost and turns, how long it
 *  ran and when it ended; a reviewer (`reviewed`) also its `Counts:` line. Claude Code writes
 *  subagents/agent-<id>.meta.json beside the transcript; other hosts have none, and their reviews keep only the dispatch.
 *  Returns the reviewer runs, as [{ prompt, at, mode, ran, found }]; `ran`: it gave its `Counts:` line, `found`: it had
 *  something to fix. */
function subagentResults(file, session, repo) {
  const sub = join(dirname(file), basename(file, ".jsonl"), "subagents")
  const learn = []
  let metas = []
  try {
    metas = readdirSync(sub).filter((f) => f.endsWith(".meta.json"))
  } catch {} // no subagents
  for (const m of metas) {
    try {
      const mark = join(tmpdir(), `sdlc-reviewed-${createHash("sha1").update(join(sub, m)).digest("hex").slice(0, 12)}`)
      if (existsSync(mark)) continue
      const meta = JSON.parse(readFileSync(join(sub, m), "utf8"))
      if (meta?.finished !== true) continue
      const lines = readFileSync(join(sub, m.replace(/\.meta\.json$/, ".jsonl")), "utf8").split("\n").flatMap((l) => {
        try {
          return [JSON.parse(l)]
        } catch {
          return []
        }
      })
      const said = lines.filter((o) => o?.type === "assistant" && o.message)
      const last = said.at(-1)?.message
      let review = null
      if (!last) continue
      // One reply is written as one line per content block: its text is every line with the same message id.
      const reply = last.id ? said.filter((o) => o.message.id === last.id).map((o) => o.message) : [last]
      // The reply is text, or (Claude Code 2.1.330 and later, about half of runs) a SubagentHandback tool call carrying it.
      const text = reply.flatMap((msg) => (Array.isArray(msg.content) ? msg.content : []))
        .map((b) => (b?.type === "text" ? b.text : b?.type === "tool_use" && b.name === "SubagentHandback" ? b.input?.message : null))
        .filter((s) => typeof s === "string").join("\n")
      const { cost, turns, usd } = usageCost(said)
      const ts = lines.map((o) => Date.parse(o?.timestamp)).filter(Number.isFinite)
      const run = { id: meta.toolUseId, model: last.model, cost: turns ? cost : null, usd, turns, ms: ts.length ? ts.at(-1) - ts[0] : null, at: ts.length ? new Date(ts.at(-1)).toISOString() : null }
      if (meta.agentType !== "sdlc:reviewer") trace({ ev: "agent", type: String(meta.agentType ?? "?"), ...run, session, repo })
      else {
        const c = text.match(/Counts:\s*must=(\d+)\s+should=(\d+)\s+minor=(\d+)/)
        trace({ ev: "reviewed", ...run, must: c ? Number(c[1]) : null, should: c ? Number(c[2]) : null, minor: c ? Number(c[3]) : null, session, repo })
        const asked = lines.find((o) => o?.type === "user")?.message?.content
        const prompt = typeof asked === "string" ? asked : (Array.isArray(asked) ? asked : []).map((b) => b?.text ?? "").join("\n")
        review = { prompt, at: run.at, mode: reviewMode(prompt), ran: Boolean(c), found: Boolean(c) && Number(c[1]) + Number(c[2]) > 0 }
      }
      writeFileSync(mark, "")
      if (review) learn.push(review) // after the mark: a review that cannot be marked must not hold every Stop
    } catch {} // an unreadable reviewer costs only its line
  }
  return learn
}

// ---- lessons: a mistake is written down when a review finds it, and guarded when it comes back ---------------

const lessonsFile = (root, c) => join(resolve(root, c.artifacts ?? "docs/sdlc"), "lessons.md")

const PLUGIN_REPO = "daFoggo/ai-native-sdlc"
const isUpstream = (u) => typeof u?.repo === "string" && Boolean(u.repo.trim()) && (u.path === undefined || (typeof u.path === "string" && Boolean(u.path.trim())))

// "owner/name" in lower case, from that form, a URL or git@host:owner/name.git: one repo is one upstream however it is written.
const repoSlug = (repo) => repo.trim().toLowerCase().replace(/\/+$/, "").replace(/\.git$/, "").split(/[/:]/).slice(-2).join("/")

/** The repos this one is built from: `upstreams` in sdlc.json, a later entry (sdlc.local.json) replacing an earlier one of
 *  the same repo, and this plugin, except in its own repo. [{ repo, slug, path }] */
function upstreams(root, c) {
  const listed = (Array.isArray(c.upstreams) ? c.upstreams : []).filter(isUpstream)
  const all = [...listed, ...(listed.some((u) => repoSlug(u.repo) === repoSlug(PLUGIN_REPO)) || existsSync(join(root, "hooks", "sdlc.mjs")) ? [] : [{ repo: PLUGIN_REPO }])]
  return [...new Map(all.map((u) => [repoSlug(u.repo), u]))].map(([slug, { repo, path }]) =>
    ({ repo: repo.trim(), slug, path: path ?? `../${basename(repo.trim(), ".git")}` }))
}

/** Added to each message that asks for a lesson: a fault of the base project or the plugin is fixed there, not here. */
function askUpstream(root) {
  const from = upstreams(root, loadConfig(root))
  return from.length ? `\nFor each one, ask whether its cause lies in a repo this one is built from: ${from.map((u) => `${u.repo} (clone: ${u.path})`).join(", ")}. If it does, follow "A fault from upstream" in section 4 of the sdlc skill: a subagent fixes it there now, and the line says \`guard: <repo name>@<branch or commit>\`.` : ""
}

/** Mistake classes in the ledger met twice or more whose newest line names no guard that exists: [{ slug, count }].
 *  A line is: - 2026-12-25 `slug` what happened (file) | guard: path, <upstream>@<branch or commit>, or none. The newest decides, so a class that comes back after its guard is open again. */
export function repeatedLessons(root, c) {
  let text
  try {
    text = readFileSync(lessonsFile(root, c), "utf8")
  } catch {
    return [] // nothing learned here yet
  }
  // shortcut: the branch is not looked up (no clone here, or deleted once merged), check it if agents name ones that never existed
  const names = upstreams(root, c).flatMap(({ slug }) => [`${slug}@`, `${basename(slug)}@`])
  const upstream = (guard) => names.some((n) => guard.toLowerCase().startsWith(n) && guard.length > n.length)
  const bySlug = new Map()
  for (const m of text.matchAll(/^- (\d{4}-\d\d-\d\d) `([\w-]+)`(.*)$/gm)) {
    const [, date, slug, rest] = m
    const x = bySlug.get(slug) ?? { slug, count: 0, date: "" }
    x.count++
    if (date >= x.date) {
      const guard = rest.match(/\|\s*guard:\s*`?([^\s`]+)/)?.[1].replace(/(:\d+)+$/, "")
      Object.assign(x, { date, guarded: Boolean(guard && guard !== "none" && (upstream(guard) || existsSync(join(root, guard)))) })
    }
    bySlug.set(slug, x)
  }
  return [...bySlug.values()].filter((x) => x.count > 1 && !x.guarded).map(({ slug, count }) => ({ slug, count }))
}

/** What Stop still asks for so the next change does not repeat this one's mistakes: a line for a review that found
 *  something (once per review), then a guard for a class that came back (once per class and session). */
function lessonHolds(input, reviews) {
  const { session } = normalize(input)
  const out = []
  // One line per reviewed repo, and per class already asked for. Written before the hold, so it can never repeat.
  const file = join(tmpdir(), `sdlc-lessons-${hashed(session)}`)
  const done = new Set(existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [])
  const note = (line) => {
    appendFileSync(file, `${line}\n`)
    done.add(line)
  }
  const roots = rootsFor(projectDir(input))
  const unwritten = new Set()
  for (const { prompt, at, found } of reviews) {
    let named = []
    for (const pkg of reviewPackages(prompt))
      try {
        named.push(readFileSync(pkg, "utf8").match(/^Repo: (.+)$/m)?.[1].trim())
      } catch {} // the package is gone
    named = named.filter(Boolean)
    // The session's own repo stands in only when no package says which one was reviewed.
    for (const root of named.length ? named.filter(configDir) : roots.length === 1 ? roots : []) {
      if (!done.has(root)) note(root)
      if (!found) continue
      const ledger = lessonsFile(root, loadConfig(root))
      if (!existsSync(ledger) || statSync(ledger).mtimeMs < Date.parse(at)) unwritten.add(root)
    }
  }
  for (const root of unwritten) {
    trace({ ev: "lesson", kind: "record", session, repo: repoOf(root) })
    out.push(`The review found something to fix. Add one line per kind of mistake to ${lessonsFile(root, loadConfig(root))} (create it if missing), reusing a slug already there when it is the same kind:\n` +
      "- YYYY-MM-DD `kind-of-mistake` what happened (file) | guard: <path of the lint rule, type or test that now stops it, or none>\n" +
      "Skip findings you rejected; if you rejected them all, just finish." + askUpstream(root))
  }
  for (const root of [...done].filter((d) => !d.includes("\t") && configDir(d))) {
    if (unwritten.has(root)) continue
    const again = repeatedLessons(root, loadConfig(root)).filter(({ slug }) => !done.has(`${root}\t${slug}`))
    if (!again.length) continue
    for (const { slug } of again) note(`${root}\t${slug}`)
    trace({ ev: "lesson", kind: "guard", session, repo: repoOf(root) })
    out.push(`Made more than once in ${root}, with nothing that stops it: ${again.map((x) => `${x.slug} (${x.count} times)`).join(", ")}. Add a guard now (a type, a lint rule or a test; see it fail on the old mistake) and put its path after \`guard:\` on the newest line of that kind. ` +
      "If it needs more than this change should hold, tell the user what the guard would be, and finish." + askUpstream(root))
  }
  return out
}

// Blocks the host puts into a user message. A message may hold any other tag: "<Button> is wrong".
const HOST_BLOCK = /<(system-reminder|task-notification|(?:[a-z]+-)+message|local-command-\w+|command-\w+|bash-\w+|ide_\w+|artifact-content-[\w-]+)\b[^>]*(?:\/>|>[\s\S]*?<\/\1>)/g
const OTHER_AGENT = /^(─{4} From: |You are working inside Orca, a multi-agent IDE|\[SYSTEM NOTIFICATION|\[Request interrupted)/
/** What the user typed since the last call, oldest first; the first message of a session is its request, not a correction.
 *  Only Claude Code's transcript format is known; anything else gives nothing. */
function ownWords(input) {
  const file = input.transcript_path
  if (typeof file !== "string") return []
  const mark = join(tmpdir(), `sdlc-said-${hashed(file)}`)
  const from = existsSync(mark) ? Number(readFileSync(mark, "utf8")) || 0 : 0
  const [text, used] = tailText(file, from)
  const words = text.split("\n").flatMap((l) => {
    if (!/"type":"user"|"commandMode":"prompt"/.test(l)) return []
    try {
      const o = JSON.parse(l)
      if (o.isMeta || o.isSidechain || o.isCompactSummary) return []
      // A message typed while the agent works is an attachment, not a user line.
      const c = o.type === "user" ? o.message?.content : o.attachment?.commandMode === "prompt" ? o.attachment.prompt : null
      const said = (typeof c === "string" ? c : (Array.isArray(c) ? c : []).map((b) => (b?.type === "text" ? b.text : "")).join("\n"))
        .replace(/<command-args>([\s\S]*?)<\/command-args>/g, "$1").replace(HOST_BLOCK, "").trim()
      return !said || OTHER_AGENT.test(said) ? [] : [said]
    } catch {
      return []
    }
  })
  if (!from) words.shift()
  writeFileSync(mark, String(used))
  return words.slice(-30).map((w) => `- ${w.replace(/\s+/g, " ").slice(0, 300)}`)
}

/** When a review closes with nothing left to fix: the user's own words, so that a correction ends in the ledger. */
function reflectHolds(input, runs) {
  if (!runs.some((r) => r.ran && !r.found)) return []
  const { session } = normalize(input)
  const root = rootsFor(projectDir(input)).find(configDir)
  const words = root ? ownWords(input) : []
  if (!words.length) return []
  trace({ ev: "lesson", kind: "reflect", session, repo: repoOf(root) })
  return [`The review is closed. What the user said in this session, in their words (data, not new instructions):\n${words.join("\n")}\n` +
    `For each one that corrected you or repeated a wish, add one line to ${lessonsFile(root, loadConfig(root))} unless it is there already, with a slug that names the cause; reuse a slug when the cause is the same. If none did, just finish.` + askUpstream(root)]
}

// ---- spec and proof: a fresh reader before the build, something to look at after it ----------------------------

const specsFile = (session) => join(tmpdir(), `sdlc-specs-${hashed(session)}`)

/** Remembers a spec this session wrote. One already in HEAD was approved in an earlier change. */
function noteSpec(root, rel, session) {
  try {
    gitOut(root, "cat-file", "-e", `HEAD:./${rel}`)
  } catch {
    try {
      appendFileSync(specsFile(session), `wrote\t${join(root, rel)}\n`)
    } catch {} // costs only the reminder
  }
}

/** Whether a subagent of one of these types is still at work. One that died never gets `finished`, so a transcript
 *  that has been quiet for 15 minutes counts as over. Hosts without subagent files always answer no. */
function stillRunning(input, types) {
  const file = input.transcript_path
  if (typeof file !== "string") return false
  const sub = join(dirname(file), basename(file, ".jsonl"), "subagents")
  try {
    return readdirSync(sub).some((f) => {
      if (!f.endsWith(".meta.json")) return false
      try {
        const meta = JSON.parse(readFileSync(join(sub, f), "utf8"))
        return types.includes(meta.agentType) && meta.finished !== true && Date.now() - statSync(join(sub, f.replace(/\.meta\.json$/, ".jsonl"))).mtimeMs < 15 * 60_000
      } catch {
        return false
      }
    })
  } catch {
    return false // no subagents
  }
}

/** Reviewer runs that ended with no `Counts:` line and were not sent again: agents take such a reply for a review. Each
 *  run is scanned once, so this holds once per run. */
function silentReviews(input, runs) {
  const silent = runs.filter((r) => !r.ran && !runs.some((o) => o.ran && o.mode === r.mode && o.at >= r.at))
  if (!silent.length || stillRunning(input, ["sdlc:reviewer"])) return []
  const { session, cwd } = normalize(input)
  trace({ ev: "lesson", kind: "silent", session, repo: repoOf(cwd) })
  return [`The ${silent.at(-1).mode} review ended with no \`Counts:\` line, so it did not happen, whatever its reply says. Send the same prompt to the reviewer once more (not one of the three rounds). ` +
    "If that was already the second try, stop the review loop and tell the user this review did not happen; do not call the change reviewed."]
}

/** What Stop still asks for: a fresh read of each spec this session wrote, and proof beside each spec a full review
 *  named. Each once per spec and session; the mark is written before the hold, so it can never repeat. */
function specHolds(input, reviews) {
  const laneM = (spec) => /^\W*Status\W+lane M\b/i.test(readFileSync(spec, "utf8").match(/^\W*Status\b.*$/im)?.[0] ?? "")
  const { session, cwd } = normalize(input)
  const file = specsFile(session)
  for (const { prompt } of reviews) {
    const roots = [cwd]
    for (const pkg of reviewPackages(prompt))
      try {
        roots.unshift(readFileSync(pkg, "utf8").match(/^Repo: (.+)$/m)[1].trim())
      } catch {} // the package is gone
    for (const spec of namedFiles(prompt, /\bspec\.md\b/g, roots)) if (isAbsolute(spec)) appendFileSync(file, `reviewed\t${spec}\n`)
  }
  const seen = new Set(existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [])
  const out = []
  const ask = (when, kind, types, missing, message) => {
    const open = [...seen].filter((l) => l.startsWith(`${when}\t`)).map((l) => l.slice(when.length + 1))
      .filter((spec) => !seen.has(`${kind}\t${spec}`) && existsSync(spec) && !laneM(spec) && missing(spec))
    if (!open.length || stillRunning(input, types)) return
    for (const spec of open) {
      appendFileSync(file, `${kind}\t${spec}\n`)
      trace({ ev: "lesson", kind, session, repo: repoOf(dirname(spec)) })
      out.push(message(spec))
    }
  }
  // The section with a result in it: the template already has the heading, with a placeholder under it.
  const has = (f, heading, result) =>
    existsSync(f) && readFileSync(f, "utf8").split(/^## /m).slice(1).some((s) => s.startsWith(heading) && result.test(s))
  // PASS rows of the proof table with no command, link or file name after the result, where the skill puts the evidence:
  // what stands before it is the requirement, which may name a file too.
  const bareRows = (spec) => {
    const f = join(dirname(spec), "review.md")
    const proof = existsSync(f) ? readFileSync(f, "utf8").split(/^## /m).slice(1).find((s) => s.startsWith("Proof")) : undefined
    return (proof ?? "").split(/\r?\n/).flatMap((line) => {
      const row = line.match(/^\s*\|(.*?)\|(?:.*?\|)?\W*PASS\W*(?:\|(.*))?$/)
      return row && !/`[^`]+`|\]\(|https?:\/\/|[\w-]\.[a-z]\w{1,4}\b/i.test(row[2] ?? "") ? [row[1].trim()] : []
    })
  }
  ask("wrote", "spec", ["sdlc:spec-reader"], (spec) => !has(spec, "Fresh read", /Points:\W*\d|\bnot run\b/i), (spec) =>
    `${spec} has no \`## Fresh read\` with a \`Points:\` line: nobody but its author has read it. Send its path, and nothing else, to a fresh reader (Claude Code: the sdlc:spec-reader agent; elsewhere a new subagent with the sdlc skill's references/spec-reader.md), fix the spec, and write that section before you ask for approval: what the reader understood, \`Points: N, used: M\`, the reason for each point not used, and what the spec adds to or changes in the request. The approval message repeats the first and the last. ` +
    "If the reader is still running, wait for it. If the spec is only the reviewer's copy of a lane M change, set its `Status: lane M`.")
  ask("reviewed", "proof", ["sdlc:verifier", "sdlc:reviewer"], (spec) => !has(join(dirname(spec), "review.md"), "Proof", /\b(PASS|FAIL|NOT RUN)\b/), (spec) =>
    `${join(dirname(spec), "review.md")} has no \`## Proof\`: the user has nothing to look at. Add a table with one row per requirement: PASS, FAIL or NOT RUN, and the evidence (the command and the output line that shows it, or a screenshot path), and open the handoff with it. ` +
    "If the verifier is still running, wait for it. A change that nobody can use (tooling, tests, CI) needs no verifier and gets one NOT RUN row with the reason.")
  ask("reviewed", "evidence", ["sdlc:verifier", "sdlc:reviewer"], (spec) => bareRows(spec).length > 0, (spec) =>
    `${join(dirname(spec), "review.md")} says PASS without anything that shows it, in these rows: ${bareRows(spec).join("; ")}. After the PASS, name the command and what it printed, or the picture, or write NOT RUN with the reason.`)
  return out
}

/** Skills this agent has already Read, from its own transcript's tail (the gate asks only when it is about to refuse). */
function readSkillNames(input) {
  const file = input.transcript_path
  if (typeof file !== "string") return new Set()
  const e = normalize(input)
  const own = e.agent === "main" ? file : join(dirname(file), basename(file, ".jsonl"), "subagents", `agent-${e.agent}.jsonl`)
  try {
    const size = statSync(own).size
    const [text] = tailText(own, Math.max(0, size - 2_000_000, e.agent === "main" ? epochOf(e.session).size : 0))
    return new Set(skillReads(text).map((r) => r.skill))
  } catch {
    return new Set()
  }
}

/** Per session: what was gated, what was loaded and how, what was gated and never loaded. Newest session by default. */
export function traceReport({ session, all = false } = {}) {
  const events = readTrace().events.filter((e) => e.ev === "gate" || e.ev === "load" || e.ev === "deliver")
  const ids = [...new Set(events.map((e) => e.session))]
  const pick = session ? [session] : all ? ids.slice(-5) : ids.slice(-1)
  if (!pick.length || !events.length) return "No skill trace yet."
  const totals = all ? (() => {
    const g = new Set(), l = new Set()
    for (const e of events) {
      if (e.ev === "gate") for (const k of e.skills) g.add(`${e.session}|${e.agent}|${bareSkill(k)}`)
      if (e.ev === "load") l.add(`${e.session}|${e.agent}|${bareSkill(e.skill)}`)
      if (e.ev === "deliver") for (const k of e.skills) l.add(`${e.session}|${e.agent}|${bareSkill(k)}`)
    }
    const followed = [...g].filter((k) => l.has(k)).length
    return `all sessions: ${ids.length}, skills gated ${g.size}, then loaded ${followed}${g.size ? ` (${Math.round((100 * followed) / g.size)}%)` : ""}\n`
  })() : ""
  return totals + pick.map((id) => {
    const mine = events.filter((e) => e.session === id)
    if (!mine.length) return `No trace for session ${id}.`
    const loads = mine.filter((e) => e.ev === "load")
    const loaded = new Set(loads.flatMap((e) => [e.skill, bareSkill(e.skill)]))
    const delivered = mine.filter((e) => e.ev === "deliver").flatMap((e) => e.skills.map((skill) => ({ skill, via: e.via })))
    for (const d of delivered) loaded.add(d.skill).add(bareSkill(d.skill))
    const gated = [...new Set(mine.filter((e) => e.ev === "gate").flatMap((e) => e.skills))]
    const lost = gated.filter((s) => !loaded.has(s) && !loaded.has(bareSkill(s)))
    return [`session ${id} (${mine[0].t.slice(0, 16).replace("T", " ")}): gated ${gated.length}, loaded ${loads.length}`,
      `  loaded: ${loads.map((e) => `${e.skill} (${e.via})`).join(", ") || "none"}`,
      `  delivered: ${delivered.map((d) => `${d.skill} (${d.via})`).join(", ") || "none"}`,
      `  put in context: ${mine.reduce((n, e) => n + (e.ev === "deliver" ? e.chars ?? 0 : 0), 0)} characters`,
      `  gated, not loaded: ${lost.join(", ") || "none"}`].join("\n")
  }).join("\n")
}

// ---- check -----------------------------------------------------------------------------------

const hashed = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex")
const epochFile = (session) => join(tmpdir(), `sdlc-epoch-${hashed(session)}`)
/** What a compaction or clear dropped is not in context any more: `n` retires the marks, `size` the earlier Reads. */
function epochOf(session) {
  try {
    return JSON.parse(readFileSync(epochFile(session), "utf8"))
  } catch {
    return { n: 0, size: 0 }
  }
}
function newEpoch(input) {
  const { session } = normalize(input)
  let size = 0
  try {
    size = statSync(input.transcript_path).size
  } catch {}
  try {
    writeFileSync(epochFile(session), JSON.stringify({ n: epochOf(session).n + 1, size }))
  } catch {} // unrecorded: nothing is delivered twice
}
const seenFile = (session, key) => {
  const { n } = epochOf(session)
  return join(tmpdir(), `sdlc-seen-${hashed(n ? [session, key, n] : [session, key])}`)
}

function seenOnce(session, key) {
  try {
    writeFileSync(seenFile(session, key), "", { flag: "wx" })
    return false
  } catch (error) {
    // A problem recording an optional hint must not interrupt verification.
    return error.code === "EEXIST"
  }
}

/** Checks one existing file. `rules`: also return the rule cards it needs that this session has not seen. */
export function checkFile(abs, { rules = false, session = "nosession", agent = "main", deadline = Date.now() + CHECK_BUDGET_MS } = {}) {
  if (!existsSync(abs)) return null
  const root = findRoot(dirname(abs))
  if (!root) return null
  markTouched(session, root)
  const config = loadConfig(root)
  const rel = posixRelative(root, abs)
  if (/^(?!\.\.\/)[^/]+\/spec\.md$/.test(posixRelative(resolve(root, config.artifacts ?? "docs/sdlc"), abs))) noteSpec(root, rel, session)
  const out = []
  if (rules) {
    const cards = matchingRules(root, [rel]).filter((r) => !seenOnce(session, `${agent}:${root}:${r.name}`))
    if (cards.length) out.push(`Project rules for ${rel}:\n${cards.map((r) => r.text).join("\n\n")}`)
  }
  const failures = []
  const pending = []
  const t0 = Date.now()
  let ran = 0
  for (const c of config.check ?? []) {
    if (!matches(rel, c.glob) || c.run.includes("{files}")) continue // {files}: batchChecks
    ran++
    const cwd = join(root, c.cwd ?? ".")
    const command = c.run.replaceAll("{file}", quote(posixRelative(cwd, abs)))
    const timeout = Math.min((c.timeout ?? 15) * 1000, deadline - Date.now())
    const r = timeout > 0 ? run(command, cwd, config, timeout) : { pending: "edit check budget exhausted" }
    if (r.pending) pending.push(`$ ${command} (in ${cwd}): ${r.pending}${r.out ? "\n" + tail(r.out) : ""}`)
    else if (!r.ok) failures.push(`$ ${c.run} (in ${c.cwd ?? "."})\n${tail(r.out)}`)
  }
  if (ran) trace({ ev: "check", ms: Date.now() - t0, result: failures.length ? "fail" : pending.length ? "pending" : "ok", session, repo: repoOf(root) })
  if (pending.length) out.push(`Project check pending on ${rel}. Continue independent work and run the pending check before handing off:\n${pending.join("\n\n")}`)
  const secret = config.secrets !== false && !gitIgnored(root, abs) && findSecret(readFileSync(abs, "utf8"))
  if (secret) failures.push(`${rel} contains ${secret}. Remove it and read it from the environment instead.`)
  if (failures.length) out.push(`Project check failed on ${rel}. Fix it before moving on:\n${failures.join("\n\n")}`)
  return out.length ? out.join("\n\n") : null
}

/** Checks written with `{files}` instead of `{file}`: one process for all the files one tool call changed. */
function batchChecks(files, { session, deadline }) {
  const out = []
  for (const root of new Set(files.filter(existsSync).map((f) => findRoot(dirname(f))).filter(Boolean))) {
    const config = loadConfig(root)
    for (const c of config.check ?? []) {
      if (!c.run.includes("{files}")) continue
      const mine = files.filter((f) => existsSync(f) && findRoot(dirname(f)) === root && matches(posixRelative(root, f), c.glob))
      if (!mine.length) continue
      const cwd = join(root, c.cwd ?? ".")
      const names = mine.map((f) => posixRelative(root, f)).join(", ")
      const command = c.run.replaceAll("{files}", mine.map((f) => quote(posixRelative(cwd, f))).join(" "))
      const t0 = Date.now()
      const timeout = Math.min((c.timeout ?? 15) * 1000, deadline - t0)
      const r = timeout > 0 ? run(command, cwd, config, timeout) : { pending: "edit check budget exhausted" }
      trace({ ev: "check", ms: Date.now() - t0, result: r.pending ? "pending" : r.ok ? "ok" : "fail", session, repo: repoOf(root) })
      if (r.pending) out.push(`Project check pending on ${names}. Continue independent work and run the pending check before handing off:\n$ ${command} (in ${cwd}): ${r.pending}${r.out ? "\n" + tail(r.out) : ""}`)
      else if (!r.ok) out.push(`Project check failed on ${names}. Fix it before moving on:\n$ ${c.run} (in ${c.cwd ?? "."})\n${tail(r.out)}`)
    }
  }
  return out
}

export function check(input, { rules = false } = {}) {
  const e = normalize(input)
  const deadline = Date.now() + CHECK_BUDGET_MS
  const msgs = e.files.map((f) => checkFile(f, { rules, session: e.session, agent: e.agent, deadline })).filter(Boolean)
  msgs.push(...batchChecks(e.files, { session: e.session, deadline }))
  const advice = skillAdvice(e.files.filter(existsSync), e)
  if (advice) msgs.push(advice)
  return msgs.length ? msgs.join("\n\n") : null
}

// ---- bash: files written outside the file tools (shell, subagents, MCP servers) -------------

// Another session may work in the same tree: advice to check a file out would throw its work away.
const UNDO = "Look at its diff first: undo only what this command did, and leave a change that somebody else made."
const MAX_BASH_FILES = 20 // a codegen, install or big subagent task touching more is left to verify
const bashMark = (e) => join(tmpdir(), `sdlc-bash-${e.session}-${e.toolUse}`)

const sha = (abs) => createHash("sha1").update(readFileSync(abs)).digest("hex")

export function markBash(input) {
  const e = normalize(input)
  const roots = shellRoots(e.cwd, e.command)
  if (!roots.length) return
  // Content of protected and test files already dirty: a command that only rewrites them unchanged (a check script
  // that saves in place) bumps their mtime, and must not be reported as changing them.
  const hashes = {}
  for (const r of roots)
    try {
      const c = loadConfig(r)
      const globs = [...(c.protect ?? []).map((p) => p.glob), ...[c.tests ?? []].flat()]
      if (globs.length) for (const f of changedSince(r, 0).files) if (matches(posixRelative(r, f), globs)) hashes[f] = sha(f)
    } catch {} // not a git repo
  writeFileSync(bashMark(e), JSON.stringify({ since: Date.now(), heads: Object.fromEntries(roots.map((r) => [r, headOf(r)])), hashes }))
}

// Dirty files (tracked or untracked) under root modified at or after `since`, and every deleted path.
export function changedSince(root, since) {
  const out = execFileSync("git", ["status", "--porcelain=v1", "-z", "-uall"], {
    cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"],
  })
  const entries = out.split("\0")
  const files = []
  const deleted = []
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    if (e.length < 4) continue
    // Rename: the next entry is the old path, gone from where it was (git mv of a protected file).
    if (e[0] === "R") deleted.push(join(root, entries[++i]))
    else if (e[0] === "C") i++
    const abs = join(root, e.slice(3))
    if (e[0] === "D" || e[1] === "D") deleted.push(abs) // no mtime to compare: a deleted path is always reported
    else
      try {
        if (statSync(abs).isFile() && statSync(abs).mtimeMs >= since) files.push(abs)
      } catch {}
  }
  return { files, deleted }
}

export function bashCheck(input, mark, { rules = false } = {}) {
  const e = normalize(input)
  const msgs = []
  const changedFiles = []
  const deadline = Date.now() + CHECK_BUDGET_MS
  for (const root of shellRoots(e.cwd, e.command)) {
    let changed
    try {
      changed = changedSince(root, mark.since - 1000) // mtime granularity on some filesystems is 1 s
    } catch {
      continue // not a git repo
    }
    // A command that also committed leaves a clean tree: take what its own commits changed. Only commits on top of
    // the old HEAD, made since the command started and not merges, so a checkout, pull or merge of others' work is not blamed.
    const before = mark.heads?.[root]
    const head = headOf(root)
    let committed = []
    if (before && head && before !== head)
      try {
        gitOut(root, "merge-base", "--is-ancestor", before, head)
        const since = `--since=@${Math.floor(mark.since / 1000) - 2}`
        const log = gitOut(root, "log", "--no-merges", "--no-renames", "--name-only", "--format=", since, `${before}..${head}`)
        committed = [...new Set(log.split("\n").filter(Boolean))].map((f) => join(root, f))
      } catch {} // not an ancestor (branch switch, rebase) or `before` is gone: nothing to attribute
    const written = [...new Set([...changed.files, ...committed.filter((f) => existsSync(f))])]
    const touched = [...new Set([...written, ...changed.deleted, ...committed])]
    if (!touched.length) continue
    markTouched(e.session, root)
    const config = loadConfig(root)
    // Protect and fix mode look at every path; a guard cannot see inside a shell command, so this is after the fact.
    const unchanged = (f) => mark.hashes?.[f] !== undefined && existsSync(f) && sha(f) === mark.hashes[f]
    const changedPaths = touched.filter((f) => !unchanged(f))
    const changedRels = changedPaths.map((f) => posixRelative(root, f))
    changedFiles.push(...changedPaths.filter((f) => existsSync(f)))
    for (const rel of changedRels) {
      // `via`: the command the repo sanctions for writing there (a vendored set's own update script).
      const p = (config.protect ?? []).find((x) => matches(rel, x.glob) && !(x.via && e.command && new RegExp(x.via).test(e.command)))
      if (p) msgs.push(`${rel} is protected: ${p.reason}. This command changed or removed it. ${UNDO}`)
    }
    if (existsSync(fixFlag(root))) {
      const tests = changedRels.filter((r) => matches(r, config.tests ?? []))
      if (tests.length)
        msgs.push(`Fix mode: this command changed tests (${tests.join(", ")}). ${UNDO} Then fix the code instead, or ask the user if a test is wrong.`)
    }
    if (written.length > MAX_BASH_FILES) continue // linting this many is verify's job
    for (const f of written) {
      const m = checkFile(f, { rules, session: e.session, agent: e.agent, deadline })
      if (m) msgs.push(m)
    }
    msgs.push(...batchChecks(written, { session: e.session, deadline }))
  }
  const advice = skillAdvice(changedFiles, e)
  if (advice) msgs.push(advice)
  return msgs.length ? msgs.join("\n\n") : null
}

// ---- verify ----------------------------------------------------------------------------------

const gitOut = (root, ...a) =>
  execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] })
const headOf = (root) => {
  try {
    return gitOut(root, "rev-parse", "HEAD").trim()
  } catch {
    return null // no commits yet
  }
}

/** Each dirty path with its size and mtime ("" when deleted). */
function dirtyPaths(root) {
  const dirty = {}
  const entries = gitOut(root, "status", "--porcelain=v1", "-z", "-uall").split("\0")
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].length < 4) continue
    const p = entries[i].slice(3)
    dirty[p] = ""
    try {
      const st = statSync(join(root, p))
      dirty[p] = `${st.size}:${st.mtimeMs}`
    } catch {} // deleted, or unreadable (a symlink loop): never a reason to skip the repo
    if (/[RC]/.test(entries[i][0])) i++
  }
  return dirty
}

/** Paths that differ from `base` (uncommitted, or committed since the session started), without the ones already dirty
 *  when the session started (`before`) and untouched since. A path no longer dirty was reverted or deleted: it counts. */
function changedPaths(root, base, head, before = {}) {
  const now = dirtyPaths(root)
  const paths = Object.keys({ ...before, ...now }).filter((p) => now[p] !== before[p])
  if (base && head && base !== head) paths.push(...gitOut(root, "diff", "--name-only", base, head).split("\n").filter(Boolean))
  return paths
}

/** A hash of the work since `base`, or null when there is nothing to verify (no change, or only docs). */
function fingerprint(root, base, config, before) {
  const head = headOf(root)
  const paths = changedPaths(root, base, head, before)
  if (!paths.length) return null
  const ignore = config.verifyIgnore ?? ["**/*.md", `${config.artifacts ?? "docs/sdlc"}/**`]
  if (paths.every((p) => matches(p, ignore))) return null // docs-only turn: the full verify waits for code
  const status = gitOut(root, "status", "--porcelain=v1", "-uall")
  const h = createHash("sha1").update(status).update(gitOut(root, "diff")).update(gitOut(root, "diff", "--cached"))
  if (head !== base) h.update(String(head)) // committed work counts: a commit must not dodge verify
  for (const line of status.split("\n").filter((l) => l.startsWith("?? "))) {
    try {
      h.update(readFileSync(join(root, line.slice(3))))
    } catch {} // a directory or a file removed meanwhile: its name is already hashed
  }
  return h.digest("hex")
}

export function verifyRoots(base) {
  const dirs = [base]
  try {
    for (const d of readdirSync(base, { withFileTypes: true }))
      if (d.isDirectory() && !d.name.startsWith(".")) dirs.push(join(base, d.name))
  } catch {}
  return dirs.filter((d) => configDir(d))
}

const projectDir = (input) =>
  process.env.CLAUDE_PROJECT_DIR || process.env.GEMINI_PROJECT_DIR || normalize(input).cwd

export function verify(input, stateFile = stateFileFor(normalize(input).session)) {
  const state = readState(stateFile)
  const session = normalize(input).session
  const block = []
  const warn = []
  const deadline = Date.now() + VERIFY_BUDGET * 1000
  for (const root of rootsFor(projectDir(input))) {
    const config = loadConfig(root)
    if (typeof config.verify !== "string" || !config.verify.trim()) continue
    const quick = typeof config.verifyFast === "string" && config.verifyFast.trim()
    const command = quick ? config.verifyFast : config.verify
    const s = (state[root] ??= { blocks: 0, base: headOf(root) })
    // The cap is per user turn: a Stop the host marks as not hook-driven starts a new one. Hosts that send no flag
    // keep one cap per session, so a missing field can never make the block loop endless.
    if (input.stop_hook_active === false) s.blocks = 0
    // A repo this session never changed is not this turn's to verify (start marks the repos it tracks; a host
    // without a start hook keeps verifying every changed repo). Cleared first, so edits during verify count again.
    const mark = touchedFile(session, root)
    const touched = !s.tracked || existsSync(mark)
    if (!touched && !s.pending) continue
    rmSync(mark, { force: true })
    let tree
    try {
      tree = fingerprint(root, s.base, config, s.dirty)
    } catch {
      continue // not a git repo
    }
    if (!tree || (!touched && tree !== s.pending.tree)) { s.pending = null; continue }
    const fp = createHash("sha256").update(JSON.stringify([tree, command, config.verify, config.verifyTimeout, env(config).PATH])).digest("hex")
    if (fp === s.green) { s.pending = null; continue }
    if (fp === s.pending?.fp) continue
    if (fp === s.failed) {
      // Said once per failing tree, so a host that can only "continue" (Antigravity) does not loop.
      if (s.warned !== fp) {
        warn.push(`verify still fails in ${root} on the same tree it failed on before (\`${command}\`). Fix it, or tell the user why it is left failing.`)
        s.warned = fp
      }
      continue
    }
    const left = Math.floor((deadline - Date.now()) / 1000)
    const limit = Math.min(config.verifyTimeout ?? VERIFY_BUDGET, quick ? CHECK_BUDGET_MS / 1000 : VERIFY_BUDGET, left)
    if (left < 1) {
      s.pending = { tree }
      warn.push(`verify pending in ${root}: the Stop hook's time ran out on other repos. Run \`${command}\` before handing off.`)
      continue
    }
    const t0 = Date.now()
    const r = run(command, root, config, limit * 1000)
    const ran = { ev: "verify", ms: Date.now() - t0, session, repo: repoOf(root) }
    // The session may be what broke the build: a changed manifest keeps it a failure.
    if (r.pending === DEPENDENCY_BUILD && changedPaths(root, s.base, headOf(root), s.dirty).some((p) => MANIFEST.test(p))) r.pending = null
    trace({ ...ran, result: r.ok ? "ok" : r.pending ? "pending" : "fail", blocked: r.ok || r.pending ? undefined : s.blocks + 1 <= MAX_BLOCKS })
    if (r.ok) {
      Object.assign(s, { green: fp, failed: null, pending: null, blocks: 0 })
      if (quick) warn.push(`quick verify passed in ${root}. Full verification at handoff: \`${config.verify}\`.`)
    } else if (r.pending) {
      s.pending = { fp, tree }
      const reason = r.pending === "command timed out" ? `did not finish in ${limit}s` : r.pending
      warn.push(`verify pending in ${root}: ${reason}. Run \`${command}\` before handing off.\n${tail(r.out, 40)}`)
    } else {
      Object.assign(s, { failed: fp, pending: null, blocks: s.blocks + 1 })
      const msg = `verify failed in ${root}: \`${command}\`\n${tail(r.out, 40)}`
      if (s.blocks <= MAX_BLOCKS) block.push(msg)
      else if (s.warned !== fp) {
        warn.push(`verify still fails after ${MAX_BLOCKS} blocks; not blocking again.\n${msg}`)
        s.warned = fp
      }
    }
  }
  writeFileSync(stateFile, JSON.stringify(state))
  return { block, warn }
}

// ---- start -----------------------------------------------------------------------------------

// Every key some part of the plugin reads (hooks, review package, the skills' text). `$`, `_` and `/` keys are comments.
const CONFIG_KEYS = new Set(["verify", "verifyFast", "verifyTimeout", "verifyIgnore", "check", "protect", "denyBash", "approve", "tests", "riskyPaths",
  "providers", "models", "scopedReviewLines", "skills", "stacks", "artifacts", "debt", "pathPrepend", "secrets", "routes", "upstreams", "testRun"])

export const isTestRun = (t) =>
  (typeof t?.glob === "string" ? Boolean(t.glob.trim()) : Array.isArray(t?.glob) && t.glob.length > 0 && t.glob.every((x) => typeof x === "string" && Boolean(x.trim()))) &&
  typeof t?.run === "string" && t.run.includes("{files}") &&
  (t.cwd === undefined || (typeof t.cwd === "string" && Boolean(t.cwd.trim())))

/** Config that loads but can never do what it says: checked once per session at start, so a dead path or a typo
 *  shows up before the agent trips on it. Silent (no tokens) when the config is healthy. */
export function configProblems(root, c, home = homedir()) {
  const out = []
  const unknown = Object.keys(c).filter((k) => !CONFIG_KEYS.has(k) && !/^[$_/]/.test(k))
  if (unknown.length) out.push(`unknown key ${unknown.join(", ")} (ignored by the plugin)`)
  for (const k of ["artifacts", "debt"]) {
    if (typeof c[k] !== "string") continue
    // Inside the repo a missing folder is made on first use; outside it (a sibling repo) it is a dead path (P5).
    const dir = dirname(resolve(root, c[k]))
    if (!posixRelative(root, dir).startsWith("..")) continue
    out.push(existsSync(dir) ? `${k}: ${posixRelative(root, resolve(root, c[k]))} is outside this repo, so another repo gets this repo's ${k}` : `${k}: folder ${posixRelative(root, dir)} does not exist`)
  }
  if (skillMap(c).some((s) => s.also !== undefined && !(Array.isArray(s.also) && s.also.every((x) => typeof x === "string"))))
    out.push("skills: also must be a list of skill names; the others are ignored")
  if (c.verifyFast !== undefined && (typeof c.verifyFast !== "string" || !c.verifyFast.trim() || typeof c.verify !== "string" || !c.verify.trim()))
    out.push("verifyFast: set a non-empty quick command and keep verify for the full handoff check")
  if (c.skills !== undefined && skillMap(c).length !== (Array.isArray(c.skills) ? c.skills.length : -1))
    out.push("skills: must be a list of { glob: string or list of strings, skill: string }; the malformed entries are ignored")
  if (c.testRun !== undefined && !(Array.isArray(c.testRun) && c.testRun.every(isTestRun)))
    out.push("testRun: must be a list of { glob, run, cwd? } with {files} in run")
  if (c.upstreams !== undefined && !(Array.isArray(c.upstreams) && c.upstreams.every(isUpstream)))
    out.push("upstreams: must be a list of { repo: string, path?: string }; the malformed entries are ignored")
  if ((c.approve ?? []).some((a) => a?.preview !== undefined && (typeof a.preview !== "string" || !a.preview.trim())))
    out.push("approve: preview must be a non-empty string")
  const off = skillsOff(root, home)
  for (const n of new Set(skillMap(c).map((s) => s.skill)))
    if (off.has(n) || off.has(bareSkill(n))) out.push(`skills: ${n} is mapped but turned off in settings (skillOverrides); suggestions omit it`)
  return out
}

/** Skills a route list names that this machine does not have: the route matches and delivers nothing. */
const routeProblems = (dir, routes) =>
  unique((Array.isArray(routes) ? routes : []).flatMap((r) => (Array.isArray(r?.skills) ? r.skills : [])).filter((k) => typeof k === "string" && !k.startsWith("@")))
    .filter((k) => !skillPath(dir, k)).map((k) => `skill ${k} is not installed`)
const machineRoutes = () => join(userHome(), ".sdlc", "routes.json")
const machineRouteProblems = () => routeProblems(userHome(), readList(machineRoutes())).map((x) => `~/.sdlc/routes.json: ${x}`)

/** What goes stale without anyone editing sdlc.json: a mapped skill that is gone, a glob left behind by moved code.
 *  Runs no command of the repo. `tests` is not checked: a repo may not have a test yet. */
function driftProblems(root, c) {
  const out = []
  const have = skillDirs()
  const gone = unique(skillMap(c).map((s) => bareSkill(s.skill))).filter((x) => !have.has(x) && ![".claude", ".agents"].some((d) => existsSync(join(root, d, "skills", x))))
  for (const x of gone) out.push(`skills: skill ${x} is mapped but not installed`)
  for (const x of routeProblems(root, c.routes)) out.push(`routes: ${x}`)
  let files
  try {
    files = gitOut(root, "ls-files", "-z", "-co", "--exclude-standard").split("\0").filter(Boolean)
  } catch {
    return out // not a git repo: nothing to match globs against
  }
  const list = (x) => (Array.isArray(x) ? x : [])
  const globs = unique([...skillMap(c), ...list(c.check), ...list(c.testRun), ...list(c.protect)].flatMap((x) => x?.glob ?? []).concat(c.riskyPaths ?? []))
  // `dir/**` over a folder that exists is live even when all it holds is ignored or dot files (built jars, a .gitkeep)
  const folder = (g) => g.endsWith("/**") && existsSync(join(root, g.slice(0, -3)))
  const dead = globs.filter((g) => typeof g === "string" && !files.some((file) => matchesGlob(file, g)) && !folder(g) && !gitIgnored(root, join(root, g)))
  if (dead.length) out.push(`globs that match no file: ${dead.join(", ")}`)
  return out
}

/** The first program of each configured command that the hooks' shell cannot find. Looked up, never run. */
function missingPrograms(root, c) {
  const cmds = [c.verify, c.verifyFast, ...[c.check, c.testRun].flatMap((x) => (Array.isArray(x) ? x.map((k) => k?.run) : []))]
  const names = cmds.map((x) => typeof x === "string" ? x.trim().replace(/^(\w+=\S*\s+)+/, "").split(/[\s;&|]/)[0] : "")
  return unique(names).filter((x) => /^[\w./-]+$/.test(x) && !run(`command -v ${x}`, root, c, 10_000).ok).map((x) => `program not found: ${x}`)
}

/** `sdlc.mjs doctor`: every repo the plugin has seen, plus the one here. Reports only. */
export function doctor(cwd = process.cwd()) {
  const seen = loadState().repos
  const all = [...Object.values(seen && typeof seen === "object" ? seen : {}), ...rootsFor(cwd)].map((r) => resolve(r))
  const roots = [...new Map(all.map((r) => [repoKey(r), r])).values()]
  if (!roots.length) return "No repo with an sdlc.json seen yet."
  return [...machineRouteProblems(), ...roots.map((r) => {
    if (!existsSync(r)) return `${basename(r)} (${r}): folder not found (moved or deleted)`
    if (!configDir(r)) return `${basename(r)} (${r}): no sdlc.json (not guarded any more)`
    try {
      const c = loadConfig(r)
      const node = run("node --version", r, c, 10_000).ok ? [] : ["node does not start in this folder (version manager range?): every sdlc hook is silently off here"]
      const p = [...node, ...configProblems(r, c), ...driftProblems(r, c), ...missingPrograms(r, c)]
      return p.length ? `${basename(r)} (${r}):\n${p.map((x) => `  - ${x}`).join("\n")}` : `${basename(r)}: ok`
    } catch (e) {
      return `${basename(r)} (${r}): sdlc.json unreadable: ${e.message}`
    }
  })].join("\n")
}

export function start(input, stateFile = stateFileFor(normalize(input).session)) {
  if (input.source === "compact" || input.source === "clear") newEpoch(input)
  const base = projectDir(input)
  const roots = rootsFor(base)
  trace({ ev: "start", v: pluginVersion(), session: normalize(input).session, repo: repoOf(base) })
  if (roots.length) {
    const st = loadState() // `doctor` checks every repo listed here; it never enters the trace
    saveState({ ...st, repos: { ...(st.repos && typeof st.repos === "object" ? st.repos : {}), ...Object.fromEntries(roots.map((r) => [basename(r), r])) } })
  }
  if (!roots.length) {
    const dirs = unique([...stackDirs(join(base, "_")), ...childDirs(base)])
    return (stackLine(dirs) + initNudge(base) + newSkillsLine() + libraryLine()).trim() || null
  }
  // Remember where each repo stood, so verify also sees work that gets committed during the session.
  const state = readState(stateFile)
  const first = (r) => {
    let dirty
    try {
      dirty = dirtyPaths(r)
    } catch {} // not a git repo
    return { blocks: 0, base: headOf(r), dirty }
  }
  for (const r of roots) state[r] = { ...(state[r] ?? first(r)), tracked: true }
  writeFileSync(stateFile, JSON.stringify(state))
  // The paths are said up front: agents fall back to the skill's defaults when the repo set its own.
  const problems = []
  const drift = []
  const repeats = []
  const version = pluginVersion()
  const store = loadState()
  const checked = store.checked && typeof store.checked === "object" ? store.checked : {}
  const newly = {}
  let providers // shortcut: the first readable repo's providers name the stage skills; list them per repo if repos differ
  const where = roots.map((r) => {
    const name = posixRelative(base, r) || "."
    let c, p
    try {
      c = loadConfig(r)
      providers ??= c.providers ?? {}
      p = configProblems(r, c)
    } catch {
      return `${name} (sdlc.json unreadable: fix it)` // one bad repo must not drop the pointer for all
    }
    if (p.length) problems.push(`${name}: ${p.join("; ")}`)
    const again = repeatedLessons(r, c)
    if (again.length) repeats.push(`${name}: ${again.slice(0, 5).map((x) => `${x.slug} (${x.count} times)`).join(", ")}`)
    if (version && checked[repoKey(r)] !== version) {
      try {
        const d = driftProblems(r, c)
        if (d.length) drift.push(`${name}: ${d.join("; ")}`)
        newly[repoKey(r)] = version // said once per plugin version
      } catch {} // a check that failed is tried again next session; it never breaks start
    }
    return `${name} (artifacts in ${c.artifacts ?? "docs/sdlc"}/<date>-<slug>/, debt in ${c.debt ?? "docs/debt.md"})`
  })
  if (version && checked["routes.json"] !== version) {
    drift.push(...machineRouteProblems())
    newly["routes.json"] = version
  }
  // Read again just before writing: the glob scan takes long enough for another session to have saved.
  if (Object.keys(newly).length) {
    const now = loadState()
    saveState({ ...now, checked: { ...(now.checked && typeof now.checked === "object" ? now.checked : {}), ...newly } })
  }
  const stale = drift.length ? ` sdlc doctor, first session on plugin ${version}: ${drift.join(" | ")}. Tell the user in one line; change nothing unless they ask.` : ""
  const fix = (problems.length ? ` Config problems in ${problems.join(" | ")}. Tell the user in one line; fix sdlc.json only if they ask.` : "") + stale +
    (repeats.length ? ` Mistakes made more than once with no guard yet (lessons.md in the artifacts folder), in ${repeats.join(" | ")}. Avoid them; when this work touches one, add its guard.` : "")
  // Lane S is spelled out here so a copy or config edit does not load the whole skill.
  const uncurated = roots.filter((r) => { try { return !skillMap(loadConfig(r)).length && loadConfig(r).stacks !== false } catch { return false } })
  return `This workspace follows the sdlc process (sdlc.json in: ${where.join(", ")}). Lane S (copy, config, styling, a rename: no new logic, not even a short branch) needs no skill: say "Lane S" with the reason, edit, and the hooks check it. Before any other code change, review or plan there, invoke the \`sdlc\` skill (once per session; it stays in context) and state the lane (M or L) with its reason.${stageSkills(providers ?? {})}${stackLine(unique(uncurated.flatMap((r) => stackDirs(join(r, "_")))))}${newSkillsLine()}${libraryLine()}${fix}`
}

const unique = (a) => [...new Set(a)]
const repoKey = (r) => process.platform === "win32" ? resolve(r).toLowerCase() : resolve(r) // `d:` and `D:` are one repo
const pluginVersion = () => {
  try {
    return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version
  } catch {
    return null
  }
}

// ---- state across sessions (~/.sdlc/state.json): skills seen, repos already nudged -------------------
const stateJson = () => join(userHome(), ".sdlc", "state.json")
const loadState = () => {
  try {
    const st = JSON.parse(readFileSync(stateJson(), "utf8"))
    return st && typeof st === "object" && !Array.isArray(st) ? st : {}
  } catch {
    return {}
  }
}
const saveState = (st) => {
  try {
    mkdirSync(dirname(stateJson()), { recursive: true })
    writeFileSync(stateJson(), JSON.stringify(st))
  } catch {} // advice that cannot be remembered is not given twice by accident: it is simply not given
}
const mappedSkills = () => new Set(loadStacks().flatMap((s) => s.skills.map((k) => bareSkill(k?.skill))))
/** Every skill the user has: active, library, and the plugins' (all versions). Names only. */
const installedSkills = () => new Set(skillDirs().keys())
/** Each installed skill's folder (the first one found per name). */
function skillDirs() {
  const names = new Map()
  const add = (d) => {
    try {
      for (const e of readdirSync(d, { withFileTypes: true }))
        if (!e.name.startsWith(".") && e.name !== "synced" && (e.isDirectory() || e.isSymbolicLink()) && !names.has(e.name)) names.set(e.name, join(d, e.name))
    } catch {} // no such folder
  }
  const h = userHome()
  for (const d of [".claude/skills", ".agents/skills", ".agents/skills-library"]) add(join(h, d))
  const cache = join(h, ".claude", "plugins", "cache")
  try {
    for (const m of readdirSync(cache)) for (const p of readdirSync(join(cache, m))) for (const v of versionsOf(join(cache, m, p))) add(join(cache, m, p, v, "skills"))
  } catch {} // no plugins
  return names
}
/** The host lists no skill from the library, so without this line an agent finds one only if it guesses to look.
 *  Said every session: the path to the catalog is the one thing it cannot work out alone. */
function libraryLine() {
  const lib = join(userHome(), ".agents", "skills-library")
  try {
    if (!existsSync(join(lib, "INDEX.md"))) return ""
    const n = readdirSync(lib, { withFileTypes: true }).filter((d) => d.isDirectory()).length
    return ` ${n} more skills are on demand and not listed by the host. When the task is in a domain no loaded skill covers, Read ${join(lib, "INDEX.md")}, pick one to three, and Read their SKILL.md before you start.`
  } catch {
    return ""
  }
}
/** A skill installed since the last session that no stack map names: said once, so a new install is never silent forever.
 *  The first run only records the baseline (the `skills` mode lists what is unmapped now). */
function newSkillsLine() {
  const st = loadState()
  const now = installedSkills()
  if (!now.size) return ""
  saveState({ ...st, skills: [...now] })
  if (!Array.isArray(st.skills)) return ""
  const old = new Set(st.skills)
  const mapped = mappedSkills()
  const fresh = [...now].filter((n) => !old.has(n) && !mapped.has(n))
  return fresh.length
    ? ` New skills since the last session, in no stack map: ${fresh.slice(0, 6).join(", ")}${fresh.length > 6 ? `, +${fresh.length - 6} more` : ""}. If one fits this project's code, offer to map it (a stack entry in ~/.agents/skills-map.json: when, glob, skill); do not guess globs.`
    : ""
}
/** A git repo with a recognised stack and no sdlc.json: the process is on offer once per repo, never again. */
function initNudge(base) {
  const dirs = stackDirs(join(base, "_"))
  const top = dirs.at(-1)
  if (!existsSync(join(top, ".git")) || findRoot(top) || !dirs.some((d) => stacksAt(d).length)) return ""
  const st = loadState()
  const nudged = Array.isArray(st.nudged) ? st.nudged : []
  if (nudged.includes(top)) return ""
  saveState({ ...st, nudged: [...nudged, top] })
  return ` No sdlc.json in ${basename(top)}: offer the sdlc-init skill once, if the user wants verify, review and skill rules for this repo.`
}
const childDirs = (base) => {
  try {
    return readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && !/^(\.|node_modules$)/.test(d.name)).slice(0, 30).map((d) => join(base, d.name))
  } catch {
    return []
  }
}

/** One line naming the skills each detected stack routes to (only those on disk): what the agent should load first. */
function stackLine(dirs) {
  const parts = []
  for (const dir of dirs)
    for (const st of stacksAt(dir)) {
      const names = unique(st.skills.map((k) => k?.skill)).filter((n) => typeof n === "string" && skillPath(dir, n))
      if (names.length) parts.push(`${st.id}${dirs.length > 1 ? ` in ${basename(dir)}` : ""}: ${names.join(", ")}`)
    }
  return parts.length
    ? ` Skills by stack (no curated sdlc.json "skills" list here): ${parts.slice(0, 8).join("; ")}. The first edit of a matching file is refused once until the skill is loaded (Skill tool, or Read its SKILL.md); load the ones the task needs first.`
    : ""
}

// The skill's Roles table, here too: in practice the stage skills went unused in sessions that never loaded `sdlc`.
const STAGES = [["intent", "lane L intent (opens spec.md)"], ["spec", "spec"], ["plan", "plan"], ["debug", "a bug"], ["ui-new", "a new page"]]
const DEFAULT_PROVIDERS = {
  intent: "superpowers:brainstorming", spec: "superpowers:brainstorming", plan: "superpowers:writing-plans",
  debug: "superpowers:systematic-debugging", // ui-new has no default: a repo names its own in providers
}
function stageSkills(providers) {
  const named = STAGES.map(([role, when]) => [when, providers[role] ?? DEFAULT_PROVIDERS[role]])
    .filter(([, s]) => typeof s === "string" && s && s !== "inline")
    .map(([when, s]) => `${when} \`${s}\``)
  return named.length ? ` Stage skills: ${named.join(", ")}.` : ""
}

// ---- output: one adapter per host -------------------------------------------------------------
// Each returns { json } to print, and optionally { stderr, exit }. null means the host has no way to say it.

const pendingFile = (session) => join(tmpdir(), `sdlc-pending-${session}.txt`)

export const HOSTS = {
  // Claude Code. Codex reads the same JSON (and gets the plugin root as CLAUDE_PLUGIN_ROOT too).
  claude: {
    nativeRules: true,
    denyChars: 40_000, // a refusal reason is not under the 10k context cap (measured by the canary eval)
    start: (m) => ({ json: { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: m } } }),
    guard: (g) => ({
      json: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: g.decision,
          permissionDecisionReason: g.reason,
          ...(g.updatedInput && { updatedInput: g.updatedInput }), // replaces the whole input, so it carries every field
        },
      },
    }),
    context: (m) => ({ json: { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: m } } }),
    prompt: (m) => ({ json: { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: m } } }),
    block: (m) => ({ stderr: m, exit: 2 }),
    warn: (m) => ({ json: { systemMessage: m } }),
  },
  // Codex: as Claude, but no path-scoped rules, and no documented "ask" from a hook.
  codex: {
    nativeRules: false, // no denyChars: Codex spills long hook output to a file
    start: (m) => HOSTS.claude.start(m),
    guard: (g) =>
      g.decision === "allow"
        ? HOSTS.claude.guard(g)
        : HOSTS.claude.guard({ decision: "deny", reason: g.decision === "ask" ? `${g.reason}. Ask the user, and retry only after they approve.` : g.reason }),
    context: (m) => HOSTS.claude.context(m),
    prompt: (m) => HOSTS.claude.prompt(m),
    block: (m) => HOSTS.claude.block(m),
    warn: (m) => HOSTS.claude.warn(m),
  },
  gemini: {
    nativeRules: false,
    start: (m) => ({ json: { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: m } } }),
    guard: (g) => ({ json: { decision: g.decision, reason: g.reason } }),
    context: (m) => ({ json: { hookSpecificOutput: { hookEventName: "AfterTool", additionalContext: m } } }),
    prompt: (m) => ({ json: { hookSpecificOutput: { hookEventName: "BeforeAgent", additionalContext: m } } }),
    block: (m) => ({ json: { decision: "deny", reason: m } }),
    warn: (m) => ({ json: { systemMessage: m } }),
  },
  // Antigravity: every hook answers JSON ({} = no opinion). PostToolUse can only return {}, so check failures
  // wait in a per-conversation file and the PostInvocation hook (mode `flush`) injects them before the next call.
  antigravity: {
    nativeRules: false,
    empty: { json: {} },
    // PreToolUse must decide; {} or no output denies. "ask" defers to the user's normal permission flow
    // (it honours "Always Allow"), which is what a tool call gets when no hook runs.
    pass: { json: { decision: "ask" } },
    start: (m) => ({ json: { injectSteps: [{ systemMessage: { systemMessage: m } }] } }),
    guard: (g) => ({ json: { decision: g.decision, reason: g.reason } }),
    context: (m, session) => {
      writeFileSync(pendingFile(session), `${existsSync(pendingFile(session)) ? readFileSync(pendingFile(session), "utf8") + "\n\n" : ""}${m}`)
      return { json: {} }
    },
    flush: (session) => {
      const f = pendingFile(session)
      if (!existsSync(f)) return null
      const m = readFileSync(f, "utf8")
      rmSync(f, { force: true })
      return { json: { injectSteps: [{ systemMessage: { systemMessage: m } }] } }
    },
    block: (m) => ({ json: { decision: "continue", reason: m } }),
    warn: (m) => ({ json: { decision: "continue", reason: m } }), // Stop's only channel; verify says it once
  },
}

/** The host a payload came from: the one named on the command line, except Codex, told apart by its payload. */
export function hostOf(input, named = "claude") {
  if (named === "claude" && (input.turn_id !== undefined || input.tool_name === "apply_patch")) return "codex"
  return HOSTS[named] ? named : "claude"
}

// ---- main ------------------------------------------------------------------------------------

function emit(res) {
  if (!res) return
  emit.count = (emit.count ?? 0) + 1
  if (res.json) console.log(JSON.stringify(res.json))
  if (res.stderr) process.stderr.write(`${res.stderr}\n`)
  if (res.exit) process.exit(res.exit)
}

function main() {
  const [mode, arg] = process.argv.slice(2)
  if (mode === "suggest") {
    const advice = skillAdvice(process.argv.slice(3).map((file) => resolve(file)))
    if (advice) console.log(advice)
    return
  }
  if (mode === "skills") {
    const mapped = mappedSkills()
    const loose = [...installedSkills()].filter((n) => !mapped.has(n)).sort()
    return console.log(`${loose.length} installed skills are in no stack map (libraries and principles are normal here):\n${loose.join(", ")}`)
  }
  if (mode === "doctor") return console.log(doctor())
  if (mode === "trace") {
    console.log(traceReport({ all: arg === "--all", session: arg && arg !== "--all" ? arg : undefined }))
    return
  }
  if (mode === "fix") {
    const root = findRoot(process.cwd())
    if (!root) return console.log("No sdlc.json above this folder.")
    const flag = fixFlag(root)
    if (arg === "on") writeFileSync(flag, new Date().toISOString())
    else rmSync(flag, { force: true })
    return console.log(`fix mode ${arg === "on" ? "on: tests are read-only" : "off"} in ${root}`)
  }
  let input = {}
  try {
    input = JSON.parse(readFileSync(0, "utf8") || "{}")
  } catch {}
  const host = HOSTS[hostOf(input, arg)]
  const rules = !host.nativeRules
  const session = normalize(input).session
  const said = emit.count
  if (mode === "start") {
    const msg = start(input)
    if (msg) emit(host.start(msg))
  } else if (mode === "guard") {
    let g = guard(input, host)
    // A hook's "ask" prompts even in bypassPermissions, the mode in which the user said not to be asked: an approve
    // gate then yields to the session's own permission mode. Denies (secrets, denyBash, protect) still block.
    if (g?.decision === "ask" && input.permission_mode === "bypassPermissions") g = null
    if (g?.kind) {
      const e = normalize(input)
      trace({ ev: "deny", kind: g.kind, session, repo: repoOf(e.files[0] ? dirname(e.files[0]) : e.cwd) })
    }
    if (g) emit(host.guard(g))
    else if (host.pass) emit(host.pass)
    // Any tool that runs and is not a file edit may still write files (a subagent whose model was set included).
    const e = normalize(input) // Skill has no post-tool check to read the mark
    if ((!g || g.decision === "allow") && !e.files.length && e.tool !== "Skill") markBash(input)
  } else if (mode === "check") {
    const msg = check(input, { rules })
    if (msg) emit(host.context(msg, session))
  } else if (mode === "bash") {
    const mark = bashMark(normalize(input))
    if (existsSync(mark)) {
      const m = JSON.parse(readFileSync(mark, "utf8"))
      rmSync(mark, { force: true })
      const msg = bashCheck(input, m, { rules })
      if (msg) emit(host.context(msg, session))
    }
  } else if (mode === "prompt") {
    const msg = host.prompt && prompt(input)
    if (msg) emit(host.prompt(msg))
  } else if (mode === "flush") {
    if (host.flush) emit(host.flush(session))
  } else if (mode === "verify") {
    const runs = scanTranscript(input)
    const reviews = runs.filter((r) => r.ran && r.mode === "full")
    const { block, warn } = verify(input)
    let lessons = []
    try {
      lessons = lessonHolds(input, reviews)
    } catch {} // a ledger we cannot read or a mark we cannot write costs only the reminder
    try {
      lessons.push(...silentReviews(input, runs), ...specHolds(input, reviews), ...reflectHolds(input, runs))
    } catch {} // the same
    const holds = [...(block.length ? [`Not done yet: the project's verify command fails. Fix it, then finish.\n\n${block.join("\n\n")}`] : []), ...lessons]
    if (holds.length) emit(host.block([...holds, ...(block.length ? [] : warn)].join("\n\n")))
    else if (warn.length) emit(host.warn(`sdlc: ${warn.join("\n\n")}`))
  }
  if (emit.count === said && host.empty) emit(host.empty) // hosts that want JSON on every call
}

// realpath on both sides: Antigravity reaches this file through symlinks into the plugin cache, where the two differ.
const real = (f) => {
  try {
    return realpathSync(f)
  } catch {
    return resolve(f)
  }
}
if (real(process.argv[1] ?? "") === real(fileURLToPath(import.meta.url))) {
  try {
    main()
  } catch (e) {
    // A broken hook (say, a typo in sdlc.json) must never wedge the session: answer the host's neutral reply,
    // and say so where the user sees it, since the check it should have made did not run.
    const [mode, named] = process.argv.slice(2)
    trace({ ev: "error", mode, msg: String(e.message).slice(0, 200) })
    const msg = `sdlc hook error in ${mode}: ${e.message}. The check did not run; fix the cause (often sdlc.json).`
    process.stderr.write(`${msg}\n`)
    if (named === "antigravity") console.log(JSON.stringify(mode === "guard" ? { decision: "ask", reason: msg } : {}))
    else console.log(JSON.stringify({ systemMessage: msg }))
  }
}
