# Plan
1. Tests first (hooks/sdlc.test.mjs): stack routing without sdlc.json; curated list wins; `stacks:false`; missing
   skill dropped; user map override; start line; trace gate/load/read; trace report; unwritable trace is silent.
2. hooks/stacks.json defaults; hooks/sdlc.mjs: `home()`, stack detection, `unloadedSkills` fallback, trace, `read`
   and `trace` modes, start line, CONFIG_KEYS `stacks`.
3. No Read hook anywhere (R1 review: 0.2 s per Read): the Stop hook scans the transcript. Gemini/Antigravity keep gate/Skill events only.
4. Docs: skills/sdlc (stage 2 build text), sdlc-init (stacks note), README, ARCHITECTURE, ROADMAP; 0.6.0 manifests.
5. `npm test`, measure Read hook cost, R1 review on opus, fixes, release.
Standards: ponytail ultra; no dependency; hooks never throw to the host.
