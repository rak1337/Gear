import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardById } from '../src/scenario/cards';
import { App } from '../src/view/app';

// App reads the address bar and the saved log; the tests need neither.
beforeEach(() => {
  vi.stubGlobal('location', { search: '' });
});

describe('changing the conditions while a card flies', () => {
  it('moves one weather control and leaves the rest of the card’s weather alone', () => {
    const app = new App();
    app.startCard(cardById('TEST 02')!);
    app.setWeather({ rain: 5 });
    expect(app.sim.atmosphere.weather).toMatchObject({ rain: 5, wind: 10, gust: 7, turbulence: 'moderate' });
    // The card's wind does not follow the pilot into the next free flight; their own change does.
    app.newFlight();
    expect(app.sim.atmosphere.weather).toMatchObject({ rain: 5, wind: 0 });
  });

  it('changes one failsafe and leaves the drill’s others alone', () => {
    const app = new App();
    app.startCard(cardById('DRILL B')!);
    app.setFailsafe({ avoid: false });
    expect(app.sim.autopilot.failsafe).toEqual({ battery: 'off', radio: 'rtl', avoid: false });
  });
});

it('a cold-soaked pack launches at the air temperature of the day it flies', () => {
  const app = new App();
  app.settings.packTemperature = null;
  app.setWeather({ temperature: -10 });
  app.newFlight();
  expect(app.sim.battery.temperature).toBe(-10);
});
