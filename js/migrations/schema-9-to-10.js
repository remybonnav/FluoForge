/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 9 → 10 (FluoForge 0.1.58). One addition: despeckle (PI-T14). An image channel may carry
   `despeckle: true` in its display (display.channels[i]): it is shown and exported through a 3 × 3 median
   of its plane, computed on a copy, while the raw data stay as read from the file. A channel without the
   field is not despeckled, which is how every schema-9 figure is drawn, so a schema-9 state is already
   valid schema 10: only the number changes.
   Pure function on plain JSON. */

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 10;
  return next;
}
