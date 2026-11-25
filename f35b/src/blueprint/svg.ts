// Renders a sheet to a standalone SVG in millimetres, ink on paper, ready to print at 1:1.

import type { Layer, Sheet } from './sheet';

const W: Record<Layer, number> = { outline: 0.5, cut: 0.7, thin: 0.25, hidden: 0.25, center: 0.18, dim: 0.18, hatch: 0.13, text: 0, frame: 0.5 };
const DASH: Partial<Record<Layer, string>> = { hidden: '2 1', center: '8 1.5 1.5 1.5' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => (Math.round(v * 100) / 100).toString();

export interface SvgOptions { ink?: string; paper?: string; font?: string }

export function toSVG(s: Sheet, o: SvgOptions = {}): string {
  const ink = o.ink ?? '#16263a', paper = o.paper ?? '#f6f4ee';
  const font = o.font ?? "'Archivo Variable', Archivo, 'Helvetica Neue', Arial, sans-serif";
  const Y = (y: number) => s.h - y;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${s.w}mm" height="${s.h}mm" viewBox="0 0 ${s.w} ${s.h}" data-sheet="${esc(s.id)}">`);
  out.push(`<title>${esc(`${s.id} ${s.title}`)}</title>`);
  const css = (Object.keys(W) as Layer[]).map((l) => `.${l}{stroke-width:${W[l]};${DASH[l] ? `stroke-dasharray:${DASH[l]};` : ''}}`).join('');
  out.push(`<style>g{fill:none;stroke:var(--ink,${ink});stroke-linecap:round;stroke-linejoin:round}${css}text{fill:var(--ink,${ink});stroke:none;font-family:${font}}.fill{fill:var(--ink,${ink})}</style>`);
  out.push(`<rect class="paper" width="${s.w}" height="${s.h}" fill="var(--paper,${paper})" stroke="none"/>`);
  const by = new Map<Layer, string[]>();
  for (const e of s.entities) {
    const a = by.get(e.layer) ?? [];
    by.set(e.layer, a);
    switch (e.t) {
      case 'line': a.push(`<line x1="${n(e.a[0])}" y1="${n(Y(e.a[1]))}" x2="${n(e.b[0])}" y2="${n(Y(e.b[1]))}"/>`); break;
      case 'poly': {
        const pts = e.pts.map(([x, y]) => `${n(x)},${n(Y(y))}`).join(' ');
        a.push(`<${e.closed ? 'polygon' : 'polyline'} points="${pts}"${e.fill ? ' class="fill"' : ''}/>`);
        break;
      }
      case 'circle': a.push(`<circle cx="${n(e.c[0])}" cy="${n(Y(e.c[1]))}" r="${n(e.r)}"/>`); break;
      case 'arc': {
        const p = (deg: number) => [e.c[0] + e.r * Math.cos((deg * Math.PI) / 180), Y(e.c[1] + e.r * Math.sin((deg * Math.PI) / 180))];
        const [x0, y0] = p(e.a0), [x1, y1] = p(e.a1);
        const sweep = (((e.a1 - e.a0) % 360) + 360) % 360;
        a.push(`<path d="M${n(x0)} ${n(y0)}A${n(e.r)} ${n(e.r)} 0 ${sweep > 180 ? 1 : 0} 0 ${n(x1)} ${n(y1)}"/>`);
        break;
      }
      case 'text': {
        const tr = e.rot ? ` transform="rotate(${-e.rot} ${n(e.at[0])} ${n(Y(e.at[1]))})"` : '';
        a.push(`<text x="${n(e.at[0])}" y="${n(Y(e.at[1]))}" font-size="${n(e.h * 1.25)}" text-anchor="${e.anchor}"${e.bold ? ' font-weight="700"' : ''}${tr}>${esc(e.s)}</text>`);
        break;
      }
    }
  }
  for (const [layer, items] of by) out.push(`<g class="${layer}" data-layer="${layer}">${items.join('')}</g>`);
  out.push('</svg>');
  return out.join('\n');
}
