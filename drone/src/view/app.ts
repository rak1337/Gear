// Application state shared by the chapters: the flight in progress, the conditions the next
// flight will start in, and the flight-test log. The chapters change the flight only through
// App.do(), so every change is recorded and a flight can be replayed from its link.

import type { FailsafeSettings, Waypoint } from '../fc/autopilot';
import { DEFAULT_FAILSAFE } from '../fc/autopilot';
import { CardRun, type Card, type Outcome } from '../scenario/cards';
import { DEFAULT_CONFIG, Flight, type Event, type FlightConfig, type Op } from '../scenario/flight';
import { CALM, type Weather } from '../sim/atmosphere';
import { NO_FAULTS } from '../sim/faults';
import type { SiteId } from '../sim/sites';

export interface Settings {
  weather: Weather;
  site: SiteId;
  /** Pack temperature at launch, deg C, or null for a pack soaked to the air. */
  packTemperature: number | null;
  failsafe: FailsafeSettings;
  mission: Waypoint[];
  missionEnd: 'rtl' | 'land';
}

export interface LogEntry {
  n: number;
  card: string;
  title: string;
  date: string;
  status: Outcome['status'];
  result: string;
  /** Encoded flight, for the replay link. */
  replay?: string;
}

type Listener = () => void;
const LOG_KEY = 'gx4-flight-test-log';

export class App {
  flight: Flight;
  /** The card being flown, if any. */
  run: CardRun | null = null;
  settings: Settings = {
    weather: { ...CALM }, site: 'field', packTemperature: 25, failsafe: { ...DEFAULT_FAILSAFE },
    mission: [], missionEnd: 'rtl',
  };
  log: LogEntry[] = [];
  /** Seed for the next flight; each new flight takes the next one so wind and noise differ. */
  seed = 1;
  private listeners = new Map<string, Listener[]>();

  constructor() {
    this.flight = new Flight(this.config());
    try {
      this.log = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
    } catch {
      this.log = [];
    }
  }

  get sim() {
    return this.flight.sim;
  }

  on(event: 'flight' | 'op' | 'card' | 'log', fn: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
  }

  /** A new flight of the user's own: the shared flight's link no longer describes the page. */
  private dropLink() {
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  }

  emit(event: 'flight' | 'op' | 'card' | 'log') {
    for (const fn of this.listeners.get(event) ?? []) fn();
  }

  config(over: Partial<FlightConfig> = {}): FlightConfig {
    const s = this.settings;
    return {
      ...DEFAULT_CONFIG, seed: this.seed, weather: { ...s.weather }, site: s.site,
      packTemperature: s.packTemperature ?? s.weather.temperature, failsafe: { ...s.failsafe }, faults: { ...NO_FAULTS }, ...over,
    };
  }

  /** A replay takes no inputs until it has played them all. */
  private get locked() {
    return this.flight.replay && !this.flight.replayDone;
  }

  /**
   * Change part of the weather now, and for later flights. The rest stays as this flight has it:
   * a test card brings its own weather, which is not the settings'.
   */
  setWeather(patch: Partial<Weather>) {
    if (this.locked) return;
    this.settings.weather = { ...this.settings.weather, ...patch };
    this.do({ op: 'weather', w: { ...this.sim.atmosphere.weather, ...patch } });
  }

  /** The same for the failsafes, which some drills set for themselves. */
  setFailsafe(patch: Partial<FailsafeSettings>) {
    if (this.locked) return;
    this.settings.failsafe = { ...this.settings.failsafe, ...patch };
    this.do({ op: 'failsafe', f: { ...this.sim.autopilot.failsafe, ...patch } });
  }

  /** Apply a recorded input to the flight in progress. */
  do(op: Op) {
    if (this.locked) return;
    if (op.op === 'site' && typeof op.s === 'string') this.settings.site = op.s;
    this.flight.do(op);
    this.emit('op');
  }

  /** Start a new free flight in the current conditions. */
  newFlight() {
    this.run = null;
    this.seed++;
    this.dropLink();
    this.flight = new Flight(this.config());
    this.emit('flight');
  }

  startCard(card: Card) {
    this.seed++;
    this.dropLink();
    this.run = new CardRun(card, this.seed);
    this.flight = this.run.flight;
    this.emit('flight');
    this.emit('card');
  }

  /** Replay a shared flight. A card flight replays through its card so it is scored again. */
  replay(config: FlightConfig, events: Event[], card?: Card) {
    if (card) {
      this.run = new CardRun(card, config.seed, events);
      this.flight = this.run.flight;
    } else {
      this.run = null;
      this.flight = new Flight(config, events);
    }
    this.emit('flight');
    this.emit('card');
  }

  /** Called each physics step while a card runs; logs the result when it ends. */
  async cardStep() {
    const r = this.run;
    if (!r || r.over) return;
    r.step();
    if (r.over && !r.flight.replay) await this.record(r);
    if (r.over) this.emit('card');
  }

  async record(r: CardRun) {
    const o = r.outcome!;
    const n = (this.log[0]?.n ?? 0) + 1;
    let replay: string | undefined;
    try {
      replay = await r.flight.encode();
    } catch {
      replay = undefined;
    }
    this.log.unshift({ n, card: r.card.id, title: r.card.title, date: new Date().toISOString(), status: o.status, result: o.result, replay });
    this.log = this.log.slice(0, 40);
    this.saveLog();
    this.emit('log');
  }

  clearLog() {
    this.log = [];
    this.saveLog();
    this.emit('log');
  }

  private saveLog() {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(this.log));
    } catch {
      // Storage full or blocked: the log lives for this visit only.
    }
  }

  /** A link that replays the current flight. */
  async shareLink(): Promise<string> {
    const code = await this.flight.encode();
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('flight', code);
    return url.toString();
  }

  linkFor(code: string, chapter = 'cards') {
    const url = new URL(location.href);
    url.search = '';
    url.hash = chapter;
    url.searchParams.set('flight', code);
    return url.toString();
  }
}
