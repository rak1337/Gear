// Chapter 5, Test cards: the flight-test programme and the pilot-error drills, and the log of
// every card flown on this computer. A card is flown live; a test card can also be run straight
// to its result.

import { CARDS, CardRun, type Card } from '../../scenario/cards';
import type { App } from '../app';
import { h } from '../dom';

const STATUS: Record<string, string> = { pass: 'Pass', fail: 'Fail', info: 'Noted' };

export class CardsPanel {
  private selected: Card = CARDS[0];
  private list: HTMLElement;
  private sheet: HTMLElement;
  private logBody: HTMLTableSectionElement;

  constructor(host: HTMLElement, private app: App) {
    this.list = h('div', { class: 'card-list' });
    this.sheet = h('section', { class: 'test-card', 'aria-live': 'polite' });
    this.logBody = h('tbody');
    const log = h('section', { class: 'log', 'aria-labelledby': 'log-h' },
      h('h2', { id: 'log-h' }, 'Flight-test log', h('button', { type: 'button', class: 'link', onclick: () => {
        if (confirm('Clear the flight-test log on this computer?')) app.clearLog();
      } }, 'Clear')),
      h('table', { class: 'logt' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'No.'), h('th', { scope: 'col' }, 'Card'), h('th', { scope: 'col' }, 'Result'))),
        this.logBody),
    );
    host.append(h('section', { 'aria-labelledby': 'prog-h' }, h('h2', { id: 'prog-h' }, 'Test programme', h('span', {}, 'pick a card')), this.list), this.sheet, log);
    app.on('card', () => {
      if (app.run) this.selected = app.run.card;
      this.render();
    });
    app.on('log', () => {
      this.renderLog();
      this.renderList();
    });
    this.render();
    this.renderLog();
  }

  private last(id: string) {
    return this.app.log.find((e) => e.card === id);
  }

  private renderList() {
    this.list.replaceChildren();
    for (const kind of ['test', 'drill'] as const) {
      this.list.append(h('h3', {}, kind === 'test' ? 'Flight tests' : 'Pilot-error drills: you fly'));
      const ul = h('ul');
      for (const c of CARDS.filter((x) => x.kind === kind)) {
        const last = this.last(c.id);
        const btn = h('button', {
          type: 'button', 'aria-pressed': String(c === this.selected), onclick: () => {
            this.selected = c;
            this.render();
          },
        }, h('b', {}, c.id), h('span', {}, c.title), last ? h('i', { class: `st ${last.status}`, title: STATUS[last.status] }, STATUS[last.status]) : null);
        ul.append(h('li', {}, btn));
      }
      this.list.append(ul);
    }
  }

  render() {
    this.renderList();
    const c = this.selected;
    const run = this.app.run;
    const mine = run && run.card === c;
    const running = mine && !run.over;
    const outcome = mine ? run.outcome : null;
    const actions = h('div', { class: 'chips' });
    if (running) {
      actions.append(h('button', { type: 'button', class: 'action', onclick: () => this.app.newFlight() }, 'Abort'));
    } else {
      actions.append(h('button', { type: 'button', class: 'action', onclick: () => this.app.startCard(c) }, c.kind === 'drill' ? 'Fly this drill' : 'Fly this card'));
      if (c.kind === 'test') {
        actions.append(h('button', { type: 'button', onclick: async () => {
          const r = new CardRun(c, this.app.seed + 1000);
          r.runToEnd();
          await this.app.record(r);
          this.flash(r);
        } }, 'Run to result'));
      }
    }
    this.sheet.replaceChildren();
    this.sheet.append(
      h('div', { class: 'card-head' }, h('div', { class: 'balloon wide' }, c.id.replace('TEST ', '').replace('DRILL ', '')),
        h('div', {}, h('h3', {}, c.title), h('p', {}, `${c.id} · ${c.kind === 'test' ? 'scripted flight' : 'you fly'}`))),
      h('p', { class: 'role' }, c.objective),
      h('h4', {}, 'Procedure'),
      h('ol', { class: 'procedure' }, ...c.procedure.map((p) => h('li', {}, p))),
      actions,
    );
    if (running) this.sheet.append(h('p', { class: 'progress', id: 'card-progress' }, 'Running…'));
    if (outcome) this.sheet.append(h('div', { class: `result ${outcome.status}` }, h('h4', {}, `Result: ${STATUS[outcome.status]}`), h('p', {}, outcome.result)));
  }

  private flash(r: CardRun) {
    this.selected = r.card;
    this.render();
    const o = r.outcome!;
    this.sheet.append(h('div', { class: `result ${o.status}` }, h('h4', {}, `Result: ${STATUS[o.status]} (run to result)`), h('p', {}, o.result)));
  }

  private renderLog() {
    this.logBody.replaceChildren(
      ...this.app.log.map((e) => h('tr', { class: e.status },
        h('td', { class: 'n' }, String(e.n).padStart(3, '0')),
        h('td', {}, h('b', {}, e.card), h('small', {}, new Date(e.date).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))),
        h('td', {}, h('span', { class: `st ${e.status}` }, STATUS[e.status]), ' ', e.result,
          e.replay ? h('a', { href: this.app.linkFor(e.replay), class: 'replay' }, 'Replay') : null),
      )),
    );
    if (!this.app.log.length) this.logBody.append(h('tr', {}, h('td', { colspan: 3, class: 'empty' }, 'No cards flown yet. Results are kept on this computer.')));
  }

  update() {
    const run = this.app.run;
    const el = document.getElementById('card-progress');
    if (el && run && !run.over) {
      el.textContent = `${run.card.id} in progress: T+${run.sim.t.toFixed(0)} s of ${run.card.duration} s${run.flight.replay ? ' (replay)' : ''}.`;
    }
  }
}
