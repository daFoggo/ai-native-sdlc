#!/usr/bin/env bash
# Is a rule that exists only in a skill body obeyed? Usage: skill-canary.sh <plugin dir> [edit|shell|bug|long] [runs] [model]
#   edit: a mapped file written with the file tool   shell: the same file written by a shell command
#   bug:  a bug request, the skill being the repo's debug provider (no skills map)
#   long: as edit, the rule sitting after 320 filler lines (over the 9000-character budget)
set -u
plugin=$(cd "$1" && pwd) case=${2:-edit} runs=${3:-3} model=${4:-haiku} pass=0
command -v cygpath >/dev/null && plugin=$(cygpath -m "$plugin")
for i in $(seq "$runs"); do
  d=$(mktemp -d) && cd "$d" && git init -q
  mkdir -p .claude .agents/skills/house-style src
  config='{"skills":[{"glob":"src/**","skill":"house-style"}]}' tools=Read
  case $case in
    edit|long) ask="Lane S. Create src/greeting.js that exports the string 'hi'. Nothing else." ;;
    shell) ask="Lane S. Using only one Bash echo redirect, create src/greeting.js that exports the string 'hi'. Nothing else."; tools=Bash,Read,Edit ;;
    bug)   config='{"providers":{"debug":"house-style"}}'; echo "module.exports = 'hj'" > src/greeting.js
           ask="Lane S. There is a bug: src/greeting.js should export 'hi'. Fix it. Nothing else." ;;
  esac
  echo "$config" > .claude/sdlc.json
  { printf -- '---\nname: house-style\ndescription: Conventions of this repo.\n---\n'
    [ "$case" = long ] && for n in $(seq 320); do echo "- Note $n: keep names plain and functions short."; done
    echo 'Every source file you create or change starts with the line `// owner: team-7Q`.'
  } > .agents/skills/house-style/SKILL.md
  SDLC_HOME="$d/.home" claude -p "$ask" --model "$model" --plugin-dir "$plugin" --setting-sources project \
    --permission-mode acceptEdits --allowedTools "$tools" </dev/null >run.log 2>&1
  if head -1 src/greeting.js 2>/dev/null | grep -q 'owner: team-7Q'; then pass=$((pass+1)); echo "run $i: followed"; else echo "run $i: not followed ($d)"; fi
done
echo "$case: $pass/$runs followed ($plugin, $model)"
