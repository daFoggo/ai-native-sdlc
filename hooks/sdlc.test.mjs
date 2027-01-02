import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { basename, dirname, join, relative } from "node:path"
import { after, test } from "node:test"
import { fileURLToPath } from "node:url"

import { HOSTS, check, checkFile, configProblems, findSecret, guard, hostOf, markTouched, normalize, readTrace, scanTranscript, start, traceReport, usageCost, verify } from "./sdlc.mjs"

const SCRIPT = fileURLToPath(new URL("./sdlc.mjs", import.meta.url))

// Every repo of this run lives under one folder, removed at the end, so parent-folder tests see only their own.
const BASE = mkdtempSync(join(tmpdir(), "sdlc-suite-"))
after(() => rmSync(BASE, { recursive: true, force: true }))
process.env.SDLC_HOME = join(BASE, "home0") // trace and state files of the suite never reach the real home

function repo(config, dir = ".claude", parent = BASE) {
  const root = mkdtempSync(join(parent, "repo-"))
  mkdirSync(join(root, dir))
  writeFileSync(join(root, dir, "sdlc.json"), JSON.stringify(config))
  execFileSync("git", ["init", "-q"], { cwd: root })
  return root
}

const edit = (root, rel, extra = {}) => ({ tool_name: "Edit", tool_input: { file_path: join(root, rel), ...extra }, cwd: root })
const reason = (g) => g?.reason ?? null
const fixture = (name, cwd, host = "codex") =>
  JSON.parse(readFileSync(new URL(`./fixtures/${host}/${name}`, import.meta.url), "utf8").replaceAll("__CWD__", JSON.stringify(cwd).slice(1, -1))) // escaped: a Windows path has "\"

const bash = process.platform === "win32"
  ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"],
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs")]
    .filter(Boolean).map((dir) => join(dir, "Git", "bin", "bash.exe")).find(existsSync) ?? "bash"
  : "bash"

test("Windows hooks select Git Bash and preserve a custom PATH prefix", { skip: process.platform !== "win32" }, (t) => {
  if (bash === "bash") {
    t.skip("standard Git Bash installation unavailable")
    return
  }

  const root = repo({ check: [{ glob: "*.ts", run: "command -v diff >/dev/null && command -v cmp >/dev/null" }] })
  writeFileSync(join(root, "a.ts"), "")
  assert.equal(check(edit(root, "a.ts")), null)

  const prefix = join(BASE, "sdlc custom bin")
  mkdirSync(prefix)
  const prefixed = repo({
    pathPrepend: [prefix],
    check: [{ glob: "*.ts", run: '[[ ":$PATH:" == *"/sdlc custom bin:"* ]]' }],
  })
  writeFileSync(join(prefixed, "a.ts"), "")
  assert.equal(check(edit(prefixed, "a.ts")), null)
})

test("Windows retries Git Bash once if the configured Bash cannot launch", { skip: process.platform !== "win32" }, (t) => {
  if (bash === "bash") {
    t.skip("standard Git Bash installation unavailable")
    return
  }
  const invalid = mkdtempSync(join(BASE, "invalid-bash-"))
  writeFileSync(join(invalid, "bash.exe"), "invalid executable")
  const cmd = "echo run >> counts; exit 1"
  const root = repo({ pathPrepend: [invalid], check: [{ glob: "*.ts", run: cmd }] })
  writeFileSync(join(root, "a.ts"), "")
  assert.match(check(edit(root, "a.ts")), /Project check failed/)
  assert.equal(readFileSync(join(root, "counts"), "utf8").trim(), "run")
})

test("Windows does not retry a started command that reports a WSL error", { skip: process.platform !== "win32" }, () => {
  const diagnostic = "WSL (16 - Relay) ERROR: CreateProcessCommon:881: execvpe(/bin/bash) failed"
  const root = repo({ check: [{ glob: "*.ts", run: `echo run >> counts; echo '${diagnostic}' >&2; exit 1` }] })
  writeFileSync(join(root, "a.ts"), "")
  assert.match(check(edit(root, "a.ts")), /Project check pending/)
  assert.equal(readFileSync(join(root, "counts"), "utf8").trim(), "run")
})

test("guard denies protected paths and allows the rest", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }] })
  assert.match(reason(guard(edit(root, "vendor/a.ts"))), /protected: vendored/)
  assert.equal(guard(edit(root, "src/a.ts")), null)
})

test("guard does nothing outside an opted-in repo", () => {
  const dir = mkdtempSync(join(tmpdir(), "sdlc-none-"))
  assert.equal(guard(edit(dir, "a.ts")), null)
  assert.equal(guard({ tool_name: "Bash", tool_input: { command: "rm -rf x" }, cwd: dir }), null)
})

test("guard bans shell commands, also from a parent folder of several repos", () => {
  const root = repo({}, ".claude", mkdtempSync(join(BASE, "parent-")))
  writeFileSync(join(root, ".claude", "sdlc.json"), JSON.stringify({ denyBash: [{ pattern: "shadcn(@\\S+)? add https://hairlineui", reason: "use pnpm hairline" }] }))
  const bash = (cwd) => reason(guard({ tool_name: "Bash", tool_input: { command: "cd x && pnpm dlx shadcn@latest add https://hairlineui.com/r/a" }, cwd }))
  assert.match(bash(root), /use pnpm hairline/)
  assert.match(bash(join(root, "..")), /use pnpm hairline/)
  assert.equal(guard({ tool_name: "Bash", tool_input: { command: "pnpm check" }, cwd: root }), null)
})

test("a banned command only mentioned in quotes or a heredoc passes; one a shell runs is still banned", () => {
  const root = repo({ denyBash: [{ pattern: "pnpm\\s+add\\s+(?!-D)", reason: "use expo install" }] })
  const run = (command) => guard({ tool_name: "Bash", tool_input: { command }, cwd: root })
  for (const ok of [
    "grep -rn 'pnpm add lodash' docs",
    'git commit -m "docs: never pnpm add x"',
    "python3 - <<'EOF'\nprint('pnpm add x')\nEOF\npnpm check",
    "pnpm add -D jest",
  ])
    assert.equal(run(ok), null, ok)
  for (const bad of [
    "pnpm add lodash",
    'cd app && pnpm add "lodash"',
    "bash -c 'pnpm add lodash'",
    'sh -lc "cd x && pnpm add y"',
    "ssh box 'pnpm add y'",
    'eval "pnpm add y"',
    "bash <<'EOF'\npnpm add y\nEOF",
  ])
    assert.match(reason(run(bad)), /use expo install/, bad)
})

test("fix mode makes tests read-only until it is switched off", () => {
  const root = repo({ tests: ["**/*.test.ts"] })
  const fix = (arg) => execFileSync("node", [SCRIPT, "fix", arg], { cwd: root, encoding: "utf8" })
  assert.equal(guard(edit(root, "src/a.test.ts")), null)
  fix("on")
  assert.match(reason(guard(edit(root, "src/a.test.ts"))), /Fix mode/)
  assert.equal(guard(edit(root, "src/a.ts")), null)
  fix("off")
  assert.equal(guard(edit(root, "src/a.test.ts")), null)
})

test("check is silent on pass and reports the failing command's output", () => {
  const root = repo({
    check: [
      { glob: "**/*.ts", run: "test -f {file}" },
      { glob: "bad/**", cwd: "bad", run: "echo lint says no about {file}; exit 1" },
    ],
  })
  mkdirSync(join(root, "bad"))
  writeFileSync(join(root, "ok.ts"), "")
  writeFileSync(join(root, "bad", "x y.ts"), "")
  assert.equal(check(edit(root, "ok.ts")), null)
  // {file} is relative to the check's cwd and quoted, so paths with spaces survive.
  assert.match(check(edit(root, "bad/x y.ts")), /lint says no about x y\.ts/)
})

test("verify blocks once per tree state, skips a green or clean tree, and stops blocking after 3", () => {
  const root = repo({ verify: "test ! -f broken" })
  const state = join(mkdtempSync(join(tmpdir(), "sdlc-state-")), "s.json")
  const stop = () => verify({ cwd: root }, state)
  process.env.CLAUDE_PROJECT_DIR = root
  try {
    assert.deepEqual(stop(), { block: [], warn: [] }) // only .claude/ untracked: verify runs and passes
    writeFileSync(join(root, "a.ts"), "1")
    assert.deepEqual(stop().block, []) // passes
    writeFileSync(join(root, "broken"), "1")
    assert.equal(stop().block.length, 1) // fails: block
    assert.equal(stop().block.length, 0) // same state: already reported
    for (const n of [2, 3]) {
      writeFileSync(join(root, "broken"), String(n))
      assert.equal(stop().block.length, 1)
    }
    writeFileSync(join(root, "broken"), "4")
    const r = stop()
    assert.equal(r.block.length, 0)
    assert.equal(r.warn.length, 1) // fourth failure: warn, never block forever
    // A new user turn (the host says this Stop is not a hook-driven continuation) gets its three blocks back.
    writeFileSync(join(root, "broken"), "5")
    assert.equal(verify({ cwd: root, stop_hook_active: false }, state).block.length, 1)
  } finally {
    delete process.env.CLAUDE_PROJECT_DIR
  }
})

test("hook output: guard denies through JSON, verify blocks with exit 2", () => {
  const root = repo({ protect: [{ glob: "v/**", reason: "vendored" }], verify: "exit 1" })
  const g = spawnSync("node", [SCRIPT, "guard"], { input: JSON.stringify(edit(root, "v/a.ts")), encoding: "utf8" })
  assert.equal(JSON.parse(g.stdout).hookSpecificOutput.permissionDecision, "deny")
  writeFileSync(join(root, "a.ts"), "")
  const v = spawnSync("node", [SCRIPT, "verify"], {
    input: JSON.stringify({ session_id: `t${process.pid}`, cwd: root }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
  })
  assert.equal(v.status, 2)
  assert.match(v.stderr, /verify failed/)
})

test("start points Claude at the sdlc skill only in opted-in workspaces", () => {
  const root = repo({})
  assert.match(start({ cwd: root }), /invoke the `sdlc` skill/)
  assert.match(start({ cwd: join(root, "..") }), /sdlc/) // a parent folder of repos
  assert.equal(start({ cwd: mkdtempSync(join(tmpdir(), "sdlc-none-")) }), null)
})

test("start names the stage skills, so they are known before the sdlc skill loads; sdlc.json overrides them", () => {
  const m = start({ cwd: repo({}) })
  assert.match(m, /superpowers:brainstorming/)
  assert.match(m, /superpowers:writing-plans/)
  assert.match(m, /superpowers:systematic-debugging/)
  assert.doesNotMatch(m, /hallmark|new page/) // ui-new has no default
  const own = start({ cwd: repo({ providers: { debug: "my-debug", plan: "inline", "ui-new": "my-ui" } }) })
  assert.match(own, /`my-debug`/)
  assert.match(own, /a new page `my-ui`/)
  assert.doesNotMatch(own, /writing-plans/)
})

test("start names where artifacts and debt go, from sdlc.json or the defaults", () => {
  assert.match(start({ cwd: repo({}) }), /artifacts in docs\/sdlc\/<date>-<slug>\/, debt in docs\/debt\.md/)
  const own = start({ cwd: repo({ artifacts: "plans", debt: "TODO.md" }) })
  assert.match(own, /artifacts in plans\/<date>-<slug>\/, debt in TODO\.md/)
  // A parent of several repos: each gets its own paths, and one broken sdlc.json does not silence the rest.
  const parent = mkdtempSync(join(tmpdir(), "sdlc-multi-"))
  repo({ artifacts: "plans" }, ".claude", parent)
  writeFileSync(join(repo({}, ".claude", parent), ".claude", "sdlc.json"), "{bad")
  const m = start({ cwd: parent })
  assert.match(m, /invoke the `sdlc` skill/)
  assert.match(m, /artifacts in plans\//)
  assert.match(m, /sdlc\.json unreadable/)
})

test("start reports config that can never work (pilot P3, P5); a healthy config adds nothing", () => {
  const ok = repo({ artifacts: "plans", debt: "TODO.md", skills: [{ glob: "**", skill: "a" }] })
  assert.doesNotMatch(start({ cwd: ok }), /Config problems/)
  // A list of globs is a valid entry (a web repo maps one skill to two apps); 0.5.6 called it malformed.
  const list = repo({ skills: [{ glob: ["a/**", "b/**"], skill: "c" }] })
  assert.doesNotMatch(start({ cwd: list }), /Config problems/)
  assert.match(execFileSync("node", [SCRIPT, "suggest", "b/x.ts"], { cwd: list, encoding: "utf8" }), /`c`/)
  // P5: debt in a renamed sibling folder; the `map` key 0.9.0 dropped; a key typo the hooks would ignore silently.
  const bad = repo({ debt: "../gone/docs/debt.md", artifacts: "../nope/work", map: "docs/map", denybash: [], $schema: "x" })
  const m = start({ cwd: bad })
  assert.match(m, /Config problems in /)
  assert.match(m, /debt: folder \.\.\/gone\/docs does not exist/)
  assert.match(m, /artifacts: folder \.\.\/nope does not exist/)
  assert.match(m, /unknown key map, denybash/)
  assert.doesNotMatch(m, /\$schema/)
  // 0.7.5: debt in a sibling repo that exists (wattprint-fastapi wrote into wattprint-nextjs); `also` that is not a list.
  const sib = mkdtempSync(join(BASE, "sib-"))
  const out = start({ cwd: repo({ debt: `../${basename(sib)}/ROADMAP.md`, skills: [{ glob: "**", skill: "a", also: "b" }] }) })
  assert.match(out, new RegExp(`debt: \\.\\./${basename(sib)}/ROADMAP\\.md is outside this repo`))
  assert.match(out, /skills: also must be a list of skill names/)
  assert.doesNotMatch(start({ cwd: repo({ skills: [{ glob: "**", skill: "a", also: ["b"] }] }) }), /Config problems/)
  // P3: a mapped skill a settings layer turns off; a later layer can turn it back on.
  const home = mkdtempSync(join(BASE, "home-"))
  mkdirSync(join(home, ".claude"))
  writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ skillOverrides: { "fastapi": "off", "b": "off" } }))
  const off = repo({ skills: [{ glob: "**", skill: "plug:fastapi" }, { glob: "**", skill: "b" }] })
  writeFileSync(join(off, ".claude", "settings.local.json"), JSON.stringify({ skillOverrides: { b: "on" } }))
  assert.deepEqual(configProblems(off, JSON.parse(readFileSync(join(off, ".claude", "sdlc.json"), "utf8")), home), [
    "skills: plug:fastapi is mapped but turned off in settings (skillOverrides); suggestions omit it",
  ])
  // A disabled mapping produces no suggestion.
  writeFileSync(join(off, ".claude", "settings.local.json"), JSON.stringify({ skillOverrides: { fastapi: "off", b: "off" } }))
  assert.equal(execFileSync("node", [SCRIPT, "suggest", "x.py"], { cwd: off, encoding: "utf8" }), "")
  // R1: a malformed `skills` neither crashes start nor the guard; a folder inside the repo is made on first use.
  for (const skills of [{}, "x", [null], [{ glob: 1 }], [{ glob: [], skill: "a" }], [{ glob: ["a", 1], skill: "a" }]]) {
    const r = repo({ skills, artifacts: "docs/sdlc" })
    assert.match(start({ cwd: r }), /invoke the `sdlc` skill/)
    assert.doesNotMatch(start({ cwd: r }), /artifacts:/)
    assert.equal(guard({ ...edit(r, "x.py"), session_id: `bad-${Date.now()}` }), null)
  }
})

test("bash: files a shell command changed get the same check, and fix mode reports changed tests", () => {
  const root = repo({ check: [{ glob: "**/*.ts", run: "! grep -q bad {file}" }], tests: ["**/*.test.ts"] })
  writeFileSync(join(root, "old.ts"), "bad") // dirty before the command: not ours to report
  const hook = (mode, cmd) =>
    spawnSync("node", [SCRIPT, mode], {
      input: JSON.stringify({ session_id: `b${process.pid}`, tool_use_id: "t1", tool_name: "Bash", tool_input: { command: cmd }, cwd: root }),
      encoding: "utf8",
    }).stdout
  const runBash = (cmd) => {
    hook("guard", cmd)
    execFileSync(bash, ["-c", cmd], { cwd: root })
    return hook("bash", cmd)
  }
  // Touch old.ts back in time so only the command's own writes count.
  utimesSync(join(root, "old.ts"), new Date("2020-01-01"), new Date("2020-01-01"))
  assert.equal(runBash("echo good > a.ts"), "")
  const out = JSON.parse(runBash("echo bad > 'b c.ts'")).hookSpecificOutput.additionalContext
  assert.match(out, /check failed on b c\.ts/)
  assert.doesNotMatch(out, /old\.ts/)
  execFileSync("node", [SCRIPT, "fix", "on"], { cwd: root })
  assert.match(runBash("echo ok > x.test.ts"), /Fix mode: this command changed tests \(x\.test\.ts\)/)
  assert.equal(hook("bash", "true"), "") // no mark: nothing to do
})

test("config and rule cards may live in .agents/ instead of .claude/", () => {
  const root = repo({ protect: [{ glob: "gen/**", reason: "generated" }] }, ".agents")
  assert.match(reason(guard(edit(root, "gen/a.ts"))), /generated/)
  assert.match(start({ cwd: root }), /sdlc/)
})

test("Codex apply_patch: guard reads the paths inside the patch, check runs on them (real payloads)", () => {
  const root = repo({ protect: [{ glob: "src/**", reason: "frozen" }], check: [{ glob: "**/*.ts", run: "! grep -q 2 {file}" }] })
  const pre = fixture("pre-apply-patch.json", root)
  assert.deepEqual(normalize(pre).files, [join(root, "src/a.ts")])
  assert.equal(hostOf(pre), "codex")
  assert.match(reason(guard(pre)), /src\/a\.ts is protected: frozen/)
  mkdirSync(join(root, "src"))
  writeFileSync(join(root, "src/a.ts"), "export const a = 2\n")
  assert.match(check(fixture("post-apply-patch.json", root)), /check failed on src\/a\.ts/)
  assert.equal(normalize(fixture("pre-bash.json", root)).command, "cat src/a.ts")
  assert.equal(hostOf(edit(root, "x.ts")), "claude")
  assert.deepEqual(normalize({ tool_name: "read_file", tool_input: { file_path: join(root, "src/a.ts") }, cwd: root }).files, [])
})

test("secrets: an edit that writes a key into a tracked file is denied; a gitignored file is fine", () => {
  const root = repo({})
  const key = "AKIA" + "ABCDEFGHIJKLMNOP"
  assert.equal(findSecret(`const k = "${key}"`), "an AWS access key")
  assert.equal(findSecret("const k = process.env.KEY"), null)
  assert.match(reason(guard(edit(root, "src/a.ts", { new_string: `k = "${key}"` }))), /AWS access key into src\/a\.ts/)
  const multi = { tool_name: "MultiEdit", tool_input: { file_path: join(root, "a.ts"), edits: [{ old_string: "x", new_string: `k="${key}"` }] }, cwd: root }
  assert.match(reason(guard(multi)), /AWS access key/)
  assert.equal(guard(edit(root, "src/a.ts", { old_string: `k = "${key}"`, new_string: "k = process.env.K" })), null) // removing one is fine
  writeFileSync(join(root, ".gitignore"), ".env\n")
  assert.equal(guard({ tool_name: "Write", tool_input: { file_path: join(root, ".env"), content: `K=${key}` }, cwd: root }), null)
})

test("approve gates ask instead of deny; Codex, which cannot ask from a hook, denies with the route", () => {
  const root = repo({ approve: [{ glob: "db/migrations/**", reason: "migrations need a change ticket" }, { pattern: "deploy.*prod", reason: "release manager signs off" }] })
  assert.deepEqual(guard(edit(root, "db/migrations/1.sql")), { decision: "ask", kind: "approve", reason: "Needs approval (sdlc.json): migrations need a change ticket" })
  assert.equal(guard({ tool_name: "Bash", tool_input: { command: "make deploy env=prod" }, cwd: root }).decision, "ask")
  const out = HOSTS.codex.guard({ decision: "ask", reason: "x" }).json.hookSpecificOutput
  assert.equal(out.permissionDecision, "deny")
  assert.match(out.permissionDecisionReason, /Ask the user/)
})

test("in bypassPermissions an approve gate yields to the session's mode; a deny still blocks", () => {
  const root = repo({
    approve: [{ pattern: "deploy.*prod", reason: "release manager signs off" }],
    denyBash: [{ pattern: "rm -rf /", reason: "never" }],
  })
  const run = (command, permission_mode) =>
    spawnSync("node", [SCRIPT, "guard"], {
      input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd: root, session_id: `b${process.pid}`, permission_mode }),
      encoding: "utf8",
      cwd: tmpdir(),
    }).stdout.trim()
  // The user chose to skip prompts: a hook "ask" would prompt anyway, so the gate stays silent.
  assert.equal(run("make deploy env=prod", "bypassPermissions"), "")
  assert.equal(JSON.parse(run("make deploy env=prod", "default")).hookSpecificOutput.permissionDecision, "ask")
  assert.equal(JSON.parse(run("rm -rf /", "bypassPermissions")).hookSpecificOutput.permissionDecision, "deny")
})

test("approve gates with preview append dry-run output for shell and file gates, and run in the owning repo/cwd", () => {
  const root = repo({
    approve: [
      { glob: "db/migrations/**", reason: "migrations need a change ticket", preview: "echo pending-1" },
      { pattern: "deploy.*prod", reason: "release manager signs off", cwd: "ops", preview: "pwd && echo dry-run-ok" },
    ],
  })
  mkdirSync(join(root, "ops"), { recursive: true })
  const fileRes = guard(edit(root, "db/migrations/1.sql"))
  assert.equal(fileRes.decision, "ask")
  assert.match(fileRes.reason, /^Needs approval \(sdlc\.json\): migrations need a change ticket\nPreview \(`echo pending-1`\):\npending-1$/)

  const shellRes = guard({ tool_name: "Bash", tool_input: { command: "make deploy env=prod" }, cwd: root })
  assert.equal(shellRes.decision, "ask")
  assert.match(shellRes.reason, /Preview \(`pwd && echo dry-run-ok`\):/)
  assert.match(shellRes.reason, /\/ops\ndry-run-ok$/)

  const parent = mkdtempSync(join(tmpdir(), "sdlc-multi-preview-"))
  const here = join(parent, "here")
  const there = join(parent, "there")
  mkdirSync(join(here, ".claude"), { recursive: true })
  mkdirSync(join(there, ".claude"), { recursive: true })
  writeFileSync(join(here, ".claude", "sdlc.json"), "{}")
  writeFileSync(join(there, ".claude", "sdlc.json"), JSON.stringify({ approve: [{ pattern: "deploy.*prod", reason: "there only", preview: "pwd" }] }))
  const multiRes = guard({ tool_name: "Bash", tool_input: { command: "cd ../there && make deploy env=prod" }, cwd: here })
  assert.equal(multiRes.decision, "ask")
  assert.match(multiRes.reason, /\/there$/)
})

test("approve preview failures and timeouts never throw or downgrade ask, and bypassPermissions skips running preview", () => {
  const marker = join(tmpdir(), `sdlc-preview-bypass-${process.pid}`)
  const root = repo({
    approve: [
      { pattern: "fail-preview", reason: "check fail", preview: "echo boom >&2; exit 1" },
      { pattern: "slow-preview", reason: "check timeout", preview: "sleep 3", timeout: 1 },
      { pattern: "bypass-preview", reason: "check bypass", preview: `touch "${marker.replaceAll("\\", "/")}" && echo ran` },
    ],
  })
  const failRes = guard({ tool_name: "Bash", tool_input: { command: "fail-preview" }, cwd: root })
  assert.equal(failRes.decision, "ask")
  assert.match(failRes.reason, /Needs approval \(sdlc\.json\): check fail\nPreview unavailable \(command failed\):\nboom/)

  const slowRes = guard({ tool_name: "Bash", tool_input: { command: "slow-preview" }, cwd: root })
  assert.equal(slowRes.decision, "ask")
  assert.match(slowRes.reason, /Needs approval \(sdlc\.json\): check timeout\nPreview unavailable \(command timed out\)/)

  const bypassRes = guard({ tool_name: "Bash", tool_input: { command: "bypass-preview" }, cwd: root, permission_mode: "bypassPermissions" })
  assert.deepEqual(bypassRes, { decision: "ask", kind: "approve", reason: "Needs approval (sdlc.json): check bypass" })
  assert.equal(existsSync(marker), false)
})

test("configProblems flags blank or non-string approve[].preview and accepts a valid preview", () => {
  const root = repo({})
  assert.deepEqual(configProblems(root, { approve: [{ pattern: "x", reason: "r", preview: "echo ok" }] }), [])
  assert.match(configProblems(root, { approve: [{ pattern: "x", reason: "r", preview: "   " }] }).join("\n"), /approve: preview must be a non-empty string/)
  assert.match(configProblems(root, { approve: [{ pattern: "x", reason: "r", preview: 123 }] }).join("\n"), /approve: preview must be a non-empty string/)
})

test("hosts without path-scoped rules get each matching rule card once per session", () => {
  const root = repo({})
  mkdirSync(join(root, ".claude", "rules"), { recursive: true })
  writeFileSync(join(root, ".claude/rules/ui.md"), "---\npaths: [\"ui/**\"]\n---\nWeights 400 and 500 only.")
  mkdirSync(join(root, "ui"))
  writeFileSync(join(root, "ui/a.tsx"), "x")
  const input = { ...edit(root, "ui/a.tsx"), session_id: `r${process.pid}${Date.now()}` }
  assert.match(check(input, { rules: true }), /Project rules for ui\/a\.tsx:\n---[\s\S]*Weights 400/)
  assert.equal(check(input, { rules: true }), null) // already seen this session
  assert.equal(check({ ...input, session_id: "other" }), null) // Claude loads them natively
})

test("every host adapter answers each mode in its own format", () => {
  assert.deepEqual(HOSTS.gemini.guard({ decision: "deny", reason: "r" }).json, { decision: "deny", reason: "r" })
  assert.equal(HOSTS.gemini.context("m").json.hookSpecificOutput.hookEventName, "AfterTool")
  assert.deepEqual(HOSTS.gemini.block("m").json, { decision: "deny", reason: "m" })
  assert.equal(HOSTS.antigravity.start("m").json.injectSteps[0].systemMessage.systemMessage, "m")
  assert.deepEqual(HOSTS.antigravity.block("m").json, { decision: "continue", reason: "m" })
  assert.equal(HOSTS.claude.block("m").exit, 2)
  for (const h of Object.values(HOSTS)) for (const k of ["start", "guard", "context", "block", "warn"]) assert.equal(typeof h[k], "function")
})

test("hook output for Codex: Stop blocks with exit 2 from the real payload", () => {
  const root = repo({ verify: "exit 1" })
  writeFileSync(join(root, "a.ts"), "")
  const env = { ...process.env }
  delete env.CLAUDE_PROJECT_DIR
  const v = spawnSync("node", [SCRIPT, "verify"], { input: JSON.stringify({ ...fixture("stop.json", root), session_id: `c${process.pid}${Date.now()}` }), encoding: "utf8", env })
  assert.equal(v.status, 2)
  assert.match(v.stderr, /verify failed/)
})

test("Antigravity (real payloads): guard reads toolCall, check failures reach the model through flush", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }], check: [{ glob: "src/**", run: "! grep -q bad {file}" }], verify: "exit 1" })
  const write = fixture("pre-write-file.json", root, "antigravity")
  const e = normalize(write)
  assert.deepEqual(e.files, [join(root, "src/b.ts")])
  assert.equal(e.cwd, root)
  assert.equal(normalize(fixture("pre-run-command.json", root, "antigravity")).command, "cat src/a.ts src/b.ts")
  const moved = { ...write, toolCall: { ...write.toolCall, args: { ...write.toolCall.args, Path: join(root, "vendor/x.ts") } } }
  assert.match(reason(guard(moved)), /protected: vendored/)
  const key = "AKIA" + "ABCDEFGHIJKLMNOP"
  assert.match(reason(guard({ ...write, toolCall: { name: "edit_file", args: { Path: join(root, "src/a.ts"), Target: "x", Replacement: key } } })), /AWS access key/)
  assert.equal(guard({ ...write, toolCall: { name: "edit_file", args: { Path: join(root, "src/a.ts"), Target: key, Replacement: "x" } } }), null)

  const session = `ag${process.pid}${Date.now()}`
  const hook = (mode, payload) => spawnSync("node", [SCRIPT, mode, "antigravity"], { input: JSON.stringify({ ...payload, conversationId: session }), encoding: "utf8", cwd: tmpdir() })
  mkdirSync(join(root, "src"))
  writeFileSync(join(root, "src/b.ts"), "bad")
  assert.equal(hook("check", write).stdout.trim(), "{}") // PostToolUse may only answer {}
  const flushed = JSON.parse(hook("flush", {}).stdout)
  assert.match(flushed.injectSteps[0].systemMessage.systemMessage, /check failed on src\/b\.ts/)
  assert.equal(hook("flush", {}).stdout.trim(), "{}") // delivered once
  assert.deepEqual(JSON.parse(hook("guard", write).stdout), { decision: "ask" }) // {} would deny
  const stop = JSON.parse(hook("verify", fixture("stop.json", root, "antigravity")).stdout)
  assert.equal(stop.decision, "continue")
  assert.match(stop.reason, /verify failed/)
})

test("a subagent or MCP tool that writes files gets the same check as the shell", () => {
  const root = repo({ check: [{ glob: "**/*.ts", run: "! grep -q bad {file}" }] })
  const run = (call, mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
  const agent = { session_id: `s${process.pid}${Date.now()}`, tool_use_id: "a1", tool_name: "Agent", tool_input: { prompt: "write a.ts" }, cwd: root }
  run(agent, "guard")
  writeFileSync(join(root, "a.ts"), "bad") // what the subagent wrote
  assert.match(JSON.parse(run(agent, "bash")).hookSpecificOutput.additionalContext, /check failed on a\.ts/)
  const mcp = { ...agent, tool_use_id: "m1", tool_name: "mcp__fs__write_file", tool_input: { path: join(root, "b.ts"), content: "bad" } }
  run(mcp, "guard")
  writeFileSync(join(root, "b.ts"), "bad")
  assert.match(run(mcp, "bash"), /check failed on b\.ts/)
})

// ---- R1 review findings (each test failed before its fix) ----------------------------------

const gitc = (root, ...a) => execFileSync("git", ["-c", "user.email=e@x", "-c", "user.name=e", ...a], { cwd: root })
const stateFile = () => join(mkdtempSync(join(tmpdir(), "sdlc-state-")), "s.json")

test("R1-2a: committing the change does not dodge verify (base recorded at session start)", () => {
  const root = repo({ verify: "test ! -f broken" })
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
  const state = stateFile()
  start({ cwd: root }, state)
  writeFileSync(join(root, "broken"), "1")
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "break it") // clean tree, new HEAD
  markTouched("nosession", root) // what the bash hook does after a commit made through the shell
  assert.equal(verify({ cwd: root }, state).block.length, 1)
})

test("R1-2b: a session started in a subfolder still verifies its repo", () => {
  const root = repo({ verify: "test ! -f broken" })
  mkdirSync(join(root, "apps", "web"), { recursive: true })
  writeFileSync(join(root, "broken"), "1")
  assert.equal(verify({ cwd: join(root, "apps", "web") }, stateFile()).block.length, 1)
})

test("R1-2c: stopping again on the same failing tree warns instead of passing silently", () => {
  const root = repo({ verify: "test ! -f broken" })
  writeFileSync(join(root, "broken"), "1")
  const state = stateFile()
  assert.equal(verify({ cwd: root }, state).block.length, 1)
  const again = verify({ cwd: root }, state)
  assert.equal(again.block.length, 0)
  assert.match(again.warn.join(), /still fails/)
})

test("R1-7: a turn that only changed docs or artifacts skips the full verify", () => {
  const root = repo({ verify: "exit 1", artifacts: "docs/sdlc" })
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
  mkdirSync(join(root, "docs", "sdlc", "x"), { recursive: true })
  writeFileSync(join(root, "docs/sdlc/x/intent.md"), "i")
  writeFileSync(join(root, "README.md"), "r")
  assert.deepEqual(verify({ cwd: root }, stateFile()), { block: [], warn: [] })
  writeFileSync(join(root, "a.ts"), "1")
  assert.equal(verify({ cwd: root }, stateFile()).block.length, 1)
})

test("R1-3: a protected file changed through the shell is reported", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }] })
  mkdirSync(join(root, "vendor"))
  const call = { session_id: `p${process.pid}${Date.now()}`, tool_use_id: "b1", tool_name: "Bash", tool_input: { command: "sed -i s/a/b/ vendor/x.ts" }, cwd: root }
  const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
  run("guard")
  writeFileSync(join(root, "vendor/x.ts"), "b")
  assert.match(run("bash"), /vendor\/x\.ts is protected: vendored/)
})

test("R1-4: a broken config never wedges Antigravity and is visible on Claude", () => {
  const root = repo({ protect: [{ glob: "v/**", reason: "vendored" }] })
  writeFileSync(join(root, ".claude", "sdlc.local.json"), "{ broken,")
  const call = (host, payload) => spawnSync("node", [SCRIPT, "guard", ...(host ? [host] : [])], { input: JSON.stringify(payload), encoding: "utf8" })
  const ag = call("antigravity", { conversationId: "e", workspacePaths: [root], toolCall: { name: "write_file", args: { Path: join(root, "a.ts"), Content: "x" } } })
  assert.equal(JSON.parse(ag.stdout).decision, "ask")
  const cl = call(null, edit(root, "v/a.ts"))
  assert.match(JSON.parse(cl.stdout).systemMessage, /sdlc hook error/)
})

test("R1-6: a Codex patch that removes a leaked secret is allowed", () => {
  const root = repo({})
  const key = "AKIA" + "ABCDEFGHIJKLMNOP"
  const patch = `*** Begin Patch\n*** Update File: a.ts\n@@\n-const k = "${key}"\n+const k = process.env.K\n*** End Patch`
  assert.equal(guard({ tool_name: "apply_patch", tool_input: { command: patch }, cwd: root, turn_id: "t" }), null)
  const add = patch.replace(`-const k = "${key}"\n+const k = process.env.K`, `+const k = "${key}"`)
  assert.match(reason(guard({ tool_name: "apply_patch", tool_input: { command: add }, cwd: root, turn_id: "t" })), /AWS access key/)
})

// ---- R2 review findings ---------------------------------------------------------------------

test("R2-2c: on Antigravity a repeated failing stop continues once with the reason, then lets go", () => {
  const root = repo({ verify: "test ! -f broken" })
  writeFileSync(join(root, "broken"), "1")
  const stop = { conversationId: `r2c${process.pid}${Date.now()}`, workspacePaths: [root], terminationReason: "NO_TOOL_CALL" }
  const run = () => JSON.parse(spawnSync("node", [SCRIPT, "verify", "antigravity"], { input: JSON.stringify(stop), encoding: "utf8" }).stdout)
  assert.equal(run().decision, "continue") // first failure: block
  const again = run()
  assert.equal(again.decision, "continue") // same tree: said once more, not silently passed
  assert.match(again.reason, /still fails/)
  assert.deepEqual(run(), {}) // and only once
})

test("R2-3: shell deletes, same-command commits and big commands still report protected files", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }] })
  mkdirSync(join(root, "vendor"))
  writeFileSync(join(root, "vendor/x.ts"), "a")
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
  let n = 0
  const shell = (cmd) => {
    const call = { session_id: `r23${process.pid}${Date.now()}`, tool_use_id: `b${n++}`, tool_name: "Bash", tool_input: { command: cmd }, cwd: root }
    const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
    run("guard")
    execFileSync(bash, ["-c", cmd], { cwd: root })
    return run("bash")
  }
  assert.match(shell("rm vendor/x.ts"), /vendor\/x\.ts is protected/)
  gitc(root, "checkout", "-q", "--", "vendor/x.ts")
  assert.match(shell("echo b > vendor/x.ts && git -c user.email=e@x -c user.name=e commit -qam p"), /vendor\/x\.ts is protected/)
  assert.match(shell("for i in $(seq 30); do echo $i > f$i.txt; done; echo c > vendor/x.ts"), /vendor\/x\.ts is protected/)
})

// ---- R3 review leftovers --------------------------------------------------------------------

test("R3-1: moving a protected file away with git mv is reported", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }] })
  mkdirSync(join(root, "vendor"))
  writeFileSync(join(root, "vendor/x.ts"), "a")
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
  const call = { session_id: `r31${process.pid}${Date.now()}`, tool_use_id: "m1", tool_name: "Bash", tool_input: { command: "git mv vendor/x.ts x.ts" }, cwd: root }
  const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
  run("guard")
  gitc(root, "mv", "vendor/x.ts", "x.ts")
  assert.match(run("bash"), /vendor\/x\.ts is protected/)
  // and committed in the same command
  gitc(root, "reset", "-q", "--hard")
  call.tool_use_id = "m2"
  run("guard")
  gitc(root, "mv", "vendor/x.ts", "x.ts"); gitc(root, "commit", "-qm", "mv")
  assert.match(run("bash"), /vendor\/x\.ts is protected/)
})

test("R3-2: commits brought in by merge, pull or checkout are not blamed on the command", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }] })
  mkdirSync(join(root, "vendor"))
  writeFileSync(join(root, "vendor/x.ts"), "a")
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
  const main = gitc(root, "rev-parse", "--abbrev-ref", "HEAD").toString().trim()
  // someone else's work, written earlier, on another branch
  const old = { ...process.env, GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2020-01-01T00:00:00Z" }
  const gitOld = (...a) => execFileSync("git", ["-c", "user.email=e@x", "-c", "user.name=e", ...a], { cwd: root, env: old })
  gitOld("checkout", "-qb", "up")
  writeFileSync(join(root, "vendor/x.ts"), "upstream")
  gitOld("commit", "-qam", "vendor bump")
  gitc(root, "checkout", "-q", main)
  writeFileSync(join(root, "a.ts"), "1")
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "local")
  let n = 0
  const shell = (cmd) => {
    const call = { session_id: `r32${process.pid}${Date.now()}`, tool_use_id: `c${n++}`, tool_name: "Bash", tool_input: { command: cmd }, cwd: root }
    const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
    run("guard")
    execFileSync(bash, ["-c", cmd], { cwd: root })
    return run("bash")
  }
  const git = "git -c user.email=e@x -c user.name=e"
  assert.doesNotMatch(shell(`${git} checkout -q up`), /protected/) // switch branch
  assert.doesNotMatch(shell(`${git} checkout -q ${main}`), /protected/)
  assert.doesNotMatch(shell(`${git} merge -q --no-edit up`), /protected/) // merge commit made now
  assert.match(shell(`echo mine > vendor/x.ts && ${git} commit -qam own`), /vendor\/x\.ts is protected/) // own commit still caught
})

test("subagent-driven-development runs on a lane L plan or when sdlc.json names it as build; lane M stays inline", () => {
  const skill = (cwd) => guard({ tool_name: "Skill", tool_input: { skill: "superpowers:subagent-driven-development" }, cwd })
  assert.equal(skill(repo({})).decision, "deny")
  assert.equal(skill(repo({ providers: { build: "superpowers:subagent-driven-development" } })), null)
  const laneL = repo({ artifacts: "plans" })
  mkdirSync(join(laneL, "plans", "2026-12-03-big"), { recursive: true })
  writeFileSync(join(laneL, "plans", "2026-12-03-big", "plan.md"), "# plan")
  assert.equal(skill(laneL), null)
  const stale = join(laneL, "plans", "2026-12-03-big", "plan.md")
  const old = new Date(Date.now() - 3 * 24 * 3600 * 1000)
  utimesSync(stale, old, old) // an old change's plan does not make today's task lane L
  assert.equal(skill(laneL).decision, "deny")
  assert.equal(guard({ tool_name: "Skill", tool_input: { skill: "superpowers:writing-plans" }, cwd: repo({}) }), null)
  assert.equal(skill(mkdtempSync(join(tmpdir(), "sdlc-none-"))), null) // no sdlc.json: not ours to judge
})

test("a subagent's model comes from sdlc.json, and the reviewer runs on opus", () => {
  const agent = (cwd, ti) => guard({ tool_name: "Agent", tool_input: { prompt: "p", description: "d", ...ti }, cwd })
  const root = repo({ models: { implementer: "sonnet" } })
  const g = agent(root, { subagent_type: "implementer", model: "opus" })
  assert.equal(g.decision, "allow")
  assert.deepEqual(g.updatedInput, { prompt: "p", description: "d", subagent_type: "implementer", model: "sonnet" })
  assert.equal(agent(root, { subagent_type: "implementer", model: "sonnet" }), null) // already right
  assert.equal(agent(root, { subagent_type: "scout" }), null) // not in the map
  assert.equal(agent(root, { subagent_type: "sdlc:reviewer", model: "haiku" }).updatedInput.model, "opus")
  assert.equal(agent(root, { subagent_type: "sdlc:reviewer", model: "sonnet" }).updatedInput.model, "opus")
  assert.equal(agent(root, { subagent_type: "sdlc:reviewer", model: "opus" }), null)
  assert.equal(agent(root, { subagent_type: "sdlc:reviewer" }), null) // the agent's own default is opus
  const own = repo({ models: { "sdlc:reviewer": "sonnet" } }) // a repo may still choose
  assert.equal(agent(own, { subagent_type: "sdlc:reviewer", model: "opus" }).updatedInput.model, "sonnet")
  assert.equal(agent(repo({ models: { implementer: "opus-4.5" } }), { subagent_type: "implementer" }), null) // not an alias: left alone
  const out = spawnSync("node", [SCRIPT, "guard"], {
    input: JSON.stringify({ tool_name: "Agent", tool_input: { prompt: "p", subagent_type: "implementer" }, cwd: root }),
    encoding: "utf8",
  })
  const h = JSON.parse(out.stdout).hookSpecificOutput
  assert.equal(h.permissionDecision, "allow")
  assert.deepEqual(h.updatedInput, { prompt: "p", subagent_type: "implementer", model: "sonnet" })
})

test("verify runs only in repos this session changed, once start has tracked them", () => {
  const parent = mkdtempSync(join(BASE, "parent-"))
  const mine = repo({ verify: "exit 1" }, ".claude", parent)
  const other = repo({ verify: "exit 1" }, ".claude", parent)
  const session = `v${process.pid}${Date.now()}`
  const state = stateFile()
  start({ cwd: parent, session_id: session }, state)
  writeFileSync(join(other, "x.ts"), "1") // another agent's edit
  writeFileSync(join(mine, "a.ts"), "1")
  assert.equal(verify({ cwd: parent, session_id: session }, state).block.length, 0) // nothing this session did
  check({ tool_name: "Write", tool_input: { file_path: join(mine, "a.ts") }, cwd: mine, session_id: session })
  const r = verify({ cwd: parent, session_id: session }, state)
  assert.equal(r.block.length, 1)
  assert.match(r.block[0], new RegExp(basename(mine)))
  assert.equal(verify({ cwd: parent, session_id: session }, state).block.length, 0) // mark used up
})

test("a post-edit timeout is pending and a real check failure still reports", () => {
  const root = repo({ check: [
    { glob: "*.ts", run: "sleep 30", timeout: 1 },
    { glob: "*.ts", run: "echo lint-error; exit 1" },
  ] })
  writeFileSync(join(root, "a.ts"), "")
  const msg = check(edit(root, "a.ts"))
  assert.match(msg, /Project check pending on a\.ts/)
  assert.match(msg, /Project check failed on a\.ts[\s\S]*lint-error/)
})

test("Stop runs the quick gate and leaves the full command for handoff", () => {
  const root = repo({ verifyFast: "exit 0", verify: "echo full-suite; exit 1" })
  writeFileSync(join(root, "a.ts"), "")
  const state = stateFile()
  const r = verify({ cwd: root }, state)
  assert.deepEqual(r.block, [])
  assert.match(r.warn.join(), /quick verify passed[\s\S]*full-suite/)
  assert.deepEqual(verify({ cwd: root }, state), { block: [], warn: [] })
})

test("a missing check command is pending and a corrected local command is retried on the same tree", () => {
  const root = repo({ verify: "sdlc-no-such-check-command" })
  writeFileSync(join(root, "a.ts"), "")
  const state = stateFile()
  const r = verify({ cwd: root }, state)
  assert.deepEqual(r.block, [])
  assert.match(r.warn.join(), /verify pending[\s\S]*command not found/)
  writeFileSync(join(root, ".claude", "sdlc.local.json"), JSON.stringify({ verify: "echo real-failure; exit 1" }))
  const next = verify({ cwd: root }, state)
  assert.match(next.block.join(), /real-failure/)
})

test("a pending tracked repo retries on a local runner change but does not check another session's edits", () => {
  const root = repo({ verify: "sdlc-no-such-check-command" })
  writeFileSync(join(root, ".gitignore"), ".claude/sdlc.local.json\n")
  const input = { cwd: root, session_id: "retry-tracked" }
  const state = stateFile()
  const pending = () => {
    markTouched(input.session_id, root)
    assert.match(verify(input, state).warn.join(), /verify pending/)
  }
  start(input, state)
  writeFileSync(join(root, "a.ts"), "1")
  pending()
  const local = join(root, ".claude", "sdlc.local.json")
  writeFileSync(local, JSON.stringify({ verify: "echo runner-changed; exit 1" }))
  assert.match(verify(input, state).block.join(), /runner-changed/)
  rmSync(local)
  pending()
  writeFileSync(join(root, "other-agent.ts"), "1")
  assert.deepEqual(verify(input, state), { block: [], warn: [] })
})

test("a docs-only session in a repo that was already dirty does not run verify", () => {
  const root = repo({ verify: "test ! -f broken" })
  gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
  for (const f of ["old.py", "broken", "gone.py"]) writeFileSync(join(root, f), "before")
  const session = `d${process.pid}${Date.now()}`
  const state = stateFile()
  const stop = () => { markTouched(session, root); return verify({ cwd: root, session_id: session, stop_hook_active: false }, state) }
  start({ cwd: root, session_id: session }, state)
  mkdirSync(join(root, "docs", "sdlc"), { recursive: true })
  writeFileSync(join(root, "docs/sdlc/notes.json"), "1")
  assert.deepEqual(stop(), { block: [], warn: [] })
  start({ cwd: root, session_id: session }, state) // compaction or resume: keeps the first record
  writeFileSync(join(root, "docs/sdlc/notes.json"), "2")
  assert.deepEqual(stop(), { block: [], warn: [] })
  writeFileSync(join(root, "old.py"), "edited by the session")
  assert.equal(stop().block.length, 1)
  start({ cwd: root, session_id: session }, state) // must not absorb the session's own edit
  writeFileSync(join(root, "docs/sdlc/notes.json"), "3")
  assert.equal(stop().block.length, 1)
})

test("deleting, reverting or committing a file that was already dirty counts as work", () => {
  const act = {
    delete: (root) => rmSync(join(root, "gone.py")),
    revert: (root) => gitc(root, "checkout", "--", "kept.py"),
    commit: (root) => { gitc(root, "add", "gone.py"); gitc(root, "commit", "-qm", "take it") },
  }
  for (const [name, run] of Object.entries(act)) {
    const root = repo({ verify: "exit 1" })
    writeFileSync(join(root, "kept.py"), "1")
    gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
    writeFileSync(join(root, "kept.py"), "22")
    writeFileSync(join(root, "gone.py"), "1")
    const session = `w${process.pid}${name}${Date.now()}`
    const state = stateFile()
    start({ cwd: root, session_id: session }, state)
    run(root)
    markTouched(session, root)
    assert.equal(verify({ cwd: root, session_id: session }, state).block.length, 1, name)
  }
})

// What uv 0.13.1 printed on Windows without a compiler (shortened in the middle).
const uvBuildFailure = (pkg) => `error: Failed to build \`${pkg}\`
  cause: The build backend returned an error
  cause: Call to \`_pyyaml_pep517.build_wheel\` failed (exit code: 1)

         [stderr]
         error: Microsoft Visual C++ 14.0 or greater is required.

hint: Build failures usually indicate a problem with the package or the build environment`

test("a dependency that cannot be built is pending, the project's own build failure blocks", () => {
  const outcome = (pkg, changed) => {
    const root = repo({ verify: "cat log.txt >&2; exit 1" })
    writeFileSync(join(root, "log.txt"), uvBuildFailure(pkg))
    gitc(root, "add", "-A"); gitc(root, "commit", "-qm", "init")
    mkdirSync(dirname(join(root, changed)), { recursive: true })
    writeFileSync(join(root, changed), "x")
    return verify({ cwd: root }, stateFile())
  }
  const env = outcome("pyyaml==6.0.3", "a.py")
  assert.deepEqual(env.block, [])
  assert.match(env.warn.join(), /verify pending[\s\S]*dependency could not be built[\s\S]*Visual C\+\+/)
  for (const f of ["pyproject.toml", "services/core/uv.lock", "requirements-dev.txt"])
    assert.equal(outcome("pyyaml==6.0.3", f).block.length, 1, f)
  assert.equal(outcome("app @ file:///C:/app", "a.py").block.length, 1)
})

test("a verify that runs out of time warns instead of blocking the turn", () => {
  const root = repo({ verify: "sleep 30", verifyTimeout: 1 })
  writeFileSync(join(root, "a.ts"), "1")
  const r = verify({ cwd: root }, stateFile())
  assert.equal(r.block.length, 0)
  assert.match(r.warn.join(), /did not finish/)
})

test("shell rules follow cd into another repo", () => {
  const parent = mkdtempSync(join(BASE, "parent-"))
  const here = repo({}, ".claude", parent)
  const there = repo({ denyBash: [{ pattern: "npm install", reason: "pnpm only" }] }, ".claude", parent)
  const name = basename(there)
  const bash = (command) => reason(guard({ tool_name: "Bash", tool_input: { command }, cwd: here }))
  assert.match(bash(`cd ../${name} && npm install`), /pnpm only/)
  assert.match(bash(`git -C "../${name}" status; npm install`), /pnpm only/)
  assert.equal(bash("npm install"), null) // this repo allows it
})

test("sdlc.local.json adds to the team's lists and overrides other values", () => {
  const root = repo({ denyBash: [{ pattern: "npm install", reason: "pnpm only" }], verify: "a" })
  writeFileSync(join(root, ".claude", "sdlc.local.json"), JSON.stringify({ denyBash: [{ pattern: "yarn", reason: "no yarn" }], verify: "b" }))
  const bash = (command) => reason(guard({ tool_name: "Bash", tool_input: { command }, cwd: root }))
  assert.match(bash("npm install"), /pnpm only/)
  assert.match(bash("yarn add x"), /no yarn/)
})

test("protect: an unchanged rewrite and the sanctioned command are not reported; a real change is", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored", via: "pnpm hairline" }] })
  mkdirSync(join(root, "vendor"))
  writeFileSync(join(root, "vendor/x.ts"), "mine") // already dirty before the command
  const run = (command, write) => {
    const call = { session_id: `h${process.pid}${Date.now()}`, tool_use_id: `b${Math.random()}`, tool_name: "Bash", tool_input: { command }, cwd: root }
    const hook = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
    hook("guard")
    write()
    return hook("bash")
  }
  assert.doesNotMatch(run("node patch.mjs --check", () => writeFileSync(join(root, "vendor/x.ts"), "mine")), /protected/)
  assert.doesNotMatch(run("pnpm hairline", () => writeFileSync(join(root, "vendor/x.ts"), "upstream")), /protected/)
  assert.match(run("sed -i s/a/b/ vendor/x.ts", () => writeFileSync(join(root, "vendor/x.ts"), "edited")), /vendor\/x\.ts is protected/)
})

// ---- skill routing ----------------------------------------------------------------------------

let skillSession = 0
const routed = (extra = {}) => {
  const root = repo({ skills: [{ glob: "app/**/*.tsx", skill: "vercel-react-best-practices" }, { glob: "app/db/**", skill: "bar" }], ...extra })
  const session = `skills-${process.pid}-${Date.now()}-${skillSession++}`
  const input = (tool, ti, agent, session_id = session) => ({ tool_name: tool, tool_input: ti, cwd: root, session_id, agent_id: agent })
  const edit = (rel, agent, other) => input("Edit", { file_path: join(root, rel), old_string: "a", new_string: "b" }, agent, other)
  return {
    root,
    edit: (rel, agent) => guard(edit(rel, agent)),
    advice: (rel, agent, other) => {
      mkdirSync(join(root, dirname(rel)), { recursive: true })
      writeFileSync(join(root, rel), "ok")
      return check(edit(rel, agent, other))
    },
    skill: (name, agent) => guard(input("Skill", { skill: name }, agent)),
  }
}

test("a multi-file patch is refused once, naming every missing skill; the retry passes", () => {
  const r = routed()
  const input = {
    cwd: r.root, session_id: `multi-gate-${process.pid}-${Date.now()}`, tool_name: "apply_patch",
    tool_input: { patch: "*** Begin Patch\n*** Add File: app/page.tsx\n+ok\n*** Add File: app/db/schema.sql\n+ok\n*** End Patch" },
  }
  const first = guard(input)
  assert.equal(first.decision, "deny")
  assert.match(first.reason, /vercel-react-best-practices/)
  assert.match(first.reason, /`bar`/)
  assert.equal(guard(input), null) // once per skill: the refusal can never wedge a session
  mkdirSync(join(r.root, "app/db"), { recursive: true })
  writeFileSync(join(r.root, "app/page.tsx"), "ok")
  writeFileSync(join(r.root, "app/db/schema.sql"), "ok")
  assert.equal(check(input), null) // the refusal already named them
})

test("files written outside the file tools still get the advice after the fact", () => {
  const r = routed()
  const call = { session_id: `bash-advice-${process.pid}-${Date.now()}`, tool_use_id: `b${Math.random()}`, tool_name: "Bash", tool_input: { command: "node gen.mjs" }, cwd: r.root }
  const hook = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
  assert.equal(hook("guard").trim(), "") // a shell command is never gated
  mkdirSync(join(r.root, "app"), { recursive: true })
  writeFileSync(join(r.root, "app/page.tsx"), "ok")
  assert.match(hook("bash"), /vercel-react-best-practices/)
})

test("skill preflight can inspect a planned file without opening an edit or consuming the hint", () => {
  const r = routed()
  const suggest = () => execFileSync("node", [SCRIPT, "suggest", "app/new.tsx"], { cwd: r.root, encoding: "utf8" })
  assert.match(suggest(), /vercel-react-best-practices/)
  assert.match(suggest(), /vercel-react-best-practices/)
  assert.equal(r.edit("app/new.tsx").decision, "deny")
})

test("skill preflight points directly to repo-local skill content", () => {
  const r = routed()
  const folder = join(r.root, ".agents/skills/bar")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "SKILL.md"), "# project rule")
  const output = execFileSync("node", [SCRIPT, "suggest", "app/db/schema.sql"], { cwd: r.root, encoding: "utf8" })
  assert.match(output, /\.agents\/skills\/bar\/SKILL\.md/)
})

test("skill routing: the first mapped edit is refused once; a loaded skill or the retry passes", () => {
  const r = routed()
  assert.equal(r.edit("lib/a.ts"), null)
  assert.equal(r.edit("app/page.tsx").decision, "deny")
  assert.equal(r.edit("app/other.tsx"), null)
  assert.equal(r.advice("app/other.tsx"), null)
  const loaded = routed()
  loaded.skill("vercel-react-best-practices")
  assert.equal(loaded.edit("app/page.tsx"), null)
  assert.equal(loaded.edit("app/db/x.sql").decision, "deny") // another mapped skill is still missing
})

test("skill routing: when the once-only mark cannot be written, neither the gate nor the advice repeats", () => {
  const r = routed()
  const keys = ["TMPDIR", "TMP", "TEMP"]
  const saved = keys.map((k) => process.env[k])
  for (const k of keys) process.env[k] = join(r.root, "no-such-dir")
  try {
    assert.equal(r.edit("app/page.tsx"), null) // a refusal it cannot record would come back on every retry
    assert.equal(r.edit("app/page.tsx"), null) // the advice shares unloadedSkills, so it stays silent the same way
  } finally {
    keys.forEach((k, i) => (saved[i] === undefined ? delete process.env[k] : (process.env[k] = saved[i])))
  }
})

test("skill routing: the refusal gives a repo-local skill's absolute path to Read when the host does not list it", () => {
  const r = routed()
  mkdirSync(join(r.root, ".agents/skills/bar"), { recursive: true })
  writeFileSync(join(r.root, ".agents/skills/bar/SKILL.md"), "# project rule")
  const why = reason(r.edit("app/db/x.sql"))
  assert.ok(why.includes(join(r.root, ".agents/skills/bar/SKILL.md")), why)
  assert.match(why, /Read/)
})

test("skill routing: qualified skill calls suppress only the matching provider", () => {
  const r = routed({ skills: [{ glob: "app/**", skill: "vercel:react-best-practices" }] })
  r.skill("other:react-best-practices")
  assert.match(r.advice("app/page.tsx"), /vercel:react-best-practices/)
  const q = routed({ skills: [{ glob: "app/**", skill: "vercel:react-best-practices" }] })
  q.skill("vercel:react-best-practices")
  assert.equal(q.advice("app/page.tsx"), null)
})

test("skill routing: independent agents and sessions get their own advice", () => {
  const r = routed()
  r.skill("vercel-react-best-practices")
  assert.equal(r.advice("app/page.tsx"), null)
  assert.match(r.advice("app/page.tsx", "a1"), /vercel-react-best-practices/)
  assert.equal(r.advice("app/page.tsx", "a1"), null)
  assert.match(r.advice("app/page.tsx", undefined, "other-unique-session"), /vercel-react-best-practices/)
})

test("skill routing: a protected write still blocks and disabled hints stay silent", () => {
  const r = routed({ protect: [{ glob: "app/vendor/**", reason: "vendored" }] })
  assert.match(reason(r.edit("app/vendor/a.tsx")), /protected: vendored/)
  writeFileSync(join(r.root, ".claude/settings.local.json"), JSON.stringify({ skillOverrides: { "vercel-react-best-practices": "off" } }))
  assert.equal(r.edit("app/page.tsx"), null)
  assert.equal(r.advice("app/page.tsx"), null)
})

test("skill routing: disabling one qualified provider leaves a different provider available", () => {
  const r = routed({ skills: [
    { glob: "app/**", skill: "one:review" },
    { glob: "app/**", skill: "two:review" },
  ] })
  writeFileSync(join(r.root, ".claude/settings.local.json"), JSON.stringify({ skillOverrides: { "one:review": "off" } }))
  const advice = r.advice("app/page.tsx")
  assert.doesNotMatch(advice, /one:review/)
  assert.match(advice, /two:review/)
})

test("skill routing: unmapped repos get no state from skill calls", () => {
  const dir = mkdtempSync(join(tmpdir(), "sdlc-none-"))
  const before = readdirSync(tmpdir()).filter((name) => name.startsWith("sdlc-seen-")).sort()
  guard({ tool_name: "Skill", tool_input: { skill: "bar" }, cwd: dir, session_id: "no-project-skill" })
  guard({ tool_name: "mcp__x__y", tool_input: {}, cwd: dir, session_id: "no-project-skill" })
  assert.deepEqual(readdirSync(tmpdir()).filter((name) => name.startsWith("sdlc-seen-")).sort(), before)
})

// ---- stack routing and trace ------------------------------------------------------------------

let stackN = 0
/** A fake home with the named skills in its library, and a repo (no sdlc.json unless given) holding `files`. */
function stacked({ files = {}, skills = [], config, userMap } = {}) {
  const home = mkdtempSync(join(BASE, "home-"))
  for (const s of skills) {
    mkdirSync(join(home, ".agents/skills-library", s), { recursive: true })
    writeFileSync(join(home, ".agents/skills-library", s, "SKILL.md"), `# ${s}`)
  }
  if (userMap) {
    mkdirSync(join(home, ".agents"), { recursive: true })
    writeFileSync(join(home, ".agents/skills-map.json"), JSON.stringify(userMap))
  }
  const root = config ? repo(config) : mkdtempSync(join(BASE, "plain-"))
  if (!config) execFileSync("git", ["init", "-q"], { cwd: root })
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true })
    writeFileSync(join(root, f), text)
  }
  const session = `stack-${process.pid}-${Date.now()}-${stackN++}`
  process.env.SDLC_HOME = home
  const call = (tool, ti, agent) => ({ tool_name: tool, tool_input: ti, cwd: root, session_id: session, agent_id: agent })
  return {
    root, home, session,
    edit: (rel, agent) => guard(call("Edit", { file_path: join(root, rel), old_string: "a", new_string: "b" }, agent)),
    skill: (name, agent) => guard(call("Skill", { skill: name }, agent)),
    trace: () => (existsSync(join(home, ".sdlc/trace.jsonl")) ? readFileSync(join(home, ".sdlc/trace.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []),
  }
}
const EXPO = { "package.json": '{"dependencies":{"expo":"~58.0.0","react":"19"}}' }

test("stacks: a repo with no sdlc.json is routed by its manifests, once per skill, with the library path to Read", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router", "vercel-react-native-skills"] })
  const g = r.edit("src/app/index.tsx")
  assert.equal(g.decision, "deny")
  assert.match(g.reason, /expo-router/)
  assert.ok(g.reason.includes(join(r.home, ".agents/skills-library/expo-router/SKILL.md")), g.reason)
  assert.equal(r.edit("src/app/index.tsx"), null) // the retry passes
  assert.equal(r.edit("src/app/index.tsx", "other-agent")?.decision, "deny") // another agent is told too
})

test("stacks: a skill that is not on disk is never suggested", () => {
  const r = stacked({ files: EXPO, skills: [] })
  assert.equal(r.edit("src/app/index.tsx"), null)
})

test("stacks: a loaded skill is not asked for again", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  r.skill("expo-router")
  assert.equal(r.edit("src/app/index.tsx"), null)
})

test("stacks: the repo's own skills list wins, an empty one does not, and stacks:false opts out", () => {
  const files = EXPO
  const curated = stacked({ files, skills: ["expo-router", "bar"], config: { skills: [{ glob: "src/**", skill: "bar" }] } })
  for (const [f, t] of Object.entries(files)) writeFileSync(join(curated.root, f), t)
  assert.match(curated.edit("src/app/index.tsx").reason, /`bar`/)
  assert.equal(curated.edit("src/app/index.tsx"), null) // expo-router was never offered: the list is the repo's choice
  const open = stacked({ files, skills: ["expo-router"], config: {} })
  for (const [f, t] of Object.entries(files)) writeFileSync(join(open.root, f), t)
  assert.match(open.edit("src/app/index.tsx").reason, /expo-router/)
  const off = stacked({ files, skills: ["expo-router"], config: { stacks: false } })
  for (const [f, t] of Object.entries(files)) writeFileSync(join(off.root, f), t)
  assert.equal(off.edit("src/app/index.tsx"), null)
})

test("stacks: a monorepo package is detected from its own manifest; globs are relative to it", () => {
  const r = stacked({ files: { "apps/mobile/package.json": EXPO["package.json"] }, skills: ["expo-router"] })
  assert.match(r.edit("apps/mobile/src/app/index.tsx").reason, /expo-router/)
  assert.equal(stacked({ files: { "apps/mobile/package.json": EXPO["package.json"] }, skills: ["expo-router"] }).edit("src/app/x.tsx"), null)
})

test("stacks: the user's map replaces a default entry and adds its own", () => {
  const userMap = [{ id: "expo", when: [{ file: "package.json", has: '"expo"' }], skills: [{ glob: "src/**/*.tsx", skill: "mine" }] }]
  const r = stacked({ files: EXPO, skills: ["expo-router", "mine"], userMap })
  const why = r.edit("src/app/index.tsx").reason
  assert.match(why, /mine/)
  assert.doesNotMatch(why, /expo-router/)
})

test("stacks: a broken stacks map or user map never throws a hook", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  writeFileSync(join(r.home, ".agents/skills-map.json"), "{not json")
  assert.equal(r.edit("src/app/index.tsx").decision, "deny") // the default map still works
})

test("stacks: start names stack skills for an uncurated repo, and is silent when nothing matches", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  assert.match(start({ cwd: r.root, session_id: r.session }), /Skills by stack[^]*expo[^]*expo-router/)
  assert.equal(start({ cwd: stacked({ files: {}, skills: ["expo-router"] }).root, session_id: "s-empty" }), null)
  const curated = stacked({ files: EXPO, skills: ["expo-router"], config: { skills: [{ glob: "**", skill: "x" }] } })
  assert.doesNotMatch(start({ cwd: curated.root, session_id: curated.session }), /Skills by stack/)
})

test("trace: a gate and a later load are recorded, and the report says what was never loaded", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router", "vercel-react-native-skills"] })
  r.edit("src/app/index.tsx")
  r.skill("expo-router")
  const ev = r.trace()
  assert.deepEqual(ev.map((e) => e.ev), ["gate", "load"])
  assert.equal(ev[1].skill, "expo-router")
  const report = traceReport({ session: r.session })
  assert.match(report, /loaded[^\n]*expo-router/)
  assert.match(report, /not loaded[^\n]*vercel-react-native-skills/)
})

test("trace: Reads of a SKILL.md in the transcript are loads, scanned once per Stop", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  const tf = join(r.home, "t.jsonl")
  const line = (p) => JSON.stringify({ sessionId: r.session, message: { content: [{ type: "tool_use", name: "Read", input: { file_path: p } }] } })
  writeFileSync(tf, [line(join(r.home, ".agents/skills-library/expo-router/SKILL.md")), line(join(r.root, "README.md"))].join("\n") + "\n" + '{"half')
  scanTranscript({ transcript_path: tf, session_id: r.session })
  scanTranscript({ transcript_path: tf, session_id: r.session }) // nothing new: no duplicates
  assert.deepEqual(r.trace().map((e) => [e.ev, e.skill, e.via]), [["load", "expo-router", "read"]])
  assert.match(traceReport({ session: r.session }), /loaded: expo-router \(read\)/)
  scanTranscript({ transcript_path: join(r.home, "missing.jsonl") }) // never throws
})

test("stacks: a Skill call is recorded when the manifest sits below the session folder (monorepo)", () => {
  const r = stacked({ files: { "apps/mobile/package.json": EXPO["package.json"] }, skills: ["expo-router"] })
  r.skill("expo-router")
  assert.equal(r.edit("apps/mobile/src/app/index.tsx"), null)
})

test("stacks: a skill is refused once per repo, not once per package", () => {
  const pkg = '{"dependencies":{"next":"16","react-dom":"19"}}'
  const r = stacked({ files: { "apps/web/package.json": pkg, "apps/admin/package.json": pkg }, skills: ["vercel-react-best-practices"] })
  assert.equal(r.edit("apps/web/page.tsx").decision, "deny")
  assert.equal(r.edit("apps/admin/page.tsx"), null)
})

test("stacks: start from a parent folder names each child repo's stack", () => {
  const parent = mkdtempSync(join(BASE, "umbrella-"))
  const home = stacked({ skills: ["expo-router"] }).home
  const child = join(parent, "mobile")
  mkdirSync(child)
  writeFileSync(join(child, "package.json"), EXPO["package.json"])
  assert.match(start({ cwd: parent, session_id: "umb" }), /expo in mobile: expo-router/)
  assert.ok(home)
})

test("stacks: a plugin skill is found in the plugin cache by its qualified name", () => {
  const r = stacked({ files: { "index.html": "<html>" } })
  const dir = join(r.home, ".claude/plugins/cache/mk/modern-web-guidance/1.0.3/skills/modern-web-guidance")
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, "SKILL.md"), "# mwg")
  const g = r.edit("styles/app.css")
  assert.equal(g?.decision, "deny")
  assert.ok(g.reason.includes(join(dir, "SKILL.md")), g?.reason)
})

test("trace: an unknown session and a cut-off line do not break the report", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  r.edit("src/app/index.tsx")
  appendFileSync(join(r.home, ".sdlc/trace.jsonl"), '{"t":"cut')
  assert.match(traceReport({ session: r.session }), /gated 1,/)
  assert.match(traceReport({ session: "nope" }), /No trace for session nope/)
})

test("new skills: the first start records a baseline, a later unmapped install is said once, a mapped one never", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  const say = () => start({ cwd: r.root, session_id: r.session }) ?? ""
  assert.doesNotMatch(say(), /New skills/)
  for (const n of ["fresh-skill", "uniwind"]) {
    mkdirSync(join(r.home, ".agents/skills-library", n), { recursive: true })
    writeFileSync(join(r.home, ".agents/skills-library", n, "SKILL.md"), "#")
  }
  const msg = say()
  assert.match(msg, /New skills since the last session, in no stack map: fresh-skill./) // uniwind is mapped, so silent
  assert.doesNotMatch(say(), /New skills/)
})

test("start tells the agent where the on-demand library catalog is, only when there is one", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  assert.doesNotMatch(start({ cwd: r.root, session_id: "lib0" }) ?? "", /on demand/)
  mkdirSync(join(r.home, ".agents/skills-library/some-skill"), { recursive: true })
  writeFileSync(join(r.home, ".agents/skills-library/INDEX.md"), "# index")
  const msg = start({ cwd: r.root, session_id: "lib1" }) ?? ""
  assert.match(msg, /[0-9]+ more skills are on demand/)
  assert.ok(msg.includes("INDEX.md"))
})

test("init nudge: a git repo with a stack and no sdlc.json is offered sdlc-init once", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  assert.match(start({ cwd: r.root, session_id: "n1" }), /offer the sdlc-init skill once/)
  assert.doesNotMatch(start({ cwd: r.root, session_id: "n2" }) ?? "", /sdlc-init/)
  const plain = stacked({ files: {}, skills: [] })
  assert.equal(start({ cwd: plain.root, session_id: "n3" }), null) // no stack: no nudge
})

test("trace: an unwritable trace location never breaks the hook", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  writeFileSync(join(r.home, ".sdlc"), "a file where the folder should be")
  assert.equal(r.edit("src/app/index.tsx").decision, "deny")
})

test("R2: a plugin skill is found past a marketplace that does not hold the plugin", () => {
  const r = stacked({ files: { "index.html": "<html>" } })
  mkdirSync(join(r.home, ".claude/plugins/cache/aaa-empty/other/1.0/skills"), { recursive: true })
  const dir = join(r.home, ".claude/plugins/cache/zzz/modern-web-guidance/1.0.3/skills/modern-web-guidance")
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, "SKILL.md"), "# mwg")
  assert.ok(r.edit("styles/app.css")?.reason.includes(join(dir, "SKILL.md")))
})

test("R2: a library skill the agent already Read (per its transcript) does not refuse the edit; a subagent uses its own file", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router", "vercel-react-native-skills"] })
  const readLine = (name, agentId) => JSON.stringify({ agentId, sessionId: r.session, message: { content: [{ type: "tool_use", name: "Read", input: { file_path: join(r.home, ".agents/skills-library", name, "SKILL.md") } }] } }) + "\n"
  const tf = join(r.home, `${r.session}.jsonl`)
  writeFileSync(tf, readLine("expo-router"))
  const call = (agent) => ({ tool_name: "Edit", tool_input: { file_path: join(r.root, "src/app/index.tsx"), old_string: "a", new_string: "b" }, cwd: r.root, session_id: r.session, agent_id: agent, transcript_path: tf })
  const why = guard(call(undefined))?.reason
  assert.ok(why && !why.includes("`expo-router`") && why.includes("`vercel-react-native-skills`"), why) // read skill dropped, the other still asked
  const sub = join(r.home, r.session, "subagents")
  mkdirSync(sub, { recursive: true })
  writeFileSync(join(sub, "agent-sa1.jsonl"), readLine("expo-router", "sa1"))
  assert.ok(!guard(call("sa1"))?.reason.includes("`expo-router`")) // its own transcript has the Read
  assert.match(guard(call("sa2")).reason, /expo-router/) // another subagent has not
  scanTranscript({ transcript_path: tf, session_id: r.session })
  assert.deepEqual(r.trace().filter((e) => e.ev === "load").map((e) => e.agent).sort(), ["main", "sa1"])
})

test("R2: a state.json of the wrong shape is ignored, not fatal", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  mkdirSync(join(r.home, ".sdlc"), { recursive: true })
  for (const bad of ["null", "[1]", '{"nudged":"x","skills":5}']) {
    writeFileSync(join(r.home, ".sdlc/state.json"), bad)
    assert.doesNotThrow(() => start({ cwd: r.root, session_id: "bad" }))
  }
})

test("stacks: a default stack is switched off by replacing its id with no skills; trace --all totals the follow rate", () => {
  const userMap = [{ id: "expo", when: [{ file: "package.json", has: '"expo"' }], skills: [] }]
  assert.equal(stacked({ files: EXPO, skills: ["expo-router"], userMap }).edit("src/app/index.tsx"), null)
  const r = stacked({ files: EXPO, skills: ["expo-router", "uniwind"] })
  r.edit("src/app/index.tsx")
  r.skill("expo-router")
  assert.match(traceReport({ all: true }), /skills gated \d+, then loaded \d+ \(\d+%\)/)
})

test("the hook runs when started through a symlink or junction into the plugin (Antigravity's layout)", () => {
  const link = join(BASE, "linked-hooks")
  symlinkSync(dirname(SCRIPT), link, "junction")
  const home = mkdtempSync(join(BASE, "home-"))
  const out = spawnSync("node", [join(link, "sdlc.mjs"), "trace"], { encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
  assert.match(out.stdout, /No skill trace yet/)
})

// ---- reviewer model by round ------------------------------------------------------------------

const pkgFile = (stat) => {
  const f = join(BASE, `sdlc-review-${stackN++}.md`)
  writeFileSync(f, `# Review package\n\nRepo: x\n\n## Stat\n${stat}\n\n\n## Listed\n`)
  return f
}
const reviewAgent = (cwd, prompt, model) => guard({ tool_name: "Agent", tool_input: { prompt, description: "d", subagent_type: "sdlc:reviewer", ...(model && { model }) }, cwd })

test("reviewer model: R1 is opus; a small scoped fix round is sonnet; a big, risky or unmeasurable one is opus", () => {
  const root = repo({ riskyPaths: ["src/auth/**"] })
  const small = pkgFile(" src/a.mjs | 20 +++\n src/b.mjs | 10 ++\n docs/x.md | 300 +++\n src/a.test.mjs | 400 +++\n 4 files changed")
  const big = pkgFile(" src/a.mjs | 90 +++\n 1 file changed")
  const risky = pkgFile(" src/auth/login.mjs | 5 +-\n 1 file changed")
  const ask = (pkg, mode) => reviewAgent(root, `Review package: ${pkg}\nmode: ${mode}`, "opus")
  assert.equal(ask(small, "full"), null) // already opus
  assert.equal(reviewAgent(root, `Review package: ${big}\nmode: full`, "sonnet").updatedInput.model, "opus")
  assert.equal(ask(small, "scoped").updatedInput.model, "sonnet") // 30 code lines; docs and tests do not count
  assert.equal(reviewAgent(root, `Review package: ${small}\nmode: scoped`).updatedInput.model, "sonnet") // none passed: still set
  assert.equal(ask(big, "scoped"), null)
  assert.equal(ask(risky, "scoped"), null)
  assert.equal(reviewAgent(root, `Review package: ${join(BASE, "missing.md")}\nmode: scoped`, "sonnet").updatedInput.model, "opus")
  assert.equal(reviewAgent(root, "mode: scoped", "sonnet").updatedInput.model, "opus") // no package named
})

test("reviewer model: sdlc.json models and scopedReviewLines override the rule", () => {
  const small = pkgFile(" src/a.mjs | 20 +++\n 1 file changed")
  const always = repo({ scopedReviewLines: 0 })
  assert.equal(reviewAgent(always, `Review package: ${small}\nmode: scoped`, "sonnet").updatedInput.model, "opus")
  const wide = repo({ scopedReviewLines: 500 })
  assert.equal(reviewAgent(wide, `Review package: ${pkgFile(" src/a.mjs | 400 +++\n 1 file changed")}\nmode: scoped`, "opus").updatedInput.model, "sonnet")
  const pinned = repo({ models: { "sdlc:reviewer": "opus" } })
  assert.equal(reviewAgent(pinned, `Review package: ${small}\nmode: scoped`, "opus"), null)
})

test("reviewer model: several packages add up; a quoted mode does not change the round; a shortened risky path is opus; a pinned model is traced", () => {
  const root = repo({ riskyPaths: ["src/auth/**"] })
  const a = pkgFile(" src/a.mjs | 10 ++\n 1 file changed")
  const b = pkgFile(" src/b.mjs | 400 +++\n 1 file changed")
  assert.equal(reviewAgent(root, `Review package: ${a}\nReview package: ${b}\nmode: scoped`, "sonnet").updatedInput.model, "opus")
  assert.equal(reviewAgent(root, `Review package: ${a}\nReview package: ${join(BASE, "sdlc-review-missing.md")}\nmode: scoped`, "sonnet").updatedInput.model, "opus")
  assert.equal(reviewAgent(root, `Review package: ${a}\nmode: full\nAreas: "mode: scoped" -> sonnet`, "sonnet").updatedInput.model, "opus")
  const cut = pkgFile(" .../providers/oauth2/handlers/refresh-token-rotation-service.mjs | 5 +-\n 1 file changed")
  assert.equal(reviewAgent(root, `Review package: ${cut}\nmode: scoped`, "sonnet").updatedInput.model, "opus")
  assert.equal(reviewAgent(repo({}), `Review package: ${cut}\nmode: scoped`, "opus").updatedInput.model, "sonnet") // no risky paths set: nothing to protect
  const home = mkdtempSync(join(BASE, "home-"))
  process.env.SDLC_HOME = home
  reviewAgent(repo({ models: { "sdlc:reviewer": "opus" } }), `Review package: ${a}\nmode: scoped`, "opus")
  const ev = readFileSync(join(home, ".sdlc/trace.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l))
  assert.deepEqual(ev.map((e) => [e.ev, e.model, e.pinned]), [["review", "opus", true]])
})

test("reviewer model: a package named twice is counted once", () => {
  const a = pkgFile(" src/a.mjs | 40 +++\n 1 file changed")
  assert.equal(reviewAgent(repo({}), `Review package: ${a}\nsee ${a}\nmode: scoped`, "opus").updatedInput.model, "sonnet")
})

// ---- 0.7.0 events: repo on every line, refusals, check and verify runs, rotation, reviewer results -------------
const events = (home) => readTrace(home).events
const homeFor = () => {
  const home = mkdtempSync(join(BASE, "home-"))
  process.env.SDLC_HOME = home
  return home
}
const hook = (home, mode, payload) =>
  spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })

test("trace: every event names its repo, and load carries no absolute path", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  r.edit("src/app/index.tsx")
  r.skill("expo-router")
  const tf = join(r.home, "t.jsonl")
  writeFileSync(tf, JSON.stringify({ sessionId: r.session, message: { content: [{ type: "tool_use", name: "Read", input: { file_path: join(r.home, ".agents/skills-library/expo-router/SKILL.md") } }] } }) + "\n")
  scanTranscript({ transcript_path: tf, session_id: r.session, cwd: r.root })
  const ev = r.trace()
  assert.deepEqual(ev.map((e) => e.ev), ["gate", "load", "load"])
  for (const e of ev) {
    assert.equal(e.repo, basename(r.root), JSON.stringify(e))
    assert.equal(e.path, undefined)
  }
})

test("trace: refusals are traced by kind", () => {
  const home = homeFor()
  const key = "AKIA" + "ABCDEFGHIJKLMNOP"
  const root = repo({ protect: [{ glob: "v/**", reason: "vendored" }], denyBash: [{ pattern: "rm -rf", reason: "no" }], approve: [{ glob: "db/**", reason: "ticket" }], tests: ["**/*.test.js"] })
  const call = (p) => hook(home, "guard", { session_id: "k", ...p })
  call(edit(root, "v/a.ts"))
  call(edit(root, "src/a.ts", { new_string: `k = "${key}"` }))
  call({ tool_name: "Bash", tool_input: { command: "rm -rf build" }, cwd: root })
  call(edit(root, "db/1.sql"))
  call({ tool_name: "Skill", tool_input: { skill: "superpowers:subagent-driven-development" }, cwd: root })
  writeFileSync(join(root, ".git", "sdlc-fix-mode"), "x")
  call(edit(root, "a.test.js"))
  call(edit(root, "src/ok.ts")) // allowed: no event
  const kinds = events(home).filter((e) => e.ev === "deny")
  assert.deepEqual(kinds.map((e) => e.kind), ["protect", "secret", "denyBash", "approve", "sdd", "testfix"])
  assert.ok(kinds.every((e) => e.repo === basename(root) && e.session === "k"))
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  hook(r.home, "guard", { tool_name: "Edit", tool_input: { file_path: join(r.root, "src/app/index.tsx"), old_string: "a", new_string: "b" }, cwd: r.root, session_id: "k2" })
  assert.deepEqual(r.trace().filter((e) => e.ev === "deny").map((e) => e.kind), ["skill"])
})

test("trace: verify and check runs carry ms and result; a blocking verify says so", () => {
  const home = homeFor()
  const root = repo({ check: [{ glob: "*.js", run: "node --check {file}" }], verify: "exit 1" })
  writeFileSync(join(root, "a.js"), "let a = 1\n")
  check({ ...edit(root, "a.js"), session_id: "vc" })
  check({ ...edit(root, "a.md"), session_id: "vc" }) // no check command matches: no event
  verify({ session_id: "vc", cwd: root }, join(BASE, `state-vc-${process.pid}.json`))
  const ev = events(home).filter((e) => e.ev === "check" || e.ev === "verify")
  assert.deepEqual(ev.map((e) => [e.ev, e.result, e.blocked, e.repo]), [["check", "ok", undefined, basename(root)], ["verify", "fail", true, basename(root)]])
  assert.ok(ev.every((e) => Number.isInteger(e.ms) && e.ms >= 0))
})

test("trace: start records the plugin version and the repo; state keeps the repo root", () => {
  const home = homeFor()
  const root = repo({})
  start({ cwd: root, session_id: "st" })
  const v = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version
  assert.deepEqual(events(home).map((e) => [e.ev, e.v, e.repo]), [["start", v, basename(root)]])
  assert.equal(JSON.parse(readFileSync(join(home, ".sdlc/state.json"), "utf8")).repos[basename(root)], root)
})

test("trace: past 1 MB the file rotates and both halves are read", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  mkdirSync(join(r.home, ".sdlc"), { recursive: true })
  const line = JSON.stringify({ t: "2026-12-01T00:00:00.000Z", ev: "load", skill: "x".repeat(200), session: "old" }) + "\n"
  const n = Math.ceil(1_000_001 / line.length)
  writeFileSync(join(r.home, ".sdlc/trace.jsonl"), line.repeat(n) + "{cut\n")
  r.skill("expo-router")
  assert.ok(existsSync(join(r.home, ".sdlc/trace.1.jsonl")))
  r.skill("expo-router")
  const { events: ev, bad } = readTrace(r.home)
  assert.equal(ev.length, n + 2)
  assert.equal(bad, 1)
})

test("trace: a hook that throws records an error event", () => {
  const home = homeFor()
  const root = repo({})
  writeFileSync(join(root, ".claude", "sdlc.local.json"), "{ broken,")
  hook(home, "guard", edit(root, "a.ts"))
  const errs = events(home).filter((e) => e.ev === "error")
  assert.deepEqual(errs.map((e) => e.mode), ["guard"])
  assert.match(errs[0].msg, /JSON|position|Expected/i) // the cause is kept, so an audit can name it
})

test("trace: every finished subagent is recorded once with its weighted cost; a reviewer also with its counts", () => {
  const home = homeFor()
  const root = repo({})
  const tf = join(home, "s1.jsonl")
  writeFileSync(tf, "")
  const sub = join(home, "s1", "subagents")
  mkdirSync(sub, { recursive: true })
  const msg = (t, text, model = "claude-sonnet-5-5") => JSON.stringify({ type: "assistant", timestamp: t, message: { model, usage: { input_tokens: 2, cache_creation_input_tokens: 625, cache_read_input_tokens: 35524, output_tokens: 981 }, content: [{ type: "text", text }] } })
  const agent = (id, meta, lines) => {
    writeFileSync(join(sub, `agent-${id}.meta.json`), JSON.stringify(meta))
    writeFileSync(join(sub, `agent-${id}.jsonl`), lines.join("\n") + "\n")
  }
  agent("a1", { agentType: "sdlc:reviewer", finished: true, toolUseId: "toolu_1" }, [msg("2026-12-03T10:00:00.000Z", "reading"), msg("2026-12-03T10:01:30.000Z", "Verdict: fix 1\nCounts: must=1 should=2 minor=0")])
  agent("a2", { agentType: "sdlc:reviewer", finished: true, toolUseId: "toolu_2" }, [msg("2026-12-03T10:00:00.000Z", "Verdict: ship", "claude-opus-5-5")])
  agent("a3", { agentType: "sdlc:reviewer", finished: false, toolUseId: "toolu_3" }, [msg("2026-12-03T10:00:00.000Z", "x")])
  agent("a4", { agentType: "scout", finished: true, toolUseId: "toolu_4" }, [msg("2026-12-03T10:00:00.000Z", "x")])
  // Claude Code 2.1.330 often ends a subagent with a SubagentHandback tool call instead of text (shape from a real transcript)
  const handback = JSON.stringify({ type: "assistant", timestamp: "2026-12-03T10:02:00.000Z", message: { id: "m5", model: "claude-opus-5-5", usage: { input_tokens: 2, cache_creation_input_tokens: 630, cache_read_input_tokens: 50370, output_tokens: 1203 },
    content: [{ type: "tool_use", id: "toolu_x", name: "SubagentHandback", input: { message: "Verdict: fix 1\n\nNot checked: x\n\nCounts: must=0 should=1 minor=4" }, caller: { type: "direct" } }] } })
  agent("a5", { agentType: "sdlc:reviewer", finished: true, toolUseId: "toolu_5" }, [msg("2026-12-03T10:00:00.000Z", "reading"), handback])
  scanTranscript({ transcript_path: tf, session_id: "s1", cwd: root })
  scanTranscript({ transcript_path: tf, session_id: "s1", cwd: root })
  const got = events(home).filter((e) => e.ev === "reviewed" || e.ev === "agent").sort((a, b) => a.id.localeCompare(b.id))
  // per line: 2 + 625 × 1.25 + 35524 × 0.1 + 981 × 5 = 9240.65; the handback line: 2 + 787.5 + 5037 + 6015 = 11841.5
  assert.deepEqual(got.map(({ t, session, usd, ...rest }) => rest), [
    { ev: "reviewed", id: "toolu_1", model: "claude-sonnet-5-5", cost: 18481, turns: 2, ms: 90000, at: "2026-12-03T10:01:30.000Z", must: 1, should: 2, minor: 0, repo: basename(root) },
    { ev: "reviewed", id: "toolu_2", model: "claude-opus-5-5", cost: 9241, turns: 1, ms: 0, at: "2026-12-03T10:00:00.000Z", must: null, should: null, minor: null, repo: basename(root) },
    { ev: "agent", type: "scout", id: "toolu_4", model: "claude-sonnet-5-5", cost: 9241, turns: 1, ms: 0, at: "2026-12-03T10:00:00.000Z", repo: basename(root) },
    { ev: "reviewed", id: "toolu_5", model: "claude-opus-5-5", cost: 21082, turns: 2, ms: 120000, at: "2026-12-03T10:02:00.000Z", must: 0, should: 1, minor: 4, repo: basename(root) },
  ])
  // dollars: one line on opus 5.5 = (2 + 35524 x 0.05 + 625 x 1.25 + 981 x 5) x $4 / 1M = 0.0299; sonnet 5.5 is half that
  assert.deepEqual(got.map((e) => e.usd).slice(1, 3), [0.0299, 0.0149])
})

test("usageCost: price weights, a 1-hour cache write at 2, and one count per message id", () => {
  const u = { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 100, ephemeral_5m_input_tokens: 0 }, output_tokens: 10 }
  const line = (id, usage) => ({ type: "assistant", message: { id, usage } })
  // m1 is one reply written as two lines: 2 + 100 + 200 + 50; m2 has no split: 40 × 1.25
  assert.deepEqual(usageCost([line("m1", u), line("m1", u), line("m2", { input_tokens: 0, cache_creation_input_tokens: 40, output_tokens: 0 }), { type: "user" }]), { cost: 402, turns: 2, usd: null }) // no model on the line: no price
  assert.deepEqual(usageCost([]), { cost: 0, turns: 0, usd: null })
})

test("trace: each Stop records the main session's cost since the last Stop", () => {
  const home = homeFor()
  const root = repo({})
  const tf = join(home, "m1.jsonl")
  const line = (id) => JSON.stringify({ type: "assistant", message: { id, usage: { input_tokens: 10, output_tokens: 2 } } })
  writeFileSync(tf, [line("a"), line("a"), line("b")].join("\n") + "\n")
  scanTranscript({ transcript_path: tf, session_id: "m1", cwd: root })
  writeFileSync(tf, [line("a"), line("a"), line("b"), line("c")].join("\n") + "\n" + '{"type":"assistant","message":{"id":"d","usa')
  scanTranscript({ transcript_path: tf, session_id: "m1", cwd: root })
  scanTranscript({ transcript_path: tf, session_id: "m1", cwd: root }) // nothing new: no event
  assert.deepEqual(events(home).filter((e) => e.ev === "main").map(({ t, ...e }) => e), [
    { ev: "main", cost: 40, usd: null, turns: 2, session: "m1", repo: basename(root) }, // no model on the line: no price
    { ev: "main", cost: 20, usd: null, turns: 1, session: "m1", repo: basename(root) },
  ])
})

test("trace: the report picks the newest session with skill events, not one with only start or verify lines", () => {
  const r = stacked({ files: EXPO, skills: ["expo-router"] })
  r.edit("src/app/index.tsx")
  start({ cwd: r.root, session_id: "later-start-only" })
  const report = traceReport()
  assert.match(report, new RegExp(`session ${r.session}`))
  assert.doesNotMatch(report, /later-start-only/)
  assert.match(traceReport({ all: true }), /all sessions: 1,/)
})

test("trace: the review dispatch carries its tool_use id", () => {
  const home = homeFor()
  guard({ tool_name: "Agent", tool_use_id: "toolu_9", tool_input: { prompt: "mode: full", description: "d", subagent_type: "sdlc:reviewer" }, cwd: repo({}) })
  assert.equal(events(home).find((e) => e.ev === "review").id, "toolu_9")
})

test("doctor: missing skills, dead globs and unknown programs; ignored files and repo skills are fine", () => {
  const home = mkdtempSync(join(BASE, "doc-home-"))
  const old = process.env.SDLC_HOME
  process.env.SDLC_HOME = home
  try {
    const r = repo({
      skills: [{ glob: "src/**", skill: "own" }, { glob: "gone/**", skill: "nowhere" }],
      check: [{ glob: "**/*.js", run: "no-such-program-xyz {file}" }],
      riskyPaths: ["auth/**", ".env"],
      verify: "FOO=1 git --version",
    })
    for (const d of ["src", ".claude/skills/own"]) mkdirSync(join(r, d), { recursive: true })
    writeFileSync(join(r, "src/a.js"), "")
    writeFileSync(join(r, ".gitignore"), ".env\n")
    const first = start({ cwd: r })
    assert.match(first, /sdlc doctor/)
    assert.match(first, /skill nowhere is mapped but not installed/)
    assert.match(first, /globs that match no file: gone\/\*\*, auth\/\*\*/)
    assert.doesNotMatch(first, /\.env|own|no-such-program/) // ignored file, repo skill; start runs nothing
    assert.doesNotMatch(start({ cwd: r }), /sdlc doctor/) // once per plugin version
    const state = join(home, ".sdlc", "state.json")
    const st = JSON.parse(readFileSync(state, "utf8"))
    for (const k of Object.keys(st.checked)) st.checked[k] = "0.0.1" // as after an update
    writeFileSync(state, JSON.stringify(st))
    assert.match(start({ cwd: r }), /sdlc doctor/)
    const broken = repo({})
    writeFileSync(join(broken, ".claude/sdlc.json"), "{")
    const dropped = repo({})
    rmSync(join(dropped, ".claude/sdlc.json")) // seen once, then sdlc removed: not "ok"
    // Windows: the same folder spelled `c:` and `C:` is one repo
    const other = process.platform === "win32" ? r[0].toLowerCase() + r.slice(1) : r
    writeFileSync(state, JSON.stringify({ repos: { broken, demo: r, again: other, dropped, moved: join(BASE, "moved-away") } }))
    const out = execFileSync("node", [SCRIPT, "doctor"], { cwd: BASE, encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
    assert.equal(out.match(/skill nowhere/g).length, 1)
    assert.match(out, new RegExp(`${basename(broken)}[^\\n]*sdlc\\.json unreadable`))
    assert.match(out, /program not found: no-such-program-xyz/)
    assert.doesNotMatch(out, /program not found: (git|FOO)/)
    assert.match(out, new RegExp(`${basename(dropped)}[^\n]*no sdlc\.json`))
    const clean = repo({ skills: [] })
    assert.doesNotMatch(start({ cwd: clean }), /sdlc doctor/)
    assert.match(out, /moved-away[^\n]*folder not found/)
    // a `dir/**` glob over a folder that holds only ignored or dot files is not stale
    const jars = repo({ protect: [{ glob: "jars/**", reason: "built" }] })
    mkdirSync(join(jars, "jars"), { recursive: true })
    execFileSync("git", ["init", "-q"], { cwd: jars })
    assert.doesNotMatch(start({ cwd: jars }) ?? "", /match no file/)
  } finally {
    process.env.SDLC_HOME = old
  }
})

test("usageCost: dollars at list price per model, 0.05 cache read on opus 5.5, the haiku 5.5 long-prompt tier, null for an unknown model", () => {
  const at = (model, id, u) => ({ type: "assistant", message: { id, model, usage: u } })
  const u = { input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 0, output_tokens: 1_000_000 }
  // opus 5.5: $4 input + 1M x 0.05 x $4 read + 5 x $4 output = 4 + 0.2 + 20
  assert.equal(usageCost([at("claude-opus-5-5", "a", u)]).usd, 24.2)
  assert.equal(usageCost([at("claude-sonnet-4-6", "b", u)]).usd, 3 + 0.3 + 15) // 0.1 read share
  // haiku 5.5: a prompt over 100k tokens is billed at $0.50 input, under at $0.10
  const small = { input_tokens: 1000, output_tokens: 1000 }
  assert.equal(usageCost([at("claude-haiku-5-5", "c", small)]).usd, 0.0006)
  assert.equal(usageCost([at("claude-haiku-5-5", "d", { input_tokens: 200_000, output_tokens: 0 })]).usd, 0.1)
  assert.equal(usageCost([at("claude-opus-5-5", "e", u), at("some-new-model", "f", u)]).usd, null) // one unknown turn: no total
  // the real shape of a limit notice: model "<synthetic>", all-zero usage; it costs nothing and keeps the total
  const zero = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  assert.equal(usageCost([at("claude-opus-5-5", "g", u), at("<synthetic>", "h", zero)]).usd, 24.2)
  // the original Opus 4 id is priced at $15 input, not the $5 of 4.5 and later
  assert.equal(usageCost([at("claude-opus-4-20250514", "i", { input_tokens: 1_000_000, output_tokens: 0 })]).usd, 15)
  assert.equal(usageCost([at("claude-opus-4-8", "j", { input_tokens: 1_000_000, output_tokens: 0 })]).usd, 5)
})

// ---- delivery: skill text reaches context, not only its name ----------------------------------

const BODY = "RULE-CANARY: always do the thing."
function withSkill(r, name = "bar", body = BODY, head = "---\nname: x\ndescription: HIDDEN-FRONT\n---\n") {
  mkdirSync(join(r.root, ".agents/skills", name), { recursive: true })
  writeFileSync(join(r.root, ".agents/skills", name, "SKILL.md"), head + body)
}
const hookRun = (mode, input, host) => spawnSync("node", [SCRIPT, mode, ...(host ? [host] : [])], { input: JSON.stringify(input), encoding: "utf8" }).stdout

test("delivery: the refusal carries the skill body without its frontmatter", () => {
  const r = routed()
  withSkill(r, "bar", BODY.replaceAll("\n", "\r\n"), "---\r\nname: x\r\ndescription: HIDDEN-FRONT\r\n---\r\n")
  const why = reason(r.edit("app/db/x.sql"))
  assert.match(why, /RULE-CANARY/)
  assert.doesNotMatch(why, /HIDDEN-FRONT/)
  assert.equal(r.edit("app/db/x.sql"), null)
})

test("delivery: a skill that does not fit is pointed at, not cut; a second skill still arrives", () => {
  const r = routed({ skills: [{ glob: "app/**", skill: "big" }, { glob: "app/**", skill: "small" }] })
  withSkill(r, "big", "x".repeat(40_000))
  withSkill(r, "small")
  const why = reason(r.edit("app/a.ts"))
  assert.ok(why.length <= 1_500, String(why.length))
  assert.match(why, /too long to show\. Read [^\n]*big[^\n]*SKILL\.md to the end before/)
  assert.doesNotMatch(why, /xxxx/) // no half text: it costs tokens and was followed 1 of 5
  assert.match(why, /RULE-CANARY/)
})

test("delivery: a file without frontmatter is named, not injected", () => {
  const r = routed()
  withSkill(r, "bar", BODY, "")
  const why = reason(r.edit("app/db/x.sql"))
  assert.doesNotMatch(why, /RULE-CANARY/)
  assert.match(why, /SKILL\.md/)
  assert.doesNotMatch(why, /text below/)
})

test("delivery: after-write advice carries the body once; suggest stays names only", () => {
  const r = routed()
  withSkill(r)
  assert.doesNotMatch(execFileSync("node", [SCRIPT, "suggest", "app/db/s.sql"], { cwd: r.root, encoding: "utf8" }), /RULE-CANARY/)
  assert.match(r.advice("app/db/x.sql"), /RULE-CANARY/)
  assert.equal(r.advice("app/db/x.sql"), null)
})

test("delivery: rule cards arrive before the write where the host loads none itself", () => {
  const cards = (dir) => {
    const r = routed({ skills: [] })
    mkdirSync(join(r.root, dir, "rules"), { recursive: true })
    writeFileSync(join(r.root, dir, "rules/ui.md"), "---\npaths:\n  - app/**\n---\nCARD-CANARY")
    const input = { ...edit(r.root, "app/a.ts"), session_id: `cards-${Math.random()}` }
    return { claude: () => guard(input), other: () => guard(input, { nativeRules: false }) }
  }
  const a = cards(".claude")
  assert.equal(a.claude(), null) // Claude loads .claude/rules itself
  assert.match(a.other().reason, /CARD-CANARY/)
  assert.equal(a.other(), null)
  assert.match(cards(".agents").claude().reason, /CARD-CANARY/)
})

test("delivery: after a compaction the skill is delivered again", () => {
  const r = routed()
  withSkill(r)
  const session = `compact-${process.pid}-${Date.now()}`
  const input = { ...edit(r.root, "app/db/x.sql"), session_id: session }
  assert.match(guard(input).reason, /RULE-CANARY/)
  assert.equal(guard(input), null)
  start({ cwd: r.root, session_id: session, source: "compact" })
  assert.match(guard(input).reason, /RULE-CANARY/)
})

test("prompt routing: a bug request gets the debug skill once; others stay silent", () => {
  const r = routed({ providers: { debug: "dbg" }, routes: [{ when: "(", skills: ["dbg"] }, { when: "\\bzebra\\b", skills: ["zoo", 3] }, { skills: "no" }] })
  withSkill(r, "dbg")
  withSkill(r, "zoo", "ZOO-CANARY")
  const session = `prompt-${process.pid}-${Date.now()}`
  const ask = (text, extra) => hookRun("prompt", { prompt: text, cwd: r.root, session_id: session, ...extra })
  assert.equal(ask("add a debugging panel"), "")
  const out = JSON.parse(ask("there is a bug in checkout")).hookSpecificOutput
  assert.equal(out.hookEventName, "UserPromptSubmit")
  assert.match(out.additionalContext, /RULE-CANARY/)
  assert.equal(ask("the bug is still there"), "")
  assert.match(ask("sửa lỗi này giúp mình", { session_id: `${session}-vi` }), /RULE-CANARY/)
  assert.match(ask("feed the zebra"), /ZOO-CANARY/)
  assert.equal(JSON.parse(hookRun("prompt", { prompt: "a bug", cwd: r.root, session_id: `${session}-g` }, "gemini")).hookSpecificOutput.hookEventName, "BeforeAgent")
  const off = routed({ providers: { debug: "dbg" }, routes: false })
  withSkill(off, "dbg")
  assert.equal(hookRun("prompt", { prompt: "a bug", cwd: off.root, session_id: `${session}-off` }), "")
})

test("delivery: the trace records it and does not report a delivered skill as never loaded", () => {
  const r = routed()
  withSkill(r)
  const session = `traced-${process.pid}-${Date.now()}`
  guard({ ...edit(r.root, "app/db/x.sql"), session_id: session })
  const report = traceReport({ session })
  assert.match(report, /delivered: bar \(gate\)/)
  assert.match(report, /not loaded: none/)
})

test("delivery: a subagent gets its own copy of a rule card", () => {
  const r = routed({ skills: [] })
  mkdirSync(join(r.root, ".agents/rules"), { recursive: true })
  writeFileSync(join(r.root, ".agents/rules/ui.md"), "---\npaths:\n  - app/**\n---\nCARD-CANARY")
  const session = `agents-${process.pid}-${Date.now()}`
  const input = (extra) => ({ ...edit(r.root, "app/a.ts"), session_id: session, ...extra })
  assert.match(guard(input()).reason, /CARD-CANARY/)
  assert.match(guard(input({ agent_id: "a1" })).reason, /CARD-CANARY/)
  assert.equal(guard(input({ agent_id: "a1" })), null)
})

test("delivery: a Read from before a compaction no longer counts as loaded", () => {
  const r = routed()
  withSkill(r)
  const transcript = join(r.root, "t.jsonl")
  writeFileSync(transcript, `${JSON.stringify({ message: { content: [{ type: "tool_use", name: "Read", input: { file_path: join(r.root, ".agents/skills/bar/SKILL.md") } }] } })}\n`)
  const input = (session_id) => ({ ...edit(r.root, "app/db/x.sql"), session_id, transcript_path: transcript })
  const session = `reread-${process.pid}-${Date.now()}`
  assert.equal(guard(input(`${session}-before`)), null) // the Read counts
  start({ cwd: r.root, session_id: session, source: "compact", transcript_path: transcript })
  assert.match(guard(input(session)).reason, /RULE-CANARY/)
})

test("prompt routing: a skill over the per-request cap is delivered by a later request; TDD wording stays silent", () => {
  const r = routed({ providers: { debug: "dbg" }, routes: [{ when: "\\bfour\\b",skills: ["s1", "s2", "s3", "s4"] }] })
  for (const s of ["dbg", "s1", "s2", "s3", "s4"]) withSkill(r, s, `CANARY-${s}`)
  const session = `cap-${process.pid}-${Date.now()}`
  const ask = (text) => hookRun("prompt", { prompt: text, cwd: r.root, session_id: session })
  assert.doesNotMatch(ask("four please"), /CANARY-s4/)
  assert.match(ask("four again"), /CANARY-s4/)
  assert.equal(ask("write a failing test for the parser"), "")
  assert.match(ask("the build fails"), /CANARY-dbg/)
  assert.match(hookRun("prompt", { prompt: "the unit tests fail on main", cwd: r.root, session_id: `${session}-2` }), /CANARY-dbg/)
})

test("doctor: a repo where node cannot start is reported", () => {
  const bin = mkdtempSync(join(BASE, "nonode-"))
  writeFileSync(join(bin, "node"), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
  const r = routed({ pathPrepend: [bin] })
  assert.match(execFileSync("node", [SCRIPT, "doctor"], { cwd: r.root, encoding: "utf8" }), /node does not start/)
})

test("delivery: Claude's refusal carries a long skill whole; its context channels and other hosts stay small", () => {
  const long = `${"x\n".repeat(12_000)}END-CANARY`
  const make = () => {
    const r = routed()
    withSkill(r, "bar", long)
    return { ...edit(r.root, "app/db/x.sql"), session_id: `long-${Math.random()}` }
  }
  assert.match(JSON.parse(hookRun("guard", make())).hookSpecificOutput.permissionDecisionReason, /END-CANARY/)
  assert.doesNotMatch(JSON.parse(hookRun("guard", make(), "gemini")).reason, /END-CANARY/)
})

test("delivery: the trace counts the characters put in context", () => {
  const r = routed()
  withSkill(r)
  const session = `chars-${process.pid}-${Date.now()}`
  guard({ ...edit(r.root, "app/db/x.sql"), session_id: session })
  assert.match(traceReport({ session }), /put in context: [1-9]\d* characters/)
})

test("prompt routing: routes of this machine apply in any folder", () => {
  const home = mkdtempSync(join(BASE, "home-"))
  mkdirSync(join(home, ".sdlc"), { recursive: true })
  mkdirSync(join(home, ".claude/skills/mine"), { recursive: true })
  writeFileSync(join(home, ".claude/skills/mine/SKILL.md"), "---\nname: mine\n---\nMINE-CANARY")
  writeFileSync(join(home, ".sdlc/routes.json"), JSON.stringify([{ when: "bảng tính", skills: ["mine"] }]))
  const out = spawnSync("node", [SCRIPT, "prompt"], { input: JSON.stringify({ prompt: "làm Bảng Tính", cwd: home, session_id: `user-${Date.now()}` }), encoding: "utf8", env: { ...process.env, SDLC_HOME: home } }).stdout
  assert.match(out, /MINE-CANARY/)
})

test("delivery: the trace counts a delivery of rule cards alone", () => {
  const r = routed({ skills: [] })
  mkdirSync(join(r.root, ".agents/rules"), { recursive: true })
  writeFileSync(join(r.root, ".agents/rules/ui.md"), "---\npaths:\n  - app/**\n---\nCARD-CANARY")
  const session = `cardchars-${process.pid}-${Date.now()}`
  guard({ ...edit(r.root, "app/a.ts"), session_id: session })
  assert.match(traceReport({ session }), /put in context: [1-9]\d* characters/)
})

test("delivery: skills that fit together arrive whole, however uneven", () => {
  const r = routed({ skills: [{ glob: "app/**", skill: "long" }, { glob: "app/**", skill: "short" }] })
  withSkill(r, "long", `${"x".repeat(6_000)}LONG-END`)
  withSkill(r, "short", "SHORT-END")
  const why = reason(guard({ ...edit(r.root, "app/a.ts"), session_id: `uneven-${Math.random()}` }, { denyChars: 9_000 }))
  assert.match(why, /LONG-END/)
  assert.match(why, /SHORT-END/)
})

test("prompt routing: text the host wrote, not the user, matches no route", () => {
  const r = routed({ providers: { debug: "dbg" } })
  withSkill(r, "dbg")
  const ask = (text) => hookRun("prompt", { prompt: text, cwd: r.root, session_id: `host-${Math.random()}` })
  for (const text of [
    "<task-notification>\n<summary>there is a bug</summary>",
    "[SYSTEM NOTIFICATION - NOT USER INPUT]\nthere is a bug",
    "<system-reminder>there is a bug</system-reminder>",
    "<local-command-stdout>there is a bug</local-command-stdout>",
  ]) assert.equal(ask(text), "", text)
  assert.match(ask("<pasted_content id=\"1\">trace</pasted_content> there is a bug"), /RULE-CANARY/)
})

test("delivery: past the session cap an agent gets paths only, until a compaction", () => {
  const names = Array.from({ length: 9 }, (_, i) => `s${i}`)
  const r = routed({ skills: names.map((s) => ({ glob: `app/${s}.ts`, skill: s })) })
  for (const s of names) withSkill(r, s, `${"x".repeat(8_000)}END-${s}`)
  const session = `budget-${process.pid}-${Date.now()}`
  const why = (s, extra) => reason(guard({ ...edit(r.root, `app/${s}.ts`), session_id: session, ...extra }))
  const got = names.slice(0, 8).map((s) => why(s))
  assert.match(got[0], /END-s0/)
  assert.match(got[7], /too long to show/)
  assert.ok(got.join("").length < 65_000, String(got.join("").length))
  assert.match(why("s8", { agent_id: "a1" }), /END-s8/) // another agent has its own context
  start({ cwd: r.root, session_id: session, source: "compact" })
  assert.match(why("s0"), /END-s0/)
})

test("delivery: a host that sends no session id is not capped across runs", () => {
  const names = Array.from({ length: 9 }, (_, i) => `n${process.pid}-${Date.now()}-${i}`)
  const r = routed({ skills: names.map((s) => ({ glob: `app/${s}.ts`, skill: s })) })
  for (const s of names) withSkill(r, s, `${"x".repeat(8_000)}END-CANARY`)
  for (const s of names) assert.match(reason(guard(edit(r.root, `app/${s}.ts`))), /END-CANARY/)
})

/** hook, as the text the host gets: "" when it says nothing. */
const said = (...a) => { const r = hook(...a); return r.stdout + r.stderr } // a Stop hold goes to stderr

test("a shell ban follows a leading cd: the rules of the repo the command runs in, not the session's", () => {
  const kit = repo({ denyBash: [{ pattern: "^npm |&& npm ", reason: "pnpm only" }] })
  const other = repo({})
  const sh = (command) => guard({ tool_name: "Bash", tool_input: { command }, cwd: kit })?.kind ?? null
  assert.equal(sh(`cd "${other}" && npm test`), null)
  assert.equal(sh(`cd "${kit}" && npm test`), "denyBash")
  assert.equal(sh(`cd "${other}" && ls && cd "${kit}" && npm test`), "denyBash") // it comes back
  assert.equal(sh(`cd "${other}" && ls && cd - && npm test`), "denyBash")
  assert.equal(sh(`cd "${join(other, "missing")}" && npm test`), "denyBash")
  assert.equal(sh(`cd "${other}" || cd . && npm test`), "denyBash")
  if (process.platform === "win32") {
    const posix = (d) => `/${d[0].toLowerCase()}${d.slice(2).replaceAll("\\", "/")}`
    assert.equal(sh(`cd ${posix(other)} && npm test`), null)
    assert.equal(guard({ tool_name: "Bash", tool_input: { command: `cd ${posix(kit)} && npm test` }, cwd: other })?.kind, "denyBash")
  }
  // a gate on what cannot be undone keeps every repo's rule
  const gated = repo({ approve: [{ pattern: "deploy", reason: "production" }] })
  assert.equal(guard({ tool_name: "Bash", tool_input: { command: `cd "${other}" && deploy` }, cwd: gated })?.kind, "approve")
})

test("a plugin skill comes from the newest cached version, by number", () => {
  const home = homeFor()
  for (const v of ["1.0.0", "1.9.0", "1.10.0"]) {
    const d = join(home, ".claude", "plugins", "cache", "m", "plug", v, "skills", "deep")
    mkdirSync(d, { recursive: true })
    writeFileSync(join(d, "SKILL.md"), `---\nname: deep\n---\nBODY ${v}\n`)
  }
  const root = repo({ routes: [{ when: "dig", skills: ["plug:deep"] }] })
  const out = said(home, "prompt", { prompt: "dig here", cwd: root, session_id: `v-${basename(root)}` })
  assert.match(out, /BODY 1\.10\.0/)
})

test("routes is a known key, and a route to a skill that is not installed is reported", () => {
  const home = homeFor()
  const root = repo({ routes: [{ when: "x", skills: ["gone-skill", "@debug"] }] })
  assert.deepEqual(configProblems(root, { routes: [] }, home), [])
  mkdirSync(join(home, ".sdlc"), { recursive: true })
  writeFileSync(join(home, ".sdlc", "routes.json"), JSON.stringify([{ when: "y", skills: ["gone-too"] }]))
  const first = said(home, "start", { cwd: root, session_id: `r1-${basename(root)}` })
  assert.match(first, /routes: skill gone-skill is not installed/)
  assert.match(first, /routes\.json: skill gone-too is not installed/)
  assert.doesNotMatch(first, /@debug/)
  assert.doesNotMatch(said(home, "start", { cwd: root, session_id: `r2-${basename(root)}` }), /gone-/)
})

test("a prompt-routed skill just under the host's cap is shown whole, and the whole reply stays under it", () => {
  const home = homeFor()
  const d = join(home, ".claude", "skills", "long")
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, "SKILL.md"), `---\nname: long\n---\n${"x".repeat(9364)}\n`)
  const root = repo({ routes: [{ when: "dig", skills: ["long"] }] })
  const text = JSON.parse(said(home, "prompt", { prompt: "dig", cwd: root, session_id: `l-${basename(root)}` })).hookSpecificOutput.additionalContext
  assert.ok(text.includes("x".repeat(9364)), "whole")
  assert.ok(text.length < 10_000, String(text.length))
})

test("a skill the after-write advice had to cut still holds the next edit once, with its text", () => {
  const home = homeFor()
  const root = repo({ skills: [{ glob: "*.ts", skill: "big" }] })
  const d = join(root, ".claude", "skills", "big")
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, "SKILL.md"), `---\nname: big\n---\n${"y".repeat(12_000)}\n`)
  writeFileSync(join(root, "a.ts"), "")
  const e = { ...edit(root, "a.ts"), session_id: `c-${basename(root)}` }
  assert.match(said(home, "check", e), /too long to show/)
  assert.equal(said(home, "check", e).trim(), "") // the advice itself is said once
  assert.ok(said(home, "guard", e).includes("y".repeat(12_000)))
  assert.equal(said(home, "guard", e).trim(), "")
})

test("PRICES: Opus 5.6 and Sonnet 5.6 have their own rows", () => {
  const usd = (model) => usageCost([{ message: { id: model, model, usage: { input_tokens: 0, cache_read_input_tokens: 1_000_000, output_tokens: 0 } } }]).usd
  assert.equal(usd("claude-opus-5-6").toFixed(2), "0.20")
  assert.equal(usd("claude-sonnet-5-6").toFixed(2), "0.10")
})

test("a shell ban stays when the cd cannot work, or when the command still points at the session's repo", () => {
  const kit = repo({ denyBash: [{ pattern: "npm t|rm -rf", reason: "no" }] })
  const other = repo({})
  const kind = (command) => guard({ tool_name: "Bash", tool_input: { command }, cwd: kit })?.kind ?? null
  assert.equal(kind(`cd "${join(other, ".claude", "sdlc.json")}"; npm t`), "denyBash")
  assert.equal(kind(`cd "${other}" && rm -rf "${join(kit, "src")}"`), "denyBash")
  assert.equal(kind(`cd "${other}" && rm -rf ../${basename(kit)}/src`), "denyBash")
  assert.equal(kind(`cd "${other}" && npm t`), null)
  assert.equal(kind(`cd "${other}" && npm t ${basename(kit)}-copy`), null) // another folder that starts the same
  if (process.platform === "win32") assert.equal(kind(`cd "${other}" && rm -rf ../${basename(kit).toUpperCase()}/src`), "denyBash")
})

/** A session with fake subagents: `agent` writes one (a reply makes it finished), `stop` runs the Stop hook. */
function session(config, parent = BASE) {
  const home = homeFor()
  const root = repo(config, ".claude", parent)
  const id = `s-${basename(home)}`
  const tf = join(home, `${id}.jsonl`)
  writeFileSync(tf, "")
  const sub = join(home, id, "subagents")
  mkdirSync(sub, { recursive: true })
  let n = 0
  const agent = (agentType, prompt, reply) => {
    const a = `a${++n}`
    writeFileSync(join(sub, `agent-${a}.meta.json`), JSON.stringify({ agentType, toolUseId: a, ...(reply ? { finished: true } : {}) }))
    writeFileSync(join(sub, `agent-${a}.jsonl`), [
      { type: "user", timestamp: new Date(Date.now() - 5000 + n).toISOString(), message: { role: "user", content: prompt } },
      ...(reply ? [{ type: "assistant", timestamp: new Date(Date.now() - 4000 + n).toISOString(), message: { id: `m${a}`, model: "claude-opus-5-6", content: [{ type: "text", text: reply }] } }] : []),
    ].map((l) => JSON.stringify(l)).join("\n"))
  }
  const file = (rel, text) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
    said(home, "check", { ...edit(root, rel), session_id: id })
  }
  const stop = () => said(home, "verify", { cwd: root, session_id: id, transcript_path: tf, stop_hook_active: false }).trim()
  return { root, home, id, agent, file, stop }
}
const CLEAN = "Verdict: ship\nCounts: must=0 should=0 minor=0"

test("a spec nobody else read gets one line for the user, once, and holds nothing", () => {
  const s = session({})
  s.file("docs/sdlc/one/spec.md", "# Spec\n")
  s.agent("sdlc:spec-reader", "docs/sdlc/one/spec.md", null)
  assert.equal(s.stop(), "") // the reader is still at work
  const t = session({})
  t.file("docs/sdlc/one/spec.md", "# Spec\n")
  const out = JSON.parse(t.stop()) // valid JSON is a message to the user; a hold is plain text on stderr
  assert.match(out.systemMessage, /^sdlc: [^\n]*spec\.md has no fresh read yet[^\n]*$/)
  assert.equal(t.stop(), "")

  // A shell command writes one too; one that was committed before this session touched it was approved long ago.
  const u = session({})
  const e = { cwd: u.root, session_id: u.id, tool_name: "Bash", tool_use_id: "sh1", tool_input: { command: "write the spec" } }
  mkdirSync(join(u.root, "docs/sdlc/shell"), { recursive: true })
  said(u.home, "guard", e)
  writeFileSync(join(u.root, "docs/sdlc/shell/spec.md"), "# Spec\n")
  said(u.home, "bash", e)
  assert.match(u.stop(), /shell/)
  const o = session({})
  mkdirSync(join(o.root, "docs/sdlc/old"), { recursive: true })
  writeFileSync(join(o.root, "docs/sdlc/old/spec.md"), "# Spec\n")
  gitc(o.root, "add", "-A"); gitc(o.root, "commit", "-qm", "x")
  o.file("docs/sdlc/old/spec.md", "# Spec\nmore\n")
  assert.equal(o.stop(), "")
})

test("spec hold: only the Status line and a real result in the section count, not the words anywhere", () => {
  const template = readFileSync(new URL("../skills/sdlc/templates/spec.md", import.meta.url), "utf8")
  assert.match(template, /^## Fresh read/m)
  for (const [text, held] of [
    [template, true],
    ["# S\nStatus: draft\n\nA saved copy has `Status: lane M`.\n", true],
    ["# S\nStatus: draft\n\nStatus: lane M\n", true], // the first Status line decides
    ["# S\n\n## Fresh read\n\n## Next\nPoints: 3\n", true], // the result belongs to another section
    ["# S\n**Status:** lane M (reviewer copy)\n", false],
    ["# S\n\n## Fresh read\nPoints: 0, used: 0.\n", false],
    ["# S\n\n## Fresh read\n**Points:** 3\n", false],
  ]) {
    const s = session({})
    s.file("docs/sdlc/x/spec.md", text)
    assert.equal(/nobody but its author/.test(s.stop()), held, text.slice(0, 80))
  }
})

test("spec and proof: a folder with a space or parentheses, an artifacts folder written as ./docs/sdlc, and a spec.md beside it", () => {
  const parent = join(BASE, "my repos (v1)")
  mkdirSync(parent, { recursive: true })
  const s = session({ artifacts: "./docs/sdlc" }, parent)
  s.file("docs/spec.md", "# Product\n")
  s.file("spec.md", "# Product\n")
  s.file("docs/review.md", "## Proof\n| 1 | PASS | works |\n")
  assert.equal(s.stop(), "")
  s.file("docs/sdlc/a change (2)/spec.md", "# S\n")
  assert.match(s.stop(), /nobody but its author/)
  s.file("docs/sdlc/a change (2)/review.md", "## Proof\n| 1 | PASS | works |\n")
  assert.match(s.stop(), /says PASS without/)
})

test("a reviewer reply with no Counts: line is no review: Stop holds once per run, not while or after a resend", () => {
  const s = session({})
  s.agent("sdlc:reviewer", "mode: full", "I read it and it looks fine. Verdict: ship")
  s.agent("sdlc:reviewer", "mode: scoped", CLEAN) // a scoped round does not stand in for the full one
  assert.match(s.stop(), /no `Counts:` line.*did not happen/s)
  assert.equal(s.stop(), "")
  s.agent("sdlc:reviewer", "mode: full", "Looks fine.")
  s.agent("sdlc:reviewer", "mode: full", CLEAN)
  assert.equal(s.stop(), "")
  s.agent("sdlc:reviewer", "mode: full", "Looks fine.")
  s.agent("sdlc:reviewer", "mode: full", null) // the resend is at work
  assert.equal(s.stop(), "")
})

test("a PASS in a proof table this session wrote names what ran and its result, or a picture; else it is held once", () => {
  const rows = (table) => {
    const s = session({})
    s.file("docs/sdlc/x/review.md", `# R\n\n## Proof\n\n| Requirement | Result | Evidence |\n| --- | --- | --- |\n${table}\n\n## Next\n| 9 | PASS | |\n`)
    return s
  }
  const s = rows("| 1 | PASS | `npm test`: 12 pass |\n| 2 | PASS | works |\n| 3, 4 | **PASS** | |\n| 5 | NOT RUN | no phone |\n| `{files}` runs once | PASS | works |\n| README.md lists it | PASS | |\n| 6 | `{files}` runs once | PASS | works |\n| 7 | `npm test`: 3 pass | PASS |")
  assert.match(s.stop(), /PASS without.*: 2; 3, 4; `\{files\}` runs once; README\.md lists it; 6; 7\./s)
  assert.equal(s.stop(), "")
  assert.match(rows("| 1 | PASS | works |\r").stop(), /: 1\./) // Windows line ends
  // what ran, with no result: the claim that was never tried
  for (const bare of ["`npm test`", "ran `npm test`.", "drawer.spec.ts", "example page, `access.spec.ts`", "http://localhost:3000/users", "[the run](https://ci/runs/1)",
    "`npm test`, `pnpm check`", "`npm test` and `npm run lint`", "`a.spec.ts` và `b.spec.ts`", "a.spec.ts, b.spec.ts", "drawer.spec.ts:12"]) assert.match(rows(`| 1 | PASS | ${bare} |`).stop(), /: 1\./, bare)
  for (const fine of ["| 1 | PASS | http://localhost:3000/users lists both |", "| 1 | PASS | shots/HOME.PNG |", "| 1 | a | PASS | `npm test`: 3 pass |", "| 1 | PASS | 3 pass (`npm test`) |", "| 1 | PASS | `curl /x` → `200 OK` |", "| 1 | PASS | `curl /x`: `200 OK` |", "| 1 | PASS | `npm test` and `npm run lint` pass |",
    "| 1 | PASS | `npm test` (`12 pass, 0 fail`) |", "| 1 | PASS | `npm test`, `12 passed` |", "| 1 | PASS | `npm test` `exit 0` |", "| 1 | PASS | [12 of 12 pass](https://ci/runs/1) |",
    "| 1 | PASS | drawer.spec.ts qua |", "| 1 | PASS | [picture](a.png) |", "| 1 | PASS | shots/home.png |", "| 1 | FAIL | broken |\n| 2 | NOT RUN | no phone |"]) assert.equal(rows(fine).stop(), "", fine)
})

test("a message about a protected file or a test does not send the agent to undo somebody else's change", () => {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }], tests: ["**/*.test.ts"] })
  const e = { session_id: `u${process.pid}${Date.now()}`, tool_use_id: "b1", tool_name: "Bash", tool_input: { command: "x" }, cwd: root }
  const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(e), encoding: "utf8", cwd: root }).stdout
  spawnSync("node", [SCRIPT, "fix", "on"], { cwd: root })
  run("guard")
  mkdirSync(join(root, "vendor"))
  writeFileSync(join(root, "vendor/x.ts"), "b")
  writeFileSync(join(root, "a.test.ts"), "b")
  const text = run("bash")
  spawnSync("node", [SCRIPT, "fix", "off"], { cwd: root })
  assert.match(text, /vendor\/x\.ts is protected/)
  assert.match(text, /Fix mode/)
  assert.doesNotMatch(text, /git checkout/)
  assert.equal(text.match(/somebody else/g).length, 2)
})

test("a check with {files} runs once for all files of one command, and names them when it fails", () => {
  const log = "node -e \"require('fs').appendFileSync('runs.log', process.argv.slice(1).join(',') + '\\n'); process.exit(1)\""
  const root = repo({ check: [{ glob: "**/*.ts", run: `${log} {files}` }] })
  const e = { session_id: `f${process.pid}${Date.now()}`, tool_use_id: "b1", tool_name: "Bash", tool_input: { command: "x" }, cwd: root }
  const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(e), encoding: "utf8", cwd: root }).stdout
  run("guard")
  writeFileSync(join(root, "a.ts"), "1")
  writeFileSync(join(root, "b c.ts"), "1")
  writeFileSync(join(root, "d.md"), "1")
  assert.match(run("bash"), /check failed on a\.ts, b c\.ts/)
  assert.equal(readFileSync(join(root, "runs.log"), "utf8"), "a.ts,b c.ts\n")
  assert.match(check({ ...e, tool_name: "Edit", tool_input: { file_path: join(root, "a.ts") } }), /check failed on a\.ts/)
  assert.equal(readFileSync(join(root, "runs.log"), "utf8"), "a.ts,b c.ts\na.ts\n")
})

test("upstreams: a malformed entry is reported", () => {
  const root = repo({})
  const home = homeFor()
  assert.deepEqual(configProblems(root, { upstreams: [{ repo: "me/kit" }, { repo: "me/b", path: "../b" }] }, home), [])
  for (const upstreams of ["me/kit", {}, ["me/kit"], [null], [{ repo: " " }], [{ path: "../kit" }], [{ repo: "me/kit", path: 1 }]]) 
    assert.match(configProblems(root, { upstreams }, home).join(), /^upstreams: must be a list/, JSON.stringify(upstreams))
})

test("a spec nobody else read: the line waits until nothing holds the agent, and is not sent where only the agent would see it", () => {
  const s = session({ verify: "test ! -f broken" })
  s.file("docs/sdlc/x/spec.md", "# S\n")
  s.file("broken", "1")
  const failing = s.stop()
  assert.match(failing, /verify command fails/)
  assert.doesNotMatch(failing, /fresh read/)
  rmSync(join(s.root, "broken"))
  assert.match(JSON.parse(s.stop()).systemMessage, /no fresh read yet/) // not lost
  const a = session({})
  a.file("docs/sdlc/x/spec.md", "# S\n")
  const stop = { conversationId: a.id, workspacePaths: [a.root], terminationReason: "NO_TOOL_CALL" }
  const out = spawnSync("node", [SCRIPT, "verify", "antigravity"], { input: JSON.stringify(stop), encoding: "utf8", env: { ...process.env, SDLC_HOME: a.home } }).stdout
  assert.deepEqual(JSON.parse(out), {})
})

test("proof rows from an earlier change are left alone; the session's own are judged, committed or not", () => {
  const table = (...rows) => `## Proof\n\n| Requirement | Result | Evidence |\n| --- | --- | --- |\n${rows.join("\n")}\n`
  const s = session({})
  const file = join(s.root, "docs/sdlc/x/review.md")
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, table("| old | PASS | works |"))
  gitc(s.root, "add", "-A"); gitc(s.root, "commit", "-qm", "earlier")
  s.file("docs/sdlc/x/review.md", table("| old     | PASS | works |")) // only the formatter's padding
  assert.equal(s.stop(), "")
  s.file("docs/sdlc/x/review.md", table("| old | PASS | works |", "| new | PASS | works |"))
  gitc(s.root, "commit", "-qam", "mine")
  assert.match(s.stop(), /in these rows: new\./)

  // written and committed by one shell command
  const c = session({})
  writeFileSync(join(c.root, "a.txt"), "1")
  gitc(c.root, "add", "-A"); gitc(c.root, "commit", "-qm", "init")
  const e = { cwd: c.root, session_id: c.id, tool_name: "Bash", tool_use_id: "c1", tool_input: { command: "write and commit" } }
  said(c.home, "guard", e)
  mkdirSync(join(c.root, "docs/sdlc/y"), { recursive: true })
  writeFileSync(join(c.root, "docs/sdlc/y/review.md"), table("| mine | PASS | works |"))
  gitc(c.root, "add", "-A"); gitc(c.root, "commit", "-qm", "mine")
  said(c.home, "bash", e)
  assert.match(c.stop(), /in these rows: mine\./)
})

// ---- Stop judges this session's own work; what git itself brings in is no edit ---------------------------------

test("Stop says nothing about the lessons of a worktree this session only reviewed", () => {
  const s = session({})
  const old = repo({})
  mkdirSync(join(old, "docs", "sdlc"), { recursive: true })
  writeFileSync(join(old, "docs", "sdlc", "lessons.md"), "- 2026-12-01 `x-y` a | guard: none\n- 2026-12-02 `x-y` b | guard: none\n")
  const pkg = join(BASE, `sdlc-review-${basename(old)}.md`)
  writeFileSync(pkg, `Repo: ${old}\n`)
  s.agent("sdlc:reviewer", `mode: full\nPackage: ${pkg}`, "Counts: must=1 should=0 minor=0")
  assert.equal(s.stop(), "")
})

/** A repo with a branch `up` that changes a protected file, a mapped file and a.ts, and a shell run through both hooks. */
function gitRepo() {
  const root = repo({ protect: [{ glob: "vendor/**", reason: "vendored" }], skills: [{ glob: "**/*.ts", skill: "bar" }], check: [{ glob: "**/*.ts", run: "! grep -q bad {file}" }] })
  const git = (...a) => gitc(root, ...a).toString().trim()
  mkdirSync(join(root, "vendor"))
  for (const f of ["vendor/x.ts", "a.ts", "b.ts"]) writeFileSync(join(root, f), "one\n")
  git("add", "-A"); git("commit", "-qm", "init")
  const main = git("rev-parse", "--abbrev-ref", "HEAD")
  git("checkout", "-qb", "up")
  for (const f of ["vendor/x.ts", "a.ts"]) writeFileSync(join(root, f), "bad up\n")
  git("commit", "-qam", "theirs") // written just now: its age does not tell it from the session's own
  git("checkout", "-q", main)
  let n = 0
  const shell = (cmd) => {
    const call = { session_id: `own-${basename(root)}`, tool_use_id: `g${n++}`, tool_name: "Bash", tool_input: { command: cmd }, cwd: root }
    const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
    run("guard")
    spawnSync(bash, ["-c", cmd], { cwd: root, env: { ...process.env, GIT_AUTHOR_NAME: "e", GIT_AUTHOR_EMAIL: "e@x", GIT_COMMITTER_NAME: "e", GIT_COMMITTER_EMAIL: "e@x" } })
    return run("bash")
  }
  return { root, git, main, shell }
}

test("files that git itself brings in are no edits: no warning, no skill text, no check", () => {
  for (const cmd of ["git cherry-pick up", "git cherry-pick -n up", "git merge --no-ff --no-edit up", "git merge --no-ff --no-commit up", "git checkout up -- .", "git checkout -q up"]) {
    const r = gitRepo()
    assert.equal(r.shell(cmd), "", cmd)
    assert.equal(readFileSync(join(r.root, "a.ts"), "utf8").trim(), "bad up", cmd) // it did bring the file in
  }
  const r = gitRepo()
  writeFileSync(join(r.root, "b.ts"), "mine\n")
  r.git("commit", "-qam", "own")
  assert.equal(r.shell("git rebase up"), "")
})

test("the session's own change beside a git command is still an edit", () => {
  assert.match(gitRepo().shell("git cherry-pick up && echo mine > vendor/x.ts"), /vendor\/x\.ts is protected/)
  assert.match(gitRepo().shell("git cherry-pick up && echo mine > vendor/x.ts && git commit -qam own"), /vendor\/x\.ts is protected/)
  assert.match(gitRepo().shell("git cherry-pick -n up && echo bad mine > b.ts"), /check failed on b\.ts/)
  assert.match(gitRepo().shell("echo mine > vendor/x.ts && git add -A && git checkout -qb work"), /vendor\/x\.ts is protected/)
  assert.match(gitRepo().shell("echo mine > vendor/x.ts && git add -A && echo 'now git merge'"), /vendor\/x\.ts is protected/)
})

test("a conflict the same command resolved is the session's edit; one still open is not", () => {
  const r = gitRepo()
  for (const f of ["a.ts", "vendor/x.ts"]) writeFileSync(join(r.root, f), "ours\n")
  r.git("commit", "-qam", "ours")
  assert.equal(r.shell("git merge up"), "")
  r.git("merge", "--abort")
  const out = r.shell("git merge up; echo 'bad resolved' > a.ts; echo mine > vendor/x.ts")
  assert.match(out, /check failed on a\.ts/)
  assert.match(out, /vendor\/x\.ts is protected/)
})

test("a submodule in conflict does not stop the check of the other files", () => {
  const r = gitRepo()
  const at = (branch, commit) => {
    r.git("checkout", "-q", branch)
    r.git("update-index", "--add", "--cacheinfo", `160000,${commit},sub`)
    r.git("commit", "-qm", `sub on ${branch}`)
  }
  r.git("checkout", "-qb", "mine")
  mkdirSync(join(r.root, "sub"))
  at("up", "1".repeat(40))
  at("mine", "2".repeat(40))
  mkdirSync(join(r.root, "sub"), { recursive: true })
  assert.match(r.shell("git merge up; echo mine > vendor/x.ts"), /vendor\/x\.ts is protected/)
})

test("a file with an open merge conflict is not checked; once resolved it is", () => {
  const r = gitRepo()
  writeFileSync(join(r.root, "a.ts"), "ours\n")
  r.git("commit", "-qam", "ours")
  assert.equal(r.shell("git merge up"), "")
  assert.match(readFileSync(join(r.root, "a.ts"), "utf8"), /^<{7} /m)
  const edited = () => check({ ...edit(r.root, "a.ts"), session_id: `conf-${basename(r.root)}` }) ?? ""
  assert.doesNotMatch(edited(), /check failed/) // one of several conflicts edited
  const past = new Date(Date.now() - 60_000)
  utimesSync(join(r.root, "vendor/x.ts"), past, past) // a command is taken to have written what is a second older than itself
  assert.doesNotMatch(r.shell("touch a.ts"), /check failed/)
  writeFileSync(join(r.root, "a.ts"), "bad, still marked unmerged\n")
  assert.match(edited(), /check failed on a\.ts/)
})

// ---- 0.15.0 ---------------------------------------------------------------------------------------

test("session start says nothing of the lessons: the count was wrong, and the skill searches the file by path", () => {
  const root = repo({})
  mkdirSync(join(root, "docs", "sdlc"), { recursive: true })
  writeFileSync(join(root, "docs", "sdlc", "lessons.md"), "- 2026-12-01 `x-y` a | guard: none\n- 2026-12-02 `x-y` b | guard: none\n")
  assert.doesNotMatch(start({ cwd: root }), /x-y|no guard/)
})

const ps = (root, command, more) => ({ ...fixture("pre-powershell.json", root, "claude"), permission_mode: "default", tool_input: { command }, ...more })

test("PowerShell (real payload): the bans and gates of the shell hold there too", () => {
  const ban = { pattern: "(^|[;&|\\s])(npm|yarn|npx)\\s", reason: "pnpm only" } // the ban of the project that missed it
  const root = repo({ denyBash: [ban], approve: [{ pattern: "deploy", reason: "the owner" }] })
  const kind = (command) => guard(ps(root, command))?.kind ?? null
  assert.equal(guard({ ...fixture("pre-powershell.json", root, "claude") }), null)
  for (const bad of [
    "npm install left-pad",
    "$env:CI = '1'; npm install x",
    '$d = "C:\\tmp\\"; npm install "x"', // a backslash is no escape: the string ends before the command
    "$q = \"a `\" b\"; npm install 'x'",
    "$q = 'it''s'; npm install 'x'",
    'powershell -NoProfile -Command "npm install x"',
    "pwsh -c 'npm install x'",
    'cmd /c "npm install x"',
    "bash -c 'npm install x'",
    'Invoke-Expression "npm install x"',
    "# don't\nnpm install 'x'",
    "<# don't use yarn #>\nnpm install 'x'",
    "ls;# don't\nnpm install 'x'",
    'echo `"hi`"; npm install "x"',
    'iex -c "npm install x"',
    'Invoke-Expression -Command:"npm install x"',
    'iex ("npm install x")',
    'iex("npm install x")',
    'powershell "npm install x"',
    'powershell -ExecutionPolicy Bypass "npm install x"',
    'pwsh -Command:"npm install x"',
    "pwsh -Command ('npm install x')",
    "pwsh -cwa 'npm install x'",
    "bash -ce 'npm install x'",
    "bash -euxc 'npm install x'",
    '$x = powershell "npm install x"',
    'ls; powershell "npm install x"',
  ]) assert.equal(kind(bad), "denyBash", bad)
  for (const ok of [
    "git commit -m \"docs: never npm install x\"",
    "Select-String -Path docs -Pattern 'use npm install'",
    "Set-Content a.md @'\nit's: npm install x\n'@",
    "Set-Content a.md @\"\nsay \"npm install x\"\n\"@",
    "pnpm add x",
    "git switch powershell\ngit commit -m 'never npm install x'",
    "gh pr create -l powershell -t 'never npm install x'",
    'Select-String -Path ci.sh -SimpleMatch "use npm install"',
    'Select-String -Path run-powershell.md -Pattern "use npm install"',
  ]) assert.equal(kind(ok), null, ok)
  assert.equal(kind("./deploy.ps1"), "approve")
})

test("PowerShell: the rules follow Set-Location as they follow cd", () => {
  const kit = repo({ denyBash: [{ pattern: "npm t", reason: "no" }] })
  const other = repo({})
  const kind = (command, cwd = kit) => guard(ps(cwd, command))?.kind ?? null
  for (const go of ["Set-Location", "cd", "sl", "Push-Location", "set-location -LiteralPath", "Set-Location -Path"]) {
    assert.equal(kind(`${go} "${other}"; npm t`), null, go)
    assert.equal(kind(`${go} '${kit}'; npm t`, other), "denyBash", go)
  }
  for (const back of ["Pop-Location", "(Pop-Location)", "Pop-Location|Out-Null", "& { ls; Pop-Location}"])
    assert.equal(kind(`Push-Location "${other}"; ls; ${back}; npm t`), "denyBash", back)
  assert.equal(kind(`Set-Location -Path:"${kit}"; npm t`, other), "denyBash")
  if (process.platform === "win32") assert.equal(kind(`Set-Location ~\\${relative(homedir(), kit)}; npm t`, other), "denyBash")
  assert.equal(kind("Set-Location $d; npm t"), "denyBash") // a folder nobody can know: the session's rules stay
})

test("PowerShell: a file the command wrote is checked like one that Bash wrote", () => {
  const root = repo({ check: [{ glob: "**/*.ts", run: "! grep -q bad {file}" }], protect: [{ glob: "gen/**", reason: "generated", via: "make-gen" }] })
  const call = ps(root, "Set-Content a.ts bad", { session_id: `ps-${basename(root)}` })
  const run = (mode) => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify(call), encoding: "utf8" }).stdout
  assert.equal(run("guard"), "")
  writeFileSync(join(root, "a.ts"), "bad")
  mkdirSync(join(root, "gen"))
  writeFileSync(join(root, "gen", "x"), "1")
  const out = run("bash")
  assert.match(out, /check failed on a\.ts/)
  assert.match(out, /gen\/x is protected/)
  const wired = JSON.parse(readFileSync(new URL("./claude-codex.json", import.meta.url), "utf8")).hooks
  for (const event of ["PreToolUse", "PostToolUse"]) assert.ok(wired[event].some((h) => new RegExp(`^(${h.matcher})$`).test("PowerShell")), event)
})

test("delegated: session start names what the owner handed over; an unknown entry is reported and grants nothing", () => {
  const line = (delegated) => start({ cwd: repo({ delegated }) })
  assert.match(line(["spec", "merge", "last-round"]), /The owner delegated in [^:]+: spec, merge, last-round/)
  assert.doesNotMatch(line(["spec", "merge", "last-round"]), /Config problems/)
  assert.doesNotMatch(start({ cwd: repo({}) }), /delegated/)
  assert.doesNotMatch(line([]), /delegated/)
  const local = repo({ delegated: ["spec"] })
  writeFileSync(join(local, ".claude", "sdlc.local.json"), JSON.stringify({ delegated: ["merge"] }))
  assert.match(start({ cwd: local }), /The owner delegated in [^:]+: spec \(/) // git ignores that file: nobody would see it
  const typo = line(["spec", "push"])
  assert.match(typo, /The owner delegated in [^:]+: spec \(/)
  assert.match(typo, /Config problems in .*delegated: must be a list/)
  for (const d of ["merge", { merge: true }, [null], null]) {
    const m = line(d)
    assert.match(m, /delegated: must be a list/, JSON.stringify(d))
    assert.doesNotMatch(m, /The owner delegated/, JSON.stringify(d))
  }
})

test("verifyFull: a malformed list is reported, doctor looks for its programs, and Stop never runs it", () => {
  const home = homeFor()
  const c = { verify: "true", verifyFull: [{ glob: "src/**", run: "no-such-program-abc --all" }, { glob: ["e2e/**", "src/**"], run: "echo ran > full.log" }] }
  const root = repo(c)
  assert.deepEqual(configProblems(root, c, home), [])
  for (const verifyFull of ["pnpm e2e", [null], [{ glob: "a" }], [{ run: "x" }], [{ glob: "a", run: " " }]])
    assert.match(configProblems(root, { verifyFull }, home).join(), /^verifyFull: must be a list/, JSON.stringify(verifyFull))
  mkdirSync(join(root, "src"))
  writeFileSync(join(root, "src", "a.js"), "1")
  const out = execFileSync("node", [SCRIPT, "doctor"], { cwd: root, encoding: "utf8", env: { ...process.env, SDLC_HOME: home } })
  assert.match(out, /program not found: no-such-program-abc/)
  assert.match(out, /match no file: e2e/)
  const s = session(c)
  s.file("src/a.js", "1")
  s.stop()
  assert.equal(existsSync(join(s.root, "full.log")), false)
})

test("doctor names a generated file with no via, and lines of CLAUDE.md that delegated can hold; session start does not", () => {
  const root = repo({ protect: [{ glob: "src/routeTree.gen.ts", reason: "generated from src/routes by pnpm build" }, { glob: "api/**", reason: "generated", via: "pnpm codegen" }, { glob: "vendor/**", reason: "vendored" }] })
  for (const d of ["src", "api", "vendor"]) mkdirSync(join(root, d))
  for (const f of ["src/routeTree.gen.ts", "api/a", "vendor/a"]) writeFileSync(join(root, f), "")
  writeFileSync(join(root, "CLAUDE.md"), [
    "# Shop",
    "- Push a branch, open a pull request, and merge it once its review is closed and CI is green.",
    "- A merge into main goes live within minutes.",
    "- The owner delegated the approval of each stage's spec.",
    "- A Must that was fixed after the third review gets one more scoped review.",
    "- Read the spec before you build. CI runs the whole suite.",
    "- Only the user merges.",
    "- Do not merge; I merge myself.",
    "- Ask me before merging to main.",
    "- spec.md must be approved by somebody.",
  ].join("\n"))
  const out = execFileSync("node", [SCRIPT, "doctor"], { cwd: root, encoding: "utf8", env: { ...process.env, SDLC_HOME: homeFor() } })
  assert.match(out, /protect: src\/routeTree\.gen\.ts is generated but has no via/)
  assert.doesNotMatch(out, /(api|vendor)\/\*\* is generated/)
  assert.match(out, /CLAUDE\.md lines 2, 4, 5, 7, 8, 9, 10 /)
  assert.doesNotMatch(start({ cwd: root }), /no via|CLAUDE\.md lines/)
})

test("check.fix runs before the check, so only what it could not mend is reported", () => {
  const mend = "node -e \"const fs=require('fs');for(const f of process.argv.slice(1)){fs.writeFileSync(f,fs.readFileSync(f,'utf8').replaceAll('ugly','neat'));fs.appendFileSync('fix.log',f+' ')}\""
  for (const key of ["{file}", "{files}"]) {
    const root = repo({ check: [{ glob: "**/*.ts", fix: `${mend} ${key}`, run: `! grep -l -e ugly -e wrong ${key}` }], protect: [{ glob: "gen/**", reason: "x" }] })
    const text = (f) => readFileSync(join(root, f), "utf8")
    gitc(root, "commit", "-qm", "init", "--allow-empty")
    const e = { session_id: `fix-${basename(root)}`, tool_use_id: "b1", tool_name: "Bash", tool_input: { command: "x" }, cwd: root }
    const run = (mode, command = "x") => spawnSync("node", [SCRIPT, mode], { input: JSON.stringify({ ...e, tool_input: { command } }), encoding: "utf8", cwd: root }).stdout
    writeFileSync(join(root, "a.ts"), "ugly")
    assert.equal(check(edit(root, "a.ts")), null, key)
    assert.equal(text("a.ts"), "neat")
    writeFileSync(join(root, "a.ts"), "ugly wrong")
    assert.match(check(edit(root, "a.ts")), /check failed on a\.ts/)
    assert.equal(text("a.ts"), "neat wrong")
    // staged, committed or protected: the file stays as it is and the check speaks
    run("guard")
    mkdirSync(join(root, "gen"))
    for (const f of ["s.ts", "gen/g.ts", "w.ts"]) writeFileSync(join(root, f), "ugly")
    gitc(root, "add", "s.ts")
    const out = run("bash")
    assert.match(out, /s\.ts/)
    assert.match(out, /check failed on [^\n]*gen\/g\.ts/)
    assert.deepEqual(["s.ts", "gen/g.ts", "w.ts"].map(text), ["ugly", "ugly", "neat"], key)
    run("guard")
    writeFileSync(join(root, "c.ts"), "ugly")
    gitc(root, "add", "c.ts"); gitc(root, "commit", "-qm", "c")
    assert.match(run("bash", "git add c.ts; git commit -qm c"), /c\.ts/)
    assert.equal(text("c.ts"), "ugly", key)
  }
})

test("check.fix that fails or hangs never hides the check", () => {
  const root = repo({ check: [{ glob: "*.ts", fix: "exit 3", run: "! grep -q bad {file}" }] })
  writeFileSync(join(root, "a.ts"), "bad")
  assert.match(check(edit(root, "a.ts")), /check failed on a\.ts/)
  writeFileSync(join(root, "a.ts"), "good")
  assert.equal(check(edit(root, "a.ts")), null)
  // killed in the middle of a write: the file gets its text back
  const slow = repo({ check: [{ glob: "*.ts", fix: "printf ha > {file}; sleep 5", run: "true", timeout: 1 }], tests: ["*.test.ts"] })
  writeFileSync(join(slow, "a.ts"), "whole")
  check(edit(slow, "a.ts"))
  assert.equal(readFileSync(join(slow, "a.ts"), "utf8"), "whole")
  // one that would write after its time is over, under a shell and a child of its own: it is ended, so a later edit stays
  writeFileSync(join(slow, "late.mjs"), 'import { spawnSync } from "node:child_process"; import { writeFileSync } from "node:fs"\nif (process.argv[3]) setTimeout(() => writeFileSync(process.argv[2], "late"), 2500)\nelse spawnSync(process.execPath, [process.argv[1], process.argv[2], "child"])')
  // the shape of an npm or pnpm shim: on Windows its exec leaves the tool without a parent
  writeFileSync(join(slow, "shim"), '#!/bin/sh\nexec node late.mjs "$@"\n', { mode: 0o755 })
  const forms = ["true; node late.mjs {file}; true", "./shim {file} && ./shim {file}", "./shim {file} >/dev/null 2>&1; true", "echo {file} | xargs node late.mjs", "timeout 60 ./shim {file}"]
  writeFileSync(join(slow, ".claude", "sdlc.json"), JSON.stringify({ check: forms.map((fix, i) => ({ glob: `${i}.ts`, fix, run: "true", timeout: 1 })) }))
  for (const i of forms.keys()) {
    writeFileSync(join(slow, `${i}.ts`), "first")
    check(edit(slow, `${i}.ts`))
    writeFileSync(join(slow, `${i}.ts`), "second")
  }
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000)
  assert.deepEqual(forms.filter((_, i) => readFileSync(join(slow, `${i}.ts`), "utf8") !== "second"), [])
  // too little of the shared time is left to end it safely: it does not start
  const hasty = repo({ check: [{ glob: "*.ts", fix: "printf new > {file}", run: "true" }] })
  writeFileSync(join(hasty, "a.ts"), "old")
  checkFile(join(hasty, "a.ts"), { deadline: Date.now() + 900 })
  assert.equal(readFileSync(join(hasty, "a.ts"), "utf8"), "old")
  // a test in fix mode is read-only, for the formatter too
  const fixing = repo({ check: [{ glob: "*.ts", fix: "printf new > {file}", run: "true" }], tests: ["*.test.ts"] })
  execFileSync("node", [SCRIPT, "fix", "on"], { cwd: fixing })
  for (const f of ["x.test.ts", "x.ts"]) { writeFileSync(join(fixing, f), "old"); check(edit(fixing, f)) }
  assert.deepEqual(["x.test.ts", "x.ts"].map((f) => readFileSync(join(fixing, f), "utf8")), ["old", "new"])
  assert.match(configProblems(root, { check: [{ glob: "*.ts", run: "x", fix: 1 }] }).join(), /check: fix must be a command/)
})

test("session start deletes the plugin's own temp files after seven days, once a day, and nothing else", () => {
  const tmp = mkdtempSync(join(BASE, "marks-"))
  const env = { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp, SDLC_HOME: homeFor() }
  const root = repo({})
  const put = (name, days) => { writeFileSync(join(tmp, name), ""); const d = new Date(Date.now() - days * 86_400_000); utimesSync(join(tmp, name), d, d) }
  const begin = () => spawnSync("node", [SCRIPT, "start"], { input: JSON.stringify({ cwd: root, session_id: "sweep" }), encoding: "utf8", env })
  const mine = ["sdlc-seen-ab12", "sdlc-touched-s-ab", "sdlc-bash-s-t", "sdlc-review-a1-b2.md", "sdlc-01a1f738-4d41-70b2-adda-8bd4215a95fc.json"]
  const keep = ["sdlc-notes.txt", "sdlc-plan.json", "other.json"]
  for (const f of [...mine, ...keep]) put(f, 8)
  put("sdlc-seen-new", 6)
  put("sdlc-reviewed-old", 20) // or a resumed session is held for a review it already handled
  put("sdlc-reviewed-older", 61)
  mkdirSync(join(tmp, "sdlc-seen-folder"))
  utimesSync(join(tmp, "sdlc-seen-folder"), new Date(0), new Date(0))
  assert.equal(begin().status, 0)
  const left = readdirSync(tmp)
  assert.deepEqual(mine.filter((f) => left.includes(f)), [])
  assert.ok(!left.includes("sdlc-reviewed-older"))
  for (const f of [...keep, "sdlc-reviewed-old", "sdlc-seen-new", "sdlc-seen-folder"]) assert.ok(left.includes(f), f)
  put("sdlc-seen-later", 8)
  begin()
  assert.ok(existsSync(join(tmp, "sdlc-seen-later"))) // swept once today
})
