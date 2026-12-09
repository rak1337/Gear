// Touch sticks for phones and tablets: left pad climbs, descends and turns; right pad moves.
// They produce the same stick values as the keyboard, so a touch flight replays like any other.

import type { Sticks } from '../fc/autopilot';

export class TouchSticks {
  /** Latest stick values, each -1..1. */
  value: Sticks = { x: 0, y: 0, z: 0, r: 0 };

  constructor(host: HTMLElement, private onChange: (s: Sticks) => void) {
    for (const side of ['left', 'right'] as const) {
      const pad = document.createElement('div');
      pad.className = `pad ${side}`;
      pad.setAttribute('aria-hidden', 'true');
      const knob = document.createElement('i');
      pad.append(knob);
      host.append(pad);
      let id: number | null = null;
      const move = (e: PointerEvent) => {
        const r = pad.getBoundingClientRect();
        const half = r.width / 2;
        let dx = (e.clientX - (r.left + half)) / half;
        let dy = (e.clientY - (r.top + half)) / half;
        const n = Math.hypot(dx, dy);
        if (n > 1) { dx /= n; dy /= n; }
        knob.style.transform = `translate(${dx * half * 0.7}px, ${dy * half * 0.7}px)`;
        // Quantised so a drag does not flood the flight record with tiny changes.
        const q = (v: number) => Math.round(v * 10) / 10;
        const v = { ...this.value };
        if (side === 'left') { v.r = q(-dx); v.z = q(-dy); } else { v.x = q(dx); v.y = q(-dy); }
        if (v.x !== this.value.x || v.y !== this.value.y || v.z !== this.value.z || v.r !== this.value.r) {
          this.value = v;
          this.onChange(v);
        }
      };
      pad.addEventListener('pointerdown', (e) => {
        id = e.pointerId;
        pad.setPointerCapture(e.pointerId);
        move(e);
        e.preventDefault();
      });
      pad.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
      const end = (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        id = null;
        knob.style.transform = '';
        const v = { ...this.value };
        if (side === 'left') { v.r = 0; v.z = 0; } else { v.x = 0; v.y = 0; }
        this.value = v;
        this.onChange(v);
      };
      pad.addEventListener('pointerup', end);
      pad.addEventListener('pointercancel', end);
    }
  }
}
