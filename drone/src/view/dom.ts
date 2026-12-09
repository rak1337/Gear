// A small element builder, so the panels read as their markup.

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | EventListener | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** A labelled range input with its value printed beside the label. */
export function slider(o: {
  label: string; min: number; max: number; step: number; value: number; format: (v: number) => string;
  onInput: (v: number) => void; hint?: string;
}) {
  const id = `s-${o.label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  const out = h('output', { for: id }, o.format(o.value));
  const input = h('input', { type: 'range', id, min: o.min, max: o.max, step: o.step, value: o.value });
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = o.format(v);
    o.onInput(v);
  });
  const row = h('div', { class: 'field' }, h('label', { for: id }, o.label, out), input, o.hint ? h('small', {}, o.hint) : null);
  return {
    row,
    set(v: number) {
      input.value = String(v);
      out.textContent = o.format(v);
    },
  };
}

export function select<T extends string>(o: {
  label: string; options: [T, string][]; value: T; onChange: (v: T) => void; hint?: string;
}) {
  const id = `c-${o.label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  const sel = h('select', { id }, ...o.options.map(([v, t]) => h('option', { value: v, selected: v === o.value }, t)));
  sel.addEventListener('change', () => o.onChange(sel.value as T));
  const row = h('div', { class: 'field' }, h('label', { for: id }, o.label), sel, o.hint ? h('small', {}, o.hint) : null);
  return { row, set: (v: T) => (sel.value = v), el: sel };
}

export function check(o: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = `k-${o.label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  const box = h('input', { type: 'checkbox', id, checked: o.value });
  box.addEventListener('change', () => o.onChange(box.checked));
  const row = h('div', { class: 'field check' }, box, h('label', { for: id }, o.label), o.hint ? h('small', {}, o.hint) : null);
  return { row, set: (v: boolean) => (box.checked = v), el: box };
}

/** A definition list whose values are updated in place. */
export function readouts(rows: [string, string][], cls = 'readouts') {
  const dl = h('dl', { class: cls });
  const cells = new Map<string, HTMLElement>();
  for (const [key, label] of rows) {
    const dd = h('dd');
    dl.append(h('div', {}, h('dt', {}, label), dd));
    cells.set(key, dd);
  }
  return {
    dl,
    set(key: string, html: string, warn = false) {
      const dd = cells.get(key)!;
      if (dd.innerHTML !== html) dd.innerHTML = html;
      dd.parentElement!.classList.toggle('warn', warn);
    },
  };
}

export const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
