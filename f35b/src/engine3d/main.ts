import '@fontsource-variable/archivo/wdth.css';
import '../view/style.css';
import './engine.css';
import { themeButton } from '../view/theme';
import { designFan } from '../spec/design/fan';
import { designFanParts } from '../spec/design/fanParts';
import { designEngine } from '../spec/design/engine';
import { designCore } from '../spec/design/core';
import { fmt, type Figure } from '../spec/design/figure';
import { leaves, type Part } from './tree';
import { buildEngine } from './core';
import { mountExplorer } from './explorer';

const fan = designFan();
const eng = designEngine(fan), core = designCore(eng);
const { root, geos } = buildEngine(fan, designFanParts(fan), eng, core);
const F = fan.F;

/** Headline figures for a part: its own prefixes, without the per-section breakdown. */
function figures(p: Part): Figure[] {
  const out: Figure[] = [];
  for (const pre of p.figs ?? []) for (const f of F.all.values()) {
    if (!f.id.startsWith(pre) || out.includes(f)) continue;
    const rest = f.id.slice(pre.length);
    if (pre.endsWith('.') && rest.includes('.')) continue;
    out.push(f);
  }
  return out;
}
/** The module a part belongs to, for the wordmark. */
const moduleOf = (p: Part | null) => { let q = p; while (q?.parent && q.parent !== root) q = q.parent; return q && q !== root ? q : null; };
const SHORT: Record<string, string> = { fan: 'Fan', inter: 'Frame', hpc: 'Compressor', burner: 'Combustor', hpt: 'HP turbine', lpt: 'LP turbine', shafts: 'Shafts', aug: 'Augmentor', nozzle: 'Nozzle', bypass: 'Bypass' };

// Every number is a figure from the design.
mountExplorer({
  root, geos,
  // The HP spool turns faster than the LP spool by the ratio of their design speeds.
  scene: { rates: { lp: 1, hp: core.hpOmega / fan.omega } },
  sub: `The whole engine, fan to nozzle, rebuilt from public figures and textbook design rules. ${[...leaves(root)].length.toLocaleString('en-GB')} parts, every one of them its own piece.`,
  spec: [
    ['Length', fmt(F.get('eng.length'))],
    ['Diameter', fmt(F.get('eng.outerD'))],
    ['LP spool', fmt(F.get('fan.rpm'))],
    ['HP spool', fmt(F.get('core.hp.omega'))],
    ['Turbine entry', fmt(F.get('core.burner.Tt4'))],
  ],
  word: (p) => { const m = moduleOf(p); return m ? SHORT[m.id.split('/').pop()!] ?? m.label : 'Engine'; },
  figures: (p) => figures(p).map((f) => ({ label: f.label.replace(/^[^:]*: /, ''), value: fmt(f), grade: f.grade, how: f.how })),
  more: 'more figures on the blueprint sheets',
});

// Theme switch at the end of the page links.
{ const nav = document.querySelector('p.crumbs, p.nav'); if (nav) { if (nav.matches('.crumbs')) nav.append(' · '); nav.append(themeButton('theme-btn')); } }
