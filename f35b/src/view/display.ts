// Panoramic display face. The real page formats are not reproduced: this draws an illustrative
// layout in the published arrangement (one 20 × 8 in screen, two 10 × 8 in halves, each split into
// portals), with generic map, attitude and fuel symbols. It says so on the screen.

import * as THREE from 'three';

export function displayTexture(): THREE.CanvasTexture {
  const W = 1280, H = 512;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#020403';
  g.fillRect(0, 0, W, H);
  const green = '#5fe39a', dim = '#1f5a3c', cyan = '#6fd6f0', amber = '#f0b24a';
  g.lineWidth = 2;
  g.font = '600 15px system-ui, sans-serif';
  // Menu strip along the top of each half.
  for (let i = 0; i < 8; i++) {
    g.strokeStyle = dim;
    g.strokeRect(10 + i * 158, 8, 146, 26);
    g.fillStyle = green;
    g.fillRect(10 + i * 158 + 60, 18, 26, 6);
  }
  // Seam between the two halves.
  g.fillStyle = '#000';
  g.fillRect(W / 2 - 3, 0, 6, H);
  // Left half, one large portal: a plan-view map with range rings and generic tracks.
  const cx = 320, cy = 290;
  g.strokeStyle = dim;
  for (const r of [60, 120, 180]) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(cx, cy - 200); g.lineTo(cx, cy + 200); g.moveTo(cx - 200, cy); g.lineTo(cx + 200, cy); g.stroke();
  g.strokeStyle = cyan;
  g.beginPath(); g.moveTo(cx - 140, cy + 150); g.lineTo(cx - 40, cy + 20); g.lineTo(cx + 90, cy - 60); g.lineTo(cx + 150, cy - 170); g.stroke();
  g.fillStyle = green;
  g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx - 9, cy + 10); g.lineTo(cx + 9, cy + 10); g.closePath(); g.fill();
  g.strokeStyle = amber;
  for (const [x, y] of [[cx + 110, cy - 110], [cx - 120, cy - 70], [cx + 60, cy + 120]]) g.strokeRect(x - 8, y - 8, 16, 16);
  // Right half: attitude portal above, fuel and engine portal below.
  g.strokeStyle = dim;
  g.strokeRect(W / 2 + 12, 44, W / 2 - 24, 236);
  g.strokeRect(W / 2 + 12, 292, W / 2 - 24, 208);
  const ax = W * 0.75, ay = 162;
  g.save();
  g.beginPath(); g.arc(ax, ay, 100, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#123a5a'; g.fillRect(ax - 100, ay - 100, 200, 100);
  g.fillStyle = '#3a2a12'; g.fillRect(ax - 100, ay, 200, 100);
  g.restore();
  g.strokeStyle = green;
  g.beginPath(); g.arc(ax, ay, 100, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(ax - 50, ay); g.lineTo(ax - 15, ay); g.lineTo(ax, ay + 12); g.lineTo(ax + 15, ay); g.lineTo(ax + 50, ay); g.stroke();
  // Bar gauges.
  const bars = [0.72, 0.68, 0.55, 0.9];
  bars.forEach((f, i) => {
    const x = W / 2 + 60 + i * 130, y0 = 470, h = 150;
    g.strokeStyle = dim; g.strokeRect(x, y0 - h, 40, h);
    g.fillStyle = i === 3 ? cyan : green; g.fillRect(x + 4, y0 - h * f, 32, h * f - 4);
  });
  g.fillStyle = 'rgba(160,190,170,0.55)';
  g.fillText('Illustrative formats, not the real pages', 22, H - 18);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
