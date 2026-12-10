# Lightning: an F-35B you can take apart

## What it is

A photoreal, browser-based 3D explorer of the Lockheed Martin F-35B Lightning II, the short take-off
and vertical landing (STOVL) variant. You can orbit the jet in daylight, switch the F135 engine from idle to full
afterburner, convert the jet to hover mode (lift fan doors open, rear nozzle swivels down, roll posts
open), and pull back the skin to see the engine and lift system in place.

It is a learning tool for someone heading into defence and aerospace manufacturing. The point is to
see how the parts fit and work together, and to know how far each number can be trusted.

## The accuracy contract

Everything shown comes from the public record. Each number carries a grade and a source:

- **Official**: Lockheed Martin, Pratt & Whitney, Rolls-Royce, the F-35 Joint Program Office, or US
  or UK government publications.
- **Analyst**: published defence analysts, trade press and peer-reviewed papers.
- **Approximation**: my own reconstruction, for example a shape fitted to published dimensions and
  photographs, or a colour matched by scale modellers. Each one says what it was fitted to.

Things we do not model, because they are classified or export-controlled: the composition of the
stealth coating, radar and electronic-warfare internals, engine internals beyond published
architecture, flight-control laws and signature data. We do not use leaked restricted documents,
including the War Thunder forum leaks. Where something isn't public, the app says so.

## Quality bar

- It looks like a high-end product viewer, not a game asset or a diagram: physically based materials,
  real sky lighting, soft shadows, reflections, and a properly hot afterburner.
- The silhouette matches published three-views within a few percent. Length, span, height and wing
  area are checked by tests against the official figures.
- Every number on screen traces to `src/spec/` and its source list.
- It runs at 60 fps on a recent laptop, and it is usable on a phone.

## Phases

1. **Exterior + engine**: airframe from published dimensions, paint and materials,
   CTOL/STOVL conversion, F135 and LiftSystem in place with a cutaway, afterburner plume, and a
   sourced spec panel.
2. **Internals**: radar, EOTS, DAS apertures, weapons bays and their loads, fuel tanks, landing gear,
   each with a sourced card.
3. **Cockpit**: the panoramic display, helmet, stick and throttle, ejection seat.
4. **Materials map**: what each region is made of (composite skins, titanium and aluminium
   structure), as far as it is published.
5. **Flight**: performance envelope, vertical landing sequence, vapour and heat effects.

6. **How it is built**: the airframe as its major assemblies (forward, centre and aft fuselage,
   wings, tails), who builds each one and where, and the order they come together on the final
   assembly line. Shown as an exploded build sequence. Partners and sites come from Lockheed and
   partner releases; the joint lines are approximations fitted to photographs.
7. **Three variants**: the F-35A, B and C side by side, with what differs (wing and tail size, fuel,
   lift fan against internal gun, tailhook and folding wings) and what is shared. Each difference
   carries its official figure, and the silhouettes are checked by tests like the B's.
8. **At sea**: the F-35B on a ski-jump carrier and on an amphibious assault ship, with the
   ski-jump short take-off, the vertical landing on deck, and the rolling vertical landing. Deck and
   ramp sizes come from the Royal Navy and the US Navy; the take-off and landing profiles are
   approximations fitted to published video and figures.
9. **Keeping it flying**: what the ground crew opens, how the engine comes out, and what the
   maintenance system tracks, as far as it is published. No technical orders or maintenance manuals:
   those are export-controlled.

Phases 1 to 9 are built as of 2026-12-10. The performance envelope is shown as not public: Lockheed
publishes a top speed and a g limit, not the envelope itself. The Build view replaces the old Makers
map: the published mate stations fix the spacing of the joints, and only the forward one is fitted.
The variants view draws the A and C as the B's fit, changed by Lockheed's published figures. Their
weapons bays, canopies and landing gear are still the B's, and the C's planform beyond its span and
area is an approximation. The At sea view puts the jet on HMS Queen Elizabeth and USS America at their published deck
lengths and widths, with the ramp at its published height, angle and length; the America's deck is
drawn at its waterline beam, because its flight deck width is not published. The take-off and landing
profiles are illustrative, except where the jet touches down and stops on the rolling landing, from the
US Navy's account of the first one (its yards read as feet). The rolling landing is offered on Queen
Elizabeth only. The Upkeep view (phase 9) shows the doors the crew opens and the access panels
outlined on the skin, the F135 by its modules on and off its trailer, and what ALIS and ODIN track,
with the GAO's fleet readiness figures. No technical data is used: the panel map, task times and
the engine's route out of the jet are not public, so the engine is faded across to the trailer
instead of moved, and the module joints are fitted.

Built beyond the phases: the F135 engine lab (`lab.html`), the F135 blueprints (`blueprints.html`),
the part-by-part explorers for the jet and the engine (`aircraft.html`, `engine.html`), and the
theory notebook shared by the viewer and the lab.
