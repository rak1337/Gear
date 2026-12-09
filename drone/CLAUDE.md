# Drone

Read `BRIEF.md` before any work. It is the source of truth for concept, scope, and quality bar.

## Working rules

- One phase (or one feature within a phase) per session. Get it working before adding the next.
- Physics and controller code come test-first (Vitest). Visual work is checked by running the app,
  taking a screenshot, and critiquing it against `BRIEF.md` before calling it done.
- All airframe constants live in `src/airframe/spec.ts`, with a unit and a source or reasoning
  comment for each.
- Simulation is fixed-timestep and deterministic from a seed; rendering only reads its state.

## Commands

- `pnpm test`: physics and controller tests (Vitest).
- `pnpm report`: prints the airframe's key numbers (mass, T/W, hover power, endurance, step response).
- `pnpm dev`: the viewer at http://localhost:5173.
- `pnpm typecheck`, `pnpm build`.

## Layout

- `src/airframe/`: the parts list and constants (`spec.ts`), mass properties computed from it.
- `src/sim/`: motor + ESC, battery, rigid body, atmosphere (weather), world (terrain, obstacles,
  test sites), sensors, faults, and `Sim`, which steps them at fixed rates.
- `src/fc/`: mixer, cascaded flight controller, estimator (the FC flies on this, not on truth), and
  autopilot (pilot modes, return to launch, landing, missions, failsafes, obstacle avoidance).
- `src/scenario/`: `Flight` (a sim plus its recorded inputs: replay and share links) and the test
  cards and pilot-error drills.
- `src/view/`: rendering only; reads sim state, never changes it. Inputs go through `App.do()` so
  they are recorded. One panel per chapter in `src/view/chapters/`.
- Controller and physics tests that need exact numbers build the sim with `sensors: 'ideal'`.

## Skills

Selected with skill-hub from agent-skills on 2026-11-18. Re-run skill-hub when the work changes.

| Skill | Why it is here |
| --- | --- |
| frontend-design | The manual-sheet art direction must be distinctive, not a template. |
| prototype | Throwaway spikes for open questions (rendering style, controller tuning) before committing. |
| web-design-guidelines | Review checklist for the panels, controls, and help overlay. |

Global skills also in use: tdd (flight model), emil-design-eng (interaction polish),
agent-browser (screenshot-and-check loop), grilling (stress-test the brief).

Plugins to install: none.
Missing setup: none.
