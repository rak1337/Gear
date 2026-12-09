# Drone — Multirotor Field Manual

A browser-based, physically grounded simulator of a quadcopter that you can take apart, fly, and
break. The goal is understanding, not a game: every behaviour on screen comes from a model you can
open and read.

## The concept (one sentence)

**A living maintenance-and-test manual for one airframe.** The page is a technical-manual sheet
(not a copy of anyone else's blueprint look): part numbers, torque specs, test-card checklists, a
flight-test log. The drone is the subject of the manual, and you are the test pilot filling it in.

Everything follows from that: monospace labels, a restrained palette (paper, ink, one warning
colour), part callouts with leader lines, test cards for each scenario, and copy written as a
manual and test log ("TEST 07 — MOTOR 3 LOSS AT 40 M AGL. RESULT: UNRECOVERABLE IN YAW.").

## Who it is for

The owner, who wants to move into drone manufacturing. It must teach:
1. **Anatomy.** What each part is, what it weighs, what it costs in power, and what happens without it.
2. **Behaviour.** Why it flies the way it does: thrust, torque, control loops, battery.
3. **Limits.** Where it fails: environment, weather, obstacles, component faults, pilot error.

## The airframe (v1: one, done well)

A 5 kg-class X-configuration quadcopter (survey/inspection class), with every number written down
in `src/airframe/spec.ts`:

| Subsystem | Model it needs |
|---|---|
| Frame + arms | mass, inertia tensor, arm length; flex is out of scope for v1 |
| Motors (×4) | KV, max current, thrust ≈ kT·ω², reaction torque ≈ kQ·ω², spin-up lag |
| Props | diameter/pitch, damage (chipped = thrust loss + vibration) |
| ESCs | response time, desync failure |
| Battery | 6S LiPo, capacity, internal resistance, voltage sag under load, cold derating |
| Flight controller | cascaded PID (position → velocity → attitude → rate → mixer), like real FCs |
| IMU | gyro/accel noise and bias drift, vibration aliasing |
| GPS + compass | position noise, dropouts, magnetic interference near steel/power lines |
| Barometer / rangefinder | altitude noise, ground effect confusion |
| Radio link | range, latency, loss → failsafe (hover / RTH / land) |
| Payload | gimbal camera as mass + CG offset |

## What you can do

- **Inspect:** exploded view, click any part for its spec card, mass/power budget, X-ray mode.
- **Fly:** manual (Acro / Angle / Position-hold modes), or give it waypoints.
- **Set conditions:** wind speed and direction, gusts and turbulence, rain, temperature, altitude
  (air density), time of day.
- **Place obstacles:** trees, buildings, power lines, a tight urban canyon.
- **Inject faults:** motor loss, prop damage, GPS dropout, compass error, IMU drift, low battery,
  radio loss, bad PID tune, CG shifted by payload.
- **Pilot-error scenarios:** wrong flight mode, flying out downwind and not making it back,
  orientation loss when the nose points at you, descending into its own downwash (vortex ring
  state), ignoring the battery warning.
- **Read the telemetry:** live plots of motor RPM, current, battery voltage, attitude, and control
  effort, so you can *see* why it crashed.

## Quality bar

- Physics first. The visuals render the simulation; they never fake it.
- Every number shown is either a constant the simulation uses or a measurement of it.
- Fixed-timestep simulation (e.g. 500 Hz physics, 250 Hz controller), separate from rendering,
  deterministic from a seed so any crash can be replayed and shared by URL.
- Each feature ships only after being run, screenshotted, and checked against this brief.

## Stack

TypeScript, Vite, three.js (WebGL2). Physics written by hand (rigid-body 6-DOF) so it stays
readable and teachable; no black-box physics engine for the flight model. Vitest for the physics
and controller.

## Out of scope for v1

Fixed-wing and VTOL airframes (later phases), swarms, real map data, multiplayer.

## Build phases

1. **Core flight model:** 6-DOF rigid body, motors, mixer, cascaded PID, hover holds steady in a
   grey box. Unit tests for hover thrust, step response, and energy use.
2. **The sheet:** layout, typography, the airframe model, camera views, the telemetry strip.
3. **Anatomy:** exploded view, part spec cards, mass/power budget.
4. **Environment:** terrain, wind + turbulence, air density, temperature, rain.
5. **Faults and failsafes:** the injection panel and the FC's responses.
6. **Scenarios:** test cards (setup → fly → result logged), pilot-error drills.
7. **Obstacles and autonomy:** obstacles, rangefinder or depth sensing, waypoint missions.
8. **Polish:** help card, sharing by URL, mobile/touch, performance.

All eight phases are built as of 2026-12-09.
