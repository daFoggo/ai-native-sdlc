import assert from "node:assert/strict"
import { execFile, execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { removable, undoable, unguarded } from "./unguarded.mjs"

const SCRIPT = fileURLToPath(new URL("./review-package.mjs", import.meta.url))
const RUN = [{ glob: "**/*.test.mjs", run: "node {files}" }]

/** A repo with `before` committed and `after` in its working tree; `pack()` packages it. */
function change(before, after, testRun = RUN, extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "sdlc-undo-"))
  const git = (...a) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "user.email=e@x", "-c", "user.name=e", ...a], { cwd: root, encoding: "utf8" })
  const write = (files) => {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, f)), { recursive: true })
      writeFileSync(join(root, f), text)
    }
  }
  git("init", "-q")
  write({ ".claude/sdlc.json": JSON.stringify({ testRun, ...extra }), ".gitignore": "node_modules\nsecret.txt\n", ...before })
  git("add", "-A")
  git("commit", "-qm", "init")
  write(after)
  const commit = () => {
    git("add", "-A")
    git("commit", "-qm", "after")
  }
  const temp = mkdtempSync(join(tmpdir(), "sdlc-temp-"))
  const pack = async () => {
    const env = { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp }
    delete env.NODE_TEST_CONTEXT // or the inner tests report to this run and always exit 0
    const { stdout, stderr } = await promisify(execFile)("node", [SCRIPT, "HEAD"], { cwd: root, encoding: "utf8", env })
    return { said: stderr, text: readFileSync(stdout.trim(), "utf8") }
  }
  return { root, git, temp, commit, pack }
}
const uses = (from, body) => `import { test } from "node:test"\nimport assert from "node:assert/strict"\nimport * as m from "${from}"\ntest("t", () => {\n${body}\n})\n`
const hang = (out) => `import { spawn } from "node:child_process"\nimport { writeFileSync } from "node:fs"\nconst c = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" })\nwriteFileSync(${JSON.stringify(out)}, String(c.pid))\nsetInterval(() => {}, 1000)\n`

// Side by side: each one waits for its own processes.
describe("in a repo", { concurrency: 6 }, () => {
  test("names the added line that no changed test notices, and only that one", async () => {
    const { root, git, pack } = change(
      { "a.mjs": "export function f(n) {\n  return n\n}\n" },
      {
        "a.mjs": "export const seen = []\nexport function f(n) {\n  if (n < 0) return 0\n  if (n > 9) return 9\n  return n\n}\n",
        "a.test.mjs": uses("./a.mjs", "assert.equal(m.f(-1), 0)\nassert.equal(m.f(5), 5)"),
        "unused.mjs": "export function g() {\n  return 1\n}\n",
      },
    )
    const before = git("status", "--porcelain")
    const { said, text } = await pack()
    assert.match(said, /- a\.mjs:4 without `if \(n > 9\) return 9`/)
    assert.doesNotMatch(said, /a\.mjs:3/)
    assert.match(said, /No changed test loads: unused\.mjs/)
    assert.ok(text.split("## Diff")[0].includes(said.trim())) // the reviewer gets what the author got
    assert.equal(git("status", "--porcelain"), before)
    assert.equal(git("worktree", "list").trim().split("\n").length, 1)
    assert.match(readFileSync(join(root, "a.mjs"), "utf8"), /n > 9/)
  })

  test("puts the old lines back: a new case that passes on the old rule too guards nothing", async () => {
    const { pack } = change(
      { "a.mjs": "export const ok = (s) =>\n\n  s.includes(' ')\n", "a.test.mjs": uses("./a.mjs", "assert.equal(m.ok('a b'), true)") },
      { "a.mjs": "export const ok = (s) =>\n  /\\w \\w/.test(s)\n", "a.test.mjs": uses("./a.mjs", "assert.equal(m.ok('a b'), true)\nassert.equal(m.ok('--'), false)") },
    )
    assert.match((await pack()).said, /- a\.mjs:2 with the old lines back in place of 1 from here/)
  })

  test("a package of the repo is tried from the copy, and the installed packages survive", async () => {
    const { root, temp, pack } = change(
      { "package.json": "{}", "lib/package.json": '{"name":"@w/lib","type":"module","exports":"./i.mjs"}', "lib/i.mjs": "export const f = (n) => n\n" },
      {
        "lib/i.mjs": "export function f(n) {\n  if (n < 0) return 0\n  return n\n}\n",
        "app/a.test.mjs": uses("@w/lib", "assert.equal(m.f(-1), 0)\nassert.equal(m.f(2), 2)"),
      },
    )
    mkdirSync(join(root, "node_modules/@w"), { recursive: true })
    mkdirSync(join(root, "node_modules/dep"))
    writeFileSync(join(root, "node_modules/dep/keep.txt"), "x")
    symlinkSync(join(root, "lib"), join(root, "node_modules/@w/lib"), "junction")
    const { said } = await pack()
    assert.match(said, /3 of 3 changes were undone/) // with the untouched library, both would have stayed green
    assert.doesNotMatch(said, /stay green/)
    assert.ok(existsSync(join(root, "node_modules/dep/keep.txt")))
    assert.ok(existsSync(join(root, "node_modules/@w/lib/i.mjs")))
    assert.deepEqual(readdirSync(temp).filter((n) => n.startsWith("sdlc-lines-")), [])
  })

  test("a test that leans on an ignored file is reported, and the other tests still count", async () => {
    const { root, pack } = change(
      { "a.mjs": "" },
      {
        "a.mjs": "export function f() {\n  return 1\n}\n",
        "a.test.mjs": uses("./a.mjs", "assert.equal(m.f(), 1)"),
        "b/b.test.mjs": uses("node:fs", "assert.equal(m.readFileSync('../secret.txt', 'utf8'), 'x')"),
      },
      [{ glob: "*.test.mjs", run: "node {files}" }, { glob: "b/*.test.mjs", cwd: "b", run: "node {files}" }],
    )
    writeFileSync(join(root, "secret.txt"), "x")
    const { said } = await pack()
    assert.match(said, /1 of 1 changes were undone/)
    assert.match(said, /Left out, red in a clean copy.*in b\n/)
  })

  test("code with no changed test is said, and a repo without testRun or a change without code is left alone", async () => {
    const [noTest, docOnly, off] = await Promise.all([
      change({}, { "a.mjs": "f()\n" }).pack(),
      change({}, { "a.md": "x\n" }).pack(),
      change({}, { "a.mjs": "f()\n", "a.test.mjs": "" }, null).pack(),
    ])
    assert.match(noTest.said, /changes no test file/)
    assert.equal(docOnly.said, "")
    assert.equal(off.said, "")
    assert.doesNotMatch(off.text, /No changed test|no changed test/)
  })

  test("changed test files outside testRun are named instead of claiming no test changed", async () => {
    const testRun = [{ glob: "fast/*.test.mjs", run: "node {files}" }]
    const repo = change(
      { "a.mjs": "export const f = () => 1\n" },
      { "a.mjs": "export function f() {\n  return 2\n}\n", "slow.test.mjs": "console.log('ok')\n" },
      testRun,
      { tests: ["**/*.test.mjs"] },
    )
    repo.commit()
    const out = await unguarded({ root: repo.root, config: { testRun, tests: ["**/*.test.mjs"] }, from: "HEAD~1", to: "HEAD", git: repo.git })
    assert.match(out, /Nothing was tried\./)
    assert.match(out, /Left out, outside testRun: slow\.test\.mjs/)
    assert.doesNotMatch(out, /changes no test file/)
  })

  test("changed test files outside testRun are still noted when another suite runs", async () => {
    const testRun = [{ glob: "fast/*.test.mjs", run: "node {files}" }]
    const repo = change(
      { "a.mjs": "export const f = () => 1\n" },
      {
        "a.mjs": "export function f() {\n  return 2\n}\n",
        "fast/a.test.mjs": uses("../a.mjs", "assert.equal(m.f(), 2)"),
        "slow.test.mjs": "console.log('ok')\n",
      },
      testRun,
      { tests: ["**/*.test.mjs"] },
    )
    repo.commit()
    const out = await unguarded({ root: repo.root, config: { testRun, tests: ["**/*.test.mjs"] }, from: "HEAD~1", to: "HEAD", git: repo.git })
    assert.match(out, /1 of 1 changes were undone/)
    assert.match(out, /Left out, outside testRun: slow\.test\.mjs/)
  })

  test("filenames with $$ are not expanded by replaceAll", async () => {
    const repo = change(
      { "a.mjs": "export const f = () => 1\n" },
      { "a.mjs": "export function f() {\n  return 2\n}\n", "a$$b.test.mjs": uses("./a.mjs", "assert.equal(m.f(), 2)") },
    )
    repo.commit()
    const out = await unguarded({ root: repo.root, config: { testRun: RUN }, from: "HEAD~1", to: "HEAD", git: repo.git })
    assert.match(out, /1 of 1 changes were undone/)
    assert.doesNotMatch(out, /stay green|Left out/)
  })

  test("a slow suite and its grandchild are killed and reported", async () => {
    const pidFile = join(mkdtempSync(join(tmpdir(), "sdlc-pid-")), "child.pid")
    const slow = change(
      { "a.mjs": "export const f = () => 1\n" },
      { "a.mjs": "export function f() {\n  return 2\n}\n", "slow.test.mjs": hang(pidFile) },
    )
    slow.commit()
    const out = await unguarded({ root: slow.root, config: { testRun: RUN }, from: "HEAD~1", to: "HEAD", git: slow.git, budget: 6000 })
    assert.match(out, /Left out, slower than 2 seconds: slow\.test\.mjs/)
    const pid = Number(readFileSync(pidFile, "utf8").trim())
    assert.ok(pid > 0)
    await new Promise((r) => setTimeout(r, 300))
    assert.throws(() => process.kill(pid, 0))
    assert.equal(slow.git("worktree", "list").trim().split("\n").length, 1)
  })

  test("SIGINT kills the running test process tree before removing the worktree", async () => {
    const sigPidFile = join(mkdtempSync(join(tmpdir(), "sdlc-pid-")), "sig.pid")
    const sigRepo = change(
      { "a.mjs": "export const f = () => 1\n" },
      { "a.mjs": "export function f() {\n  return 2\n}\n", "hang.test.mjs": hang(sigPidFile) },
    )
    sigRepo.commit()
    const mod = new URL("./unguarded.mjs", import.meta.url).href
    const runner = `import { execFileSync } from "node:child_process"\nimport { existsSync, readFileSync } from "node:fs"\nimport { unguarded } from ${JSON.stringify(mod)}\nconst root = ${JSON.stringify(sigRepo.root)}\nconst git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" })\nconst t = setInterval(() => { if (existsSync(${JSON.stringify(sigPidFile)}) && readFileSync(${JSON.stringify(sigPidFile)}, "utf8").trim()) { clearInterval(t); process.emit("SIGINT") } }, 100)\nawait unguarded({ root, config: { testRun: ${JSON.stringify(RUN)} }, from: "HEAD~1", to: "HEAD", git, budget: 30_000 })\n`
    const res = await new Promise((done) => {
      execFile(process.execPath, ["--input-type=module", "-e", runner], { encoding: "utf8" }, (err) => done(err?.code ?? 0))
    })
    assert.equal(res, 130)
    const sigPid = Number(readFileSync(sigPidFile, "utf8").trim())
    assert.ok(sigPid > 0)
    await new Promise((r) => setTimeout(r, 300))
    assert.throws(() => process.kill(sigPid, 0))
    assert.equal(sigRepo.git("worktree", "list").trim().split("\n").length, 1)
  })

  test("budget expiry during mutations names unreached files and does not count an aborted run as guarded", async () => {
    const countFile = join(mkdtempSync(join(tmpdir(), "sdlc-cnt-")), "n")
    const slowMut = change(
      { "a.mjs": "export function f(n) {\n  return n\n}\n", "b.mjs": "export function g(n) {\n  return n\n}\n" },
      {
        "a.mjs": "export function f(n) {\n  if (n < 0) return 0\n  if (n > 9) return 9\n  return n\n}\n",
        "b.mjs": "export function g(n) {\n  if (n < 0) return 0\n  return n\n}\n",
        "a.test.mjs": `import { existsSync, readFileSync, writeFileSync } from "node:fs"\nimport { f } from "./a.mjs"\nimport { g } from "./b.mjs"\nconst p = ${JSON.stringify(countFile)}\nconst n = existsSync(p) ? Number(readFileSync(p, "utf8")) + 1 : 1\nwriteFileSync(p, String(n))\nif (n > 1) await new Promise((r) => setTimeout(r, 30_000))\nif (f(-1) !== 0 || g(-1) !== 0) process.exit(1)\n`,
      },
    )
    slowMut.commit()
    const mutOut = await unguarded({ root: slowMut.root, config: { testRun: RUN }, from: "HEAD~1", to: "HEAD", git: slowMut.git, budget: 6000 })
    assert.match(mutOut, /0 of 3 changes were undone/) // the aborted mutation is not counted as guarded
    assert.match(mutOut, /Not tried, the time ended:.*\ba\.mjs/)
    assert.match(mutOut, /Not tried, the time ended:.*\bb\.mjs/)
    assert.equal(slowMut.git("worktree", "list").trim().split("\n").length, 1)
  })

  test("budget expiry during baseline suites reports Not tried instead of slower than", async () => {
    const startFile = join(mkdtempSync(join(tmpdir(), "sdlc-start-")), "t0")
    const until = (offset) => `import { readFileSync } from "node:fs"\nconst t0 = Number(readFileSync(${JSON.stringify(startFile)}, "utf8"))\nconst ms = Math.min(1150, Math.max(0, t0 + ${offset} - Date.now()))\nif (ms > 0) await new Promise((r) => setTimeout(r, ms))\n`
    const suites = [1, 2, 3, 4, 5].map((i) => ({ glob: `s${i}.test.mjs`, run: "node {files}" }))
    const base = change(
      { "a.mjs": "export const f = () => 1\n" },
      {
        "a.mjs": "export function f() {\n  return 2\n}\n",
        "s1.test.mjs": until(1150),
        "s2.test.mjs": until(2300),
        "s3.test.mjs": until(3450),
        "s4.test.mjs": until(4600),
        "s5.test.mjs": "await new Promise((r) => setTimeout(r, 30_000))\n",
      },
      suites,
    )
    base.commit()
    writeFileSync(startFile, String(Date.now()))
    const baseOut = await unguarded({ root: base.root, config: { testRun: suites }, from: "HEAD~1", to: "HEAD", git: base.git, budget: 6000 })
    assert.match(baseOut, /Not tried, the time ended:.*\bs5\.test\.mjs/)
    assert.doesNotMatch(baseOut, /Left out, slower than.*s5\.test\.mjs/)
    assert.equal(base.git("worktree", "list").trim().split("\n").length, 1)
  })

  test("an error inside unguarded still removes the worktree and review-package writes Not tried", async () => {
    const broken = change(
      { "package.json": "{}", "a.mjs": "export const f = () => 1\n" },
      { "a.mjs": "export function f() {\n  return 2\n}\n", "a.test.mjs": uses("./a.mjs", "assert.equal(m.f(), 2)") },
    )
    writeFileSync(join(broken.root, "node_modules"), "not a folder") // makes linkPackages throw after worktree add
    const { said, text } = await broken.pack()
    assert.match(said, /Not tried:/)
    assert.match(text, /## Lines no changed test notices\nNot tried:/)
    assert.equal(broken.git("worktree", "list").trim().split("\n").length, 1)
    assert.deepEqual(readdirSync(broken.temp).filter((n) => n.startsWith("sdlc-lines-")), [])
  })

  test("an error after creating junctions leaves installed packages and workspace targets intact", async () => {
    const linked = change(
      { "package.json": "{}", "lib/package.json": '{"name":"@w/lib","type":"module","exports":"./i.mjs"}', "lib/i.mjs": "export const f = () => 1\n" },
      { "lib/i.mjs": "export function f() {\n  return 2\n}\n", "a.test.mjs": uses("@w/lib", "assert.equal(m.f(), 2)") },
    )
    linked.commit()
    mkdirSync(join(linked.root, "node_modules/@w"), { recursive: true })
    mkdirSync(join(linked.root, "node_modules/dep"))
    writeFileSync(join(linked.root, "node_modules/dep/keep.txt"), "x")
    symlinkSync(join(linked.root, "lib"), join(linked.root, "node_modules/@w/lib"), "junction")
    const failingGit = (...a) => {
      if (a[0] === "diff" && a.includes("-U0")) throw new Error("boom")
      return linked.git(...a)
    }
    await assert.rejects(() => unguarded({ root: linked.root, config: { testRun: RUN }, from: "HEAD~1", to: "HEAD", git: failingGit }), /boom/)
    assert.ok(existsSync(join(linked.root, "node_modules/dep/keep.txt")))
    assert.ok(existsSync(join(linked.root, "node_modules/@w/lib/i.mjs")))
    assert.equal(linked.git("worktree", "list").trim().split("\n").length, 1)
  })
})

test("removable leaves out what breaks the file and what no test can see", () => {
  const text = ["// note", "const x = 1", "type A = {", "  b: string", "}", "if (x) return 1", "foo(", "  x,", ")", "} else {", "g(')')", ""].join("\r\n")
  assert.deepEqual(removable(text, new Set(text.split("\n").keys())), [5, 7, 10])
})

test("undoable skips a block that changed only its comment or an import", () => {
  assert.deepEqual(undoable("// b\nf()\n", "@@ -1 +1 @@\n-// a\n+// b\n"), [])
  assert.deepEqual(undoable("import b\nf()\n", "@@ -1 +1 @@\n-import a\n+import b\n"), [])
})
