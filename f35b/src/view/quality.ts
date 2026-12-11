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

/**
 * Quality that follows the measured frame rate, checked about once a second. Too slow: the pixel ratio
 * comes down to 1, then the `cuts` are made one by one (most costly first), then the ratio goes below 1.
 * Plenty of room: the same ladder climbs back. A machine that keeps up at full quality is unchanged.
 * Feed the returned function each frame's time in ms.
 */
export function adaptiveQuality(setRatio: (pr: number) => void, cuts: ((cut: boolean) => void)[] = []): (frameMs: number) => void {
  const max = Math.min(window.devicePixelRatio || 1, 2);
  const floor = Math.min(0.6, max), one = Math.min(1, max);
  let pr = LOW_END ? Math.min(max, 1.5) : max, made = 0;
  setRatio(pr);
  let frames = 0, spent = 0, roomy = 0, settle = 2; // skip the first windows: shader compiles and uploads
  const ratio = (v: number) => { v = Math.min(max, Math.max(floor, quarter(v))); if (v !== pr) { pr = v; setRatio(pr); return true; } return false; };
  const down = (far: boolean) => {
    if (pr > one) return ratio(far ? Math.max(one, pr * 0.7) : pr - 0.25) || true;
    if (made < cuts.length) { cuts[made++](true); if (far && made < cuts.length) cuts[made++](true); return true; }
    return ratio(pr - (far ? 0.2 : 0.1));
  };
  const up = () => {
    if (pr < one) return ratio(pr + 0.1);
    if (made > 0) { cuts[--made](false); return true; }
    return ratio(pr + 0.25);
  };
  // Coming back from a hidden tab gives one huge gap that says nothing about steady cost.
  let away = false;
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = true; });
  return (ms: number) => {
    if (away) { away = false; return; }
    if (!(ms > 0)) return;
    frames++; spent += Math.min(ms, 2000);
    if (spent < 1000 || frames < 2) return;
    const avg = spent / frames;
    frames = spent = 0;
    if (settle > 0) { settle--; if (avg < 120) return; } // a hopeless device doesn't wait out the settling
    if (avg > 120) { // nowhere near: everything off at once, then keep trimming pixels each check
      if (pr > one) ratio(one);
      while (made < cuts.length) cuts[made++](true);
      ratio(pr * Math.sqrt(40 / avg));
      roomy = 0;
    } else if (avg > 40) { down(true); roomy = 0; }
    else if (avg > 22) { down(false); roomy = 0; }
    else if (avg < 12) { if (++roomy >= 3) { up(); roomy = 0; } }
    else roomy = 0;
  };
}

/** Pixel ratio only (views with no costly effects to drop). */
export function adaptivePixelRatio(apply: (pr: number) => void): (frameMs: number) => void {
  return adaptiveQuality(apply);
}
