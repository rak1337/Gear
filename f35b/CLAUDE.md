# Lightning

Read `BRIEF.md` before any work. It holds the accuracy contract and the quality bar.

## Working rules

- One phase per session.
- Every number lives in `src/spec/`, with a grade (official, analyst, approximation) and a source id
  from `src/spec/sources.ts`. Never type a figure directly into view code.
- Geometry derived from specs (planform, dimensions) is test-first (Vitest).
- Visual work is checked by running the app, taking a screenshot and critiquing it against the brief.
- Public sources only. No leaked or restricted documents.

## Commands

- `pnpm dev`: the viewer at http://localhost:5175 (port set in `.claude/launch.json`).
- `pnpm test`, `pnpm typecheck`, `pnpm build`.

## Layout

- `src/spec/`: sources, sourced claims, and derived geometry.
- `src/model/`: procedural airframe, engine and lift-system meshes.
- `src/fx/`: afterburner plume and other effects.
- `src/view/`: renderer, scene, UI.
