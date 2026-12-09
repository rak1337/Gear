# Changelog

## 0.4.0 (2026-12-10)

Phase 6 of the F-35B brief, How it is built.

- **F-35B Build** view, in place of the Makers map: the jet as the parts that reach the final
  assembly line in Fort Worth, coming together step by step. The four fuselage sections, the wings,
  the tails, the F135 and the Rolls-Royce lift system, each labelled with who builds it and where.
  The steps are the wing line, the mate, final assembly and the flight line. Play runs the sequence.
- The fuselage is now split into four sections, not three. The centre wing from Lockheed Martin in
  Marietta sits between the centre and aft fuselage. The joints follow the published mate stations
  (270, 425 and 556 in), so the aft joint moved from 11.0 m to 12.0 m.

## 0.3.0 (2026-12-09)

The F-35B viewer is complete: all five phases of its brief are built.

- **Fuel** view: the fuel tanks seen through the skin, in the wings and around the engine. Their
  layout is not published, so they are fitted inside the skin and sized so together they hold the
  published 13,500 lb. The fuel's job as a heat sink and the tank inerting system are sourced.
- **Air: Dry or Humid**: in humid air, a hover or a vertical landing draws cloud into the lift fan
  and the auxiliary inlet.

## 0.2.0 (2026-12-09)

The drone simulator is complete: all eight phases of its brief are built.

- **Environment** chapter: wind with height shear, turbulence and gusts; air temperature and field
  elevation, which set air density; rain; and test sites with hills, trees, buildings and a power
  line. Ground effect, vortex ring state, rotor drag and a cold or drained pack are modelled.
- **Faults** chapter: dead motor, chipped prop, ESC desync, GNSS loss, compass error, IMU drift,
  radio loss, a bad tune and an off-centre payload, injected in flight. Failsafes for battery,
  radio link and GNSS loss, and obstacle avoidance from a forward depth sensor that cannot see wires.
- The flight controller now flies on an estimator fed by noisy, biased, slow sensors, not on the
  true state, and offers Position, Angle and Acro modes, return to launch and auto-land.
- **Test cards** chapter: 15 scripted flight tests and 5 pilot-error drills, scored and kept in a
  flight-test log on your computer, each with a replay link.
- **Missions** chapter: place waypoints on the site plan and let the autopilot fly them.
- A help card (`?`), share links that replay a flight exactly, and touch sticks on phones.

## 0.1.0 (2026-12-07)

First release, live at [gear.rakshak.dev](https://gear.rakshak.dev).

- **Drone** (`/drone/`): the GX-4 multirotor drawn as an engineering sheet. A 6-DOF flight model at 500 Hz with motors, battery and cascaded PID control, an exploded anatomy, and a flight recorder.
- **F-35B** (`/f35b/`): the exterior, F135 engine and lift system, afterburner plume and cockpit, plus an engine lab, blueprints and studio explorers. Every figure is graded official, analyst or approximate and carries its source.
- A landing page links both, and open pages offer a reload when a new version is live.
