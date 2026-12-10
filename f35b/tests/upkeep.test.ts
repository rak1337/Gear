import { describe, expect, it } from 'vitest';
import { CLAIMS, claim, si } from '../src/spec/f35b';
import { sourceById } from '../src/spec/sources';
import { HTAIL, DETAIL, LAYOUT } from '../src/spec/geometry';
import { ENGINE, STAGES } from '../src/model/engine';
import { ENGINE_MODULES, ENGINE_STEPS, FLEET_READINESS, MODULE_SPLIT, TRAILER, UPKEEP_IDS, DOOR_LABELS } from '../src/spec/upkeep';
import { bodyBottom } from '../src/model/airframe';
import { engineLength, moduleOf, moduleRanges, modulePose, trailerCentre } from '../src/model/upkeep';

const L = engineLength();

describe('upkeep claims', () => {
  it('grades what the services and the GAO publish as official, and the drawing as approximate', () => {
    for (const id of ['readiness', 'alisJobs', 'odin', 'odinKit', 'engineAtSea', 'engineTools', 'engineNmc', 'moduleRepair', 'fasteners', 'loPanels']) {
      expect(claim(id).grade, id).toBe('official');
      expect(claim(id).group, id).toBe('upkeep');
    }
    for (const id of ['engineTrailer', 'phmDownload']) expect(claim(id).grade, id).toBe('analyst');
    for (const id of ['engineModules', 'engineAsDrawn', 'panelsAsDrawn']) expect(claim(id).grade, id).toBe('approx');
    for (const s of ['gao-26-108113', 'gao-22-104678', 'gao-20-316', 'jpo-odin', 'usn-america-swap', 'pw-f135']) expect(sourceById(s).grade, s).toBe('official');
  });
  it('says what is not public', () => {
    const c = claim('upkeepNotPublic');
    expect(c.shown).toMatch(/technical data|technical orders/i);
    expect(c.note).toMatch(/export/i);
  });
  it('lists only claims that exist for every task and step', () => {
    for (const ids of [UPKEEP_IDS.panels, UPKEEP_IDS.data, ...ENGINE_STEPS.map((s) => UPKEEP_IDS.engine[s])]) {
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(CLAIMS.some((c) => c.id === id), id).toBe(true);
    }
  });
});

describe('fleet readiness', () => {
  it('keeps the GAO’s fleet-wide rates, full mission capable below mission capable', () => {
    expect(FLEET_READINESS.map((r) => r.label)).toEqual(['FY2021', 'FY2025', '2030 goal']);
    for (const r of FLEET_READINESS) {
      expect(r.fmc).toBeLessThan(r.mc);
      expect(r.mc).toBeLessThanOrEqual(1);
    }
    expect(FLEET_READINESS[0].mc).toBeCloseTo(0.67, 9);
    expect(FLEET_READINESS[1].mc).toBeCloseTo(0.44, 9);
    expect(FLEET_READINESS[1].fmc).toBeCloseTo(0.25, 9);
    expect(si('readiness')).toBeCloseTo(0.44, 9);
  });
});

describe('engine modules', () => {
  it('splits the engine into fan, power module and augmentor, end to end', () => {
    const r = moduleRanges();
    expect(r.map((m) => m.id)).toEqual(ENGINE_MODULES);
    expect(r[0].x0).toBe(0);
    expect(r[r.length - 1].x1).toBeCloseTo(L, 9);
    for (let i = 1; i < r.length; i++) expect(r[i].x0).toBe(r[i - 1].x1);
    expect(L).toBeCloseTo(ENGINE.end - ENGINE.face, 9);
  });
  it('puts every fan stage in the fan module and the compressor and turbines in the power module', () => {
    for (const s of STAGES) {
      const lo = moduleOf(s.x - s.chord / 2), hi = moduleOf(s.x + s.chord / 2);
      expect(lo).toBe(hi);
      expect(lo, `${s.kind} at ${s.x}`).toBe(s.kind === 'fan' ? 'fan' : 'power');
    }
  });
  it('puts the flameholders (3.12 m aft of the face) in the augmentor', () => {
    expect(moduleOf(3.12)).toBe('augmentor');
  });
});

describe('engine out', () => {
  it('backs the claim that the engine is taller than the gap under the belly, so no route is drawn', () => {
    for (let x = 0; x <= L; x += 0.25) expect(2 * ENGINE.maxR).toBeGreaterThan(bodyBottom(ENGINE.face + x, 0));
  });
  it('leaves the engine in place for the first step', () => {
    for (const m of ENGINE_MODULES) expect(modulePose('in', m)).toEqual({ dx: 0, dy: 0, dz: 0 });
  });
  it('sets the engine on the trailer cradle, level and on the jet’s axis line', () => {
    for (const m of ENGINE_MODULES) {
      const p = modulePose('trailer', m);
      expect(p.dx).toBe(0);
      expect(ENGINE.y + p.dy - ENGINE.maxR).toBeCloseTo(TRAILER.cradleY, 9);
      expect(p.dz).toBe(TRAILER.z);
    }
  });
  it('parks the trailer clear of the wingtip and the stabilator tip', () => {
    const inner = TRAILER.z - TRAILER.width / 2;
    expect(inner).toBeGreaterThan(si('span') / 2 + 0.75);
    expect(inner).toBeGreaterThan(HTAIL.tipZ + 0.75);
  });
  it('centres the trailer under the engine, long enough for the engine split into its modules', () => {
    const c = trailerCentre();
    expect(c.x).toBeCloseTo(-(ENGINE.face + L / 2), 9);
    expect(TRAILER.length).toBeGreaterThanOrEqual(L + 2 * MODULE_SPLIT);
  });
  it('splits the modules along the axis, the power module staying put, with an even gap between them', () => {
    const pose = (m: (typeof ENGINE_MODULES)[number]) => modulePose('modules', m);
    expect(pose('power').dx).toBe(0);
    // Model x runs aft as −x: the fan moves forward (+x), the augmentor aft (−x).
    expect(pose('fan').dx).toBeCloseTo(MODULE_SPLIT, 9);
    expect(pose('augmentor').dx).toBeCloseTo(-MODULE_SPLIT, 9);
    const r = moduleRanges();
    // Offsets aft of the face after the split: each gap is MODULE_SPLIT.
    const at = r.map((m) => ({ x0: m.x0 - pose(m.id).dx, x1: m.x1 - pose(m.id).dx }));
    for (let i = 1; i < at.length; i++) expect(at[i].x0 - at[i - 1].x1).toBeCloseTo(MODULE_SPLIT, 9);
    // And the split engine still sits on the trailer deck.
    const half = TRAILER.length / 2, mid = L / 2;
    expect(mid - at[0].x0).toBeLessThanOrEqual(half + 1e-9);
    expect(at[at.length - 1].x1 - mid).toBeLessThanOrEqual(half + 1e-9);
  });
});

describe('door labels', () => {
  it('pins each label over the door it names', () => {
    const { canopy, bays, liftFan } = DOOR_LABELS;
    expect(canopy.s).toBeGreaterThan(LAYOUT.canopy.s0);
    expect(canopy.s).toBeLessThan(LAYOUT.canopy.s1);
    expect(bays.s).toBeGreaterThan(DETAIL.bay.s0);
    expect(bays.s).toBeLessThan(DETAIL.bay.s1);
    expect(liftFan.s).toBeGreaterThan(DETAIL.liftDoor.s0);
    expect(liftFan.s).toBeLessThan(DETAIL.liftDoor.s1);
  });
});
