/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 14 → 15 (FluoForge 0.1.92). One addition: the gap and the empty corner of orthogonal views can be
   transparent (P6-T7b). `display.ortho` may carry `gapTransparent` (true or false): when true, nothing is drawn over
   them and the panel's picture is transparent there, so what is behind the panel shows; `gapColor` is kept for when
   it is turned off. Before schema 15 they were always filled with `gapColor`, so every orthogonal views panel of an
   older state gets `gapTransparent: false` and opens as it was. Panels inside groups are included.
   Pure function on plain JSON. */

const walk = (objects, visit) => (objects || []).forEach(obj => {
  if (!obj || typeof obj !== 'object') return;
  visit(obj);
  if (Array.isArray(obj.objects)) walk(obj.objects, visit);
});

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 15;
  walk(next.objects, obj => {
    const ortho = obj.display && obj.display.ortho;
    if (ortho && typeof ortho === 'object' && !('gapTransparent' in ortho)) ortho.gapTransparent = false;
  });
  return next;
}
