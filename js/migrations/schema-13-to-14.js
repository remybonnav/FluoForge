/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 13 → 14 (FluoForge 0.1.90). One addition: the colour of the gap and the empty corner of orthogonal views
   (P6-T7). `display.ortho` may carry `gapColor` ("#rrggbb"), drawn over the panel and written as vector rectangles
   by the exports; the pixels there stay 0. Before schema 14 they were always black, so every orthogonal views panel
   of an older state gets `gapColor: "#000000"` and opens as it was. Panels inside groups are included.
   Pure function on plain JSON. */

const walk = (objects, visit) => (objects || []).forEach(obj => {
  if (!obj || typeof obj !== 'object') return;
  visit(obj);
  if (Array.isArray(obj.objects)) walk(obj.objects, visit);
});

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 14;
  walk(next.objects, obj => {
    const ortho = obj.display && obj.display.ortho;
    if (ortho && typeof ortho === 'object' && !('gapColor' in ortho)) ortho.gapColor = '#000000';
  });
  return next;
}
