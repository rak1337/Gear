// A figure of the engine reconstruction: one number with its grade, its sources and a one-line
// derivation. Design rules (typical practice) and design results (what the rules give for the F135)
// are both figures; the blueprint sheets only draw and print figures.

import { sourceById, type Grade } from '../sources';

export type Unit = 'm' | 'm2' | 'm3' | 'kg' | 'kg/s' | 'kg/m3' | 'N' | 'N m' | 'Pa' | 'W' | 'J' | 'J/kg' | 'K' | 'rad' | 'rad/s' | 'm/s' | 's' | 'h' | '-' | 'count';

export interface Figure {
  id: string;
  label: string;
  /** SI value (angles in radians). */
  si: number;
  unit: Unit;
  grade: Grade;
  sources: string[];
  /** One line: where the number comes from. */
  how: string;
}

const RANK: Record<Grade, number> = { official: 0, analyst: 1, approx: 2 };
/** A derived figure is no better than the worst of what it is derived from. */
export const worst = (...g: Grade[]): Grade => g.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'official');

export class Figures {
  readonly all = new Map<string, Figure>();

  add(id: string, label: string, si: number, unit: Unit, grade: Grade, sources: string[], how: string): number {
    if (this.all.has(id)) throw new Error(`Figure ${id} defined twice`);
    if (!Number.isFinite(si)) throw new Error(`Figure ${id} is not a number: ${si}`);
    for (const s of sources) sourceById(s);
    this.all.set(id, { id, label, si, unit, grade, sources, how });
    return si;
  }
  /** A figure derived from others: grade is the worst of theirs, sources the union. */
  derive(id: string, label: string, si: number, unit: Unit, from: string[], how: string, extra: { grade?: Grade; sources?: string[] } = {}): number {
    const parents = from.map((f) => this.get(f));
    const grade = worst(...parents.map((p) => p.grade), extra.grade ?? 'official');
    const sources = [...new Set([...parents.flatMap((p) => p.sources), ...(extra.sources ?? [])])];
    return this.add(id, label, si, unit, grade, sources, how);
  }
  get(id: string): Figure {
    const f = this.all.get(id);
    if (!f) throw new Error(`Unknown figure ${id}`);
    return f;
  }
  v(id: string): number { return this.get(id).si; }
  merge(o: Figures): this {
    for (const f of o.all.values()) if (!this.all.has(f.id)) this.all.set(f.id, f);
    return this;
  }
}

const DEG = 180 / Math.PI;
/** Formats a figure the way the sheets print it: lengths in mm, angles in degrees. */
export function fmt(f: Figure, digits?: number): string {
  const n = (v: number, d: number) => v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
  switch (f.unit) {
    case 'm': { const mm = f.si * 1000; return `${n(mm, digits ?? (Math.abs(mm) < 10 ? 2 : Math.abs(mm) < 100 ? 1 : 0))} mm`; }
    case 'm2': return `${n(f.si, digits ?? 3)} m²`;
    case 'rad': return `${n(f.si * DEG, digits ?? 1)}°`;
    case 'rad/s': return `${n((f.si * 60) / (2 * Math.PI), digits ?? 0)} rpm`;
    case 'kg': return `${n(f.si, digits ?? (f.si < 10 ? 2 : 1))} kg`;
    case 'm3': return `${n(f.si * 1000, digits ?? 1)} L`;
    case 'kg/s': return f.si < 1 ? `${n(f.si * 1000, digits ?? 0)} g/s` : `${n(f.si, digits ?? 1)} kg/s`;
    case 'kg/m3': return `${n(f.si, digits ?? 0)} kg/m³`;
    case 'N': return `${n(f.si / 1000, digits ?? 1)} kN`;
    case 'N m': return `${n(f.si / 1000, digits ?? 1)} kN m`;
    case 'Pa': return f.si >= 1e6 ? `${n(f.si / 1e6, digits ?? 0)} MPa` : `${n(f.si / 1000, digits ?? 1)} kPa`;
    case 'W': return `${n(f.si / 1e6, digits ?? 1)} MW`;
    case 'J': return `${n(f.si / 1000, digits ?? 0)} kJ`;
    case 'J/kg': return `${n(f.si / 1000, digits ?? 1)} kJ/kg`;
    case 'K': return `${n(f.si, digits ?? 0)} K`;
    case 'm/s': return `${n(f.si, digits ?? 0)} m/s`;
    case 's': return `${n(f.si * 1000, digits ?? 1)} ms`;
    case 'h': return `${n(f.si, digits ?? 0)} h`;
    case 'count': return n(f.si, 0);
    default: return n(f.si, digits ?? 3);
  }
}
