/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 11 → 12 (FluoForge 0.1.80). One addition: orthogonal views of a Z stack (P5-T11). An image may carry
   `display.ortho` ({ x, y, z, tIndex, thickness, crosshair: { show, color, width }, gap, zoom, center: [cx, cy, cz] }):
   it shows its stack's XY plane at slice z, XZ at row y and YZ at column x, cut from the raw planes, with a vector
   crosshair, instead of a projection or a slice. A schema-11 state has no orthogonal views, so it is already
   valid schema 12: only the number changes.
   Pure function on plain JSON. */

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 12;
  return next;
}
