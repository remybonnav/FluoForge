/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Side labels (PI-T11), the pure part: no Fabric, no page, so it runs in Node (tests/side-labels-model-
   regression.mjs). A side label is a text box against one side of its panels, as long as that side:
   - a channel label (kind "name"): one per panel, the channels the panel shows, on a band or none;
   - a condition label (kind "condition"): one for several panels, as long as all of them together.
   On the left or right the text is turned 90°, reading bottom to top ("up", −90°) or top to bottom
   ("down", +90°). When both are on the same side, the condition label goes outside the names.
   Boxes here are { left, top, width, height } on the page (document px). */

export const SIDES = ['top', 'bottom', 'left', 'right'];
export const TURNS = ['up', 'down'];
export const BANDS = { black: '#000000', white: '#ffffff', none: '' };
export const FILLS = BANDS;

/** The layouts: the four of the example (temp/Exemples legend.png in PI-T11), one condition label for all
    the selected panels; and, first, P6-T6's rows: channel labels above the top row only and a condition
    label on the left of each row, each with its own text. */
export const PRESETS = {
  'rows-top-left': { nameSide: 'top', nameBand: 'black', nameTurn: 'up', nameScope: 'outer', labelSide: 'left', labelFill: 'white', labelBorder: true, labelTurn: 'up', labelPer: 'line' },
  'row-top-left': { nameSide: 'top', nameBand: 'black', nameTurn: 'up', labelSide: 'left', labelFill: 'white', labelBorder: true, labelTurn: 'up', labelPer: 'all' },
  'row-bottom-right': { nameSide: 'bottom', nameBand: 'none', nameTurn: 'up', labelSide: 'right', labelFill: 'white', labelBorder: true, labelTurn: 'down', labelPer: 'all' },
  'column-left-top': { nameSide: 'left', nameBand: 'black', nameTurn: 'up', labelSide: 'top', labelFill: 'white', labelBorder: true, labelTurn: 'up', labelPer: 'all' },
  'column-right-bottom': { nameSide: 'right', nameBand: 'black', nameTurn: 'down', labelSide: 'bottom', labelFill: 'white', labelBorder: true, labelTurn: 'down', labelPer: 'all' },
};
/** The preset these options are, or "custom". */
export function presetOf(options) {
  for (const [name, preset] of Object.entries(PRESETS)) if (Object.keys(preset).every(k => options[k] === preset[k])) return name;
  return 'custom';
}

export const isTurned = side => side === 'left' || side === 'right';
/** The text's angle on a side: 0 above and below; −90° (bottom to top) or +90° (top to bottom) on the left or right. */
export const angleFor = (side, turn) => (isTurned(side) ? (turn === 'down' ? 90 : -90) : 0);
/** How long a label on that side of a box is: its width above or below, its height on the left or right. */
export const lengthAlong = (box, side) => (isTurned(side) ? box.height : box.width);

/** The smallest box holding all the boxes. */
export function unionBox(boxes) {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map(b => b.left)), top = Math.min(...boxes.map(b => b.top));
  const right = Math.max(...boxes.map(b => b.left + b.width)), bottom = Math.max(...boxes.map(b => b.top + b.height));
  return { left, top, width: right - left, height: bottom - top };
}

/** A band `thickness` thick along `side` of `box`, `offset` away from it, as long as that side. */
export function bandBox(box, side, offset, thickness) {
  const o = Math.max(0, offset), t = Math.max(1, thickness);
  if (side === 'top') return { left: box.left, top: box.top - o - t, width: box.width, height: t };
  if (side === 'bottom') return { left: box.left, top: box.top + box.height + o, width: box.width, height: t };
  if (side === 'left') return { left: box.left - o - t, top: box.top, width: t, height: box.height };
  return { left: box.left + box.width + o, top: box.top, width: t, height: box.height };
}

/** The text box's own size and angle for a band: its width runs along the band (turned on the left or right). */
export function textBoxFor(band, side, turn) {
  const turned = isTurned(side);
  return { width: turned ? band.height : band.width, height: turned ? band.width : band.height, angle: angleFor(side, turn),
    centerX: band.left + band.width / 2, centerY: band.top + band.height / 2 };
}

/** How far a condition label sits from its panels: its gap, plus the names' band and gap when they are on the same side. */
export function conditionOffset(gap, names = []) {
  const outer = names.reduce((m, n) => Math.max(m, Math.max(0, n.gap) + Math.max(1, n.size)), 0);
  return Math.max(0, gap) + outer;
}

/** A text size that fits `textWidth` (measured at `size`) in `length`, as the legend does: shrunk when needed, never below 4. */
export function fitFontSize(size, textWidth, length) {
  if (!(textWidth > length * 0.92)) return size;
  return Math.max(4, Math.floor(size * length * 0.92 / textWidth));
}
/** A band's thickness for a text size. */
export const thicknessFor = fontSize => Math.max(1, Math.round(fontSize * 1.6));

/**
 * The rows (`side` top or bottom) or columns (left or right) the boxes form on the page, found from their
 * places (panels placed by hand included): a box whose centre lies within a row's span joins it. Returns
 * lists of indices into `boxes`, rows from top to bottom (columns from left to right).
 */
export function linesOf(boxes, side) {
  const across = !isTurned(side), start = b => (across ? b.top : b.left), size = b => (across ? b.height : b.width);
  const order = boxes.map((b, i) => i).sort((i, j) => (start(boxes[i]) + size(boxes[i]) / 2) - (start(boxes[j]) + size(boxes[j]) / 2));
  const lines = [];
  for (const i of order) {
    const b = boxes[i], centre = start(b) + size(b) / 2, line = lines[lines.length - 1];
    if (line && centre >= line.from && centre <= line.to) { line.ids.push(i); line.from = Math.min(line.from, start(b)); line.to = Math.max(line.to, start(b) + size(b)); }
    else lines.push({ ids: [i], from: start(b), to: start(b) + size(b) });
  }
  return lines.map(l => l.ids.sort((i, j) => i - j));
}
/** The indices of the boxes in the outer row or column on `side`: the top row, the bottom row, the first or the last column (P6-T4). */
export function outerLine(boxes, side) {
  const lines = linesOf(boxes, side);
  if (!lines.length) return [];
  return side === 'bottom' || side === 'right' ? lines[lines.length - 1] : lines[0];
}
/** The rows (condition label on the left or right) or columns (on top or below) that get one condition
    label each with "One per row" (P6-T6): lists of indices into `boxes`, top to bottom or left to right. */
export const conditionLines = (boxes, labelSide) => linesOf(boxes, isTurned(labelSide) ? 'top' : 'left');
/** The words for the condition labels' choice on a side (P6-T6): rows on the left or right, columns on top or below. */
export function perWords(labelSide) {
  const line = isTurned(labelSide) ? 'row' : 'column', Line = line[0].toUpperCase() + line.slice(1);
  return { line, title: `How many, when several ${line}s are selected`, all: 'One for all the selected panels', per: `One per ${line}: each ${line} its own text`,
    field: i => `${Line} ${i + 1}${i ? '' : (line === 'row' ? ' (top)' : ' (left)')}` };
}
/** The text of the condition label of row (or column) `i` with "One per row": the one typed, else "Condition 1", "Condition 2"… */
export const lineText = (texts, i) => (typeof texts[i] === 'string' && texts[i].trim() ? texts[i] : `Condition ${i + 1}`);

/** The words for the channel labels' choice of panels on a side: "Only the top row", "Every row"… (P6-T4). */
export function scopeWords(side) {
  const line = isTurned(side) ? 'column' : 'row';
  const outer = { top: 'the top row', bottom: 'the bottom row', left: 'the first column', right: 'the last column' }[side] || 'the top row';
  return { line, every: `Every ${line}: each ${line} gets its own`, outer: `Only ${outer}`, outerName: outer };
}

/** The options of the next side labels, complete: invalid or missing values become the first layout's. */
export function normalizeOptions(o = {}) {
  const base = PRESETS['row-top-left'], pick = (v, list, d) => (list.includes(v) ? v : d);
  const sides = ['none', ...SIDES];
  const colour = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '#000000');
  return {
    nameSide: pick(o.nameSide, sides, base.nameSide), nameBand: pick(o.nameBand, Object.keys(BANDS), base.nameBand), nameTurn: pick(o.nameTurn, TURNS, base.nameTurn),
    labelSide: pick(o.labelSide, sides, base.labelSide), labelFill: pick(o.labelFill, Object.keys(FILLS), base.labelFill),
    labelBorder: typeof o.labelBorder === 'boolean' ? o.labelBorder : base.labelBorder, labelBorderColor: colour(o.labelBorderColor),
    labelTurn: pick(o.labelTurn, TURNS, base.labelTurn),
    labelText: typeof o.labelText === 'string' ? o.labelText : 'Condition',
    gapMm: Number.isFinite(o.gapMm) && o.gapMm >= 0 ? Math.min(50, o.gapMm) : 1,
    // P6-T4: which labels Add labels adds (the panel's two tick boxes), and which panels get channel labels.
    nameOn: typeof o.nameOn === 'boolean' ? o.nameOn : true, labelOn: typeof o.labelOn === 'boolean' ? o.labelOn : true,
    nameScope: o.nameScope === 'outer' ? 'outer' : 'every',
    // P6-T6: one condition label for all the selected panels, or one per row (column), each with its own text.
    labelPer: o.labelPer === 'line' ? 'line' : 'all',
    labelTexts: Array.isArray(o.labelTexts) ? o.labelTexts.slice(0, 100).map(t => (typeof t === 'string' ? t.slice(0, 200) : '')) : [],
  };
}

/** A side label's link as saved (`mfcSideLabel`), or null when it is not one (a file is not trusted). */
export function readLink(link) {
  if (!link || typeof link !== 'object') return null;
  const ids = link.kind === 'name' ? (typeof link.for === 'string' && link.for ? [link.for] : null)
    : link.kind === 'condition' && Array.isArray(link.for) ? link.for.filter(id => typeof id === 'string' && id) : null;
  if (!ids || !ids.length || !SIDES.includes(link.side) || !TURNS.includes(link.turn)) return null;
  if (!(Number.isFinite(link.gap) && link.gap >= 0) || !(Number.isFinite(link.size) && link.size > 0)) return null;
  return { ...link, ids };
}

// ---- layout previews (PI-T11a) ----
/** The example the layout previews show: 3 channels and 2 conditions, empty placeholder panels. */
export const PREVIEW_CHANNELS = [['Ch 1', '#ffff00'], ['Ch 2', '#00ffff'], ['Ch 3', '#ff00ff']];
export const PREVIEW_CONDITIONS = ['Control', 'Treated'];
const SIDE_WORDS = { top: 'above', bottom: 'below', left: 'on the left', right: 'on the right' };
const NAME_WORDS = { top: 'above', bottom: 'below', left: 'on the left of', right: 'on the right of' };
const READ_WORDS = { up: 'turned to read from bottom to top', down: 'turned to read from top to bottom' };

/** What a layout looks like, in words (for its preview's description and title). */
export function describeLayout(name) {
  const p = PRESETS[name];
  if (!p) return '';
  const across = !isTurned(p.nameSide), perLine = p.labelPer === 'line', line = isTurned(p.labelSide) ? 'row' : 'column';
  const outer = { top: 'the top row', bottom: 'the bottom row', left: 'the first column', right: 'the last column' }[p.nameSide];
  const names = `channel labels ${p.nameScope === 'outer' ? `${NAME_WORDS[p.nameSide]} ${outer} only` : `${NAME_WORDS[p.nameSide]} each panel`}, ${p.nameBand === 'none' ? 'on the page (no band)' : `on ${p.nameBand} bands`}${isTurned(p.nameSide) ? `, ${READ_WORDS[p.nameTurn]}` : ''}`;
  const condition = `condition labels ${SIDE_WORDS[p.labelSide]}${perLine ? ` of each ${line}, each with its own text` : ''}, in ${p.labelFill === 'none' ? 'no box' : `${p.labelFill} boxes${p.labelBorder ? ' with a border' : ''}`}${isTurned(p.labelSide) ? `, ${READ_WORDS[p.labelTurn]}` : ''}`;
  return `Example with 3 channels and 2 conditions, each condition a ${across ? 'row' : 'column'} of panels: ${names}; ${condition}.`;
}

/**
 * A layout's preview: what its labels look like on 3 channels × 2 conditions of empty panels, placed by
 * the same bands as real labels. Returns { width, height, items } in preview units, items being
 * { kind: 'panel' | 'name' | 'condition', left, top, width, height } plus, for labels, { text, angle,
 * centerX, centerY, fill (band or box, '' for none), border, colour (the text's) }. Null for an unknown layout.
 */
export function layoutPreview(name) {
  const p = PRESETS[name];
  if (!p) return null;
  const W = 40, H = 30, gap = 2, g = 2, t = 10, between = 2 * t + 3 * g + 4;
  const column = isTurned(p.nameSide); // names on the left or right: each condition is a column
  const items = [];
  const label = (kind, band, side, turn, text, fill, border, colour) => {
    const tb = textBoxFor(band, side, turn);
    items.push({ kind, ...band, text, angle: tb.angle, centerX: tb.centerX, centerY: tb.centerY, fill, border, colour });
  };
  PREVIEW_CONDITIONS.forEach((condition, k) => {
    const panels = PREVIEW_CHANNELS.map((_, i) => (column ? { left: k * (W + between), top: i * (H + gap), width: W, height: H }
      : { left: i * (W + gap), top: k * (H + between), width: W, height: H }));
    panels.forEach(b => items.push({ kind: 'panel', ...b }));
    const named = p.nameScope !== 'outer' || k === (p.nameSide === 'bottom' || p.nameSide === 'right' ? PREVIEW_CONDITIONS.length - 1 : 0);
    if (named) panels.forEach((b, i) => label('name', bandBox(b, p.nameSide, g, t), p.nameSide, p.nameTurn, PREVIEW_CHANNELS[i][0], BANDS[p.nameBand], false, PREVIEW_CHANNELS[i][1]));
    const offset = conditionOffset(g, p.labelSide === p.nameSide && named ? [{ gap: g, size: t }] : []);
    label('condition', bandBox(unionBox(panels), p.labelSide, offset, t + 2), p.labelSide, p.labelTurn, condition, FILLS[p.labelFill], !!p.labelBorder, p.labelFill === 'black' ? '#ffffff' : '#000000');
  });
  // Moved to start at a small margin.
  const all = unionBox(items), m = 3;
  for (const it of items) { it.left += m - all.left; it.top += m - all.top; if ('centerX' in it) { it.centerX += m - all.left; it.centerY += m - all.top; } }
  return { width: all.width + 2 * m, height: all.height + 2 * m, items };
}
