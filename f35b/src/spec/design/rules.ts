// Design rules for the engine reconstruction: material allowables, certification margins and the
// typical-practice ratios a designer would start from. None of these are F135 figures; they are
// what the public literature says a modern military engine is built to.

import { Figures } from './figure';
import { claim, si } from '../f35b';
import { DRAWING } from '../cycle';

const DEG = Math.PI / 180, KSI = 6.894757e6, LB_IN3 = 27679.9;

export function rules(): Figures {
  const F = new Figures();
  const A = (id: string, label: string, v: number, unit: Parameters<Figures['add']>[3], sources: string[], how: string) => F.add(id, label, v, unit, 'approx', sources, how);

  // Materials, MIL-HDBK-5J A-basis.
  F.add('ti.rho', 'Ti-6Al-4V density', 0.16 * LB_IN3, 'kg/m3', 'official', ['mil-hdbk-5j'], '0.160 lb/in³, annealed bar and forging.');
  F.add('ti.ftu', 'Ti-6Al-4V ultimate tensile strength', 130 * KSI, 'Pa', 'official', ['mil-hdbk-5j'], 'Ftu 130 ksi, annealed.');
  F.add('ti.fty', 'Ti-6Al-4V tensile yield strength', 120 * KSI, 'Pa', 'official', ['mil-hdbk-5j'], 'Fty 120 ksi, annealed.');
  F.add('ti.fsu', 'Ti-6Al-4V ultimate shear strength', 76 * KSI, 'Pa', 'official', ['mil-hdbk-5j'], 'Fsu 76 ksi, annealed.');
  F.add('in718.rho', 'Inconel 718 density', 0.297 * LB_IN3, 'kg/m3', 'official', ['mil-hdbk-5j'], '0.297 lb/in³.');
  F.add('in718.fty', 'Inconel 718 tensile yield strength', 150 * KSI, 'Pa', 'official', ['mil-hdbk-5j'], 'Fty 150 ksi, solution treated and aged.');
  F.add('in718.E', 'Inconel 718 Young’s modulus', 29.0e3 * KSI, 'Pa', 'official', ['mil-hdbk-5j'], 'E 29.0 × 10³ ksi.');

  // Aerodynamic design rules.
  A('tipSpeed', 'First fan rotor tip speed', 490, 'm/s', ['mattingly', 'dixon'], 'Near the top of the 400–500 m/s range for solid or hollow titanium transonic fan rotors.');
  A('workExp', 'Spanwise work exponent', 0.5, '-', ['dixon'], 'Work grows with radius as r^0.5, between free vortex (0) and constant loading (2): the hub does a little less work than the tip, but enough to keep its sections compressing where the hub line climbs.');
  A('tipExit', 'Fan exit tip radius over face tip radius', 0.92, '-', ['mattingly', 'fitted'], 'Multistage fans close the tip line towards the rear, so the shrinking annulus is shared between hub and tip. Picked as the least closure that keeps the first rotor’s hub section cambered.');
  F.add('machAxial', 'Axial Mach number through the fan', DRAWING.machFan, '-', DRAWING.grade, DRAWING.sources, 'The engine lab’s annulus rule, so the fan matches the lab’s layout.');
  F.add('hubTip', 'Hub-to-tip ratio at the fan face', DRAWING.hubTipFan, '-', DRAWING.grade, DRAWING.sources, 'The engine lab’s annulus rule.');
  F.add('dfRotor', 'Rotor diffusion factor limit', 0.5, '-', 'official', ['nasa-sp36'], 'Lieblein: losses rise steeply above about 0.5 at a rotor tip.');
  F.add('dfStator', 'Stator diffusion factor limit', 0.5, '-', 'official', ['nasa-sp36'], 'Lieblein: the same limit applied to the stators.');
  A('arRotor', 'Fan rotor aspect ratio (span over mean chord)', 1.6, '-', ['wiki-f119', 'mattingly'], 'Low aspect ratio, wide-chord blades as on the F119 fan.');
  A('arStator', 'Fan stator aspect ratio', 2.0, '-', ['mattingly'], 'Typical of fan stators.');
  A('statorChordMin', 'Shortest fan stator chord', 0.05, 'm', ['mattingly', 'fitted'], 'The short rear stators keep at least 50 mm of chord, for stiffness and to survive ingested debris; fewer, sturdier vanes.');
  A('chordTaper', 'Rotor tip chord over hub chord', 1.25, '-', ['mattingly'], 'Wide-chord fans widen toward the tip.');
  A('tcHub', 'Rotor thickness-to-chord at the hub', 0.07, '-', ['nasa-sp36', 'dixon'], 'Thick at the root for the centrifugal load.');
  A('tcMid', 'Rotor thickness-to-chord at mid span', 0.05, '-', ['nasa-sp36', 'dixon'], 'Between hub and tip.');
  A('tcTip', 'Rotor thickness-to-chord at the tip', 0.03, '-', ['nasa-sp36', 'dixon'], 'Thin at a supersonic tip to keep the shock loss down.');
  A('tcStator', 'Stator thickness-to-chord', 0.07, '-', ['nasa-sp36'], 'Subsonic stators can be thicker.');
  A('sigmaTipMin', 'Minimum rotor tip solidity', 1.3, '-', ['dixon', 'mattingly'], 'A transonic rotor tip needs a solidity of about 1.3 so the passage shock lands inside the blade row.');
  A('sigmaStatorMin', 'Minimum stator solidity at mid span', 1.0, '-', ['dixon'], 'Below about 1 a stator stops guiding the flow and the deviation climbs.');
  A('incidence', 'Design incidence', 1 * DEG, 'rad', ['nasa-sp36'], 'Near minimum loss for double-circular-arc blades.');
  A('gap', 'Axial gap between rows, over the upstream axial chord', 0.25, '-', ['mattingly'], 'Typical 0.2–0.3: enough to settle wakes, short enough to keep the engine short.');
  A('tipClearance', 'Rotor tip clearance over tip radius', 0.0015, '-', ['saravanamuttoo'], 'About 1.5 parts per thousand, cold.');
  A('hollow', 'Hollow fraction of a first-stage blade section', 0.35, '-', ['wiki-f135', 'wiki-f119'], 'The first stage is reported hollow; the cavity share is not public.');
  A('igvAr', 'Inlet guide vane aspect ratio', 2.2, '-', ['mattingly'], 'Slender variable vanes on the front frame.');
  A('igvSolidity', 'Inlet guide vane solidity at mid span', 0.8, '-', ['mattingly'], 'Enough to turn the flow at part speed.');

  // Structures.
  F.add('burstRatio', 'Required burst speed over maximum speed', 1.2, '-', 'official', ['ecfr-33'], '33.27: no burst at 120 % of the maximum permissible speed.');
  A('maxSpeed', 'Maximum permissible speed over design speed', 1.05, '-', ['mattingly'], 'A few per cent of overspeed above the design point.');
  A('utilization', 'Average hoop stress at burst over UTS', 0.8, '-', ['dixon', 'walsh'], 'Material utilisation factor of a forged titanium disc.');
  A('rimWidth', 'Disc rim width over the hub axial chord', 1.15, '-', ['saravanamuttoo'], 'A blisk rim runs a little past the blade root at each end.');
  A('rimDepth', 'Disc rim depth over rim width', 0.3, '-', ['saravanamuttoo'], 'Proportion of a blisk rim.');
  A('webRatio', 'Disc web thickness over rim width', 0.25, '-', ['saravanamuttoo'], 'Proportion of a fan disc web.');
  A('shaftSF', 'Shaft safety factor on shear yield', 1.5, '-', ['mattingly'], 'Static margin for the maximum torque; fatigue is not checked here.');
  A('shaftRatio', 'Shaft bore over outside diameter', 0.8, '-', ['mattingly'], 'Hollow for stiffness per kilogram; the LP shaft has to fit through the HP spool.');
  F.add('gLimit', 'Aircraft manoeuvre load factor', si('gLimit'), '-', claim('gLimit').grade, claim('gLimit').sources, 'F-35B limit load factor, applied to the rotor weight on its bearings.');
  F.add('dnLimit', 'Bearing speed limit, bore × rpm', 2.5e6, '-', 'official', ['nasa-bearings'], 'M50 main-shaft bearings run in service up to about 2.5 million DN (mm × rpm).');
  A('contact', 'Thrust bearing contact angle', 25 * DEG, 'rad', ['nasa-bearings'], 'Split-inner-race angular-contact ball bearing.');
  A('boreClear', 'Disc bore clearance over the LP shaft', 0.03, 'm', ['saravanamuttoo'], 'Room for the shaft coupling, the bore cooling flow and assembly.');
  A('bearingSection', 'Bearing section height over bore', 0.15, '-', ['nasa-bearings'], 'Light, thin-section main-shaft bearings.');
  A('ballFrac', 'Ball diameter over bearing section height', 0.6, '-', ['nasa-bearings'], 'Typical of angular-contact main-shaft bearings.');
  A('ballPitch', 'Ball pitch over ball diameter', 1.25, '-', ['nasa-bearings'], 'Room for the cage bars between balls.');
  A('bearingLife', 'Thrust bearing design life, adjusted L10', 5000, 'h', ['nasa-bearings'], 'Several thousand hours between overhauls is typical of military main-shaft bearings.');
  F.add('lifeFactor', 'Life factor of VIM-VAR M50 bearings over the ISO 281 basic life', 6, '-', 'official', ['nasa-bearings'], 'Zaretsky’s life factor for vacuum-melted M50 steel against the catalogue rating.');
  A('balanceShare', 'Share of the net spool thrust taken out by the balance piston', 0.5, '-', ['saravanamuttoo', 'walsh'], 'Cavity pressures behind the discs relieve the thrust bearing but keep it loaded in one direction.');
  F.add('isoX', 'ISO 281 radial factor, angular contact 25°', 0.41, '-', 'official', ['iso281'], 'X for single-row angular-contact ball bearings with α = 25° when Fa/Fr > e.');
  F.add('isoY', 'ISO 281 axial factor, angular contact 25°', 0.87, '-', 'official', ['iso281'], 'Y for single-row angular-contact ball bearings with α = 25°.');
  F.add('isoE', 'ISO 281 limit e, angular contact 25°', 0.68, '-', 'official', ['iso281'], 'Below this Fa/Fr the equivalent load is the radial load alone.');
  F.add('isoBm', 'ISO 281 rating factor b_m for ball bearings', 1.3, '-', 'official', ['iso281'], 'Factor for contemporary bearing steel in the basic dynamic load rating.');
  A('caseGauge', 'Thinnest fan case wall', 0.002, 'm', ['saravanamuttoo'], 'Minimum gauge for handling and stiffness, where pressure alone would allow less.');
  A('noseLength', 'Nose fairing length over its base radius', 1.5, '-', ['mattingly'], 'Elliptic fairing over the front bearing and the drive shaft coupling.');
  A('containFrac', 'Share of the released blade’s energy taken by the case', 0.5, '-', ['ecfr-33', 'dixon'], 'The rest goes into crushing the blade and into the trailing blade.');
  return F;
}
