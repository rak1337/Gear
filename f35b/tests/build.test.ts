import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe } from '../src/model/airframe';
import { buildPowerplant } from '../src/model/engine';
import { BOOM, LAYOUT, MATE_FS, SPLICE, assemblyAt, makerAt } from '../src/spec/geometry';
import { claim } from '../src/spec/f35b';
import { KIT_CLAIMS, KIT_LABEL, KITS, STEPS, buildParts, jigLift, kitOf, kitOffset, splitFuselage, type Kit } from '../src/model/build';

const IN = 0.0254;
const air = buildAirframe();
const power = buildPowerplant();
const body = air.root.getObjectByName('fuselage') as THREE.Mesh;

describe('mate joints', () => {
  it('keeps the published spacing between the three joints', () => {
    expect(SPLICE.centreWing - SPLICE.forward).toBeCloseTo((MATE_FS.centreWing - MATE_FS.forward) * IN, 6);
    expect(SPLICE.aft - SPLICE.forward).toBeCloseTo((MATE_FS.aft - MATE_FS.forward) * IN, 6);
  });

  it('puts the forward joint behind the canopy, and the aft joint where the tail booms begin', () => {
    expect(SPLICE.forward).toBeGreaterThanOrEqual(LAYOUT.canopy.s1);
    expect(Math.abs(SPLICE.aft - BOOM[0].s)).toBeLessThan(0.05);
  });

  it('runs nose to tail: forward, centre, centre wing, aft, each with its builder', () => {
    const at = [0, (SPLICE.forward + SPLICE.centreWing) / 2, (SPLICE.centreWing + SPLICE.aft) / 2, LAYOUT.nozzle.s];
    expect(at.map(assemblyAt)).toEqual(['forward', 'centre', 'centreWing', 'aft']);
    expect(at.map(makerAt)).toEqual(['lockheed', 'northrop', 'marietta', 'bae']);
    // The centre wing carries the engine mounts: the engine sits behind the centre fuselage.
    expect(assemblyAt(LAYOUT.mainGear.s)).toBe('centreWing');
  });
});

describe('fuselage sections', () => {
  const parts = splitFuselage(body.geometry);
  const tris = (g: THREE.BufferGeometry) => g.getIndex()!.count / 3;

  it('splits the skin into four pieces with no triangle lost', () => {
    const total = Object.values(parts).reduce((a, g) => a + tris(g), 0);
    expect(total).toBe(tris(body.geometry));
    for (const g of Object.values(parts)) expect(tris(g)).toBeGreaterThan(100);
  });

  it('cuts cleanly on each joint: no piece reaches past its joints', () => {
    const p = body.geometry.getAttribute('position');
    const range = { forward: [-1, SPLICE.forward], centre: [SPLICE.forward, SPLICE.centreWing], centreWing: [SPLICE.centreWing, SPLICE.aft], aft: [SPLICE.aft, 99] };
    for (const [name, g] of Object.entries(parts)) {
      const [lo, hi] = range[name as keyof typeof range];
      const idx = g.getIndex()!.array;
      for (let i = 0; i < idx.length; i++) {
        const s = -p.getX(idx[i]);
        expect(s, name).toBeGreaterThanOrEqual(lo - 1e-4);
        expect(s, name).toBeLessThanOrEqual(hi + 1e-4);
      }
      // Each piece carries bounds from its own vertices, not the whole skin's (labels and culling use
      // them; three's computeBoundingBox would ignore the index).
      expect(-g.boundingBox!.max.x, name).toBeGreaterThanOrEqual(lo - 1e-4);
      expect(-g.boundingBox!.min.x, name).toBeLessThanOrEqual(hi + 1e-4);
    }
  });
});

describe('build sequence', () => {
  const last = STEPS.length - 1;
  const kits = Object.keys(KITS) as Kit[];

  it('ends with every part home and the jet down on its wheels', () => {
    for (const k of kits) for (const side of [1, -1]) expect(kitOffset(k, last, side).length(), k).toBeLessThan(1e-9);
    expect(jigLift(last)).toBe(0);
  });

  it('starts with the four sections apart, in nose-to-tail order with room between them', () => {
    const x = (['forward', 'centre', 'centreWing', 'aft'] as const).map((k) => kitOffset(k, 0).x);
    for (let i = 1; i < x.length; i++) expect(x[i - 1] - x[i]).toBeGreaterThan(1);
  });

  it('joins the wings to the centre wing first, then mates the sections, then fits tails, engine and lift system', () => {
    const joined = (a: Kit, b: Kit, t: number) => kitOffset(a, t).distanceTo(kitOffset(b, t)) < 1e-9;
    expect(joined('wings', 'centreWing', 0)).toBe(false);
    expect(joined('wings', 'centreWing', 1)).toBe(true);
    expect(kitOffset('centreWing', 1).length()).toBeGreaterThan(0.5);
    expect(kitOffset('centreWing', 2).length()).toBeLessThan(1e-9);
    for (const k of ['tails', 'engine', 'lift', 'nozzle'] as const) {
      expect(kitOffset(k, 2).length(), k).toBeGreaterThan(0.5);
      expect(kitOffset(k, 3).length(), k).toBeLessThan(1e-9);
    }
    expect(jigLift(3)).toBeGreaterThan(0);
  });

  it('mirrors the wings and tails: each side moves outboard on its own side', () => {
    expect(kitOffset('wings', 0, 1).z).toBeGreaterThan(0);
    expect(kitOffset('wings', 0, -1).z).toBeLessThan(0);
  });

  it('every kit traces to a claim, and its label says only what the claim says', () => {
    for (const k of kits) {
      for (const id of KIT_CLAIMS[k]) expect(() => claim(id), `${k}: ${id}`).not.toThrow();
      const said = KIT_CLAIMS[k].map((id) => `${claim(id).label} ${claim(id).shown}`).join(' ').replace(/[;:,]/g, '');
      for (const word of KIT_LABEL[k].who.replace(/[;:,]/g, '').split(' ')) expect(said, `${k}: ${word}`).toContain(word);
    }
  });
});

describe('who goes where', () => {
  const parts = buildParts(air, power);
  const kit = (name: string) => kitOf(air.root.getObjectByName(name) ?? power.root.getObjectByName(name)!, air.root);

  it('puts each named part in its kit', () => {
    expect(kit('wing-stbd')).toBe('wings');
    expect(kit('fin-port')).toBe('tails');
    expect(kit('stabilator-stbd')).toBe('tails');
    expect(kit('boom-stbd')).toBe('aft');
    expect(kit('canopy')).toBe('forward');
    expect(kit('liftFanDoor')).toBe('centre');
    expect(kit('noseStrut')).toBe('forward');
    expect(kit('mainStrut-stbd')).toBe('centreWing');
    expect(kit('swivel')).toBe('nozzle');
    expect(kit('liftFan')).toBe('lift');
    expect(kit('driveshaft')).toBe('lift');
    expect(kit('f135')).toBe('engine');
  });

  it('moves each object once: no part is listed twice or inside another listed part', () => {
    const objs = parts.map((p) => p.object);
    expect(new Set(objs).size).toBe(objs.length);
    for (const o of objs) for (let a = o.parent; a; a = a.parent) expect(objs.includes(a), o.name).toBe(false);
    // The single fuselage skin is replaced by its four sections, and the frames stay hidden.
    expect(objs.includes(body)).toBe(false);
    expect(objs.some((o) => o.name === 'frames')).toBe(false);
  });

  it('covers every mesh of the aircraft and engine except the skin and frames', () => {
    const moved = new Set<THREE.Object3D>();
    for (const p of parts) p.object.traverse((o) => moved.add(o));
    const frames = air.root.getObjectByName('frames')!;
    for (const root of [air.root, power.root]) {
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o === body || frames.getObjectById(o.id)) return;
        expect(moved.has(o), o.name || o.parent?.name).toBe(true);
      });
    }
  });
});
