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

All five phases are built as of 2026-12-09. The performance envelope is shown as not public: Lockheed
publishes a top speed and a g limit, not the envelope itself.
