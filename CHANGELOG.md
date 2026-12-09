# Changelog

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
