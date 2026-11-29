/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Side labels (PI-T11), the pure part: no Fabric, no page, so it runs in Node (tests/side-labels-model-
   regression.mjs). A side label is a text box against one side of its panels, as long as that side:
   - a channel name (kind "name"): one per panel, the channels the panel shows, on a band or none;
   - a condition label (kind "condition"): one for several panels, as long as all of them together.
   On the left or right the text is turned 90°, reading bottom to top ("up", −90°) or top to bottom
   ("down", +90°). When both are on the same side, the condition label goes outside the names.
   Boxes here are { left, top, width, height } on the page (document px). */

export const SIDES = ['top', 'bottom', 'left', 'right'];
export const TURNS = ['up', 'down'];
export const BANDS = { black: '#000000', white: '#ffffff', none: '' };
export const FILLS = BANDS;

/** The four layouts of the example (temp/Exemples legend.png in the task). */
export const PRESETS = {
  'row-top-left': { nameSide: 'top', nameBand: 'black', nameTurn: 'up', labelSide: 'left', labelFill: 'white', labelBorder: true, labelTurn: 'up' },
  'row-bottom-right': { nameSide: 'bottom', nameBand: 'none', nameTurn: 'up', labelSide: 'right', labelFill: 'white', labelBorder: true, labelTurn: 'down' },
  'column-left-top': { nameSide: 'left', nameBand: 'black', nameTurn: 'up', labelSide: 'top', labelFill: 'white', labelBorder: true, labelTurn: 'up' },
  'column-right-bottom': { nameSide: 'right', nameBand: 'black', nameTurn: 'down', labelSide: 'bottom', labelFill: 'white', labelBorder: true, labelTurn: 'down' },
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
