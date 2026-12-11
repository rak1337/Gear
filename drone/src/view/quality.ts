// Keeps the 3D views smooth on whatever device opens them. Phones, tablets and low-core machines start a
// step down; after that the pixel ratio follows the frame time: down a quarter when frames run long,
// back up when there is room. Nothing changes on a machine that keeps up at full quality.
const nav = navigator as Navigator & { deviceMemory?: number };
export const LOW_END =
  (nav.hardwareConcurrency || 8) <= 4 ||
  (nav.deviceMemory || 8) <= 4 ||
  (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820);

/** Calls `apply` with a starting pixel ratio now; feed the returned function each frame's time in ms. */
export function adaptivePixelRatio(apply: (pr: number) => void): (frameMs: number) => void {
  const max = Math.min(window.devicePixelRatio || 1, 2);
  const min = Math.min(1, max);
  let pr = LOW_END ? Math.min(max, 1.5) : max;
  apply(pr);
  let n = 0, slow = 0, fast = 0, roomy = 0;
  return (ms: number) => {
    if (!(ms > 0) || ms > 250) return; // tab switches and stalls say nothing about steady cost
    n++;
    if (ms > 24) slow++;
    else if (ms < 12) fast++;
    if (n < 60) return;
    if (slow > 30 && pr > min) { pr = Math.max(min, pr - 0.25); apply(pr); roomy = 0; }
    else if (fast > 54 && pr < max) { if (++roomy >= 3) { pr = Math.min(max, pr + 0.25); apply(pr); roomy = 0; } }
    else roomy = 0;
    n = slow = fast = 0;
  };
}
