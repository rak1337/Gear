// The theory notebook: notes pinned to parts of the engine or airframe, kept in the browser and
// exported as JSON. A note may carry a hypothesis that the engine lab can run.

import type { Hypothesis, HypothesisResult } from '../lab/hypothesis';

export interface PartRef { id: string; label: string; where: 'engine' | 'airframe' }

export interface Note {
  id: string;
  part: PartRef;
  title: string;
  body: string;
  /** Source ids from the app's list, or URLs. */
  links: string[];
  created: string;
  updated: string;
  hypothesis?: Hypothesis;
  result?: HypothesisResult;
}

export interface NotesFile { app: 'lightning'; kind: 'notes'; version: 1; notes: Note[] }

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }

export const KEY = 'lightning.notes.v1';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** True if `v` has the shape of a note. Hypotheses are checked loosely: the lab revalidates. */
export function isNote(v: unknown): v is Note {
  if (!isObj(v) || !isStr(v.id) || !v.id || !isStr(v.title) || !isStr(v.body)) return false;
  if (!isStr(v.created) || !isStr(v.updated)) return false;
  if (!Array.isArray(v.links) || !v.links.every(isStr)) return false;
  const p = v.part;
  if (!isObj(p) || !isStr(p.id) || !isStr(p.label) || (p.where !== 'engine' && p.where !== 'airframe')) return false;
  if (v.hypothesis !== undefined) {
    const h = v.hypothesis;
    if (!isObj(h) || !isObj(h.base) || !Array.isArray(h.changes) || !isStr(h.metric) || (h.expect !== 'rises' && h.expect !== 'falls')) return false;
  }
  return true;
}

let counter = 0;
export const newId = (now = Date.now()) => `n${now.toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export class NoteStore {
  private notes: Note[] = [];
  private listeners = new Set<() => void>();
  constructor(private kv: KV | null) { this.load(); }

  private load() {
    if (!this.kv) return;
    try {
      const raw = this.kv.getItem(KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (isObj(parsed) && Array.isArray(parsed.notes)) this.notes = parsed.notes.filter(isNote);
    } catch { this.notes = []; }
  }

  private save() {
    try { this.kv?.setItem(KEY, JSON.stringify(this.file())); } catch { /* storage full or blocked: keep in memory */ }
    for (const l of this.listeners) l();
  }

  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  all(): Note[] { return [...this.notes].sort((a, b) => b.updated.localeCompare(a.updated)); }
  get(id: string): Note | undefined { return this.notes.find((n) => n.id === id); }
  forPart(partId: string): Note[] { return this.all().filter((n) => n.part.id === partId); }

  add(n: Omit<Note, 'id' | 'created' | 'updated'>, now = new Date()): Note {
    const t = now.toISOString();
    const note: Note = { ...n, id: newId(now.getTime()), created: t, updated: t };
    this.notes.push(note);
    this.save();
    return note;
  }

  update(id: string, patch: Partial<Omit<Note, 'id' | 'created'>>, now = new Date()): Note | undefined {
    const i = this.notes.findIndex((n) => n.id === id);
    if (i < 0) return undefined;
    this.notes[i] = { ...this.notes[i], ...patch, id, updated: now.toISOString() };
    this.save();
    return this.notes[i];
  }

  remove(id: string): boolean {
    const before = this.notes.length;
    this.notes = this.notes.filter((n) => n.id !== id);
    if (this.notes.length === before) return false;
    this.save();
    return true;
  }

  file(): NotesFile { return { app: 'lightning', kind: 'notes', version: 1, notes: this.notes }; }
  exportJson(): string { return JSON.stringify(this.file(), null, 2); }

  /** Merges notes from an exported file. A note with an id already here replaces it if it is newer. */
  importJson(text: string): { added: number; updated: number; skipped: number } {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('That file is not JSON.'); }
    if (!isObj(parsed) || parsed.app !== 'lightning' || parsed.kind !== 'notes' || !Array.isArray(parsed.notes)) {
      throw new Error('That file is not a Lightning notes export.');
    }
    if (parsed.version !== 1) throw new Error(`Notes file version ${String(parsed.version)} is not supported.`);
    let added = 0, updated = 0, skipped = 0;
    for (const n of parsed.notes) {
      if (!isNote(n)) { skipped++; continue; }
      const i = this.notes.findIndex((x) => x.id === n.id);
      if (i < 0) { this.notes.push(n); added++; }
      else if (n.updated > this.notes[i].updated) { this.notes[i] = n; updated++; }
      else skipped++;
    }
    this.save();
    return { added, updated, skipped };
  }
}

/** localStorage, or null where it is blocked. */
export function browserStorage(): KV | null {
  try { const s = window.localStorage; s.getItem(KEY); return s; } catch { return null; }
}
