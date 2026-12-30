// Renders a sheet to DXF R12 (AC1009), the plainest exchange format every CAD package reads.
// Paper millimetres, one layer per drawing layer, text in the ANSI code page.

import type { Layer, Sheet } from './sheet';

const LAYERS: Record<Layer, { color: number; ltype: string }> = {
  outline: { color: 7, ltype: 'CONTINUOUS' }, cut: { color: 7, ltype: 'CONTINUOUS' }, thin: { color: 8, ltype: 'CONTINUOUS' },
  hidden: { color: 4, ltype: 'DASHED' }, center: { color: 1, ltype: 'CENTER' }, dim: { color: 3, ltype: 'CONTINUOUS' },
  hatch: { color: 9, ltype: 'CONTINUOUS' }, text: { color: 7, ltype: 'CONTINUOUS' }, frame: { color: 7, ltype: 'CONTINUOUS' },
};

/** DXF R12 text: AutoCAD control codes for the drawing symbols, ASCII stand-ins for the rest. */
export function dxfText(s: string): string {
  const map: Record<string, string> = { 'Ø': '%%c', '°': '%%d', '±': '%%p', '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '²': '2', '³': '3', '⅔': '2/3', '⅓': '1/3', '·': '.', '×': 'x', 'σ': 'sigma', 'θ': 'theta', 'β': 'beta', 'α': 'alpha', 'ω': 'omega', 'ξ': 'xi', '√': 'sqrt', '−': '-', '≤': '<=', '≥': '>=', '…': '...', 'ṁ': 'm' };
  return [...s].map((ch) => map[ch] ?? (ch.charCodeAt(0) < 256 ? ch : '?')).join('');
}

export function toDXF(s: Sheet): string {
  const o: string[] = [];
  const g = (code: number, v: string | number) => { o.push(String(code), typeof v === 'number' ? (Math.round(v * 1e4) / 1e4).toString() : v); };
  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$INSUNITS'); g(70, 4);
  g(9, '$EXTMIN'); g(10, 0); g(20, 0); g(30, 0);
  g(9, '$EXTMAX'); g(10, s.w); g(20, s.h); g(30, 0);
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES');
  g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 3);
  for (const [name, desc, pat] of [['CONTINUOUS', 'Solid line', []], ['DASHED', '__ __ __', [2, -1]], ['CENTER', '____ _ ____', [8, -1.5, 1.5, -1.5]]] as [string, string, number[]][]) {
    g(0, 'LTYPE'); g(2, name); g(70, 0); g(3, desc); g(72, 65); g(73, pat.length); g(40, pat.reduce((a, b) => a + Math.abs(b), 0));
    for (const p of pat) g(49, p);
  }
  g(0, 'ENDTAB');
  g(0, 'TABLE'); g(2, 'LAYER'); g(70, Object.keys(LAYERS).length);
  for (const [name, l] of Object.entries(LAYERS)) { g(0, 'LAYER'); g(2, name.toUpperCase()); g(70, 0); g(62, l.color); g(6, l.ltype); }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const e of s.entities) {
    const L = e.layer.toUpperCase();
    switch (e.t) {
      case 'line': g(0, 'LINE'); g(8, L); g(10, e.a[0]); g(20, e.a[1]); g(30, 0); g(11, e.b[0]); g(21, e.b[1]); g(31, 0); break;
      case 'poly':
        g(0, 'POLYLINE'); g(8, L); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, e.closed ? 1 : 0);
        for (const [x, y] of e.pts) { g(0, 'VERTEX'); g(8, L); g(10, x); g(20, y); g(30, 0); }
        g(0, 'SEQEND'); g(8, L);
        break;
      case 'circle': g(0, 'CIRCLE'); g(8, L); g(10, e.c[0]); g(20, e.c[1]); g(30, 0); g(40, e.r); break;
      case 'arc': g(0, 'ARC'); g(8, L); g(10, e.c[0]); g(20, e.c[1]); g(30, 0); g(40, e.r); g(50, e.a0); g(51, e.a1); break;
      case 'text': {
        const h = e.anchor === 'start' ? 0 : e.anchor === 'middle' ? 1 : 2;
        g(0, 'TEXT'); g(8, L); g(10, e.at[0]); g(20, e.at[1]); g(30, 0); g(40, e.h); g(1, dxfText(e.s));
        if (e.rot) g(50, e.rot);
        if (h) { g(72, h); g(11, e.at[0]); g(21, e.at[1]); g(31, 0); }
        break;
      }
    }
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return o.join('\n') + '\n';
}
