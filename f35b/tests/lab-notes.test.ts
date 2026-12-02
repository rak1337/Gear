import { describe, expect, it } from 'vitest';
import { NoteStore, KEY, type KV } from '../src/notes/store';
import { applyChanges, describeChange, runHypothesis, type Hypothesis } from '../src/lab/hypothesis';
import { F135, preset } from '../src/spec/cycle';

const mem = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
const part = { id: 'hpt', label: 'HP turbine', where: 'engine' as const };

describe('notes', () => {
  it('saves, reloads, updates and removes', () => {
    const kv = mem();
    const a = new NoteStore(kv);
    const n = a.add({ part, title: 'Cooling', body: 'Film cooling holes?', links: ['mattingly'] });
    expect(kv.data.has(KEY)).toBe(true);
    const b = new NoteStore(kv);
    expect(b.get(n.id)?.body).toBe('Film cooling holes?');
    b.update(n.id, { body: 'Film and impingement' }, new Date(Date.now() + 1000));
    expect(new NoteStore(kv).get(n.id)?.body).toBe('Film and impingement');
    expect(b.forPart('hpt')).toHaveLength(1);
    expect(b.remove(n.id)).toBe(true);
    expect(new NoteStore(kv).all()).toHaveLength(0);
  });

  it('exports and imports, merging by id and keeping the newer copy', () => {
    const a = new NoteStore(mem());
    const n = a.add({ part, title: 'One', body: '', links: [] }, new Date('2026-01-01'));
    const json = a.exportJson();
    const b = new NoteStore(mem());
    expect(b.importJson(json)).toEqual({ added: 1, updated: 0, skipped: 0 });
    expect(b.importJson(json)).toEqual({ added: 0, updated: 0, skipped: 1 });
    a.update(n.id, { title: 'Two' }, new Date('2026-02-01'));
    expect(b.importJson(a.exportJson()).updated).toBe(1);
    expect(b.get(n.id)?.title).toBe('Two');
  });

  it('rejects files that are not notes and skips malformed notes', () => {
    const s = new NoteStore(mem());
    expect(() => s.importJson('nope')).toThrow(/not JSON/);
    expect(() => s.importJson('{"app":"other"}')).toThrow(/not a Lightning/);
    const r = s.importJson(JSON.stringify({ app: 'lightning', kind: 'notes', version: 1, notes: [{ id: 'x' }] }));
    expect(r.skipped).toBe(1);
  });

  it('survives corrupt or missing storage', () => {
    const kv = mem();
    kv.setItem(KEY, '{broken');
    expect(new NoteStore(kv).all()).toEqual([]);
    const none = new NoteStore(null);
    none.add({ part, title: 't', body: '', links: [] });
    expect(none.all()).toHaveLength(1);
  });
});

describe('hypotheses', () => {
  it('applies set, add and scale changes', () => {
    const b = F135();
    const c = applyChanges(b, [{ key: 'bpr', op: 'set', value: 1 }, { key: 'opr', op: 'add', value: 2 }, { key: 'tit', op: 'scale', value: 0.9 }, { key: 'afterburner', op: 'set', value: 1 }]);
    expect([c.bpr, c.opr, c.tit, c.afterburner]).toEqual([1, 30, b.tit * 0.9, true]);
    expect(b.bpr).toBe(0.56);
  });

  it('higher bypass lowers fuel burn at Mach 0.8', () => {
    const h: Hypothesis = { base: { ...F135(), mach: 0.8, altitude: 11000, tit: 1800 }, changes: [{ key: 'bpr', op: 'set', value: 1.2 }], metric: 'sfc', expect: 'falls' };
    const r = runHypothesis(h);
    expect(r.held).toBe(true);
    expect(r.after).toBeLessThan(r.before);
  });

  it('a false claim is reported as not holding', () => {
    const h: Hypothesis = { base: F135(), changes: [{ key: 'tit', op: 'add', value: -200 }], metric: 'thrust', expect: 'rises' };
    expect(runHypothesis(h).held).toBe(false);
  });

  it('says nothing when the engine does not work', () => {
    const h: Hypothesis = { base: preset('turbojet'), changes: [{ key: 'tit', op: 'set', value: 500 }], metric: 'thrust', expect: 'falls' };
    const r = runHypothesis(h);
    expect(r.held).toBeNull();
    expect(r.why).toMatch(/does not work/);
  });
});

describe('describeChange', () => {
  it('names an input by its label, not its key', () => {
    expect(describeChange({ key: 'tit', op: 'scale', value: 1.05 })).toBe('maximum turbine inlet temperature × 1.05');
    expect(describeChange({ key: 'bpr', op: 'set', value: 1 })).toBe('bypass ratio = 1');
    expect(describeChange({ key: 'afterburner', op: 'set', value: 1 })).toBe('afterburner on');
  });
});
