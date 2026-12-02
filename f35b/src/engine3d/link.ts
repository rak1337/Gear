// Linking to a part: the explorer keeps the picked part in the page's hash, and the viewer's take-apart
// panel links into it. Part ids are the take-apart tree's ids, so both sides agree.

import type { Part } from './tree';

/** The part with this id, or the nearest one above it when the explorer does not draw it; null outside the tree. */
export function partAt(root: Part, id: string): Part | null {
  if (id !== root.id && !id.startsWith(`${root.id}/`)) return null;
  let p = root;
  for (;;) {
    if (p.id === id) return p;
    const next = p.children.find((c) => id === c.id || id.startsWith(`${c.id}/`));
    if (!next) return p;
    p = next;
  }
}

/** A part's place in the page's hash, so a part can be linked to: `#part=<id>`. */
export const partHash = {
  write: (id: string) => `#part=${encodeURIComponent(id)}`,
  read: (hash: string): string | null => { const m = /^#part=(.+)$/.exec(hash); return m ? decodeURIComponent(m[1]) : null; },
};
