/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 15 → 16 (FluoForge 0.1.94). One addition: spatial helpers over 3D views (P6-T8). `display.view3d` may
   carry `helpers`: { box: { show, color, width }, axes: { show, width }, grid: { show, color, width, spacing } }, a
   wireframe box, an X/Y/Z axes symbol and a floor grid drawn over the view as vector lines (widths in pt, the grid's
   spacing in µm, null for automatic). Before schema 16 a 3D view had none, so every 3D view of an older state gets
   all three off and opens as it was (a new 3D view shows the box and the axes). Views inside groups are included.
   Pure function on plain JSON. */

const walk = (objects, visit) => (objects || []).forEach(obj => {
  if (!obj || typeof obj !== 'object') return;
  visit(obj);
  if (Array.isArray(obj.objects)) walk(obj.objects, visit);
});

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 16;
  walk(next.objects, obj => {
    const view = obj.display && obj.display.view3d;
    if (view && typeof view === 'object' && !('helpers' in view)) {
      view.helpers = { box: { show: false, color: '#ffffff', width: 0.5 }, axes: { show: false, width: 1 }, grid: { show: false, color: '#808080', width: 0.25, spacing: null } };
    }
  });
  return next;
}
