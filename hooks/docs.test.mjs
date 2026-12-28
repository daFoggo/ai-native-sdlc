// Keeps the documents in step with the code: links that exist, every sdlc.json key explained, a page that needs no network.
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { test } from "node:test"

const root = new URL("../", import.meta.url)
const read = (p) => readFileSync(new URL(p, root), "utf8")

test("every relative link in the documents points to a file", () => {
  for (const doc of ["README.md", "docs/REFERENCE.md", "ROADMAP.md", "GEMINI.md", "docs/ARCHITECTURE.md", "docs/workflow.html", "evals/RESULTS.md"])
    for (const [, link] of read(doc).matchAll(/(?:\]\(|\bhref=")([^)"#\s]+)/g))
      if (!/^[a-z]+:/i.test(link)) assert.ok(existsSync(new URL(link, new URL(doc, root))), `${doc}: ${link}`)
})

test("the reference explains every sdlc.json key the hooks know, and no other", () => {
  const known = read("hooks/sdlc.mjs").match(/const CONFIG_KEYS = new Set\(\[([\s\S]*?)\]\)/)[1].match(/\w+/g)
  const section = read("docs/REFERENCE.md").split(/^## /m).find((s) => s.startsWith("sdlc.json"))
  const told = [...section.matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1])
  assert.deepEqual(told.sort(), known.sort())
})

test("workflow.html loads nothing and names no version", () => {
  const html = read("docs/workflow.html")
  assert.doesNotMatch(html, /<link\b|<script\b|<img\b|@import|\bsrc=|url\((?!#)/i)
  assert.doesNotMatch(html, /\b\d+\.\d+\.\d+\b/)
})
