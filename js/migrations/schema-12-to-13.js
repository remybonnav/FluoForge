/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 12 → 13 (FluoForge 0.1.82). Millimetres as a document unit (P5-T12a): `docProps.unit` may be "mm" besides
   "cm", "in" and "px", the page then `width` × `height` millimetres at `dpi`.
   Before schema 13 the app knew only "px", "cm" and "in", and drew a page with any other unit (a figure made by a
   script with unit "mm", as tests/compat/v0.1.58-despeckle) as `width` × `height` pixels. So such a page becomes
   unit "px" with the same numbers: it opens exactly as it was drawn, instead of growing to millimetres. Pages in
   "px", "cm" or "in" are unchanged. Versions before 0.1.82 read an unknown unit as pixels, so the bump also makes
   them say a figure in mm comes from a newer FluoForge.
   Pure function on plain JSON. */

export const UNITS_BEFORE_13 = ['px', 'cm', 'in'];

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 13;
  if (next.docProps && typeof next.docProps === 'object' && !UNITS_BEFORE_13.includes(next.docProps.unit)) next.docProps.unit = 'px';
  return next;
}
