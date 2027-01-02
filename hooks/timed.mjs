// node timed.mjs <command> <ms>: runs the command in bash and, when its time is over, ends it with all it started and exits
// with 124. The limit of spawnSync ends only the shell: a formatter left alive would write over the next edit.
import { spawn, spawnSync } from "node:child_process"

const [command, ms] = process.argv.slice(2)
const win = process.platform === "win32"
const p = spawn("bash", ["-c", 'echo $$; eval "$1" >/dev/null 2>&1', "timed", command], { stdio: ["ignore", "pipe", "ignore"], detached: !win })
let group = ""
p.stdout.on("data", (d) => (group += d))
let over = false
p.on("error", () => process.exit(1)).on("exit", (code) => over || process.exit(code === 0 ? 0 : 1))

/** The Windows ids of what is left of the command's process group. Git Bash loses the parent link when a script does
 *  `exec node`, as the shims of npm and pnpm do, but it keeps the group. */
const members = () =>
  spawnSync("bash", ["-c", 'for d in /proc/[0-9]*; do read -r g <$d/pgid && [ "$g" = "$1" ] && read -r w <$d/winpid && echo "$w"; done 2>/dev/null', "members", group.trim()], { encoding: "utf8" })
    .stdout?.split(/\s+/).filter(Boolean) ?? []

setTimeout(() => {
  over = true
  if (win) {
    // Again until none is left: a shell that is not ended yet may start its next command.
    for (let i = 0, ids = [String(p.pid), ...members()]; ids.length && i < 5; i++, ids = members())
      spawnSync("taskkill", ["/T", "/F", ...ids.flatMap((id) => ["/PID", id])])
  } else {
    try {
      process.kill(-p.pid, "SIGKILL")
    } catch {} // it ended by itself just now
  }
  process.exit(124)
}, Number(ms))
