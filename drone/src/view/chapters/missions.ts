// Chapter 6, Missions: plan waypoints on the site plan and let the autopilot fly them, with the
// forward obstacle sensor slowing it near anything it can see.

import type { Waypoint } from '../../fc/autopilot';
import type { App } from '../app';
import { h, readouts, select } from '../dom';

const PRESETS: [string, () => Waypoint[]][] = [
  ['Survey grid', () => {
    const out: Waypoint[] = [];
    for (let i = 0; i < 5; i++) {
      const x = -30 + i * 15;
      out.push({ x, y: i % 2 ? 50 : 10, alt: 20 }, { x, y: i % 2 ? 10 : 50, alt: 20 });
    }
    return out;
  }],
  ['Orbit', () => Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { x: Math.round(30 * Math.sin(a)), y: Math.round(35 + 30 * -Math.cos(a)), alt: 15 };
  })],
  ['Out and back', () => [{ x: 0, y: 60, alt: 12 }, { x: 0, y: 150, alt: 12 }, { x: 0, y: 20, alt: 12 }]],
];

export class MissionsPanel {
  /** Clicks on the site plan add waypoints while this is on. */
  placing = false;
  private body: HTMLTableSectionElement;
  private live: ReturnType<typeof readouts>;
  private placeBtn: HTMLButtonElement;
  private altInput: HTMLInputElement;

  constructor(host: HTMLElement, private app: App, private onPlace: (on: boolean) => void) {
    this.body = h('tbody');
    this.placeBtn = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => this.setPlacing(!this.placing) }, 'Click to place');
    this.altInput = h('input', { type: 'number', min: 3, max: 120, step: 1, value: 15, 'aria-label': 'Height for new waypoints, m' });
    const end = select<'rtl' | 'land'>({ label: 'After the last waypoint', value: app.settings.missionEnd,
      options: [['rtl', 'Return to launch'], ['land', 'Land there']], onChange: (v) => (app.settings.missionEnd = v) });
    this.live = readouts([['wp', 'Heading for'], ['dist', 'Distance'], ['avoid', 'Avoidance'], ['mode', 'Mode']]);
    host.append(
      h('section', { 'aria-labelledby': 'plan-h' },
        h('h2', { id: 'plan-h' }, 'Flight plan', h('span', {}, 'heights above home')),
        h('div', { class: 'chips' }, ...PRESETS.map(([name, make]) => h('button', { type: 'button', onclick: () => this.setPlan(make()) }, name))),
        h('div', { class: 'place' }, this.placeBtn, h('label', {}, 'at ', this.altInput, ' m'),
          h('button', { type: 'button', class: 'link', onclick: () => this.setPlan([]) }, 'Clear')),
        h('table', { class: 'wps' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'WP'), h('th', { scope: 'col' }, 'East'), h('th', { scope: 'col' }, 'North'), h('th', { scope: 'col' }, 'Height'), h('th', {}, ''))),
          this.body),
        end.row,
        h('button', { type: 'button', class: 'action', onclick: () => this.fly() }, 'Upload and fly ', h('kbd', {}, 'G')),
      ),
      h('section', { 'aria-labelledby': 'mlive-h' }, h('h2', { id: 'mlive-h' }, 'In flight'), this.live.dl),
    );
    this.render();
  }

  setPlacing(on: boolean) {
    this.placing = on;
    this.placeBtn.setAttribute('aria-pressed', String(on));
    this.placeBtn.textContent = on ? 'Placing: click the plan' : 'Click to place';
    this.onPlace(on);
  }

  add(x: number, y: number) {
    this.setPlan([...this.app.settings.mission, { x: Math.round(x), y: Math.round(y), alt: Number(this.altInput.value) || 15 }]);
  }

  setPlan(wps: Waypoint[]) {
    this.app.settings.mission = wps;
    this.render();
    this.app.emit('op');
  }

  fly() {
    const s = this.app.settings;
    if (!s.mission.length) return;
    this.setPlacing(false);
    this.app.do({ op: 'mission', wps: s.mission, end: s.missionEnd });
    this.app.do({ op: 'start-mission' });
  }

  private render() {
    const wps = this.app.settings.mission;
    this.body.replaceChildren(...wps.map((w, i) => {
      const alt = h('input', { type: 'number', min: 3, max: 120, step: 1, value: w.alt, 'aria-label': `Waypoint ${i + 1} height, m` });
      alt.addEventListener('change', () => {
        wps[i] = { ...w, alt: Number(alt.value) || w.alt };
        this.app.emit('op');
      });
      return h('tr', {},
        h('td', { class: 'n' }, String(i + 1)), h('td', {}, `${w.x} m`), h('td', {}, `${w.y} m`), h('td', {}, alt),
        h('td', {}, h('button', { type: 'button', class: 'link', 'aria-label': `Remove waypoint ${i + 1}`, onclick: () => this.setPlan(wps.filter((_, k) => k !== i)) }, '✕')));
    }));
    if (!wps.length) this.body.append(h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'No waypoints. Pick a preset or place them on the site plan.')));
  }

  update() {
    const s = this.app.sim;
    const ap = s.autopilot;
    const flying = ap.auto === 'mission';
    const w = ap.mission[ap.wp];
    this.live.set('wp', flying && w ? `WP ${ap.wp + 1}<small>of ${ap.mission.length}</small>` : '—');
    this.live.set('dist', flying && w ? `${Math.hypot(w.x - s.body.pos[0], w.y - s.body.pos[1]).toFixed(0)}<small>m</small>` : '—');
    this.live.set('avoid', Number.isFinite(ap.avoiding) ? `slowing<small>${ap.avoiding.toFixed(0)} m ahead</small>` : ap.failsafe.avoid ? 'clear' : 'off', Number.isFinite(ap.avoiding));
    this.live.set('mode', ap.auto ?? ap.pilotMode);
  }
}
