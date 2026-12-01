/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 10 → 11 (FluoForge 0.1.62). One addition: 3D views of a Z stack (PI-T15). An image may carry
   `display.view3d` ({ mode: 'max' | 'blend', axis: 'y' | 'x', angle, opacity, tIndex }): it shows its stack
   rendered in 3D at that angle, from the raw planes, instead of a projection or a slice. A schema-10 state has
   no 3D view, so it is already valid schema 11: only the number changes.
   Pure function on plain JSON. */

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 11;
  return next;
}
