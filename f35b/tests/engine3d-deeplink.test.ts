import { describe, expect, it } from 'vitest';
import { partAt, partHash } from '../src/engine3d/link';
import type { Part } from '../src/engine3d/tree';

const mk = (id: string, parent: Part | null): Part => { const p: Part = { id, label: id, spread: 'burst', children: [], parent }; parent?.children.push(p); return p; };
const root = mk('jet', null);
const prop = mk('jet/propulsion', root);
const f135 = mk('jet/propulsion/f135', prop);
const fan = mk('jet/propulsion/f135/fan', f135);

describe('linking to a part', () => {
  it('finds a part by its id', () => {
    expect(partAt(root, 'jet/propulsion/f135/fan')).toBe(fan);
    expect(partAt(root, 'jet')).toBe(root);
  });
  it('falls back to the nearest part above one the explorer does not draw', () => {
    expect(partAt(root, 'jet/propulsion/f135/fan/fan1/rotor/3')).toBe(fan);
    expect(partAt(root, 'jet/airframe/frames')).toBe(root);
  });
  it('gives nothing for an id outside the tree', () => {
    expect(partAt(root, 'engine/fan')).toBeNull();
    expect(partAt(root, '')).toBeNull();
  });
  it('reads and writes the hash, ids with odd characters included', () => {
    expect(partHash.read(partHash.write('jet/propulsion/f135/~0'))).toBe('jet/propulsion/f135/~0');
    expect(partHash.read('#part=jet%2Fpropulsion')).toBe('jet/propulsion');
    expect(partHash.read('#claim-length')).toBeNull();
    expect(partHash.read('')).toBeNull();
  });
});
