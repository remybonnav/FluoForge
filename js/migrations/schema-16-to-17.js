/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Schema 16 → 17 (FluoForge 1.0.8). One addition: a line from the Shape tool (`mfcShapeKind: "line"`) may have
   arrowheads (P7-T6): `mfcArrowStart` and `mfcArrowEnd` ("arrow" or "open"), as Pen paths already do, and their size
   `mfcArrowSize` in % (100 when absent). Before schema 17 a line was always drawn without heads, whatever such fields
   said, so a line of an older state loses them and opens as it was. Lines inside groups are included.
   Pure function on plain JSON. */

const walk = (objects, visit) => (objects || []).forEach(obj => {
  if (!obj || typeof obj !== 'object') return;
  visit(obj);
  if (Array.isArray(obj.objects)) walk(obj.objects, visit);
});

export function migrate(state) {
  const next = JSON.parse(JSON.stringify(state));
  next.schema = 17;
  walk(next.objects, obj => {
    if (obj.mfcShapeKind === 'line') for (const key of ['mfcArrowStart', 'mfcArrowEnd', 'mfcArrowSize']) delete obj[key];
  });
  return next;
}
