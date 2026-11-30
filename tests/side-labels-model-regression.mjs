// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* PI-T11: the side labels' pure model (js/layout/side-labels-model.js), in Node: the four layouts and
   which one a set of options is, the bands on each side (place, length, offset), the text box of a turned
   band (its width runs along the panel, −90° reading bottom to top, +90° top to bottom), a condition label
   outside the names, the text size that fits, the options' checks and a link read from a file (not trusted).
   Run alone: node tests/side-labels-model-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runSideLabelsModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const S = await import(pathToFileURL(join(ROOT, 'js/layout/side-labels-model.js')).href);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- the four layouts ----
  const P = S.PRESETS;
  assert('Four layouts', same(Object.keys(P), ['row-top-left', 'row-bottom-right', 'column-left-top', 'column-right-bottom']));
  assert('Row 1: names above on a black band, a white bordered label on the left, turned to read bottom to top',
    P['row-top-left'].nameSide === 'top' && P['row-top-left'].nameBand === 'black' && P['row-top-left'].labelSide === 'left' && P['row-top-left'].labelFill === 'white' && P['row-top-left'].labelBorder && P['row-top-left'].labelTurn === 'up');
  assert('Row 2: names below with no band, the label on the right, turned to read top to bottom',
    P['row-bottom-right'].nameSide === 'bottom' && P['row-bottom-right'].nameBand === 'none' && P['row-bottom-right'].labelSide === 'right' && P['row-bottom-right'].labelTurn === 'down');
  assert('Column 1: names on the left on a black band, reading bottom to top; the label on top',
    P['column-left-top'].nameSide === 'left' && P['column-left-top'].nameBand === 'black' && P['column-left-top'].nameTurn === 'up' && P['column-left-top'].labelSide === 'top');
  assert('Column 2: names on the right, reading top to bottom; the label below',
    P['column-right-bottom'].nameSide === 'right' && P['column-right-bottom'].nameTurn === 'down' && P['column-right-bottom'].labelSide === 'bottom');
  const opts = S.normalizeOptions({});
  assert('The default options are the first layout, "Condition", a 1 mm gap', S.presetOf(opts) === 'row-top-left' && opts.labelText === 'Condition' && opts.gapMm === 1 && opts.labelBorderColor === '#000000');
  assert('Each layout is recognised from its options; any other change is "custom"',
    Object.keys(P).every(k => S.presetOf({ ...opts, ...P[k] }) === k) && S.presetOf({ ...opts, nameBand: 'white' }) === 'custom');
  const odd = S.normalizeOptions({ nameSide: 'middle', nameBand: 'red', nameTurn: 'sideways', labelSide: 'none', labelFill: 'url(x)', labelBorder: 'yes', labelBorderColor: 'red', labelTurn: 'down', labelText: 3, gapMm: -2 });
  assert('Invalid options become the defaults; valid ones stay', odd.nameSide === 'top' && odd.nameBand === 'black' && odd.nameTurn === 'up' && odd.labelSide === 'none' &&
    odd.labelFill === 'white' && odd.labelBorder === true && odd.labelBorderColor === '#000000' && odd.labelTurn === 'down' && odd.labelText === 'Condition' && odd.gapMm === 1, JSON.stringify(odd));
  assert('The gap is at most 50 mm', S.normalizeOptions({ gapMm: 400 }).gapMm === 50 && S.normalizeOptions({ gapMm: 0 }).gapMm === 0);

  // ---- bands ----
  const box = { left: 100, top: 200, width: 300, height: 150 };
  assert('Top: as wide as the panel, above it, the gap away', same(S.bandBox(box, 'top', 5, 20), { left: 100, top: 175, width: 300, height: 20 }));
  assert('Bottom: as wide as the panel, below it', same(S.bandBox(box, 'bottom', 5, 20), { left: 100, top: 355, width: 300, height: 20 }));
  assert('Left: as tall as the panel, on its left', same(S.bandBox(box, 'left', 5, 20), { left: 75, top: 200, width: 20, height: 150 }));
  assert('Right: as tall as the panel, on its right', same(S.bandBox(box, 'right', 5, 20), { left: 405, top: 200, width: 20, height: 150 }));
  assert('A negative gap is no gap; a thickness is at least 1 px', same(S.bandBox(box, 'top', -3, 0), { left: 100, top: 199, width: 300, height: 1 }));
  assert('The length along a side: the width above and below, the height on the left and right',
    S.lengthAlong(box, 'top') === 300 && S.lengthAlong(box, 'bottom') === 300 && S.lengthAlong(box, 'left') === 150 && S.lengthAlong(box, 'right') === 150);
  const row = [{ left: 0, top: 10, width: 100, height: 80 }, { left: 104, top: 10, width: 100, height: 80 }, { left: 208, top: 12, width: 100, height: 80 }];
  assert('Several panels: the box holding them all', same(S.unionBox(row), { left: 0, top: 10, width: 308, height: 82 }) && S.unionBox([]) === null);

  // ---- turned text ----
  assert('Angles: none above or below; −90° reading bottom to top, +90° top to bottom',
    S.angleFor('top', 'down') === 0 && S.angleFor('bottom', 'up') === 0 && S.angleFor('left', 'up') === -90 && S.angleFor('left', 'down') === 90 && S.angleFor('right', 'down') === 90 && S.angleFor('right', 'up') === -90);
  const left = S.textBoxFor(S.bandBox(box, 'left', 5, 20), 'left', 'up');
  assert('A turned band\'s text box runs along the panel: as long as its height, as thick as the band, centred on it',
    same(left, { width: 150, height: 20, angle: -90, centerX: 85, centerY: 275 }), JSON.stringify(left));
  const top = S.textBoxFor(S.bandBox(box, 'top', 5, 20), 'top', 'up');
  assert('A band above or below: the text box is the band', same(top, { width: 300, height: 20, angle: 0, centerX: 250, centerY: 185 }));

  // ---- condition label outside the names ----
  assert('A condition label on its own side: its gap only', S.conditionOffset(4, []) === 4);
  assert('On the names\' side: outside them (their gap and band, then its own gap)', S.conditionOffset(4, [{ gap: 4, size: 30 }, { gap: 4, size: 32 }]) === 40);

  // ---- text size ----
  assert('A text that fits keeps its size', S.fitFontSize(24, 90, 100) === 24);
  assert('A text too long is made smaller to fit, never below 4', S.fitFontSize(24, 200, 100) === 11 && S.fitFontSize(24, 10000, 100) === 4);
  assert('A band is 1.6 times the text size', S.thicknessFor(24) === 38 && S.thicknessFor(0) === 1);

  // ---- links read from a file ----
  const name = { kind: 'name', for: 'img3', side: 'top', turn: 'up', gap: 12, size: 38, band: 'black', text: 'DAPI' };
  assert('A name link: one panel', same(S.readLink(name).ids, ['img3']));
  assert('A condition link: its panels', same(S.readLink({ kind: 'condition', for: ['img3', 7, '', 'img4'], side: 'left', turn: 'down', gap: 0, size: 38 }).ids, ['img3', 'img4']));
  assert('Damaged links are not side labels', [null, 'x', { ...name, kind: 'other' }, { ...name, for: ['img3'] }, { ...name, side: 'middle' }, { ...name, turn: 'left' },
    { ...name, gap: -1 }, { ...name, size: 0 }, { ...name, gap: 'NaN' }, { kind: 'condition', for: [], side: 'top', turn: 'up', gap: 1, size: 2 }].every(l => S.readLink(l) === null));

  // ---- layout previews (PI-T11a) ----
  const layouts = Object.keys(P).map(k => [k, S.layoutPreview(k)]);
  assert('Each layout has a preview of 3 channels × 2 conditions: 6 empty panels, 6 channel names, 2 condition names',
    layouts.every(([, v]) => v.items.filter(i => i.kind === 'panel').length === 6 && v.items.filter(i => i.kind === 'name').map(i => i.text).join() === 'Ch 1,Ch 2,Ch 3,Ch 1,Ch 2,Ch 3' &&
      v.items.filter(i => i.kind === 'condition').map(i => i.text).join() === 'Control,Treated') && S.layoutPreview('nothing') === null);
  const inside = v => v.items.every(i => i.left >= 0 && i.top >= 0 && i.left + i.width <= v.width + 1e-9 && i.top + i.height <= v.height + 1e-9);
  assert('Everything in a preview is inside it', layouts.every(([, v]) => inside(v)));
  const rowPrev = S.layoutPreview('row-top-left'), colPrev = S.layoutPreview('column-right-bottom');
  const panelsOf = v => v.items.filter(i => i.kind === 'panel');
  assert('A row layout: each condition is a row of 3 panels; a column layout: a column of 3', new Set(panelsOf(rowPrev).slice(0, 3).map(p => p.top)).size === 1 && new Set(panelsOf(colPrev).slice(0, 3).map(p => p.left)).size === 1);
  const n0 = rowPrev.items.find(i => i.kind === 'name'), p0 = panelsOf(rowPrev)[0], c0 = rowPrev.items.find(i => i.kind === 'condition');
  assert('Row, names above: the first name is above its panel, as wide, on black, not turned; the condition on the left, as tall as the row, turned −90° in a white box with a border',
    n0.top + n0.height < p0.top && n0.width === p0.width && n0.fill === '#000000' && n0.angle === 0 && n0.colour === '#ffff00' &&
    c0.left + c0.width < p0.left && c0.height === p0.height && c0.angle === -90 && c0.fill === '#ffffff' && c0.border && c0.colour === '#000000');
  const nr = colPrev.items.find(i => i.kind === 'name'), pr = panelsOf(colPrev)[0], cr = colPrev.items.find(i => i.kind === 'condition');
  assert('Column, names on the right: turned +90°, as tall as the panel; the condition below, horizontal',
    nr.left > pr.left + pr.width && nr.height === pr.height && nr.angle === 90 && cr.top > Math.max(...panelsOf(colPrev).slice(0, 3).map(p => p.top + p.height)) && cr.angle === 0);
  assert('Row, names below: no band', S.layoutPreview('row-bottom-right').items.filter(i => i.kind === 'name').every(i => i.fill === ''));
  assert('Each layout is described in words', S.describeLayout('row-top-left') === 'Example with 3 channels and 2 conditions, each condition a row of panels: channel names above each panel, on black bands; condition names on the left, in white boxes with a border, turned to read from bottom to top.' &&
    /column of panels: channel names on the right of each panel, on black bands, turned to read from top to bottom; condition names below/.test(S.describeLayout('column-right-bottom')) && S.describeLayout('x') === '');
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { const checks = await runSideLabelsModelRegressions(); console.log(`PASS side-labels-model-regression: ${checks.length} checks`); }
  catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
}
