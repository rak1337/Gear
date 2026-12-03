// Light and dark themes for every page. The colours live in CSS as light-dark() tokens
// (src/view/style.css), so with no choice stored the pages follow the system setting before any
// script runs. A stored choice pins one theme by setting data-theme on <html>.

export type ThemeChoice = 'auto' | 'light' | 'dark';
const KEY = 'gear.theme';
const ORDER: ThemeChoice[] = ['auto', 'light', 'dark'];
const LABEL: Record<ThemeChoice, string> = { auto: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' };
// No browser under the tests: the module still has to import, and reads as light.
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

function stored(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch { return 'auto'; }
}

let choice = stored();

function apply() {
  const root = document.documentElement;
  if (choice === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  window.dispatchEvent(new CustomEvent('themechange', { detail: { dark: isDark() } }));
}

export const isDark = () => (choice === 'auto' ? !!media?.matches : choice === 'dark');
export const themeChoice = () => choice;

export function setTheme(c: ThemeChoice) {
  choice = c;
  try { if (c === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch { /* private mode */ }
  apply();
}

/** Runs `fn` whenever the theme changes, by choice or by the system setting. */
export function onTheme(fn: (dark: boolean) => void) {
  window.addEventListener('themechange', () => fn(isDark()));
}

/** A CSS colour token resolved to a concrete colour, for canvas drawing. */
export function cssColor(token: string): string {
  const probe = document.createElement('span');
  probe.style.cssText = `position:absolute;visibility:hidden;color:var(${token})`;
  document.body.append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

/** A button that steps through system, light and dark. */
export function themeButton(className: string): HTMLButtonElement {
  const b = Object.assign(document.createElement('button'), { type: 'button', className });
  const label = () => { b.textContent = LABEL[choice]; b.title = 'Switch between the system setting, light and dark'; };
  b.addEventListener('click', () => { setTheme(ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length]); label(); });
  label();
  return b;
}

if (media) {
  media.addEventListener('change', () => { if (choice === 'auto') apply(); });
  apply();
}
