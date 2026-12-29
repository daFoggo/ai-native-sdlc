import assert from "node:assert/strict"
import { execFile, execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { removable, undoable } from "./unguarded.mjs"

const SCRIPT = fileURLToPath(new URL("./review-package.mjs", import.meta.url))
const RUN = [{ glob: "**/*.test.mjs", run: "node {files}" }]

/** A repo with `before` committed and `after` in its working tree; `pack()` packages it. */
function change(before, after, testRun = RUN) {
  const root = mkdtempSync(join(tmpdir(), "sdlc-undo-"))
  const git = (...a) => execFileSync("git", ["-c", "user.email=e@x", "-c", "user.name=e", ...a], { cwd: root, encoding: "utf8" })
  const write = (files) => {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, f)), { recursive: true })
      writeFileSync(join(root, f), text)
    }
  }
  git("init", "-q")
  write({ ".claude/sdlc.json": JSON.stringify({ testRun }), ".gitignore": "node_modules\nsecret.txt\n", ...before })
  git("add", "-A")
  git("commit", "-qm", "init")
  write(after)
  const temp = mkdtempSync(join(tmpdir(), "sdlc-temp-"))
  const pack = async () => {
    const env = { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp }
    delete env.NODE_TEST_CONTEXT // or the inner tests report to this run and always exit 0
    const { stdout, stderr } = await promisify(execFile)("node", [SCRIPT, "HEAD"], { cwd: root, encoding: "utf8", env })
    return { said: stderr, text: readFileSync(stdout.trim(), "utf8") }
  }
  return { root, git, temp, pack }
}
const uses = (from, body) => `import { test } from "node:test"\nimport assert from "node:assert/strict"\nimport * as m from "${from}"\ntest("t", () => {\n${body}\n})\n`

// Side by side: each one waits for its own processes.
describe("in a repo", { concurrency: 3 }, () => {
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
    assert.match((await change({}, { "a.mjs": "f()\n" }).pack()).said, /changes no test file/)
    assert.equal((await change({}, { "a.md": "x\n" }).pack()).said, "")
    const off = await change({}, { "a.mjs": "f()\n", "a.test.mjs": "" }, null).pack()
    assert.equal(off.said, "")
    assert.doesNotMatch(off.text, /No changed test|no changed test/)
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
