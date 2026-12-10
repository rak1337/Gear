// The F-35B as the public record describes it. Each claim has a value in SI units, the value as
// published, a grade and its sources. Geometry code reads these values; nothing is typed twice.

import type { Grade } from './sources';

export interface Claim {
  id: string;
  label: string;
  /** SI value used by the model (m, m², kg, N, W, s, rad), when it is a number. */
  si?: number;
  /** As shown to the reader, in the published unit. */
  shown: string;
  grade: Grade;
  sources: string[];
  note?: string;
  group: 'airframe' | 'engine' | 'lift' | 'materials' | 'paint' | 'systems' | 'cockpit' | 'weapons' | 'flight' | 'build' | 'variants' | 'sea' | 'upkeep';
}

const FT = 0.3048, IN = 0.0254, LB = 0.45359237, LBF = 4.4482216, HP = 745.7, NMI = 1852, DEG = Math.PI / 180;

export const CLAIMS: Claim[] = [
  // Airframe
  { id: 'length', group: 'airframe', label: 'Length', si: 15.6, shown: '15.6 m (51.2 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'span', group: 'airframe', label: 'Wingspan', si: 10.7, shown: '10.7 m (35 ft)', grade: 'official', sources: ['lm-fastfacts', 'lm-bcard'] },
  { id: 'height', group: 'airframe', label: 'Height', si: 4.36, shown: '4.36 m (14.3 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'inletTrunk', group: 'airframe', label: 'Inlet trunk', shown: 'Rounded trapezoid under the chine, from the lip to the wing root', grade: 'approx', sources: ['jpo-views', 'fitted'], note: 'The cowl is drawn three-sided with a raked lip; behind it the duct trunk forms the side of the fuselage, its outer wall leaning in toward the belly, and fairs into the wing root and main gear bay. Its sections are not published; they are fitted to the JPO three-view and photographs.' },
  { id: 'wingArea', group: 'airframe', label: 'Wing area', si: 42.7, shown: '42.7 m² (460 ft²)', grade: 'official', sources: ['lm-fastfacts', 'codeone'] },
  { id: 'emptyMass', group: 'airframe', label: 'Empty weight', si: 32300 * LB, shown: '14,651 kg (32,300 lb)', grade: 'official', sources: ['lm-fastfacts'] },
  {
    id: 'fuel', group: 'airframe', label: 'Internal fuel', si: 13500 * LB, shown: '6,125 kg (13,500 lb)', grade: 'official', sources: ['lm-fastfacts', 'lm-bcard'],
    note: 'Lockheed’s own documents differ: the product card gives 13,100 lb. The lift fan takes space the F-35A uses for fuel; the A carries 18,250 lb.',
  },
  {
    id: 'fuelTanks', group: 'airframe', label: 'Fuel tanks', shown: 'In the wings and the fuselage, around the engine', grade: 'approx', sources: ['fitted', 'lm-fastfacts'],
    note: 'The tank layout is not published. The tanks drawn here are fitted inside the skin, clear of the engine, the weapons bays and the main gear, and sized so together they hold the published internal fuel. The real tanks are integral: the structure itself, sealed.',
  },
  {
    id: 'fuelDensity', group: 'airframe', label: 'Fuel density', si: 800, shown: 'about 0.80 kg/L (JP-8 or JP-5)', grade: 'approx', sources: ['fitted'],
    note: 'Kerosene jet fuels run from about 0.78 to 0.84 kg/L with temperature and batch. Used only to turn the published fuel mass into the tank volume drawn.',
  },
  { id: 'fuelHeatSink', group: 'airframe', label: 'Fuel as a heat sink', shown: 'The fuel soaks up heat from the avionics and the power and thermal management system before it is burnt', grade: 'analyst', sources: ['bd-cooling'], note: 'One of the jet’s two heat sinks; the other is the heat exchangers in the engine’s fan duct. Cooling demand has outgrown the original design.' },
  { id: 'obiggs', group: 'airframe', label: 'Tank inerting', shown: 'Nitrogen-enriched air is pumped into the tanks, so a lightning strike cannot ignite the fuel vapour', grade: 'analyst', sources: ['dn-obiggs'], note: 'The Onboard Inert Gas Generation System (OBIGGS). It was redesigned in 2014 after flights near lightning were banned; a damaged gas line grounded jets from lightning again in 2020.' },
  {
    id: 'leSweep', group: 'airframe', label: 'Wing leading-edge sweep', si: 34 * DEG, shown: 'about 34°', grade: 'analyst', sources: ['apa-2002', 'fitted'],
    note: 'Lockheed does not publish sweep angles. Kopp puts the wing in the 35° class; 34° matches published three-views.',
  },
  {
    id: 'teSweep', group: 'airframe', label: 'Wing trailing-edge sweep', si: -14 * DEG, shown: 'about 14° forward', grade: 'approx', sources: ['fitted'],
    note: 'Measured from public plan-view photographs. With the span, area and leading-edge sweep it fixes the root and tip chords.',
  },
  { id: 'tailCant', group: 'airframe', label: 'Vertical tail cant', si: 21 * DEG, shown: 'about 21° outward', grade: 'approx', sources: ['jpo-views', 'fitted', 'codeone'], note: 'Measured from the fin in the JPO front view (0.7 m out over 1.75 m up). Code One says production tails are more upright than the X-35’s; no angle is published.' },
  { id: 'inlet', group: 'airframe', label: 'Engine inlets', shown: 'Diverterless: a fixed bump pushes the boundary layer aside, no moving parts', grade: 'official', sources: ['jpo-dsi', 'codeone'], note: 'Works to Mach 2 per the JPO. Production cowls are three-sided; the X-35’s were four-sided.' },
  { id: 'nozzleB', group: 'airframe', label: 'Aft nozzle', shown: 'Shorter than the A and C nozzle, with serrated flaps', grade: 'official', sources: ['codeone'] },

  // Engine
  { id: 'engine', group: 'engine', label: 'Engine', shown: 'Pratt & Whitney F135-PW-600, two-spool afterburning turbofan', grade: 'official', sources: ['codeone', 'raf'] },
  { id: 'thrust', group: 'engine', label: 'Maximum thrust', si: 40000 * LBF, shown: 'more than 40,000 lbf (178 kN), with afterburner', grade: 'official', sources: ['codeone'], note: 'Uninstalled, sea-level static. Secondary sources give 41,000 lbf for the -600 and 43,000 lbf for the A’s -100.' },
  { id: 'stages', group: 'engine', label: 'Stages', shown: '3-stage fan, 6-stage compressor, annular combustor, 1-stage HP turbine, 2-stage LP turbine', grade: 'analyst', sources: ['aft-f135', 'wiki-f135'] },
  { id: 'engLength', group: 'engine', label: 'Engine length', si: 220 * IN, shown: '5.59 m (220 in)', grade: 'analyst', sources: ['wiki-f135'], note: 'The -100. Wikipedia gives 369 in for the -600 including its swivel duct.' },
  { id: 'fanBlisk', group: 'engine', label: 'First fan stage', shown: 'Hollow titanium blisk: blades and disc in one piece', grade: 'analyst', sources: ['wiki-f135', 'wiki-f119'], note: 'Wikipedia reports a hollow first-stage fan blisk failing in a 2013 ground test; the F119 it derives from welds hollow titanium blades into integrally bladed rotors.' },
  { id: 'engInlet', group: 'engine', label: 'Fan inlet diameter', si: 43 * IN, shown: '1.09 m (43 in)', grade: 'analyst', sources: ['wiki-f135'], note: 'Wikipedia gives 43 in at the fan inlet and 46 in maximum for both the -100 and the -600.' },
  { id: 'engMax', group: 'engine', label: 'Maximum diameter', si: 46 * IN, shown: '1.17 m (46 in)', grade: 'analyst', sources: ['wiki-f135'] },
  { id: 'bypass', group: 'engine', label: 'Bypass ratio', si: 0.56, shown: '0.56 in wing-borne flight, 0.51 in powered lift', grade: 'analyst', sources: ['wiki-f135'] },
  { id: 'cooling', group: 'engine', label: 'Heat exchangers', shown: 'In the fan duct, using bypass air as the heat sink', grade: 'official', sources: ['codeone'] },

  // Lift system
  { id: 'liftTotal', group: 'lift', label: 'Total vertical thrust', si: 40000 * LBF, shown: 'about 40,000 lbf (178 kN)', grade: 'official', sources: ['rr-lift'] },
  { id: 'fanThrust', group: 'lift', label: 'Lift fan thrust', si: 20000 * LBF, shown: '20,000 lbf (89 kN), cold air', grade: 'official', sources: ['rr-lift'] },
  { id: 'fanDia', group: 'lift', label: 'Lift fan diameter', si: 50 * IN, shown: '1.27 m (50 in), 2 stages, counter-rotating', grade: 'official', sources: ['rr-lift'] },
  { id: 'shaftPower', group: 'lift', label: 'Driveshaft power', si: 29000 * HP, shown: '29,000 shp (21.6 MW)', grade: 'official', sources: ['rr-lift'], note: 'Ingenia (2004) gives 28,000 shp, probably an earlier figure.' },
  { id: 'swivel', group: 'lift', label: 'Swivel nozzle (3BSM)', si: 95 * DEG, shown: '95° in 2.5 s', grade: 'official', sources: ['rr-lift'] },
  { id: 'swivelTime', group: 'lift', label: 'Swivel time', si: 2.5, shown: '2.5 s', grade: 'official', sources: ['rr-lift'] },
  { id: 'nozzleLift', group: 'lift', label: 'Swivel nozzle thrust in hover', si: 18000 * LBF, shown: 'about 18,000 lbf (80 kN), dry', grade: 'official', sources: ['rr-lift-datasheet', 'aft-f135'] },
  { id: 'rollPost', group: 'lift', label: 'Roll posts', si: 1950 * LBF, shown: '1,950 lbf (8.7 kN) each, bypass air', grade: 'official', sources: ['rr-lift-datasheet', 'aft-f135'] },
  { id: 'auxInlet', group: 'lift', label: 'Auxiliary inlet', shown: 'About 60% of the air at the engine face in hover. Two doors, hinged outboard.', grade: 'official', sources: ['codeone'] },
  { id: 'bayDoors', group: 'lift', label: 'Weapons bay doors in hover', shown: 'Open about 45° to trap the fountain of rising air, adding about 10% lift', grade: 'official', sources: ['codeone'] },
  { id: 'vaneBox', group: 'lift', label: 'Lift fan nozzle', shown: 'Variable-area vane box under the fan', grade: 'official', sources: ['codeone'] },

  // Flight
  { id: 'speed', group: 'flight', label: 'Top speed', si: 1.6, shown: 'Mach 1.6', grade: 'official', sources: ['lm-f35b-card'] },
  { id: 'gLimit', group: 'flight', label: 'Maximum g', si: 7, shown: '7.0 g', grade: 'official', sources: ['lm-fastfacts-2020'], note: 'Against 9.0 g for the F-35A and 7.5 g for the F-35C, on the same sheet.' },
  { id: 'radius', group: 'flight', label: 'Combat radius', si: 450 * NMI, shown: 'more than 450 nmi (833 km), internal fuel', grade: 'official', sources: ['lm-f35b-card'], note: 'Secondary sources give other radii for other mission profiles; the maker’s figure is used.' },
  { id: 'range', group: 'flight', label: 'Range', si: 900 * NMI, shown: 'more than 900 nmi (1,667 km), internal fuel', grade: 'official', sources: ['lm-fastfacts-2020'], note: 'Flown to a US Marine Corps profile, per the sheet.' },
  { id: 'envelope', group: 'flight', label: 'Flight envelope', shown: 'Not public', grade: 'official', sources: ['lm-f35b-card', 'lm-fastfacts-2020'], note: 'Lockheed publishes a top speed and a g limit, not the boundary of speed against altitude, so no envelope chart is drawn. A service ceiling is not on the sheets used here either.' },
  { id: 'landingProfile', group: 'flight', label: 'Vertical landing', shown: 'Convert, slow to a hover at about 15 m, stop, then sink at about 1.5 m/s', grade: 'approx', sources: ['fitted'], note: 'The order follows public descriptions of STOVL flying. Speeds, heights, times and the nose-up attitude are illustrative: the procedure figures are in the flight manual, which is not public. The conversion runs on its published 2.5 s swivel time.' },
  { id: 'hoverVapour', group: 'flight', label: 'Vapour in hover', shown: 'In humid air, cloud forms where the lift fan and the auxiliary inlet draw air in', grade: 'approx', sources: ['twz-vapour', 'fitted'], note: 'Air sped up into an inlet drops in pressure and temperature; past the dew point its water condenses, the same effect that draws vapour off a wing. Where it shows and how thick it is are illustrative.' },
  { id: 'heatShimmer', group: 'flight', label: 'Heat shimmer', shown: 'Drawn from the swivel nozzle’s hot exhaust only', grade: 'approx', sources: ['rr-lift', 'fitted'], note: 'The lift fan blows cold air, so its column is left clear. The roll posts blow bypass air whose temperature is not published, so they get none either. Strength is illustrative.' },

  // Materials
  { id: 'composites', group: 'materials', label: 'Composites', shown: 'About 35% of airframe weight, almost all of it in the skins', grade: 'analyst', sources: ['cw-skin'], note: 'Some trade press says 40%. Composite substructure was studied and rejected on cost.' },
  { id: 'resin', group: 'materials', label: 'Skin resin', shown: 'Mostly bismaleimide (BMI, e.g. CYCOM 5250-4) for heat resistance, plus epoxy', grade: 'analyst', sources: ['cw-skin'] },
  { id: 'metal', group: 'materials', label: 'Structure', shown: 'Machined aluminium and titanium forgings and plate', grade: 'analyst', sources: ['cw-skin'] },
  { id: 'bulkheads', group: 'materials', label: 'Bulkheads', shown: 'The largest are one-piece forgings, in titanium or aluminium', grade: 'analyst', sources: ['asd-alcoa', 'howmet-f35'], note: 'Which bulkhead is titanium and which aluminium is not public, so the map draws them all as one class of metal, at the panel seams.' },
  { id: 'coating', group: 'materials', label: 'Low-observable coating', shown: 'Not public', grade: 'official', sources: ['codeone'], note: 'Its composition and thickness are classified. Code One only calls it “signature treatments”.' },

  // Paint
  { id: 'paint', group: 'paint', label: 'Overall colour', shown: 'Close to FS 36170, a mid grey with a slight metallic sheen', grade: 'approx', sources: ['scalemates-36170', 'finescale-italeri'], note: 'No official colour standard is published. Modellers agree on FS 36170 and note the grey looks faintly brown in photos.' },
  { id: 'panels', group: 'paint', label: 'Lighter panels', shown: 'Saw-tooth edge treatments, a shade lighter than the base', grade: 'approx', sources: ['finescale-italeri'], note: 'FS 36375 is often suggested, but modellers find it too light.' },

  // Systems shown in this phase
  // Weapons
  { id: 'bays', group: 'weapons', label: 'Internal bays', shown: 'Two bays, either side of the keel, two stations each', grade: 'analyst', sources: ['aerospaceweb-bays'], note: 'Air-to-ground stores go on the outboard station. Lockheed has shown the AIM-120 on the inboard station, beside the door.' },
  { id: 'bayLength', group: 'weapons', label: 'Bay length', shown: 'About 14 in shorter than the F-35A bay', grade: 'analyst', sources: ['aerospaceweb-bays'], note: 'Shortened in the 2004 weight-saving redesign, to make room for the lift fan. Bay dimensions themselves are not published; the bay here is fitted to the stores and photographs.' },
  { id: 'internalLoad', group: 'weapons', label: 'Stealth load', shown: '2 × AIM-120 and 2 × GBU-32 (1,000 lb JDAM)', grade: 'analyst', sources: ['milcom-f35b', 'aerospaceweb-bays'], note: 'The 2,000 lb GBU-31 that the F-35A carries does not fit. Other cleared internal stores, such as the GBU-12 laser-guided bomb, are not drawn.' },
  { id: 'sidekick', group: 'weapons', label: 'Six-missile rack', shown: 'Sidekick adapter: F-35A and F-35C only', grade: 'official', sources: ['twz-sidekick'], note: 'Lockheed says it adds an AIM-120-sized missile at stations 4 and 8. The F-35B bay is too small for it.' },
  { id: 'aim120', group: 'weapons', label: 'AIM-120 AMRAAM', si: 12 * FT, shown: '12 ft long, 7 in diameter, 19 in fin span (C/D)', grade: 'official', sources: ['navair-amraam'] },
  { id: 'gbu32', group: 'weapons', label: 'GBU-32 JDAM', si: 119.5 * IN, shown: '119.5 in long, 19.6 in fin span, about 1,013 lb', grade: 'official', sources: ['af-jdam'], note: 'Body diameter about 14 in (356 mm), from Valka.cz; the Air Force sheet does not give it.' },
  { id: 'bayDoorLayout', group: 'weapons', label: 'Bay doors', shown: 'Two per bay, hinged at the keel and the outer edge, open to about vertical', grade: 'approx', sources: ['fitted'] },
  { id: 'display', group: 'cockpit', label: 'Panoramic display', shown: 'One 20 × 8 in touch screen, split into two 10 × 8 in halves; no head-up display', grade: 'official', sources: ['codeone', 'ma-pcd', 'fg-pcd'], note: 'Made by L3Harris, with Elbit as a second source. The formats drawn on it here are illustrative: real page layouts are not reproduced.' },
  { id: 'hmds', group: 'cockpit', label: 'Helmet display', shown: 'Gen III helmet: flight and target data and night vision on the visor', grade: 'official', sources: ['collins-hmds'], note: 'Collins Elbit Vision Systems. The helmet replaces the head-up display; it is not modelled here.' },
  { id: 'seat', group: 'cockpit', label: 'Ejection seat', shown: 'Martin-Baker US16E, common to all three variants', grade: 'official', sources: ['mb-us16e', 'mb-us16e-sheet'], note: 'Shape built from rounded blocks in its photographed proportions; seat drawings are not public.' },
  { id: 'seatEnvelope', group: 'cockpit', label: 'Ejection envelope', shown: 'Up to 600 KEAS and 50,000 ft', grade: 'official', sources: ['mb-us16e-sheet'] },
  { id: 'autoEject', group: 'cockpit', label: 'Auto-eject', shown: 'F-35B only: fires the seat if the lift fan fails', grade: 'official', sources: ['mb-us16e'] },
  { id: 'inceptors', group: 'cockpit', label: 'Stick and throttle', shown: 'Active side stick on the right, active throttle on the left, with force feedback', grade: 'official', sources: ['bae-inceptors'], note: 'BAE Systems active inceptor system. Sides read from public cockpit photographs.' },
  { id: 'canopy', group: 'cockpit', label: 'Canopy', shown: 'One piece of acrylic with an integrated bow frame, hinged at the front', grade: 'official', sources: ['codeone', 'gkn-canopy'], note: 'Made by GKN Aerospace, with low-observable coatings whose make-up is not public.' },
  { id: 'canopyOpen', group: 'cockpit', label: 'Canopy opening', shown: 'About 50°', grade: 'approx', sources: ['fitted'] },
  { id: 'cockpitLayout', group: 'cockpit', label: 'Cockpit layout', shown: 'Seat, panel, consoles and pedals placed from photographs', grade: 'approx', sources: ['fitted'], note: 'Switch panels, console controls and the standby instrument are left out rather than guessed.' },
  { id: 'radar', group: 'systems', label: 'Radar', shown: 'AN/APG-81 active electronically scanned array, by Northrop Grumman', grade: 'official', sources: ['ng-apg81', 'jpo-aesa'], note: 'A fixed array that steers its beam electronically, through a wide-band radome. Northrop Grumman says it can also work as an electronic-warfare aperture. Its modes and range figures are not published in numbers.' },
  { id: 'radarModules', group: 'systems', label: 'Radar modules', si: 1676, shown: '1,676 gallium arsenide transmit/receive modules', grade: 'official', sources: ['jpo-aesa'], note: 'Some secondary sources give 1,000 or 1,200; the program office figure is used. The model draws exactly 1,676 tiles, but their layout on the face is illustrative.' },
  { id: 'radarArray', group: 'systems', label: 'Radar array', shown: 'About 0.66 m across, tilted back 15°', grade: 'approx', sources: ['fitted'], note: 'Not published. Sized to fit inside the radome at its station, and tilted back as fixed fighter arrays usually are.' },
  { id: 'das', group: 'systems', label: 'Distributed aperture system', shown: 'Six infrared cameras with spherical coverage', grade: 'official', sources: ['codeone', 'wiki-das'], note: 'AN/AAQ-37. Built by Northrop Grumman; Raytheon builds the system from Lot 15 on.' },
  { id: 'dasLayout', group: 'systems', label: 'DAS windows', shown: 'Upper nose, both cockpit sides, under the nose, aft belly and aft spine', grade: 'approx', sources: ['fitted'], note: 'Placed from public photographs; the window positions are not published as figures. The aft upper window on the F-35B is not clear in the photographs used here: it is drawn on the spine shoulder beside the lift-fan door.' },
  { id: 'eots', group: 'systems', label: 'Electro-optical targeting', shown: 'Faceted window under the nose, between radome and nose gear', grade: 'official', sources: ['codeone'] },
  // How it is built
  { id: 'workshare', group: 'build', label: 'Who builds it', shown: 'Lockheed Martin: forward fuselage, centre wing, wings and final assembly. Northrop Grumman: centre fuselage. BAE Systems: aft fuselage and tails', grade: 'analyst', sources: ['lm-2005-assembly', 'fg-2015-production', 'twz-build', 'navair-f35', 'upi-ng-center'], note: 'The 2005 release names the three fuselage builders and their sites; the later trade press adds the centre wing from Marietta and a share of the wings from Italy. Other partners build parts of these, which the map does not split out.' },
  { id: 'buildForward', group: 'build', label: 'Forward fuselage', shown: 'Lockheed Martin, Fort Worth, Texas', grade: 'official', sources: ['lm-2005-assembly', 'twz-build'], note: 'Nose, radar bay and cockpit.' },
  { id: 'buildCentre', group: 'build', label: 'Centre fuselage', shown: 'Northrop Grumman, Palmdale, California', grade: 'official', sources: ['lm-2005-assembly', 'fg-2015-production', 'fg-2017-ramp'], note: 'FlightGlobal reported in 2015 and 2017 that Turkish Aerospace (TAI) also built centre fuselages, “from Turkey or California”.' },
  { id: 'buildCentreWing', group: 'build', label: 'Centre wing', shown: 'Lockheed Martin, Marietta, Georgia', grade: 'analyst', sources: ['twz-build', 'fg-2015-production'], note: 'The section between the centre and aft fuselage. It carries the wing attach points and the engine mounts.' },
  { id: 'buildAft', group: 'build', label: 'Aft fuselage and tails', shown: 'BAE Systems, Samlesbury, UK', grade: 'official', sources: ['lm-2005-assembly', 'twz-build'] },
  { id: 'buildWings', group: 'build', label: 'Wings', shown: 'Lockheed Martin, Fort Worth, and Leonardo, Italy', grade: 'analyst', sources: ['fg-2015-production', 'twz-build'], note: 'FlightGlobal (2015): Lockheed builds about 60% of the wings on a parallel line in Fort Worth and Alenia Aermacchi the other 40%. The War Zone (2024) names Leonardo in Italy. Each wing is built as one piece.' },
  { id: 'buildLift', group: 'build', label: 'LiftSystem', shown: 'Rolls-Royce: designed and assembled in Bristol, UK, and Indianapolis, US; swivel module made in Bristol', grade: 'official', sources: ['rr-2008-liftsystem', 'rr-2010-3bsm'], note: 'Rolls-Royce also names Hucknall, UK, for component manufacture.' },
  { id: 'buildEngine', group: 'build', label: 'Engine', shown: 'Pratt & Whitney F135, delivered to the line', grade: 'official', sources: ['twz-build', 'codeone'], note: 'Where Pratt & Whitney assembles it is not stated in the sources used here.' },
  { id: 'mateStations', group: 'build', label: 'Mate joints', shown: 'Three, at stations 270, 425 and 556 in', grade: 'analyst', sources: ['fg-2015-production'], note: '270 joins the forward and centre fuselage, 425 the centre fuselage and centre wing, 556 the centre wing and aft fuselage.' },
  { id: 'splices', group: 'build', label: 'Joints as drawn', shown: '4.75, 8.69 and 12.01 m aft of the nose', grade: 'approx', sources: ['fitted', 'fg-2015-production', 'jpo-views'], note: 'FlightGlobal measures the stations from the nose, but 556 in (14.1 m) would fall behind the end of the fuselage, so the station datum must lie ahead of the nose. The model keeps the published spacing (155 in, then 131 in) and puts the forward joint just behind the canopy. The aft joint then lands within 2 cm of where the tail booms begin in the three-view fit.' },
  { id: 'wingLine', group: 'build', label: 'Wing line', shown: 'The wings join the centre wing before the mate', grade: 'approx', sources: ['fitted', 'fg-2015-production', 'fg-2017-ramp'], note: 'FlightGlobal has the mate station lift four major sections, and counts 48 wing positions on the Fort Worth line. That the wings meet the centre wing first, to make the fourth section, is this app’s reading.' },
  { id: 'emas', group: 'build', label: 'Mate', shown: 'Four sections laser-aligned and joined three times', grade: 'analyst', sources: ['twz-build', 'fg-2015-production'], note: 'First to measure the gaps and fit shims, then to drill through both sides together and deburr, then for good with permanent fasteners. Lockheed calls the station the electronic mate and alignment system (EMAS): laser-guided fixtures instead of fixed tooling towers.' },
  { id: 'finalAssembly', group: 'build', label: 'Final assembly', shown: 'Control surfaces, systems and the engine go in after the mate', grade: 'analyst', sources: ['twz-build', 'fg-2015-production', 'fg-2017-ramp'], note: 'A pulsed line: the jet moves from station to station on a set takt time, not on a moving line. FlightGlobal (2017) quotes over 11,000 measurements on the way down it.' },
  { id: 'flightLine', group: 'build', label: 'Coatings and flight line', shown: 'Stealth coatings, ground runs, then about three acceptance flights for an F-35B', grade: 'analyst', sources: ['twz-build', 'fg-2017-ramp'], note: 'Robots apply the coatings (FlightGlobal 2017). The War Zone gives about two acceptance flights for an F-35A and three for an F-35B.' },
  { id: 'faco', group: 'build', label: 'Final assembly lines', shown: 'Fort Worth, Texas; Cameri, Italy; Nagoya, Japan', grade: 'analyst', sources: ['twz-build'], note: 'Fort Worth is by far the largest; The War Zone (2024) gives Cameri about 15 jets a year and Nagoya under 10.' },
  { id: 'buildPaths', group: 'build', label: 'Build animation', shown: 'Order from the sources; the paths drawn are illustrative', grade: 'approx', sources: ['fitted'], note: 'The sources give the order, not the motion. Which way the engine goes in, and how the jigs hold the sections, are not shown in them: the jet is drawn held up on jigs until the flight line.' },

  // Three variants. Figures from Lockheed's Fast Facts (January 2021), which lists the three side by
  // side; the B's own figures above come from the same sheet. Lengths are kept from the feet figures,
  // which carry more digits than the metres.
  { id: 'lengthA', group: 'variants', label: 'F-35A length', si: 51.4 * FT, shown: '15.7 m (51.4 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'lengthC', group: 'variants', label: 'F-35C length', si: 51.5 * FT, shown: '15.7 m (51.5 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'spanA', group: 'variants', label: 'F-35A wingspan', si: 10.7, shown: '10.7 m (35 ft), the same wing as the B', grade: 'official', sources: ['lm-fastfacts', 'codeone-id'] },
  { id: 'spanC', group: 'variants', label: 'F-35C wingspan', si: 13.1, shown: '13.1 m (43 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'heightA', group: 'variants', label: 'F-35A height', si: 4.38, shown: '4.38 m (14.4 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'heightC', group: 'variants', label: 'F-35C height', si: 4.48, shown: '4.48 m (14.7 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'wingAreaA', group: 'variants', label: 'F-35A wing area', si: 42.7, shown: '42.7 m² (460 ft²)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'wingAreaC', group: 'variants', label: 'F-35C wing area', si: 62.1, shown: '62.1 m² (668 ft²)', grade: 'official', sources: ['lm-fastfacts', 'codeone'], note: 'About 45% more than the A and B. Code One (2008) gives the reason, low-speed handling for carrier landings, and says the sweep is the same.' },
  { id: 'tailSpanA', group: 'variants', label: 'F-35A horizontal tail span', si: 6.86, shown: '6.86 m (22.5 ft)', grade: 'official', sources: ['lm-fastfacts'] },
  {
    id: 'tailSpan', group: 'variants', label: 'F-35B horizontal tail span', si: 6.65, shown: '6.65 m (21.8 ft)', grade: 'official', sources: ['lm-fastfacts'],
    note: 'The three-view the B is fitted to draws its stabilators about 7.26 m across, 9% wider than this figure. The B keeps the drawn tails, which its silhouette test checks; the A and C tails are scaled from them by the published ratios, so the differences between the three are the published ones.',
  },
  { id: 'tailSpanC', group: 'variants', label: 'F-35C horizontal tail span', si: 8.02, shown: '8.02 m (26.3 ft)', grade: 'official', sources: ['lm-fastfacts', 'codeone'], note: 'Larger tails, like the larger wing, for low-speed control on the approach to a carrier.' },
  { id: 'emptyMassA', group: 'variants', label: 'F-35A empty weight', si: 29300 * LB, shown: '13,290 kg (29,300 lb)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'emptyMassC', group: 'variants', label: 'F-35C empty weight', si: 34800 * LB, shown: '15,785 kg (34,800 lb)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'fuelA', group: 'variants', label: 'F-35A internal fuel', si: 18250 * LB, shown: '8,278 kg (18,250 lb)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'fuelC', group: 'variants', label: 'F-35C internal fuel', si: 19750 * LB, shown: '8,960 kg (19,750 lb)', grade: 'official', sources: ['lm-fastfacts'], note: 'The most of the three: the bigger wing holds more.' },
  { id: 'payloadA', group: 'variants', label: 'F-35A weapons payload', si: 18000 * LB, shown: '8,160 kg (18,000 lb)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'payloadB', group: 'variants', label: 'F-35B weapons payload', si: 15000 * LB, shown: '6,800 kg (15,000 lb)', grade: 'official', sources: ['lm-fastfacts', 'codeone'], note: 'Code One (2008) gives the same split: the B’s bay stations take 1,000 lb stores where the A and C take 2,000 lb.' },
  { id: 'payloadC', group: 'variants', label: 'F-35C weapons payload', si: 18000 * LB, shown: '8,160 kg (18,000 lb)', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'gLimitA', group: 'variants', label: 'F-35A maximum g', si: 9, shown: '9.0 g', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'gLimitC', group: 'variants', label: 'F-35C maximum g', si: 7.5, shown: '7.5 g', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'rangeA', group: 'variants', label: 'F-35A range', si: 1200 * NMI, shown: 'more than 1,200 nmi (2,200 km), internal fuel', grade: 'official', sources: ['lm-fastfacts'], note: 'Flown to a US Air Force profile. Combat radius more than 590 nmi.' },
  { id: 'rangeC', group: 'variants', label: 'F-35C range', si: 1200 * NMI, shown: 'more than 1,200 nmi (2,200 km), internal fuel', grade: 'official', sources: ['lm-fastfacts'], note: 'Flown to a US Navy profile. Combat radius more than 600 nmi.' },
  { id: 'engineAC', group: 'variants', label: 'F-35A and C engine', shown: 'F135-PW-100: 40,000 lbf maximum, 25,000 lbf military; no vertical thrust', grade: 'official', sources: ['lm-fastfacts'], note: 'The B’s F135-PW-600 has the same ratings plus 40,500 lbf vertical, with the lift fan. Uninstalled ratings.' },
  { id: 'speedAll', group: 'variants', label: 'Top speed, all three', shown: 'Mach 1.6, with a full internal weapons load', grade: 'official', sources: ['lm-fastfacts'] },
  { id: 'gunA', group: 'variants', label: 'Internal gun', shown: 'F-35A only: a 25 mm GAU-22/A cannon under a blister on the upper left of the fuselage', grade: 'official', sources: ['lm-fastfacts', 'codeone-id'], note: 'The B and C have no internal gun. Rounds carried are not given in the sources used here.' },
  { id: 'liftFanB', group: 'variants', label: 'Lift fan', shown: 'F-35B only: lift fan, auxiliary inlet, roll posts and swivel nozzle', grade: 'official', sources: ['codeone-id', 'rr-lift'], note: 'The A and C fill that space behind the cockpit with fuel. On the outside the B shows the lift-fan door and the auxiliary inlet doors on top, and a shorter canopy at the aft end.' },
  { id: 'tailhook', group: 'variants', label: 'Tailhook', shown: 'F-35A and C: a hook stowed in a hump under the aft fuselage. The B has none', grade: 'official', sources: ['codeone-id'], note: 'The A’s hook catches runway barrier cables in an emergency; the C’s is a carrier arresting hook. Code One gives neither size.' },
  { id: 'wingFold', group: 'variants', label: 'Folding wings', shown: 'F-35C only: the outer wing folds up for the carrier deck', grade: 'official', sources: ['codeone-id'] },
  { id: 'controlSurfaces', group: 'variants', label: 'Wing control surfaces', shown: 'A and B: one flaperon per wing. C: an inboard flaperon and an outboard aileron', grade: 'official', sources: ['codeone-id'] },
  { id: 'refuel', group: 'variants', label: 'Air refuelling', shown: 'F-35A: a boom receptacle on the spine. B and C: a probe on the right side of the forward fuselage', grade: 'official', sources: ['codeone', 'codeone-id'], note: 'The probe is not drawn here.' },
  { id: 'noseGearC', group: 'variants', label: 'F-35C landing gear', shown: 'Sturdier, with two nose tyres and a catapult launch bar', grade: 'official', sources: ['codeone-id'], note: 'Not drawn differently here: the gear on all three models is the B’s.' },
  { id: 'shared', group: 'variants', label: 'What is shared', shown: 'The fuselage shape, the cockpit and seat, the sensors and the F135 core', grade: 'analyst', sources: ['codeone', 'codeone-id', 'mb-us16e'], note: 'Code One (2008) says the design changes apply to all three variants, the vertical lift system aside. No commonality percentage is given in the sources used here, so none is shown.' },
  {
    id: 'variantFit', group: 'variants', label: 'A and C as drawn', shown: 'The B’s fitted shape, changed by the published differences', grade: 'approx', sources: ['fitted', 'lm-fastfacts', 'codeone'],
    note: 'Span, wing area, tail span, height and length are the published figures. The C’s wing keeps the B’s sweeps and trailing edge, so the extra area comes from a longer chord and moves the leading edge forward; its planform is not published. The fold line, the A’s nozzle length, the gun blister and the hook hump are placed from photographs. The weapons bays, canopy and landing gear are the B’s on all three.',
  },
  { id: 'wingFoldLine', group: 'variants', label: 'F-35C fold line', shown: 'About 4.2 m out from the centreline', grade: 'approx', sources: ['fitted', 'codeone-id'], note: 'Placed from photographs of folded F-35Cs. The folded span is not in the sources used here.' },
  { id: 'nozzleAC', group: 'variants', label: 'F-35A and C nozzle', shown: 'Straight, fixed and slightly longer than the B’s; no swivel', grade: 'official', sources: ['codeone'], note: 'How much longer is not published: drawn 0.25 m longer, from photographs.' },
  // At sea. Deck and ramp figures from the Royal Navy and the US Navy; the ramp's angle and length
  // from the trade press. The take-off and landing profiles are approximations (stoProfile,
  // vlDeckProfile, srvlProfile); their numbers are in src/spec/sea.ts.
  { id: 'qeDeckLength', group: 'sea', label: 'HMS Queen Elizabeth flight deck length', si: 280, shown: '280 m (919 ft)', grade: 'official', sources: ['rn-qec'], note: 'Other sources give the ship 284 m overall. The deck is drawn 280 m from the ramp lip to the stern.' },
  { id: 'qeDeckWidth', group: 'sea', label: 'HMS Queen Elizabeth flight deck width', si: 70, shown: '70 m (230 ft)', grade: 'official', sources: ['rn-qec'], note: 'The widest point. How the deck narrows to the bow and stern is fitted to photographs.' },
  { id: 'qeDisplacement', group: 'sea', label: 'Queen Elizabeth class displacement', si: 65000e3, shown: '65,000 tonnes', grade: 'official', sources: ['rn-qec'] },
  { id: 'qeRampHeight', group: 'sea', label: 'Ski-jump height', si: 6, shown: '6 m (20 ft)', grade: 'official', sources: ['rn-qec', 'aw-2013-ramp'] },
  { id: 'qeRampAngle', group: 'sea', label: 'Ski-jump exit angle', si: 12.5 * DEG, shown: '12.5°', grade: 'analyst', sources: ['aw-2013-ramp', 'bae-skijump'], note: 'The Royal Navy gives the height, not the angle. The land ramp at Patuxent River, used to clear the jet for it, was 12°, the angle of the Invincible-class ramps (BAE Systems).' },
  { id: 'qeRampLength', group: 'sea', label: 'Ski-jump length', si: 200 * FT, shown: '61 m (200 ft)', grade: 'analyst', sources: ['aw-2013-ramp'], note: 'Its curve is not published. It is drawn so the slope grows smoothly from the flat deck to the exit angle and the top lands on the published 6 m; measured along the deck, not along the curve, which differs by under 1%.' },
  { id: 'skiJump', group: 'sea', label: 'Why a ski-jump', shown: 'Up to half the deck run, or up to 20% more payload, than a flat deck', grade: 'analyst', sources: ['aw-2013-ramp', 'bae-skijump'], note: 'The ramp throws the jet upward as it leaves the deck, so it has a few seconds to finish accelerating to flying speed before it could sink. BAE Systems: it leaves heavier and slower than a flat deck allows. The first ramp launch was flown in June 2015 at Patuxent River.' },
  { id: 'lhaLength', group: 'sea', label: 'USS America length', si: 844 * FT, shown: '257 m (844 ft)', grade: 'official', sources: ['usn-lha'], note: 'Length overall. The flight deck is drawn the full length of the ship; its own length is not given.' },
  { id: 'lhaBeam', group: 'sea', label: 'USS America beam', si: 106 * FT, shown: '32.3 m (106 ft)', grade: 'official', sources: ['usn-lha', 'usn-lha6'], note: 'At the waterline. The flight deck overhangs it, but its width is not published, so the deck is drawn at the published beam: narrower than the real one.' },
  { id: 'lhaSpots', group: 'sea', label: 'F-35B spots on America-class ships', shown: 'Spot 7, and since 2022 Spot 9 on the aft flight deck', grade: 'official', sources: ['navair-spot9'], note: 'A second spot spreads the heat of the exhaust over the deck. Where the spots sit on the deck is fitted to photographs; the landing here goes to Spot 9.' },
  { id: 'shipShapes', group: 'sea', label: 'Ships as drawn', shown: 'Published length and width; the outline, islands and freeboard fitted to photographs', grade: 'approx', sources: ['fitted', 'rn-qec', 'usn-lha'], note: 'Queen Elizabeth has two islands, America one, both on the starboard side. Their sizes, the deck’s height above the water and the hull below the deck edge are illustrative. Neither ship is shown under way: the wind over the deck and the ship’s motion are left out.' },
  { id: 'stoProfile', group: 'sea', label: 'Short take-off', shown: 'A deck run of about 140 m to the ramp, about 180 m on a flat deck, leaving at 60 to 70 kt', grade: 'approx', sources: ['fitted', 'aw-2013-ramp'], note: 'Run lengths and speeds depend on weight, wind over the deck and air temperature, and the figures are not public: these are illustrative, with the flat-deck run longer, as Aviation Week’s up-to-half saving implies. The doors are open and the lift fan running from the start; the nozzle swings down as the jet reaches the end of the deck, at its published swivel rate, and back as it flies away.' },
  { id: 'vlDeckProcedure', group: 'sea', label: 'Vertical landing on deck', shown: 'Hover beside the ship, move sideways over the deck, then sink onto the spot', grade: 'official', sources: ['rn-srvl'], note: 'The order is the Royal Navy’s. The hover height, sideways speed and sink rate are illustrative, the same as the vertical landing on the apron.' },
  { id: 'vlDeckProfile', group: 'sea', label: 'Deck landing as drawn', shown: 'Hover about 15 m above the deck, alongside on the port side, then about 3 m/s sideways', grade: 'approx', sources: ['fitted'], note: 'Not published. The approach and the descent are the apron landing’s; the sideways move is added.' },
  { id: 'srvlFirst', group: 'sea', label: 'First rolling vertical landing', shown: '13 October 2018, HMS Queen Elizabeth, test jet BF-04', grade: 'official', sources: ['usn-srvl', 'rn-srvl'], note: 'Flown by Peter Wilson of BAE Systems. Wing lift carries part of the weight, so the jet can bring back fuel and weapons it would otherwise have to dump (Royal Navy). Vertical landing stays the primary recovery (FlightGlobal).' },
  { id: 'srvlTouchdown', group: 'sea', label: 'Rolling landing touchdown', si: 755 * FT, shown: '755 (read as feet: 230 m) from the end of the ski-jump', grade: 'approx', sources: ['usn-srvl', 'fitted'], note: 'The Navy News Service release gives 755 yards. As yards that is 690 m, more than twice the length of the deck, so the figure is read as feet here, which puts the touchdown 50 m from the stern.' },
  { id: 'srvlStop', group: 'sea', label: 'Rolling landing stop', si: 580 * FT, shown: '580 (read as feet: 177 m) from the end of the ski-jump', grade: 'approx', sources: ['usn-srvl', 'fitted'], note: 'Read as feet for the same reason: a roll of 175 ft, 53 m, after touchdown.' },
  { id: 'srvlProfile', group: 'sea', label: 'Rolling landing as drawn', shown: 'About 35 kt faster than the ship, down a 6° slope, then braking to a stop', grade: 'approx', sources: ['fitted', 'fg-srvl'], note: 'The closing speed and the slope are not published; the ship shows the pilot the slope with its own lights in the deck (FlightGlobal). The braking follows from the closing speed and the published roll.' },
  { id: 'srvlWhere', group: 'sea', label: 'Who rolls on', shown: 'A Royal Navy technique, for the Queen Elizabeth class', grade: 'official', sources: ['rn-srvl', 'fg-srvl'], note: 'On America-class ships the jets land vertically; no rolling landing on them is in the sources used here, so the app offers it on Queen Elizabeth only.' },
  // Keeping it flying. What the GAO, the services and the makers publish. Technical orders and
  // maintenance manuals are export-controlled and not used; their numbers are in src/spec/upkeep.ts.
  { id: 'readiness', group: 'upkeep', label: 'Mission capable rate, whole fleet', si: 0.44, shown: '44% in fiscal 2025, down from 67% in 2021', grade: 'official', sources: ['gao-26-108113'], note: 'Able to fly at least one of its missions. Full mission capable, able to fly all of them, fell from 38% to 25%. The fleet grew from about 450 jets to over 800 over the same years. The program aims for 80% and 65% by 2030. Rates for the F-35B alone are in the report’s charts, not its text.' },
  { id: 'readinessCauses', group: 'upkeep', label: 'What holds it back', shown: 'Spare parts, inspections done one at a time, repair capacity, and limited access to technical data', grade: 'official', sources: ['gao-26-108113'], note: 'The canopy is named as a top cause of jets not mission capable. Corrosion repair waits on technical data the services do not hold.' },
  { id: 'alisJobs', group: 'upkeep', label: 'What the logistics system does', shown: 'Watches the jet’s health, schedules maintenance, orders parts, shows which jets are ready, plans missions and keeps flight and training records', grade: 'official', sources: ['gao-20-316'], note: 'ALIS, the Autonomic Logistics Information System. The GAO found its data often wrong or missing, which grounded jets that could fly and sent maintainers back to spreadsheets, and its server units heavy enough to take two people to lift.' },
  { id: 'phmDownload', group: 'upkeep', label: 'Getting the health data off the jet', shown: 'Downloaded on the ground after each flight, from a rugged laptop plugged into the jet', grade: 'analyst', sources: ['ain-phm'], note: 'The jet’s prognostics and health management system records as it flies; sending that data down during the flight was put off in development.' },
  { id: 'odin', group: 'upkeep', label: 'ODIN', shown: 'The Operational Data Integrated Network, replacing ALIS: upgrades began January 2020', grade: 'official', sources: ['gao-20-316', 'jpo-odin'], note: 'The Defense Department published its ALIS redesign strategy in November 2021 and a way of measuring ODIN’s performance in 2026, the GAO reports.' },
  { id: 'odinKit', group: 'upkeep', label: 'ODIN Base Kit', shown: '75% smaller and lighter than the ALIS server it replaces, at nearly 30% lower cost', grade: 'official', sources: ['jpo-odin'], note: 'It replaces the unclassified ALIS server, the SOU-U, at each squadron. The JPO’s own articles differ on the module weights, and the trade press gives the saving as 90% or more.' },
  { id: 'engineTrailer', group: 'upkeep', label: 'Engine change', shown: 'On a removal and installation trailer, by two people, with no outside power', grade: 'analyst', sources: ['sld-trailer', 'contact-raaf'], note: 'Every F135 goes in and out on the same Australian-built Marand trailer, at a base or on a carrier. The RAAF did its first engine removal of its own on 13 February 2020 at Williamtown.' },
  { id: 'engineAtSea', group: 'upkeep', label: 'Engine change at sea', shown: 'First done on an F-35B in USS America’s hangar bay, in late 2016', grade: 'official', sources: ['usn-america-swap'], note: 'A power module and engine swap during the third round of developmental tests at sea. The Marine test squadron VMX-1 worked out the procedure.' },
  { id: 'engineTools', group: 'upkeep', label: 'Engine line parts', shown: 'Every line-replaceable component comes off with six common hand tools', grade: 'official', sources: ['pw-f135'], note: 'Pratt & Whitney also gives the engine about 40% fewer parts than older engines. Line-replaceable components are changed on the flight line; the modules go to a depot.' },
  { id: 'engineModules', group: 'upkeep', label: 'Engine modules as drawn', shown: 'Fan, power module and augmentor; the joints between them are fitted', grade: 'approx', sources: ['twz-engine', 'fitted'], note: 'The F-35A and C engine is reported as four modules: fan, power (with the gearbox), augmentor and nozzle. The B’s -600 has no conventional nozzle: the swivel nozzle belongs to the LiftSystem and stays in the jet here. Where one module ends and the next begins is not published: the joints are put between the fan and the compressor and between the turbine and the afterburner.' },
  { id: 'powerModule', group: 'upkeep', label: 'Power module', shown: 'The engine’s core: compressor, combustor and turbines, with the gearbox. Overhauled at Tinker AFB and, since 2025, FRC Southeast', grade: 'official', sources: ['navair-frcse', 'twz-engine'], note: 'Its repairs are the engine program’s bottleneck.' },
  { id: 'engineNmc', group: 'upkeep', label: 'Jets waiting on an engine', shown: 'Goal at most 6%; 9% in mid-2020, and the goal met in one month from January 2021 to February 2022', grade: 'official', sources: ['gao-22-104678'] },
  { id: 'moduleRepair', group: 'upkeep', label: 'Depot repair of a key engine module', si: 119 * 86400, shown: '119 days in January 2022, down from 207 in October 2020', grade: 'official', sources: ['gao-22-104678'], note: 'The GAO’s summary does not say which module.' },
  { id: 'engineAsDrawn', group: 'upkeep', label: 'Engine out as drawn', shown: 'The engine on its trailer beside the jet; the way out between them is not drawn', grade: 'approx', sources: ['fitted', 'sld-trailer'], note: 'Which way the engine leaves the airframe, and how long it takes, are in the technical data, which is not public. The F135 is taller than the gap under the jet’s belly as drawn here, so it could not simply drop out and roll away; the app does not guess the route. The trailer is drawn to carry the engine, not to Marand’s design, and the modules are shown split on it, which in practice is shop work.' },
  { id: 'fasteners', group: 'upkeep', label: 'Panel fasteners', shown: 'More than 5,000 hold the body panels on, and several panels come off routinely on the flight line', grade: 'official', sources: ['acc-lo'], note: 'Said of the F-35A. Marine maintainers describe panels opened many times a day wearing out their T-handles and fasteners (Second Line of Defense, 2014).' },
  { id: 'loPanels', group: 'upkeep', label: 'Stealth around the panels', shown: 'Panels with radar-absorbent material are set up and taken off by low-observable specialists', grade: 'official', sources: ['tyndall-lo', 'acc-lo'], note: 'Other maintainers have neither the training nor the tools. The coating’s make-up is not public and is not shown.' },
  { id: 'panelsAsDrawn', group: 'upkeep', label: 'Panels as drawn', shown: 'The doors the crew opens, and access panels placed from photographs', grade: 'approx', sources: ['fitted', 'jpo-views'], note: 'The canopy, the weapons bays and the lift fan doors open in public photographs and video. The real panel map, and which panels a given job opens, are in the technical data and not public: the outlined panels are the seams this model draws on its skin.' },
  { id: 'upkeepNotPublic', group: 'upkeep', label: 'Not public', shown: 'The technical data: maintenance manuals, technical orders, task times, the panel map and inspection intervals', grade: 'official', sources: ['gao-26-108113'], note: 'They are export-controlled, so the app does not use them, and the GAO notes that even the services have limited access to some of them.' },
];

export const claim = (id: string): Claim => {
  const c = CLAIMS.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown claim ${id}`);
  return c;
};
export const si = (id: string): number => {
  const v = claim(id).si;
  if (v === undefined) throw new Error(`Claim ${id} has no number`);
  return v;
};

export const UNITS = { FT, IN, LB, LBF, HP, NMI, DEG };

/** Store sizes, m, as given in the 'aim120' and 'gbu32' claims (diameter of the GBU-32 from Valka.cz). */
export const STORES = {
  aim120: { length: 12 * FT, dia: 7 * IN, finSpan: 19 * IN },
  gbu32: { length: 119.5 * IN, dia: 14 * IN, finSpan: 19.6 * IN },
};
