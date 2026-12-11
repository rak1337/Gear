// Keeps the 3D views smooth on whatever device opens them. Phones, tablets and low-core machines start a
// step down; after that the pixel ratio follows the measured frame rate, checked about once a second:
// a view that is far too slow drops straight to a lower ratio, one that is a little slow steps down a
// quarter, and one with plenty of room steps back up. A machine that keeps up at full quality is unchanged.
const nav = navigator as Navigator & { deviceMemory?: number };
export const LOW_END =
  (nav.hardwareConcurrency || 8) <= 4 ||
  (nav.deviceMemory || 8) <= 4 ||
  (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820);

const quarter = (x: number) => Math.round(x * 4) / 4;

/** Calls `apply` with a starting pixel ratio now; feed the returned function each frame's time in ms. */
export function adaptivePixelRatio(apply: (pr: number) => void): (frameMs: number) => void {
  const max = Math.min(window.devicePixelRatio || 1, 2);
  const min = Math.min(1, max);
  let pr = LOW_END ? Math.min(max, 1.5) : max;
  apply(pr);
  let frames = 0, spent = 0, roomy = 0, settle = 2; // skip the first windows: shader compiles and uploads
  const set = (v: number) => { v = Math.min(max, Math.max(min, quarter(v))); if (v !== pr) { pr = v; apply(pr); } };
  return (ms: number) => {
    if (!(ms > 0) || ms > 1000) return; // a tab switch or a stall says nothing about steady cost
    frames++; spent += ms;
    if (spent < 1000 || frames < 4) return;
    const avg = spent / frames;
    frames = spent = 0;
    if (settle > 0) { settle--; return; }
    // Cost scales with pixels (pr²), so a frame twice too slow wants about 1/√2 the ratio.
    if (avg > 40) { set(pr * Math.sqrt(18 / avg)); roomy = 0; }
    else if (avg > 22) { set(pr - 0.25); roomy = 0; }
    else if (avg < 12 && pr < max) { if (++roomy >= 3) { set(pr + 0.25); roomy = 0; } }
    else roomy = 0;
  };
}
