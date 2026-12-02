import '@fontsource-variable/archivo/wdth.css';
import '../view/style.css';
import './engine.css';
import { themeButton } from '../view/theme';
import * as THREE from 'three';
import { buildAirframe } from '../model/airframe';
import { defaultMaterials } from '../model/materials';
import { buildPowerplant } from '../model/engine';
import { conversionPose } from '../model/conversion';
import { buildPartTree } from '../model/teardown';
import { claim } from '../spec/f35b';
import { leaves, type Part } from './tree';
import { buildJet } from './jet';
import { mountExplorer } from './explorer';

// The jet in its parked, wing-borne pose with everything shut, as the take-apart view has it.
const air = buildAirframe(defaultMaterials());
const power = buildPowerplant();
const pose = conversionPose(0);
air.setConversion(pose.doors);
air.setNozzle(pose.nozzle);
air.setCanopy(0);
air.setBays(0);
air.setExit(0);
const model = new THREE.Group();
model.add(air.root, power.root);
model.updateMatrixWorld(true);

// The studio is sized for an engine a few metres long: shrink the jet to the same size on screen.
// A display scale, not a figure: every figure on the cards stays in full size.
const size = new THREE.Box3().setFromObject(air.root).getSize(new THREE.Vector3());
const { root, geos, mats } = buildJet(buildPartTree(air, power), 4 / Math.max(size.x, size.z));

const moduleOf = (p: Part | null) => { let q = p; while (q?.parent && q.parent !== root) q = q.parent; return q && q !== root ? q : null; };
const SHORT: Record<string, string> = { airframe: 'Airframe', cockpit: 'Cockpit', sensors: 'Sensors', bays: 'Weapons bays', gear: 'Landing gear', propulsion: 'Propulsion' };
const show = (id: string) => claim(id).shown;

mountExplorer({
  root, geos,
  scene: { mats },
  sub: `The short take-off and vertical landing jet, from the public record. ${[...leaves(root)].length.toLocaleString('en-GB')} parts, down to single blades and radar modules.`,
  spec: [
    ['Length', show('length')],
    ['Wingspan', show('span')],
    ['Height', show('height')],
    ['Empty weight', show('emptyMass')],
  ],
  word: (p) => { const m = moduleOf(p); return m ? SHORT[m.id.split('/').pop()!] ?? m.label : 'Lightning II'; },
  figures: (p) => (p.figs ?? []).map(claim).map((c) => ({ label: c.label, value: c.shown, grade: c.grade, how: c.note })),
  more: 'more on the spec sheet',
  // The engine in the jet is drawn coarse; the engine explorer has every blade, bolt and roller.
  links: (p) => (p.id.startsWith('jet/propulsion/f135') ? [{ label: 'Every bolt of the F135', href: 'engine.html' }] : []),
});

// Theme switch at the end of the page links.
{ const nav = document.querySelector('p.crumbs, p.nav'); if (nav) { if (nav.matches('.crumbs')) nav.append(' · '); nav.append(themeButton('theme-btn')); } }
