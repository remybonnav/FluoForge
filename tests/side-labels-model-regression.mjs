// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* PI-T11: the side labels' pure model (P6-T4: channel labels and condition labels, the tick boxes, rows and
   columns found from the panels' places and the outer one on a side) (js/layout/side-labels-model.js), in Node: the four layouts and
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
  assert('Five layouts: P6-T6\'s rows first, then the four of the example', same(Object.keys(P), ['rows-top-left', 'row-top-left', 'row-bottom-right', 'column-left-top', 'column-right-bottom']));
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
  // P6-T4: the Panel label panel's tick boxes and the choice of panels for channel labels.
  assert('P6-T4: both labels ticked and every row by default; the ticks and the choice are kept, anything else is the default',
    opts.nameOn === true && opts.labelOn === true && opts.nameScope === 'every' && S.normalizeOptions({ nameOn: false, labelOn: false, nameScope: 'outer' }).nameOn === false &&
    S.normalizeOptions({ nameOn: false, labelOn: false, nameScope: 'outer' }).labelOn === false && S.normalizeOptions({ nameScope: 'outer' }).nameScope === 'outer' &&
    S.normalizeOptions({ nameOn: 'no', nameScope: 'top' }).nameOn === true && S.normalizeOptions({ nameScope: 'top' }).nameScope === 'every' && S.presetOf({ ...opts, nameScope: 'outer', labelOn: false }) === 'row-top-left');

  // ---- P6-T6: a condition label per row ----
  assert('P6-T6: the Rows layout: names above the top row only on black, a white bordered label on the left of each row, reading bottom to top',
    same(P['rows-top-left'], { nameSide: 'top', nameBand: 'black', nameTurn: 'up', nameScope: 'outer', labelSide: 'left', labelFill: 'white', labelBorder: true, labelTurn: 'up', labelPer: 'line' }));
  assert('…the four other layouts make one condition label for all the panels', ['row-top-left', 'row-bottom-right', 'column-left-top', 'column-right-bottom'].every(k => P[k].labelPer === 'all'));
  assert('One for all by default, no row texts; "line" and the texts are kept; anything else is the default',
    opts.labelPer === 'all' && same(opts.labelTexts, []) && S.normalizeOptions({ labelPer: 'line' }).labelPer === 'line' && S.normalizeOptions({ labelPer: 'row' }).labelPer === 'all' &&
    same(S.normalizeOptions({ labelTexts: ['Control', 3, 'KO'] }).labelTexts, ['Control', '', 'KO']) && same(S.normalizeOptions({ labelTexts: 'Control' }).labelTexts, []) &&
    S.normalizeOptions({ labelTexts: ['x'.repeat(300)] }).labelTexts[0].length === 200 && S.normalizeOptions({ labelTexts: Array(500).fill('a') }).labelTexts.length === 100);
  assert('The Rows layout is recognised; "Only the top row" with "One for all" is still the first row layout; "One per row" with every row is custom',
    S.presetOf({ ...opts, ...P['rows-top-left'] }) === 'rows-top-left' && S.presetOf({ ...opts, nameScope: 'outer' }) === 'row-top-left' && S.presetOf({ ...opts, labelPer: 'line' }) === 'custom' &&
    S.presetOf({ ...opts, ...P['rows-top-left'], labelSide: 'right' }) === 'custom');
  assert('Each row\'s text: the one typed, else "Condition 1", "Condition 2"…', S.lineText(['Control', '  ', 'KO'], 0) === 'Control' && S.lineText(['Control', '  ', 'KO'], 1) === 'Condition 2' &&
    S.lineText(['Control', '  ', 'KO'], 2) === 'KO' && S.lineText([], 3) === 'Condition 4');
  assert('The words follow the condition label\'s side: rows on the left or right, columns on top or below',
    S.perWords('left').title === 'How many, when several rows are selected' && S.perWords('right').per === 'One per row: each row its own text' && S.perWords('left').all === 'One for all the selected panels' &&
    S.perWords('left').field(0) === 'Row 1 (top)' && S.perWords('left').field(1) === 'Row 2' && S.perWords('top').title === 'How many, when several columns are selected' &&
    S.perWords('bottom').per === 'One per column: each column its own text' && S.perWords('top').field(0) === 'Column 1 (left)' && S.perWords('top').field(2) === 'Column 3');

  // ---- P6-T4: rows and columns from the panels' places, and the outer one on a side ----
  // Two rows of three placed by hand: not quite aligned, different sizes, given in no order.
  const hand = [{ left: 230, top: 12, width: 100, height: 90 }, { left: 0, top: 130, width: 100, height: 100 }, { left: 0, top: 0, width: 100, height: 100 },
    { left: 118, top: 4, width: 100, height: 100 }, { left: 120, top: 135, width: 100, height: 96 }, { left: 233, top: 128, width: 98, height: 100 }];
  assert('P6-T4: panels placed by hand form two rows (top to bottom), each in reading order of the list', same(S.linesOf(hand, 'top'), [[0, 2, 3], [1, 4, 5]]) && same(S.linesOf(hand, 'bottom'), [[0, 2, 3], [1, 4, 5]]),
    JSON.stringify(S.linesOf(hand, 'top')));
  assert('…and three columns (left to right) for a side on the left or right', same(S.linesOf(hand, 'left'), [[1, 2], [3, 4], [0, 5]]), JSON.stringify(S.linesOf(hand, 'left')));
  assert('The outer one on each side: the top row, the bottom row, the first column, the last column',
    same(S.outerLine(hand, 'top'), [0, 2, 3]) && same(S.outerLine(hand, 'bottom'), [1, 4, 5]) && same(S.outerLine(hand, 'left'), [1, 2]) && same(S.outerLine(hand, 'right'), [0, 5]));
  assert('One row: it is the outer row; no panels: none', same(S.outerLine(hand.slice(0, 1).concat(hand.slice(2, 4)), 'top'), [0, 1, 2]) && same(S.outerLine([], 'top'), []) && same(S.linesOf([], 'left'), []));
  assert('A tall panel beside two short ones stacked: rows go by the panels\' centres (the tall one joins the second short one)',
    same(S.linesOf([{ left: 0, top: 0, width: 50, height: 40 }, { left: 0, top: 50, width: 50, height: 40 }, { left: 60, top: 0, width: 50, height: 90 }], 'top'), [[0], [1, 2]]));
  assert('The words follow the side: "Only the top row", "Only the bottom row", "Only the first column", "Only the last column"; "Every row" or "Every column"',
    S.scopeWords('top').outer === 'Only the top row' && S.scopeWords('bottom').outer === 'Only the bottom row' && S.scopeWords('left').outer === 'Only the first column' &&
    S.scopeWords('right').outer === 'Only the last column' && S.scopeWords('top').every === 'Every row: each row gets its own' && S.scopeWords('left').every === 'Every column: each column gets its own' &&
    S.scopeWords('bottom').line === 'row' && S.scopeWords('right').line === 'column');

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
  assert('P6-T6: the condition labels\' rows: two rows for a label on the left or right, three columns for one on top or below',
    same(S.conditionLines(hand, 'left'), [[0, 2, 3], [1, 4, 5]]) && same(S.conditionLines(hand, 'right'), S.linesOf(hand, 'top')) && same(S.conditionLines(hand, 'top'), [[1, 2], [3, 4], [0, 5]]) &&
    same(S.conditionLines(hand, 'bottom'), S.linesOf(hand, 'left')) && same(S.conditionLines([], 'left'), []));
  assert('A condition link: its panels', same(S.readLink({ kind: 'condition', for: ['img3', 7, '', 'img4'], side: 'left', turn: 'down', gap: 0, size: 38 }).ids, ['img3', 'img4']));
  assert('Damaged links are not side labels', [null, 'x', { ...name, kind: 'other' }, { ...name, for: ['img3'] }, { ...name, side: 'middle' }, { ...name, turn: 'left' },
    { ...name, gap: -1 }, { ...name, size: 0 }, { ...name, gap: 'NaN' }, { kind: 'condition', for: [], side: 'top', turn: 'up', gap: 1, size: 2 }].every(l => S.readLink(l) === null));

  // ---- layout previews (PI-T11a) ----
  const layouts = Object.keys(P).map(k => [k, S.layoutPreview(k)]);
  assert('Each layout has a preview of 3 channels × 2 conditions: 6 empty panels, 6 channel names (3 for the Rows layout: the top row only), 2 condition names',
    layouts.every(([k, v]) => v.items.filter(i => i.kind === 'panel').length === 6 && v.items.filter(i => i.kind === 'name').map(i => i.text).join() === (k === 'rows-top-left' ? 'Ch 1,Ch 2,Ch 3' : 'Ch 1,Ch 2,Ch 3,Ch 1,Ch 2,Ch 3') &&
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
  const rows = S.layoutPreview('rows-top-left'), rowsPanels = panelsOf(rows), rowsNames = rows.items.filter(i => i.kind === 'name'), rowsConds = rows.items.filter(i => i.kind === 'condition');
  assert('P6-T6, Rows: the names are above the first row only; each condition label is beside its own row, as tall as it',
    rowsNames.every(n => n.top + n.height < rowsPanels[0].top) && rowsConds.length === 2 && rowsConds.every((c, k) => c.height === rowsPanels[3 * k].height && c.top === rowsPanels[3 * k].top && c.angle === -90));
  assert('…and is described in words', S.describeLayout('rows-top-left') === 'Example with 3 channels and 2 conditions, each condition a row of panels: channel labels above the top row only, on black bands; condition labels on the left of each row, each with its own text, in white boxes with a border, turned to read from bottom to top.',
    S.describeLayout('rows-top-left'));
  assert('Row, names below: no band', S.layoutPreview('row-bottom-right').items.filter(i => i.kind === 'name').every(i => i.fill === ''));
  assert('Each layout is described in words', S.describeLayout('row-top-left') === 'Example with 3 channels and 2 conditions, each condition a row of panels: channel labels above each panel, on black bands; condition labels on the left, in white boxes with a border, turned to read from bottom to top.' &&
    /column of panels: channel labels on the right of each panel, on black bands, turned to read from top to bottom; condition labels below/.test(S.describeLayout('column-right-bottom')) && S.describeLayout('x') === '');
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { const checks = await runSideLabelsModelRegressions(); console.log(`PASS side-labels-model-regression: ${checks.length} checks`); }
  catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
}
