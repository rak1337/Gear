// The theory notebook panel, shared by the viewer and the engine lab. Notes pin to a part; a note
// can carry a hypothesis, which runs in the engine lab and keeps its before and after numbers.

import type { NoteStore, Note, PartRef } from './store';
import { METRICS, describeChange, runHypothesis, type Change, type ChangeKey, type Hypothesis, type Metric } from '../lab/hypothesis';
import { INPUTS } from '../spec/cycle';
import './notes.css';
import type { CycleInputs } from '../lab/cycle';

export interface NotebookOptions {
  store: NoteStore;
  /** The part notes are being pinned to, or null for a general note. */
  part(): PartRef | null;
  /** Inputs a new hypothesis starts from. Absent in the viewer, which links to the lab instead. */
  inputs?: () => CycleInputs;
  /** Where to open a note's hypothesis to run it, for the viewer. */
  labHref?: (n: Note) => string;
  /** Show a note's part in the 3D view. */
  focus?: (p: PartRef) => void;
}

export interface Notebook { el: HTMLElement; refresh(): void; open(id: string): void; /** Starts a new note on the current part. */ compose(): void }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

const GENERAL: PartRef = { id: 'general', label: 'General', where: 'engine' };

function resultLine(n: Note): HTMLElement | null {
  const r = n.result, h = n.hypothesis;
  // An imported note can name a metric this version does not have.
  const m = h && METRICS[h.metric];
  if (!r || !m) return null;
  const verdict = r.held === null ? 'No verdict' : r.held ? 'Held' : 'Did not hold';
  const cls = r.held === null ? 'none' : r.held ? 'held' : 'failed';
  const pct = r.before ? ` (${r.delta >= 0 ? '+' : '−'}${Math.abs((r.delta / r.before) * 100).toFixed(1)} %)` : '';
  return el('p', { class: `verdict verdict-${cls}` },
    el('strong', {}, verdict), ` · ${m.label}: ${m.show(r.before)} → ${m.show(r.after)} ${m.unit}${pct}`,
    ...(r.why ? [el('br'), el('span', { class: 'why' }, r.why)] : []));
}

export function notebook(o: NotebookOptions): Notebook {
  const root = el('section', { class: 'notebook', 'aria-label': 'Theory notebook' });
  const list = el('div', { class: 'note-list' });
  const filterAll = el('input', { type: 'checkbox' });
  filterAll.checked = true;
  const fileIn = el('input', { type: 'file', accept: 'application/json,.json', hidden: '' });
  const status = el('p', { class: 'nb-status', 'aria-live': 'polite' });
  const btn = (text: string, cls = 'btn') => el('button', { type: 'button', class: cls }, text);
  const add = btn('New note'), exp = btn('Export'), imp = btn('Import');
  root.append(
    el('h2', {}, 'Theory notebook'),
    el('p', { class: 'nb-lede' }, 'Notes pin to the part you pick. Add a hypothesis and the lab runs it: before and after numbers, and whether it held. Notes stay in this browser; export them to keep them.'),
    el('div', { class: 'nb-bar' }, add, exp, imp, el('label', { class: 'nb-filter' }, filterAll, ' All parts'), fileIn),
    status, list,
  );
  let editing: string | null = null; // note id, or 'new'
  /** The open form, kept across renders so that picking a part does not empty it. */
  let draft: { of: string; form: HTMLElement; repin(): void } | null = null;

  exp.addEventListener('click', () => {
    const blob = new Blob([o.store.exportJson()], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `lightning-notes-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  imp.addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    try {
      const r = o.store.importJson(await f.text());
      status.textContent = `Imported: ${r.added} new, ${r.updated} updated, ${r.skipped} unchanged or unreadable.`;
    } catch (e) { status.textContent = (e as Error).message; }
    fileIn.value = '';
  });
  add.addEventListener('click', () => { editing = 'new'; render(); });
  filterAll.addEventListener('change', render);

  function form(n: Note | null) {
    let part = GENERAL;
    const pinned = el('strong');
    const repin = () => { part = n?.part ?? o.part() ?? GENERAL; pinned.textContent = part.label; };
    repin();
    const title = el('input', { type: 'text', required: '', value: n?.title ?? '', placeholder: 'A claim, a question, an idea' });
    const body = el('textarea', { rows: '4', placeholder: 'Reasoning, numbers, what would prove it wrong' });
    body.value = n?.body ?? '';
    const links = el('input', { type: 'text', value: n?.links.join(' ') ?? '', placeholder: 'Source ids or URLs, space separated' });
    const f = el('form', { class: 'note-form' },
      el('p', { class: 'pinned' }, 'Pinned to ', pinned),
      el('label', {}, 'Title', title), el('label', {}, 'Note', body), el('label', {}, 'Links', links));

    // Hypothesis: one change, one metric, a direction.
    const h = n?.hypothesis;
    const canRun = !!o.inputs || !!h;
    const want = el('input', { type: 'checkbox' });
    want.checked = !!h;
    const key = el('select', { 'aria-label': 'Input to change' });
    key.append(el('option', { value: 'afterburner' }, 'Afterburner (1 on, 0 off)'));
    for (const i of INPUTS) key.append(el('option', { value: i.key }, i.label));
    const op = el('select', { 'aria-label': 'How to change it' }, el('option', { value: 'scale' }, 'times'), el('option', { value: 'add' }, 'plus'), el('option', { value: 'set' }, 'set to'));
    const val = el('input', { type: 'number', step: 'any', value: '1.1', 'aria-label': 'Amount' });
    const metric = el('select', { 'aria-label': 'Result to watch' });
    for (const [k, m] of Object.entries(METRICS)) metric.append(el('option', { value: k }, m.label));
    const expect = el('select', { 'aria-label': 'Expected direction' }, el('option', { value: 'rises' }, 'rises'), el('option', { value: 'falls' }, 'falls'));
    const c0 = h?.changes[0];
    key.value = c0?.key ?? 'tit'; op.value = c0?.op ?? 'scale'; val.value = String(c0?.value ?? 1.1);
    metric.value = h?.metric ?? 'thrust'; expect.value = h?.expect ?? 'rises';
    const hyp = el('fieldset', { class: 'hyp' },
      el('legend', {}, el('label', {}, want, ' Testable hypothesis')),
      el('div', { class: 'hyp-row' }, 'If ', key, op, val), el('div', { class: 'hyp-row' }, 'then ', metric, expect, '.'),
      el('p', { class: 'hint' }, h ? 'Runs from the engine this note was written against.' : 'Runs from the engine now set in the lab.'));
    if (canRun) f.append(hyp);
    else f.append(el('p', { class: 'hint' }, 'Hypotheses about the engine are written and run in the engine lab.'));

    const save = el('button', { type: 'submit', class: 'btn btn-primary' }, n ? 'Save' : 'Add note');
    const cancel = btn('Cancel');
    f.append(el('div', { class: 'nb-bar' }, save, cancel));
    cancel.addEventListener('click', () => { editing = null; render(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!title.value.trim()) { title.focus(); return; }
      let hypothesis: Hypothesis | undefined;
      if (canRun && want.checked) {
        const change: Change = { key: key.value as ChangeKey, op: op.value as Change['op'], value: Number(val.value) };
        hypothesis = { base: h?.base ?? o.inputs!(), changes: [change], metric: metric.value as Metric, expect: expect.value as 'rises' | 'falls' };
      }
      const fields = { part, title: title.value.trim(), body: body.value, links: links.value.split(/\s+/).filter(Boolean), hypothesis };
      const changed = JSON.stringify(h) !== JSON.stringify(hypothesis);
      if (n) o.store.update(n.id, { ...fields, result: changed ? undefined : n.result });
      else o.store.add(fields);
      editing = null;
      render();
    });
    setTimeout(() => title.focus(), 0);
    return { of: n?.id ?? 'new', form: f, repin };
  }

  function card(n: Note): HTMLElement {
    const c = el('article', { class: 'note', id: `note-${n.id}` });
    const pin = el('button', { type: 'button', class: 'pin' }, n.part.label);
    pin.addEventListener('click', () => o.focus?.(n.part));
    c.append(el('header', {}, pin, el('time', { datetime: n.updated }, new Date(n.updated).toLocaleDateString())), el('h3', {}, n.title));
    if (n.body) c.append(el('p', { class: 'body' }, n.body));
    if (n.links.length) c.append(el('p', { class: 'links' }, ...n.links.flatMap((l, i) => [i ? ' ' : '', /^https?:\/\//.test(l) ? el('a', { href: l, target: '_blank', rel: 'noopener' }, l) : el('code', {}, l)])));
    const h = n.hypothesis;
    const bar = el('div', { class: 'nb-bar' });
    if (h) {
      c.append(el('p', { class: 'claim-line' }, `If ${h.changes.map(describeChange).join(', ')}, then ${METRICS[h.metric]?.label.toLowerCase() ?? h.metric} ${h.expect}.`));
      const line = resultLine(n);
      if (line) c.append(line);
      if (o.inputs && METRICS[h.metric]) {
        const run = btn(n.result ? 'Run again' : 'Run in lab', 'btn btn-primary');
        run.addEventListener('click', () => {
          const { results: _r, ...res } = runHypothesis(h);
          void _r;
          o.store.update(n.id, { result: res });
        });
        bar.append(run);
      } else if (o.labHref) bar.append(el('a', { class: 'btn btn-primary', href: o.labHref(n) }, 'Run in the lab'));
    }
    const edit = btn('Edit'), del = btn('Delete');
    edit.addEventListener('click', () => { editing = n.id; render(); });
    del.addEventListener('click', () => {
      if (del.dataset.armed) { o.store.remove(n.id); return; }
      del.dataset.armed = '1';
      del.textContent = 'Delete for good?';
      setTimeout(() => { delete del.dataset.armed; del.textContent = 'Delete'; }, 3000);
    });
    bar.append(edit, del);
    c.append(bar);
    return c;
  }

  function openForm(n: Note | null): HTMLElement {
    if (draft?.of === (n?.id ?? 'new')) draft.repin();
    else draft = form(n);
    return draft.form;
  }

  function render() {
    if (!editing) draft = null;
    const focused = document.activeElement;
    const part = o.part();
    const notes = filterAll.checked || !part ? o.store.all() : o.store.forPart(part.id);
    const kids: HTMLElement[] = [];
    if (editing === 'new') kids.push(openForm(null));
    for (const n of notes) kids.push(editing === n.id ? openForm(n) : card(n));
    if (!notes.length && editing !== 'new') kids.push(el('p', { class: 'empty' }, part && !filterAll.checked ? `No notes on ${part.label} yet.` : 'No notes yet. Pick a part, then New note.'));
    list.replaceChildren(...kids);
    // Moving the form takes the focus out of it.
    if (draft?.form.contains(focused)) (focused as HTMLElement).focus();
  }
  o.store.onChange(render);
  render();
  return {
    el: root,
    refresh: render,
    compose() { editing = 'new'; render(); draft?.form.querySelector('input')?.focus(); },
    open(id) {
      filterAll.checked = true;
      render();
      const c = document.getElementById(`note-${id}`);
      if (c) { c.classList.add('flash'); c.scrollIntoView({ block: 'center' }); }
    },
  };
}
