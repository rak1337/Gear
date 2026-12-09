// The build view: the jet as the parts that arrive at the final assembly line, and the order they
// come together (claims workshare, wingLine, emas, finalAssembly, flightLine). The order comes from
// the sources; the paths the parts travel are illustrative (claim buildPaths). Nothing here touches
// the scene: main.ts applies the offsets.

import * as THREE from 'three';
import { assemblyAt, type Assembly } from '../spec/geometry';
import type { Airframe } from './airframe';
import type { Powerplant } from './engine';

/** What moves together: the four fuselage sections, then the parts fitted to them. */
export type Kit = Assembly | 'wings' | 'tails' | 'engine' | 'lift' | 'nozzle';

/** The steps of the build, in order. A step's number is when the kits that join in it are home. */
export const STEPS = ['parts', 'wings', 'mate', 'final', 'done'] as const;
export type Step = (typeof STEPS)[number];

interface Path {
  /** Where the kit waits before it joins, m from home (x forward, y up, z starboard). */
  from: [number, number, number];
  /** The step by which it is home. */
  join: number;
  /** A kit it travels with until then (the wings ride on the centre wing, the tails on the aft fuselage). */
  rides?: Kit;
}

/** Illustrative paths (claim buildPaths). The sections wait spread along the line; the wings wait
 *  outboard of the centre wing; the tails above the aft fuselage; the engine and its nozzle below;
 *  the lift fan and its shaft above. */
export const KITS: Record<Kit, Path> = {
  forward: { from: [2.4, 0, 0], join: 2 },
  centre: { from: [0.8, 0, 0], join: 2 },
  centreWing: { from: [-0.8, 0, 0], join: 2 },
  aft: { from: [-2.6, 0, 0], join: 2 },
  wings: { from: [0, 0, 2.4], join: 1, rides: 'centreWing' },
  tails: { from: [-0.4, 2.4, 0.5], join: 3, rides: 'aft' },
  engine: { from: [0, -2.6, 0], join: 3 },
  nozzle: { from: [-1.4, -2.6, 0], join: 3 },
  lift: { from: [0, 2.6, 0], join: 3 },
};

/** The claims that say who builds each kit and where. */
export const KIT_CLAIMS: Record<Kit, string[]> = {
  forward: ['buildForward'],
  centre: ['buildCentre'],
  centreWing: ['buildCentreWing'],
  aft: ['buildAft'],
  wings: ['buildWings'],
  tails: ['buildAft'],
  engine: ['buildEngine'],
  nozzle: ['buildLift'],
  lift: ['buildLift'],
};

/** The label each kit carries while it waits: what it is, and who builds it where, in words taken
 *  from its claim (the tests check the claim says so). */
export const KIT_LABEL: Record<Kit, { title: string; who: string }> = {
  forward: { title: 'Forward fuselage', who: 'Lockheed Martin, Fort Worth, Texas' },
  centre: { title: 'Centre fuselage', who: 'Northrop Grumman, Palmdale, California' },
  centreWing: { title: 'Centre wing', who: 'Lockheed Martin, Marietta, Georgia' },
  aft: { title: 'Aft fuselage', who: 'BAE Systems, Samlesbury, UK' },
  wings: { title: 'Wings', who: 'Lockheed Martin, Fort Worth, and Leonardo, Italy' },
  tails: { title: 'Tails', who: 'BAE Systems, Samlesbury, UK' },
  engine: { title: 'F135 engine', who: 'Pratt & Whitney' },
  nozzle: { title: 'Swivel module', who: 'Rolls-Royce, Bristol' },
  lift: { title: 'Lift fan and shaft', who: 'Rolls-Royce' },
};

/** How high the jigs hold the jet until the flight line, m (illustrative: claim buildPaths). */
export const JIG = 2.2;

const smooth = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); };

/** How far through its move a kit is at build time t (0 = parts, 4 = done): it moves during the
 *  step before the one it joins in. */
export const progress = (kit: Kit, t: number) => smooth(t - (KITS[kit].join - 1));

/** A kit's offset from home at build time t. `side` mirrors the outboard moves for the port side. */
export function kitOffset(kit: Kit, t: number, side = 1): THREE.Vector3 {
  const k = KITS[kit], u = 1 - progress(kit, t);
  const v = new THREE.Vector3(k.from[0], k.from[1], k.from[2] * side).multiplyScalar(u);
  return k.rides ? v.add(kitOffset(k.rides, t, side)) : v;
}

/** Height of the jigs at build time t: down onto the wheels on the way to the flight line. */
export const jigLift = (t: number) => JIG * (1 - smooth(t - (STEPS.length - 2)));

/** Splits the fuselage skin into its four sections by where each triangle sits. The skin has a
 *  ring on every joint (see fuselage() in airframe.ts), so the cuts follow the joints exactly. The
 *  pieces share the skin's vertices. */
export function splitFuselage(g: THREE.BufferGeometry): Record<Assembly, THREE.BufferGeometry> {
  const p = g.getAttribute('position'), idx = g.getIndex()!.array;
  const out: Record<Assembly, number[]> = { forward: [], centre: [], centreWing: [], aft: [] };
  for (let i = 0; i < idx.length; i += 3) {
    const s = -(p.getX(idx[i]) + p.getX(idx[i + 1]) + p.getX(idx[i + 2])) / 3;
    out[assemblyAt(s)].push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const piece = (list: number[]) => {
    const h = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) h.setAttribute(name, attr);
    h.setIndex(list);
    // The shared vertices span the whole skin: bound each piece by the vertices it uses.
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of list) box.expandByPoint(v.fromBufferAttribute(p, i));
    h.boundingBox = box;
    h.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return h;
  };
  return { forward: piece(out.forward), centre: piece(out.centre), centreWing: piece(out.centreWing), aft: piece(out.aft) };
}

const LIFT = /^(liftFan|driveshaft|clutch|rollDuct|rollNozzle)(-(stbd|port))?$/;

/** Which kit an object of the aircraft or engine belongs to: by name for the separate parts, else
 *  by the section its middle sits in. `frame` is the aircraft root the stations are measured in. */
export function kitOf(o: THREE.Object3D, frame: THREE.Object3D): Kit {
  const base = o.name.replace(/-(stbd|port)$/, '');
  if (base === 'wing') return 'wings';
  if (base === 'stabilator' || base === 'fin') return 'tails';
  if (base === 'boom') return 'aft';
  if (base === 'swivel') return 'nozzle';
  if (LIFT.test(o.name)) return 'lift';
  for (let a: THREE.Object3D | null = o; a; a = a.parent) if (a.name === 'powerplant') return 'engine';
  return assemblyAt(stationOf(o, frame));
}

function stationOf(o: THREE.Object3D, frame: THREE.Object3D): number {
  frame.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(o).applyMatrix4(frame.matrixWorld.clone().invert());
  return -(box.min.x + box.max.x) / 2;
}

export interface BuildPart { object: THREE.Object3D; kit: Kit; side: number }

/** Groups whose children go to different kits (the nose gear forward, the main gear with the
 *  centre wing; the radar forward, the aft camera windows further back). */
const SPLIT = new Set(['gear', 'sensors', 'das', 'powerplant']);

/** Every object the build moves, each once. The fuselage skin is left out (its four sections are
 *  separate meshes, made by splitFuselage) and so are the frames, which only the materials map shows. */
export function buildParts(air: Airframe, power: Powerplant): BuildPart[] {
  const out: BuildPart[] = [];
  const visit = (o: THREE.Object3D) => {
    if (o.name === 'fuselage' || o.name === 'frames') return;
    if (SPLIT.has(o.name)) { o.children.forEach(visit); return; }
    const box = new THREE.Box3().setFromObject(o);
    const side = (box.min.z + box.max.z) / 2 < 0 ? -1 : 1;
    out.push({ object: o, kit: kitOf(o, air.root), side });
  };
  air.root.children.forEach(visit);
  visit(power.root);
  return out;
}
