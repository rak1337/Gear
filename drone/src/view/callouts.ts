// Motor callouts: leader lines from each motor to a label outside the airframe, the way a parts
// drawing labels items. Drawn in SVG over the canvas so the type stays crisp.

import * as THREE from 'three';
import { MOTORS } from '../airframe/spec';

const NS = 'http://www.w3.org/2000/svg';

interface Callout { line: SVGLineElement; dot: SVGCircleElement; text: SVGTextElement; rpm: SVGTSpanElement }

export class Callouts {
  visible = true;
  private items: Callout[] = [];

  constructor(private svg: SVGSVGElement) {
    for (const m of MOTORS) {
      const line = document.createElementNS(NS, 'line');
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('r', '2.5');
      const text = document.createElementNS(NS, 'text');
      const id = document.createElementNS(NS, 'tspan');
      id.setAttribute('class', 'd');
      id.textContent = m.id;
      const dir = document.createElementNS(NS, 'tspan');
      dir.setAttribute('class', 'm');
      dir.textContent = m.spin === 1 ? '  ccw  ' : '  cw  ';
      const rpm = document.createElementNS(NS, 'tspan');
      text.append(id, dir, rpm);
      svg.append(line, dot, text);
      this.items.push({ line, dot, text, rpm });
    }
  }

  /** motorWorld: each motor hub in world coordinates; centre: the CG. */
  update(camera: THREE.Camera, w: number, h: number, motorWorld: THREE.Vector3[], centre: THREE.Vector3, rpm: number[]) {
    this.svg.style.display = this.visible ? '' : 'none';
    if (!this.visible) return;
    const toScreen = (v: THREE.Vector3) => {
      const p = v.clone().project(camera);
      return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, behind: p.z > 1 };
    };
    const c = toScreen(centre);
    const pts = motorWorld.map(toScreen);
    // Leaders run outward from the centre, so labels sit clear of the rotors.
    const reach = Math.max(60, Math.min(w, h) * 0.12);
    const placed: { x: number; y: number }[] = [];
    this.items.forEach((it, i) => {
      const p = pts[i];
      let dx = p.x - c.x, dy = p.y - c.y;
      const n = Math.hypot(dx, dy);
      // Motors stacked on top of each other (front, side views): fan the labels apart.
      if (n < 8) { dx = i % 2 ? 1 : -1; dy = i < 2 ? -0.6 : 0.6; } else { dx /= n; dy /= n; }
      let ex = p.x + dx * reach, ey = p.y + dy * reach * 0.7;
      for (const q of placed) if (Math.abs(q.x - ex) < 90 && Math.abs(q.y - ey) < 18) ey += dy >= 0 ? 20 : -20;
      const right = dx >= 0;
      // Keep the whole label on screen: it runs right of the leader end, or left of it.
      ex = right ? Math.min(w - 120, Math.max(10, ex)) : Math.max(120, Math.min(w - 10, ex));
      ey = Math.min(h - 40, Math.max(56, ey));
      placed.push({ x: ex, y: ey });
      const tx = right ? ex + 4 : ex - 4;
      it.line.setAttribute('x1', String(p.x));
      it.line.setAttribute('y1', String(p.y));
      it.line.setAttribute('x2', String(ex));
      it.line.setAttribute('y2', String(ey));
      it.dot.setAttribute('cx', String(p.x));
      it.dot.setAttribute('cy', String(p.y));
      it.text.setAttribute('x', String(tx));
      it.text.setAttribute('y', String(ey + 4));
      it.text.setAttribute('text-anchor', right ? 'start' : 'end');
      it.rpm.textContent = `${Math.round(rpm[i])} rpm`;
      for (const el of [it.line, it.dot, it.text]) el.style.display = p.behind ? 'none' : '';
    });
  }
}
