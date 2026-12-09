// Chapter 3, Environment: the weather, the site, and what the air is doing to the craft now.

import { rainThrustFactor, type Turbulence, type Weather } from '../../sim/atmosphere';
import { SITES, type SiteId } from '../../sim/sites';
import type { App } from '../app';
import { compass, h, readouts, select, slider } from '../dom';

const PRESETS: [string, Partial<Weather>][] = [
  ['Calm', { wind: 0, gust: 0, turbulence: 'none', temperature: 15, elevation: 0, rain: 0 }],
  ['Breezy', { wind: 6, windFrom: 250, gust: 3, turbulence: 'light', temperature: 15, rain: 0 }],
  ['Gale', { wind: 14, windFrom: 230, gust: 8, turbulence: 'severe', temperature: 10, rain: 4 }],
  ['Hot and high', { wind: 3, gust: 2, turbulence: 'light', temperature: 35, elevation: 2500, rain: 0 }],
  ['Winter', { wind: 5, windFrom: 20, gust: 3, turbulence: 'light', temperature: -10, elevation: 0, rain: 0 }],
  ['Downpour', { wind: 4, gust: 3, turbulence: 'moderate', temperature: 12, rain: 45 }],
];

export class EnvironmentPanel {
  private air: ReturnType<typeof readouts>;
  private sliders: Record<string, { set(v: number): void }> = {};
  private turb: { set(v: Turbulence): void };
  private siteNote: HTMLElement;
  private siteSel: { set(v: SiteId): void };

  constructor(host: HTMLElement, private app: App) {
    const w = () => app.settings.weather;
    const push = (patch: Partial<Weather>) => app.do({ op: 'weather', w: { ...w(), ...patch } });
    const add = (key: keyof Weather, o: Omit<Parameters<typeof slider>[0], 'value' | 'onInput'>) => {
      const s = slider({ ...o, value: w()[key] as number, onInput: (v) => push({ [key]: v }) });
      this.sliders[key] = s;
      return s.row;
    };
    const t = select<Turbulence>({
      label: 'Turbulence', value: w().turbulence, onChange: (v) => push({ turbulence: v }),
      options: [['none', 'None'], ['light', 'Light'], ['moderate', 'Moderate'], ['severe', 'Severe']],
    });
    this.turb = t;

    const presets = h('div', { class: 'chips', role: 'group', 'aria-label': 'Weather presets' },
      ...PRESETS.map(([name, p]) => h('button', { type: 'button', onclick: () => {
        push(p);
        this.refresh();
      } }, name)));

    this.air = readouts([
      ['wind', 'Wind at the craft'], ['gust', 'Gust now'], ['rho', 'Air density'], ['da', 'Density altitude'],
      ['vrs', 'Vortex ring'], ['rain', 'Rain thrust loss'], ['pack', 'Pack temperature'],
    ]);

    const siteSel = select<SiteId>({
      label: 'Site', value: app.settings.site,
      options: Object.entries(SITES).map(([k, v]) => [k as SiteId, v.label]),
      onChange: (v) => {
        app.do({ op: 'site', s: v });
        this.siteNote.textContent = SITES[v].note;
        app.emit('flight');
      },
    });
    this.siteSel = siteSel;
    this.siteNote = h('p', { class: 'note' }, SITES[app.settings.site].note);
    const pack = select<'warm' | 'cold'>({
      label: 'Pack at launch', value: app.settings.packTemperature >= 25 ? 'warm' : 'cold',
      options: [['warm', 'Warm, 25 °C (kept indoors)'], ['cold', 'Cold-soaked to the air']],
      onChange: (v) => (app.settings.packTemperature = v === 'warm' ? 25 : app.settings.weather.temperature),
      hint: 'Applies from the next flight.',
    });

    host.append(
      h('section', { 'aria-labelledby': 'wx-h' },
        h('h2', { id: 'wx-h' }, 'Weather', h('span', {}, 'applies at once')),
        presets,
        add('wind', { label: 'Mean wind at 10 m', min: 0, max: 18, step: 0.5, format: (v) => `${v.toFixed(1)} m/s` }),
        add('windFrom', { label: 'From', min: 0, max: 350, step: 10, format: (v) => `${String(v).padStart(3, '0')}° ${compass(v)}` }),
        add('gust', { label: 'Gusts above the mean', min: 0, max: 10, step: 0.5, format: (v) => `${v.toFixed(1)} m/s` }),
        t.row,
        add('temperature', { label: 'Air temperature', min: -20, max: 45, step: 1, format: (v) => `${v} °C` }),
        add('elevation', { label: 'Field elevation', min: 0, max: 4000, step: 100, format: (v) => `${v.toLocaleString('en-GB')} m` }),
        add('rain', { label: 'Rain', min: 0, max: 60, step: 1, format: (v) => (v ? `${v} mm/h ${v < 2.5 ? 'light' : v < 10 ? 'moderate' : v < 50 ? 'heavy' : 'violent'}` : 'none') }),
      ),
      h('section', { 'aria-labelledby': 'air-h' }, h('h2', { id: 'air-h' }, 'Air now'), this.air.dl),
      h('section', { 'aria-labelledby': 'site-h' },
        h('h2', { id: 'site-h' }, 'Test site'),
        siteSel.row, this.siteNote, pack.row,
        h('button', { type: 'button', class: 'action', onclick: () => app.newFlight() }, 'New flight here ', h('kbd', {}, 'N')),
      ),
    );
  }

  /** Sync the controls with the settings (after a preset, a replay or a card). */
  refresh() {
    const w = this.app.settings.weather;
    for (const [k, s] of Object.entries(this.sliders)) s.set(w[k as keyof Weather] as number);
    this.turb.set(w.turbulence);
    this.siteSel.set(this.app.settings.site);
    this.siteNote.textContent = SITES[this.app.settings.site].note;
  }

  update() {
    const s = this.app.sim;
    const t = s.telemetry();
    const wnd = Math.hypot(t.wind[0], t.wind[1]);
    // Direction the wind comes from, in degrees true, from the vector it blows along.
    const from = ((Math.atan2(-t.wind[0], -t.wind[1]) * 180) / Math.PI + 360) % 360;
    this.air.set('wind', wnd < 0.05 ? 'still' : `${wnd.toFixed(1)}<small>m/s from ${String(Math.round(from)).padStart(3, '0')}°</small>`);
    this.air.set('gust', `${s.atmosphere.gustNow.toFixed(1)}<small>m/s</small>`, s.atmosphere.gustNow > 3);
    this.air.set('rho', `${t.rho.toFixed(3)}<small>kg/m³, ${((t.rho / 1.225) * 100).toFixed(0)}%</small>`, t.rho < 1);
    // Density altitude: the ISA height with the same density.
    const da = (288.15 / 0.0065) * (1 - Math.pow(t.rho / 1.225, 1 / 4.2559));
    this.air.set('da', `${Math.round(da).toLocaleString('en-GB')}<small>m</small>`);
    this.air.set('vrs', t.vrs > 0.02 ? `${(t.vrs * 100).toFixed(0)}<small>% of full</small>` : 'clear', t.vrs > 0.3);
    this.air.set('rain', `${((1 - rainThrustFactor(s.atmosphere.weather.rain)) * 100).toFixed(1)}<small>%</small>`);
    this.air.set('pack', `${t.battery.temperature.toFixed(1)}<small>°C</small>`, t.battery.temperature < 10);
  }
}
