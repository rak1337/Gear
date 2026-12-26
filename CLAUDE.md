# Gear

Two independent projects, each with its own rules. Read the one you are working in:

- `drone/CLAUDE.md` and `drone/BRIEF.md`: the drone simulator.
- `f35b/CLAUDE.md` and `f35b/BRIEF.md`: the F-35B viewer.

Dev servers are defined in `.claude/launch.json` (drone on 5174, lightning on 5175).

## Skills

Skills were selected per project; see the `## Skills` section in each project's CLAUDE.md.

## Merging and CI

- Merge only when every check on the pull request's latest commit has finished and passed. A check that is already red
  on `main` still blocks the merge. If the cause is a clear bug that you can fix and verify, fix it in its own pull
  request first. If the fix would change design, dependencies or anything else nobody asked for, leave this one open
  and say which check is red and what you would change. Do not loosen or skip a check to get there.
- In cloud sessions `gh pr`, `gh issue` and `gh release list` can fail because they need GraphQL. Use REST:
  `gh api repos/{owner}/{repo}/pulls -f title=... -f head=... -f base=main -f body=...`.
- To wait for CI, follow the run itself (`gh run watch <id>`) instead of sleeping for a fixed time.
