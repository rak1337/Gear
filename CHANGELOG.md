# Changelog

## 0.10.1 (2026-12-30)

- The drone finishes a landing that is under way when the battery drops below 20%. It used to stop, climb to
  15 m and fly home. If you break the landing off, it still flies home. An older shared flight in which this
  happened now ends where it was landing.

## 0.10.0 (2026-12-30)

Bug fixes in both projects.

The drone simulator:

- Changing a waypoint after take-off no longer changes the recorded flight, so the shared link replays
  what was flown.
- Land and Return to launch start from where the craft is. After Angle or Acro they flew back to an old
  hold point first, and during a mission they went on to the next waypoint.
- Moving one weather or failsafe control during a test card changes only that one, and the controls show
  the card's own conditions.
- A cold-soaked pack launches at the air temperature of the day it flies, and Endurance now counts the
  capacity a cold pack loses.
- Older shared flights that used Land, Return to launch or a failsafe in Angle, Acro or a mission may
  replay slightly differently, because they now follow the corrected path.
- Tests 07, 09 and 10 say what happened when the craft does not come home or land.

The F-35B:

- What you type in a note stays when you pick a part, and an imported note with an unknown metric no
  longer stops the viewer from loading.
- In the engine lab, Cut open closes the liners and the nozzle too, and changing an input leaves you on
  the tab you were reading.
- Links to fan parts open in the engine explorer, and browser shortcuts such as Ctrl+A no longer act on
  the model.
- At sea, choosing another ship or manoeuvre resets the readout. A link can no longer light the
  afterburner in the hover, and the highlight on the nozzle petals follows them as they open.
- DXF drawings write the stagger symbol as xi instead of a question mark.

## 0.9.3 (2026-12-21)

README rewritten in the standard layout shared by all rakshak.dev projects: quick start, features, the pages you can open, accuracy, development, releases and deployment. The repository's website link now points at gear.rakshak.dev.

## 0.9.2 (2026-12-12)

Much faster on weaker machines, and fresh pictures. Nothing changes on a machine that already keeps up.

- The F-35B viewer and the engine lab show their page at once (a loading screen on the viewer)
  instead of after the aircraft is built: first paint went from about 5 s to 0.25 s on a software GPU.
- Quality follows the frame rate as a ladder: the pixel ratio comes down to 1, then the viewer drops
  its bloom, then multisampling, then the shadow map's size and softness, then redraws the shadow
  every fourth frame, and last goes below a pixel ratio of 1. It climbs back when there is room.
  A device far too slow takes all the steps at once. On a software GPU the viewer went from 0.8 to
  5 frames a second and the engine lab from 2.3 to 13.
- Very slow frames are no longer ignored as stalls; only the gap after a hidden tab is.
- Links go straight to the pages (/f35b/lab, not lab.html), which skips a redirect.
- New screenshots on the landing page, from the current viewer, lab, blueprints and drone.

## 0.9.1 (2026-12-11)

Smoother on phones, tablets and older laptops. Nothing changes on a machine that already keeps up.

- The 3D views pick their resolution from the frame rate, checked about once a second: far too
  slow drops straight to a lower pixel ratio, a little slow steps down a quarter, and plenty of room
  steps back up. Phones, tablets and low-core machines start one step down.
- The F-35B compiles its shaders in parallel before the first frame instead of inside it, which
  had frozen the page for seconds on load.
- On those devices the F-35B's sun shadow map is 2048 instead of 4096 and its anti-aliasing takes
  2 samples instead of 4; the engine lab and explorer use 1024 shadow maps.

## 0.9.0 (2026-12-10)

A new look for the drone simulator: a colour plate on the test range.

- The manual sheet lies on the site's dark navy bench, and its figure is printed like an old
  manual's colour plate: a pale sky fading to the horizon, a sage ground under the survey grid,
  morning light that shades the hills, and a soft contact shadow that fades as the craft climbs.
  On the bench the parts sit against a plain studio backdrop instead.
- The paper is brighter and the ink is a deep prussian navy. Safety orange is still the one
  warning colour. A blue second ink draws rotor discs, the drop line, the home pad, the route and
  second traces, and never marks a state.
- In Shaded, the parts look like what they are made of: carbon frame, anodised motors, a wrapped
  pack, white housings and a black camera.
- Archivo, the F-35B viewer's family, set wide for titles. IBM Plex Mono for every readout, part
  number and key, as the brief asks. View controls are chips floating over the plate, the status
  line is a chip with a warning state, and thumb tabs and buttons have clearer pressed states.
- On a phone the title block keeps only what matters, the view controls scroll in one row, the
  figure is taller, and the touch sticks have crosshairs and a filled take-off button.
- Fixes: Anatomy's item numbers no longer stay on screen in the flying chapters; a `#flight` link
  no longer scrolls the side panel past the data plate; the motor table's duty bars sit in their
  column again; the recorder's time labels no longer overlap on narrow plots.

## 0.8.0 (2026-12-10)

Phase 9 of the F-35B brief, Keeping it flying.

- **Upkeep** view, with three jobs. **Panels**: the jet parked with the canopy, the weapons bays and
  the lift fan doors open, labelled, and the access panels on its skin outlined. **Engine out**: the
  F135 coloured by module (fan, power module, augmentor), then on its trailer beside the jet, then
  split, with the power module marked for the depot. **Data**: what ALIS does and what ODIN replaces,
  and the GAO's fleet readiness figures as bars: 67% mission capable in fiscal 2021, 44% in 2025,
  against 80% by 2030.
- No technical orders or maintenance manuals are used: they are export-controlled. The app says
  what they would give and is not public: the panel map, task times, inspection intervals, the
  module joints and which way the engine leaves the jet. The engine is faded across to the
  trailer, not moved, because the route is not published, and a test shows that the published
  engine diameter is more than the gap under the belly as drawn.
- Figures from the GAO (fleet readiness, the engine goal and repair times, ALIS's problems), the
  F-35 JPO (the ODIN Base Kit), the US Navy (the first engine change at sea, on USS America in
  2016), NAVAIR (the second power module depot), the US Air Force (panel fasteners and
  low-observable maintainers) and Pratt & Whitney (six hand tools). Some .mil pages refuse
  automated fetches and were read from search extracts; their source notes say so.
- On a phone, the view strip now scrolls the open view's button into sight.
- 14 new sources, 18 new claims and 14 new tests, covering the module split, the trailer's place
  clear of the wingtip and stabilator, and where the door labels are pinned.

## 0.7.0 (2026-12-10)

A new look for the F-35B viewer and its sibling pages: the flight line at last light.

- The scene: a low gold sun with long shadows, a deep blue sky warming to the horizon, a cool rim
  light from the open sky, and a darker apron with a painted taxi line and stop bar. Neutral tone
  mapping keeps the paint's grey and the sky's blue, which AgX had washed toward beige, and a soft
  lens vignette, folded into the output pass, holds the eye on the jet. Frame rate is unchanged.
- The panels are smoked glass, frosted white in the light theme and navy in the dark. Taxi-line
  yellow marks what is on: the open view, the chosen setting, keyboard focus. Actions are ink
  pills, so they never read as settings. Archivo's width axis does the talking: condensed for
  titles, expanded for the small control legends.
- The views move out of the dock onto a strip along the top, so the dock holds only the open
  view's controls, its readout and a quiet row of links. The jet is framed in the space the panels
  leave, including beside the tall A, B, C table, and the build view backs off to fit beside the
  sheet.
- The grade colours are the same on every page. The blueprints' badges now match the viewer's
  chips, and the explorers drop their own blue for the viewer's yellow.
- The engine lab, blueprints and the two explorers share the glass, type and colours. On a phone,
  the explorers' control pills no longer wrap into each other.
- The take-apart panel stops above the dock again: it looked for the dock before the dock was built.

## 0.6.0 (2026-12-10)

Phase 8 of the F-35B brief, At sea.

- **At sea** view: the F-35B on HMS Queen Elizabeth, with her ski-jump, or on USS America, a
  flat-deck amphibious assault ship, out on open water. Pick a manoeuvre and fly it: a short
  take-off (up the ramp, or off the flat bow), a vertical landing (hover alongside to port, move
  sideways over the deck, sink onto the spot), or a rolling vertical landing, on Queen Elizabeth only.
- Deck sizes from the Royal Navy (280 m by 70 m, a 6 m ski-jump) and the US Navy (844 ft by 106 ft).
  The ramp's 12.5° and 200 ft come from Aviation Week. Tests check each deck's length and width,
  and the ramp's height, exit angle and length.
- The rolling landing touches down and stops where the US Navy's account of the first one, in
  October 2018, says it did. That account gives yards, which would be longer than the ship, so the
  figures are read as feet and the claim says so. The take-off runs, speeds, slopes and hover
  heights are illustrative, and tests check the paths stay on the deck, leave the ramp at its angle
  and stop where the source says.
- Nine new sources from the Royal Navy, US Navy, NAVAIR, BAE Systems, Aviation Week and FlightGlobal;
  27 new tests.

## 0.5.0 (2026-12-10)

Phase 7 of the F-35B brief, Three variants.

- **A, B, C** view: the F-35A, F-35B and F-35C abreast on the apron, noses level, with a table of
  the figures Lockheed publishes for all three (length, span, height, wing and tail span, weights,
  fuel, weapons, g limit and range), each linked to its source. Below it, what only some of them
  have: the A's internal gun and boom receptacle, the B's lift fan, the A's and C's tailhooks, and
  the C's folding wings and ailerons. The C's wings fold and unfold.
- The A and C are drawn as the B's fitted shape, changed by the published differences. Tests check
  each one's length, span and height against the official figures to within 1.5%, the same bar as
  the B, and check that its wing has the published span and area. The C's wing keeps the B's
  sweeps and trailing edge. The A and C tails are scaled from the B's by the published tail-span
  ratios.
- New source: Code One's 2015 guide to telling the variants apart. The A and C figures come from
  the Fast Facts sheet the B already cites. The three-view the B is fitted to draws its tails 9%
  wider than Lockheed's figure, and the new tail-span claim says so.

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
