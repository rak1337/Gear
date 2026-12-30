// Linking to a part: the explorer keeps the picked part in the page's hash, and the viewer's take-apart
// panel links into it. Part ids are the take-apart tree's ids, so both sides agree.

import type { Part } from './tree';

/** The part with this id, or the nearest one above it when the explorer does not draw it; null outside the tree. */
export function partAt(root: Part, id: string): Part | null {
  const holds = (p: Part) => id === p.id || id.startsWith(`${p.id}/`);
  // The engine explorer's fan keeps its own ids ('fan/…', not 'f135/fan/…'), so look below the root too.
  let p = root;
  for (let next: Part | undefined = root; next; next = p.children.find(holds)) p = next;
  return holds(p) ? p : null;
}

/** A part's place in the page's hash, so a part can be linked to: `#part=<id>`. */
export const partHash = {
  write: (id: string) => `#part=${encodeURIComponent(id)}`,
  read: (hash: string): string | null => { const m = /^#part=(.+)$/.exec(hash); return m ? decodeURIComponent(m[1]) : null; },
};
