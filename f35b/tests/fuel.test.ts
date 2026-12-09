import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { si } from '../src/spec/f35b';
import { DETAIL, LAYOUT, WING } from '../src/spec/geometry';
import { bodyTop, bodyHalfWidth } from '../src/model/airframe';
import { buildFuel, tankShapes, wingHalfThickness, wingSection } from '../src/model/fuel';

const fuel = buildFuel(new THREE.MeshBasicMaterial());
const total = [...fuel.volumes.values()].reduce((a, b) => a + b, 0);
const grid = Array.from({ length: 11 }, (_, i) => i / 10);

describe('fuel tanks', () => {
  test('together they hold the published internal fuel at JP-8 density, within 6%', () => {
    const want = si('fuel') / si('fuelDensity');
    expect(Math.abs(total / want - 1)).toBeLessThan(0.06);
  });

  test('every tank has a positive volume and port matches starboard', () => {
    for (const [name, v] of fuel.volumes) expect(v, name).toBeGreaterThan(0.05);
    for (const [name, v] of fuel.volumes) {
      if (name.endsWith('stbd')) expect(fuel.volumes.get(name.replace('stbd', 'port'))).toBeCloseTo(v, 1);
    }
  });

  test('fuselage tanks sit inside the skin', () => {
    for (const t of tankShapes().filter((x) => !x.name.includes('wing'))) {
      for (const u of grid) for (const v of grid) {
        const { s, z } = t.at(u, v);
        const roof = t.roof(u, v), floor = t.floor(u, v);
        expect(roof, `${t.name} roof`).toBeLessThan(bodyTop(s, z));
        expect(Math.abs(z), `${t.name} width`).toBeLessThan(bodyHalfWidth(s, floor));
      }
    }
  });

  test('fuselage tanks stay clear of the engine casing, the weapons bays and the main gear bays', () => {
    const maxR = si('engMax') / 2, ey = LAYOUT.engineFace.y, bay = DETAIL.bay, door = DETAIL.mainGearDoor;
    for (const t of tankShapes().filter((x) => !x.name.includes('wing'))) {
      for (const u of grid) for (const v of grid) {
        const { s, z } = t.at(u, v);
        for (const y of [t.floor(u, v), t.roof(u, v)]) {
          if (s > LAYOUT.engineFace.s) expect(Math.hypot(y - ey, z), `${t.name} engine`).toBeGreaterThan(maxR);
          if (s > bay.s0 && s < bay.s1 && Math.abs(z) < bay.z1) expect(y, `${t.name} bay`).toBeGreaterThan(bay.ceiling);
        }
        const overGear = s > door.s0 - 0.1 && s < door.s1 + 0.1 && Math.abs(z) > 0.9;
        if (overGear) expect(t.floor(u, v), `${t.name} gear bay`).toBeGreaterThanOrEqual(DETAIL.fuel.overGear.y0);
      }
    }
  });

  test('wing tanks sit inside the wing at both spars', () => {
    const w = DETAIL.fuel.wing;
    expect(w.z0).toBeGreaterThan(WING.rootZ);
    for (const t of tankShapes().filter((x) => x.name.includes('wing'))) {
      for (const u of [0, 1]) for (const v of grid) {
        const { z } = t.at(u, v);
        const sec = wingSection(Math.abs(z));
        const x = w.c0 + (w.c1 - w.c0) * u;
        const half = wingHalfThickness(x) * sec.tc * sec.chord;
        expect((t.roof(u, v) - t.floor(u, v)) / 2).toBeLessThan(half);
      }
    }
  });
});
