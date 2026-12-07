// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T12a: millimetres as a document unit, the pure part, in Node: converting a page size between mm, cm, inches and
   pixels (js/ui/page-units.js convertLength, as the New figure dialog and Document settings do when the unit
   changes), exactly and both ways, and the page in pixels of a figure in mm (as js/core/pages.js docPropsToPixels,
   the same formula as js/layout/template-model.js uses for templates).
   Run alone: node tests/units-mm-model-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runUnitsMmModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const U = await import(pathToFileURL(join(ROOT, 'js/ui/page-units.js')).href);
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const c = (v, from, to, dpi = 300) => U.convertLength(v, from, to, dpi);
  assert('180 mm are 18 cm, 7.0866 in and 2125.98 px at 300 dpi', near(c(180, 'mm', 'cm'), 18) && near(c(180, 'mm', 'in'), 180 / 25.4) && near(c(180, 'mm', 'px'), 180 / 25.4 * 300));
  assert('…and back: 18 cm, 7.0866 in and 2125.98 px are 180 mm', near(c(18, 'cm', 'mm'), 180) && near(c(180 / 25.4, 'in', 'mm'), 180) && near(c(180 / 25.4 * 300, 'px', 'mm'), 180));
  assert('A4 is 210 × 297 mm: 21 × 29.7 cm, 8.27 × 11.69 in (shown rounded)', U.formatLength(c(210, 'mm', 'in'), 'in') === '8.27' && U.formatLength(c(297, 'mm', 'in'), 'in') === '11.69' &&
    near(c(210, 'mm', 'cm'), 21) && near(c(297, 'mm', 'cm'), 29.7));
  assert('At another DPI, pixels follow it: 25.4 mm at 600 dpi are 600 px', near(c(25.4, 'mm', 'px', 600), 600) && near(c(600, 'px', 'mm', 600), 25.4));
  assert('cm, inches and pixels convert as before', near(c(21, 'cm', 'in'), 21 / 2.54) && near(c(2, 'in', 'cm'), 5.08) && near(c(600, 'px', 'in'), 2) && near(c(2.54, 'cm', 'px'), 300));
  // Round trips through every unit come back exactly enough to show the same number.
  for (const unit of ['cm', 'in', 'px']) assert(`mm → ${unit} → mm gives the same number`, U.formatLength(c(c(123.45, 'mm', unit), unit, 'mm'), 'mm') === '123.45');
  // The page in pixels: the formula of docPropsToPixels and of templates, in their source.
  const pages = readFileSync(join(ROOT, 'js/core/pages.js'), 'utf8'), templates = readFileSync(join(ROOT, 'js/layout/template-model.js'), 'utf8');
  assert('docPropsToPixels and templates read mm as dpi ÷ 25.4 px per mm', /props\.unit === 'mm'\) \{ w = \(w \/ 25\.4\) \* props\.dpi; h = \(h \/ 25\.4\) \* props\.dpi;/.test(pages) && /d\.unit === 'mm' \? d\.dpi \/ 25\.4/.test(templates));
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checks = await runUnitsMmModelRegressions();
  console.log(`units-mm-model-regression: ${checks.length} checks passed`);
}
