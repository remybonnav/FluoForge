/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Panel labels (PI-T11; P6-T4), made from the Panel label panel: select panels, tick Channel label,
   Condition label or both, and click "Add labels".
   - Channel labels: one text box per panel, against the chosen side, as long as that side: the channels
     the panel shows, each in its colour, on a black or white band or on the page (no band). With several
     rows (or columns) selected, every row gets its own, or only the outer one on that side (the top row,
     the bottom row, the first or the last column): then they name that row's channels, and a warning says
     so when another row shows other channels.
   - A condition label: one text box for all the selected panels, as long as all of them together, with
     its own text ("Condition"), box fill and border. On the same side as the channel labels, it goes outside them.
   On the left or right the text is turned 90° (reading bottom to top or top to bottom).
   Each label is an ordinary text box with `mfcSideLabel` { kind: "name" | "condition", for (a panel id,
   or the panels' ids for a condition), side, turn, gap (px), size (the band's thickness, px), band
   (names), text (names: what was filled in), custom (names: the user's own text) }. Labels follow their
   panels (syncAttachments: a move, resize, crop, grid or quick-figure layout) and are placed again
   before every History step, so any other change (typed position, alignment) is followed too. Names are
   filled again before every History step (renamed channels, new colours) until their text is edited.
   A deleted panel takes its name with it; a condition label keeps its other panels, or goes with the
   last one. Adding labels again to the same panels replaces theirs. In the saved file a channel label is
   still kind "name" and a condition label kind "condition" (no format change in P6-T4).
   P6-T6: "One per row" makes one condition label for each row of the selected panels (each column when the
   label is on top or below), found from their places, each with its own text typed in the panel: an
   ordinary condition label whose panels are its row's. No format change.
   P6-T6a: after Add labels the panels stay selected (not the labels), so a label clicked next is selected
   on its own and its text size is its own. A band's thickness (a label's height on top or below, its width
   on the left or right) can be changed with the handles across it or the H field of the selection bar;
   the labels of the same kind made by the same Add labels (`set`, an optional id) take the same thickness:
   the other rows' or columns' condition labels, or the other channel labels. Handles that cannot work on
   a label (its length follows the panels, its angle its side) are hidden. Labels saved before have no
   `set` and are resized one by one. */

import { onBeforeHistoryStep, pushHistory } from '../core/history.js';
import { getPreference } from '../core/preferences.js';
import { canvas, docProps, documentOpen, registry, takeId } from '../core/state.js';
import * as S from '../layout/side-labels-model.js';
import { legendEntries } from './legend.js';
import { attachTextListeners } from './text.js';
import { refreshLayersPanel } from '../ui/layers.js';
import { selectedObjects } from '../ui/selection-bar.js';

/** The panel's choices for the next side labels (the first layout of the example by default). */
export const sideLabelOptions = S.normalizeOptions({});

const panelType = o => !!(o && ((o.mfcType === 'mfcImage' && registry[o.mfcId]) || o.mfcType === 'mfcVector' || o.mfcType === 'imageFrame'));
const inGroup = o => !!(o.group && o.group.type !== 'activeSelection');
/** A panel that can be labelled: an image, a vector panel or an empty frame, not inside a group. */
export const isPanel = o => panelType(o) && !inGroup(o);
const hasChannels = o => !!(o && o.mfcType === 'mfcImage' && registry[o.mfcId]);
export const isSideLabel = o => !!(o && o.type === 'textbox' && o.mfcSideLabel && typeof o.mfcSideLabel === 'object');
const sideLabels = () => canvas.getObjects().filter(isSideLabel);
/** The object with this id, also inside a group. */
function byId(id, list = canvas.getObjects()) {
  if (!id) return null;
  for (const o of list) {
    if (o.mfcId === id) return o;
    const inner = o.type === 'group' && o.getObjects ? byId(id, o.getObjects()) : null;
    if (inner) return inner;
  }
  return null;
}
const mmToPx = mm => (Math.max(0, Number(mm) || 0) / 25.4) * (docProps.dpi || 300);

/** A panel's box on the page, also inside a selection being moved (getCoords would give it in the
    selection's coordinates there): its corners through its whole transform. */
function boxOf(o) {
  const m = o.calcTransformMatrix(), d = o._getNonTransformedDimensions(), w = d.x / 2, h = d.y / 2;
  const b = fabric.util.makeBoundingBoxFromPoints([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), m)));
  return { left: b.left, top: b.top, width: b.width, height: b.height };
}
/** The panels a label belongs to that are still in the figure (a grouped panel still is). */
function panelsOf(label) {
  const link = S.readLink(label.mfcSideLabel);
  return link ? link.ids.map(id => byId(id)).filter(panelType) : [];
}

/** How bright a colour is (relative luminance, 0 to 1). */
function luminance(color) {
  const v = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
/** A name's text and colours: the channels the panel shows, each in its colour. On a black band, a colour
    that would not show becomes white (as in the legend). On white or on the page (always white) only a
    white or near-white colour becomes black: yellow and cyan keep their colour, as in the example. */
function nameContent(panel, band, full = false) {
  const entries = band === 'black' ? legendEntries(panel, 'black', { full })
    : legendEntries(panel, 'transparent', { full }).map(e => ({ ...e, color: /^#[0-9a-f]{6}$/i.test(e.color) && luminance(e.color) > 0.95 ? '#000000' : e.color }));
  const text = entries.map(e => e.name).join(' '), line = {};
  let at = 0;
  for (const e of entries) { for (let k = 0; k < e.name.length; k++) line[at + k] = { fill: e.color }; at += e.name.length + 1; }
  return { text, styles: text ? { 0: line } : {} };
}
const textColourOn = fill => (fill === 'black' ? '#ffffff' : '#000000');
const textWidth = (text, box, size) => new fabric.Text(text || ' ', { fontFamily: box.fontFamily, fontSize: size, fontWeight: box.fontWeight, fontStyle: box.fontStyle }).width;

// P6-T6a: a side label shows only the handles across its band (its own height, also when turned).
const HIDDEN_CONTROLS = new Set(['ml', 'mr', 'tl', 'tr', 'bl', 'br', 'mtr']);
// Fabric asks each control whether it shows, both to draw it and to grab it.
const baseControlVisibility = fabric.Control.prototype.getVisibility;
fabric.Control.prototype.getVisibility = function (object, key) {
  if (HIDDEN_CONTROLS.has(key) && object && object.type === 'textbox' && object.mfcSideLabel && S.readLink(object.mfcSideLabel)) return false;
  return baseControlVisibility.call(this, object, key);
};

/** Puts a label against its panels: its band's place, length and thickness, its angle. */
export function placeSideLabel(label) {
  const link = S.readLink(label.mfcSideLabel);
  if (!link || label.group || label.isEditing) return;
  const panels = panelsOf(label);
  if (!panels.length || panels.some(inGroup)) return; // a panel inside a group stays where the group puts it, and so does its label
  let band;
  if (link.kind === 'name') band = S.bandBox(boxOf(panels[0]), link.side, link.gap, link.size);
  else {
    // Outside the names of these panels on the same side.
    const ids = new Set(panels.map(p => p.mfcId));
    const names = sideLabels().map(l => S.readLink(l.mfcSideLabel)).filter(n => n && n.kind === 'name' && n.side === link.side && ids.has(n.ids[0]));
    band = S.bandBox(S.unionBox(panels.map(boxOf)), link.side, S.conditionOffset(link.gap, names), link.size);
  }
  const t = S.textBoxFor(band, link.side, link.turn);
  label.set({ width: Math.max(1, t.width), mfcBoxHeight: t.height, angle: t.angle, scaleX: 1, scaleY: 1, flipX: false, flipY: false, skewX: 0, skewY: 0 });
  label.initDimensions();
  label.setPositionByOrigin(new fabric.Point(t.centerX, t.centerY), 'center', 'center');
  label.setCoords();
}

/** Keeps the side labels of a panel against it (called with the panel's other attachments). */
export function followSideLabels(panel) {
  if (!panel || !canvas || !panel.mfcId) return;
  const id = panel.mfcId, mine = sideLabels().filter(l => { const link = S.readLink(l.mfcSideLabel); return link && link.ids.includes(id); });
  // Names first: a condition label on the same side sits outside them.
  mine.sort((a, b) => (a.mfcSideLabel.kind === 'name' ? 0 : 1) - (b.mfcSideLabel.kind === 'name' ? 0 : 1)).forEach(placeSideLabel);
}

/** Before every History step: removes labels whose panels are gone, fills names again, places every label. */
export function refreshSideLabels() {
  if (!canvas || !documentOpen) return;
  for (const label of sideLabels()) {
    const link = S.readLink(label.mfcSideLabel);
    const panels = link ? panelsOf(label) : [];
    if (!link || !panels.length) { if (link) canvas.remove(label); continue; } // a label with no panel left goes; a damaged link stays plain text
    if (link.kind === 'condition' && panels.length !== link.ids.length) label.mfcSideLabel = { ...label.mfcSideLabel, for: panels.map(p => p.mfcId) };
    if (link.kind !== 'name' || label.mfcSideLabel.custom || label.isEditing || !hasChannels(panels[0])) continue;
    if (label.text !== link.text) { label.mfcSideLabel = { ...label.mfcSideLabel, custom: true }; continue; } // the user's own text from now on
    const content = nameContent(panels[0], link.band, !link.shortNames); // a label made before P5-T3 keeps whole names
    if (!content.text) continue;
    if (content.text !== label.text || JSON.stringify(content.styles) !== JSON.stringify(label.styles)) {
      label.set({ text: content.text, styles: content.styles });
      label.mfcSideLabel = { ...label.mfcSideLabel, text: content.text };
    }
  }
  adoptThickness();
  sideLabels().filter(l => l.mfcSideLabel.kind === 'name').forEach(placeSideLabel);
  sideLabels().filter(l => l.mfcSideLabel.kind !== 'name').forEach(placeSideLabel);
}

/** P6-T6a: a band made thicker or thinner since it was placed (its box height, mfcBoxHeight, is no longer
    its thickness) keeps its new thickness, never less than its text; the labels made together with it
    (same `set`) take it too. */
function adoptThickness() {
  const sets = new Map();
  for (const label of sideLabels()) {
    const link = S.readLink(label.mfcSideLabel);
    if (!link || label.group || label.isEditing || !(label.mfcBoxHeight > 0) || Math.abs(label.mfcBoxHeight - link.size) <= 0.5) continue;
    const size = Math.max(1, Math.round(Math.max(label.mfcBoxHeight, label._mfcTextHeight || 0)));
    label.mfcSideLabel = { ...label.mfcSideLabel, size };
    if (typeof link.set === 'string' && link.set && !sets.has(link.set)) sets.set(link.set, size);
  }
  if (!sets.size) return;
  for (const label of sideLabels()) {
    const set = label.mfcSideLabel.set;
    if (typeof set === 'string' && sets.has(set)) label.mfcSideLabel = { ...label.mfcSideLabel, size: sets.get(set) };
  }
}

function makeBox(text, extra) {
  const box = new fabric.Textbox(text, { fontFamily: getPreference('text.fontFamily'), fontSize: getPreference('text.fontSize'),
    textAlign: 'center', originX: 'left', originY: 'top' });
  Object.assign(box, { mfcId: 'txt' + takeId(), mfcType: 'text', mfcVAlign: 'middle', mfcBorderWidth: 0, mfcBorderColor: '#000000' }, extra);
  attachTextListeners(box);
  return box;
}

/** Adds side labels to the panels (default: the selected ones) with the options. One History step.
    Returns the labels made. Labels of the same kind already on these panels are replaced. */
export function addSideLabels(panels = selectedObjects(isPanel), options = sideLabelOptions) {
  const o = S.normalizeOptions(options);
  // The panel's tick boxes (P6-T4): a label not ticked is not added (as a side of "none" before).
  if (!o.nameOn) o.nameSide = 'none';
  if (!o.labelOn) o.labelSide = 'none';
  panels = panels.filter(isPanel);
  if (!panels.length) { MFC_UI.toast('Select the panels first: the labels go against them.'); return []; }
  if (o.nameSide === 'none' && o.labelSide === 'none') { MFC_UI.toast('Tick Channel label, Condition label or both to add labels.'); return []; }
  canvas.discardActiveObject(); // page coordinates for every panel
  const ids = new Set(panels.map(p => p.mfcId)), gap = mmToPx(o.gapMm), made = [];
  const nameSet = 'lbl' + takeId(), conditionSet = 'lbl' + takeId(); // the labels of each kind made together (P6-T6a)
  // Replaced: these panels' names, and condition labels over any of them.
  const old = sideLabels().filter(l => { const link = S.readLink(l.mfcSideLabel); if (!link) return false;
    return link.kind === 'name' ? o.nameSide !== 'none' && ids.has(link.ids[0]) : o.labelSide !== 'none' && link.ids.some(id => ids.has(id)); });
  old.forEach(l => canvas.remove(l));

  // P6-T5: the channel labels added together share one size, the largest that fits every one of them (the
  // default, smaller when a name would not fit); the condition label has its own size, found the same way.
  const base = Math.max(1, getPreference('text.fontSize'));
  let nameSize = base, conditionSize = base;
  const names = [];
  let other = 0; // panels of the other rows showing other channels than the outer row's ("Only the top row")
  if (o.nameSide !== 'none') {
    let named = panels;
    if (o.nameScope === 'outer') {
      const outer = new Set(S.outerLine(panels.map(boxOf), o.nameSide).map(i => panels[i]));
      named = panels.filter(p => outer.has(p));
      const shown = new Set(named.filter(hasChannels).map(p => nameContent(p, o.nameBand).text));
      other = panels.filter(p => !outer.has(p) && hasChannels(p) && !shown.has(nameContent(p, o.nameBand).text)).length;
    }
    for (const panel of named) {
      if (!hasChannels(panel)) continue;
      const content = nameContent(panel, o.nameBand);
      if (!content.text) continue;
      const box = makeBox(content.text, { styles: content.styles, fill: textColourOn(o.nameBand), backgroundColor: S.BANDS[o.nameBand] });
      nameSize = Math.min(nameSize, S.fitFontSize(base, textWidth(content.text, box, base), S.lengthAlong(boxOf(panel), o.nameSide)));
      names.push({ box, panel, text: content.text });
    }
  }
  const conditions = []; // { box, panels }: one for all the panels, or one per row (column) with "One per row" (P6-T6)
  if (o.labelSide !== 'none') {
    const lines = o.labelPer === 'line' ? S.conditionLines(panels.map(boxOf), o.labelSide).map(line => line.map(i => panels[i])) : [];
    const groups = lines.length > 1 ? lines.map((group, i) => ({ group, text: S.lineText(o.labelTexts, i) }))
      : [{ group: panels, text: o.labelText.trim() ? o.labelText : 'Condition' }];
    for (const { group, text } of groups) {
      const box = makeBox(text, { fill: textColourOn(o.labelFill), backgroundColor: S.FILLS[o.labelFill] });
      // The condition labels made together share one size, the largest that fits each along its panels (P6-T5).
      conditionSize = Math.min(conditionSize, S.fitFontSize(base, textWidth(text, box, base), S.lengthAlong(S.unionBox(group.map(boxOf)), o.labelSide)));
      conditions.push({ box, panels: group });
    }
  }
  for (const { box, panel, text } of names) {
    box.set({ fontSize: nameSize });
    box.mfcSideLabel = { kind: 'name', for: panel.mfcId, side: o.nameSide, turn: o.nameTurn, gap, size: S.thicknessFor(nameSize), band: o.nameBand, text, shortNames: true, set: nameSet };
    canvas.add(box); placeSideLabel(box); made.push(box);
  }
  for (const { box: condition, panels: group } of conditions) {
    condition.set({ fontSize: conditionSize });
    if (o.labelBorder) Object.assign(condition, { mfcBorderWidth: Math.max(1, Math.round(conditionSize / 12)), mfcBorderColor: o.labelBorderColor });
    condition.mfcSideLabel = { kind: 'condition', for: group.map(p => p.mfcId), side: o.labelSide, turn: o.labelTurn, gap, size: S.thicknessFor(conditionSize), set: conditionSet };
    canvas.add(condition); placeSideLabel(condition); made.push(condition);
  }
  if (!made.length) { MFC_UI.toast('None of the selected panels shows a channel to name.'); canvas.requestRenderAll(); return made; }
  // The panels stay selected (P6-T6a): a label clicked next is selected on its own.
  canvas.setActiveObject(panels.length > 1 ? new fabric.ActiveSelection(panels, { canvas }) : panels[0]);
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
  if (other) {
    const words = S.scopeWords(o.nameSide);
    MFC_UI.toast(`Channel labels were added to ${words.outerName} only: they name the channels of its images. ${other === 1 ? '1 panel' : `${other} panels`} in the other ${words.line}s ${other === 1 ? 'shows' : 'show'} other channels.`, { kind: 'warning' });
  }
  return made;
}

/** Sets one option of the next side labels. A layout name fills in its sides, bands and turns; any
    other change makes the layout "custom". */
export function setSideLabelOption(key, value) {
  if (key === 'layout') { if (S.PRESETS[value]) Object.assign(sideLabelOptions, S.PRESETS[value]); }
  else if (key in sideLabelOptions) Object.assign(sideLabelOptions, S.normalizeOptions({ ...sideLabelOptions, [key]: value }));
  refreshSideLabelControls();
}
/** Sets the text of the condition label of row (or column) `i`, from the top (the left), for "One per row" (P6-T6). */
export function setLineText(i, text) {
  const texts = sideLabelOptions.labelTexts.slice();
  while (texts.length <= i) texts.push('');
  texts[i] = String(text);
  setSideLabelOption('labelTexts', texts);
}

const CONTROLS = { nameOn: 'label-channel', labelOn: 'label-condition', nameSide: 'side-name-side', nameBand: 'side-name-band', nameTurn: 'side-name-turn', labelSide: 'side-label-side', labelText: 'side-label-text',
  labelFill: 'side-label-fill', labelBorder: 'side-label-border', labelBorderColor: 'side-label-border-color', labelTurn: 'side-label-turn', gapMm: 'side-gap' };

// ---- layout buttons and their previews (PI-T11a) ----
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (name, attrs) => { const el = document.createElementNS(SVG, name); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
/** A layout's example drawn as SVG: 3 channels × 2 conditions of empty placeholder panels with their labels. */
export function layoutPreviewElement(name, scale = 1.6) {
  const p = S.layoutPreview(name);
  if (!p) return null;
  const svg = svgEl('svg', { viewBox: `0 0 ${p.width} ${p.height}`, width: Math.round(p.width * scale), height: Math.round(p.height * scale), 'aria-hidden': 'true', class: 'side-layout-svg' });
  svg.append(svgEl('rect', { x: 0, y: 0, width: p.width, height: p.height, fill: '#ffffff' })); // the page, white in every theme
  for (const it of p.items) {
    if (it.kind === 'panel') { svg.append(svgEl('rect', { x: it.left, y: it.top, width: it.width, height: it.height, fill: '#e3e6eb', stroke: '#8a919c', 'stroke-width': 0.6, 'stroke-dasharray': '2 1.5', 'data-kind': 'panel' })); continue; }
    const turned = Math.abs(it.angle) === 90, w = turned ? it.height : it.width, h = turned ? it.width : it.height;
    const g = svgEl('g', { transform: `rotate(${it.angle} ${it.centerX} ${it.centerY})`, 'data-kind': it.kind });
    if (it.fill || it.border) g.append(svgEl('rect', { x: it.centerX - w / 2, y: it.centerY - h / 2, width: w, height: h, fill: it.fill || 'none', ...(it.border ? { stroke: '#000000', 'stroke-width': 0.6 } : {}) }));
    const text = svgEl('text', { x: it.centerX, y: it.centerY, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 6, 'font-family': 'Liberation Sans, Arial, sans-serif', fill: it.colour });
    text.textContent = it.text;
    g.append(text);
    svg.append(g);
  }
  return svg;
}
/** Shows a layout's example next to its button (on hover or keyboard focus). */
function showLayoutPreview(button) {
  const box = document.getElementById('side-layout-preview'), name = button.dataset.sideLayout, svg = layoutPreviewElement(name);
  if (!box || !svg) return;
  const caption = document.createElement('p');
  caption.className = 'side-layout-caption';
  caption.textContent = S.describeLayout(name);
  box.replaceChildren(svg, caption);
  box.dataset.layout = name;
  box.hidden = false;
  button.setAttribute('aria-describedby', 'side-layout-preview');
  // On the left of the button (the inspector is on the right), else below it; inside the window.
  const r = button.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  let left = r.left - w - 10, top = r.top + r.height / 2 - h / 2;
  if (left < 8) { left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)); top = r.bottom + 6; }
  top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
  box.style.left = `${Math.round(left)}px`; box.style.top = `${Math.round(top)}px`;
}
function hideLayoutPreview() {
  const box = document.getElementById('side-layout-preview');
  if (box) { box.hidden = true; box.replaceChildren(); delete box.dataset.layout; }
  document.querySelectorAll('.side-layout-btn').forEach(b => b.removeAttribute('aria-describedby'));
}

/** Shows the options of the next labels and whether there are panels to label. Each part's settings are
    greyed out while its tick box is off (P6-T4). */
export function refreshSideLabelControls() {
  const buttons = document.querySelectorAll('.side-layout-btn');
  if (!buttons.length) return;
  if (document.getElementById('panel-legend')?.classList.contains('hidden')) hideLayoutPreview(); // the tool was left while an example showed
  const preset = S.presetOf(sideLabelOptions);
  buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sideLayout === preset)));
  document.getElementById('side-layout-custom').textContent = preset === 'custom' ? 'Custom: the options below no longer match one of these layouts.' : '';
  for (const [key, id] of Object.entries(CONTROLS)) {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el && el.type !== 'checkbox' && el.tagName !== 'SELECT') continue;
    if (el.type === 'checkbox') el.checked = sideLabelOptions[key]; else el.value = sideLabelOptions[key];
  }
  const o = sideLabelOptions, words = S.scopeWords(o.nameSide);
  // Which panels get channel labels: the words follow the side ("Only the top row", "Only the last column"…).
  const every = document.getElementById('side-name-scope-every'), outer = document.getElementById('side-name-scope-outer');
  every.checked = o.nameScope === 'every'; outer.checked = o.nameScope === 'outer';
  document.getElementById('side-name-scope-every-text').textContent = words.every;
  document.getElementById('side-name-scope-outer-text').textContent = words.outer;
  const note = document.getElementById('side-name-scope-note');
  note.textContent = `The labels name the channels of ${words.outerName}'s images. If another ${words.line} shows other channels, you are warned.`;
  note.hidden = o.nameScope !== 'outer' || !o.nameOn;
  for (const id of ['side-name-side', 'side-name-band', 'side-name-scope-every', 'side-name-scope-outer']) document.getElementById(id).disabled = !o.nameOn;
  document.getElementById('side-name-turn').disabled = !o.nameOn || !S.isTurned(o.nameSide);
  for (const id of ['side-label-text', 'side-label-side', 'side-label-fill', 'side-label-border']) document.getElementById(id).disabled = !o.labelOn;
  document.getElementById('side-label-border-color').disabled = !o.labelOn || !o.labelBorder;
  document.getElementById('side-label-turn').disabled = !o.labelOn || !S.isTurned(o.labelSide);
  document.querySelectorAll('#panel-legend .label-part').forEach(part => part.classList.toggle('off', !o[part.dataset.part]));
  const panels = canvas ? selectedObjects(isPanel) : [];
  refreshLineTexts(panels);
  const ticked = o.nameOn || o.labelOn;
  document.getElementById('labels-add').disabled = !panels.length || !ticked;
  let status = 'Select the panels to label (a row, a column, or several rows).';
  if (panels.length) {
    const lines = S.linesOf(panels.map(boxOf), o.nameSide).length;
    status = `The labels go against the ${panels.length === 1 ? 'selected panel' : `${panels.length} selected panels`}${lines > 1 ? ` (${lines} ${words.line}s)` : ''}.`;
    if (!ticked) status = 'Tick Channel label, Condition label or both.';
  }
  document.getElementById('labels-status').textContent = status;
}

/** P6-T6: the choice of one condition label for all or one per row (column), and a text field per row of
    the selected panels, top to bottom (left to right), in place of the Text field. */
function refreshLineTexts(panels) {
  const o = sideLabelOptions, words = S.perWords(o.labelSide);
  const lines = panels.length ? S.conditionLines(panels.map(boxOf), o.labelSide).length : 0;
  document.getElementById('side-label-per-title').textContent = words.title;
  document.getElementById('side-label-per-line-text').textContent = words.per;
  const all = document.getElementById('side-label-per-all'), per = document.getElementById('side-label-per-line');
  all.checked = o.labelPer === 'all'; per.checked = o.labelPer === 'line';
  // Greyed out when the condition label is not ticked, or the selected panels make one row.
  all.disabled = per.disabled = !o.labelOn || (panels.length > 0 && lines < 2);
  const fields = o.labelPer === 'line' && lines > 1, box = document.getElementById('side-label-texts');
  document.getElementById('side-label-text').closest('label').hidden = fields;
  box.hidden = !fields && o.labelPer !== 'line';
  const key = `${words.line}:${fields ? lines : 0}`;
  if (box.dataset.lines !== key) {
    const made = [];
    for (let i = 0; fields && i < lines; i++) {
      const label = document.createElement('label'), input = document.createElement('input');
      label.title = `The text of the condition label of ${words.line} ${i + 1} of the selected panels, counted from the ${words.line === 'row' ? 'top' : 'left'}`;
      Object.assign(input, { type: 'text', id: `side-label-text-${i + 1}`, className: 'side-line-text', maxLength: 200 });
      input.dataset.line = String(i);
      input.addEventListener('input', e => setLineText(i, e.target.value));
      label.append(document.createTextNode(words.field(i) + ' '), input);
      made.push(label);
    }
    box.querySelectorAll('label').forEach(l => l.remove());
    box.prepend(...made);
    box.dataset.lines = key;
  }
  for (const input of box.querySelectorAll('input.side-line-text')) {
    if (document.activeElement !== input) input.value = S.lineText(o.labelTexts, Number(input.dataset.line));
    input.disabled = !o.labelOn;
  }
  document.getElementById('side-label-texts-hint').textContent = fields ? `One field per ${words.line} of the selected panels, from ${words.line === 'row' ? 'top to bottom' : 'left to right'}.`
    : `Select panels in two ${words.line}s or more: each ${words.line} then gets its own text field here.`;
}

/** Connects the Panel label controls and the history hook (once, when the editor loads). */
export function installSideLabels() {
  const on = (id, event, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(event, fn); };
  document.querySelectorAll('.side-layout-btn').forEach(button => {
    button.title = S.describeLayout(button.dataset.sideLayout).replace(/^Example with 3 channels and 2 conditions, each condition a (row|column) of panels: /, '');
    button.addEventListener('click', () => setSideLabelOption('layout', button.dataset.sideLayout));
    button.addEventListener('mouseenter', () => showLayoutPreview(button));
    button.addEventListener('focus', () => showLayoutPreview(button));
    button.addEventListener('mouseleave', hideLayoutPreview);
    button.addEventListener('blur', hideLayoutPreview);
    button.addEventListener('keydown', e => { if (e.key === 'Escape') hideLayoutPreview(); });
  });
  for (const [key, id] of Object.entries(CONTROLS)) {
    if (key === 'labelText') on(id, 'input', e => setSideLabelOption(key, e.target.value));
    else if (key === 'gapMm') on(id, 'change', e => setSideLabelOption(key, parseFloat(e.target.value)));
    else on(id, 'change', e => setSideLabelOption(key, e.target.type === 'checkbox' ? e.target.checked : e.target.value));
  }
  for (const id of ['side-name-scope-every', 'side-name-scope-outer']) on(id, 'change', e => { if (e.target.checked) setSideLabelOption('nameScope', e.target.value); });
  for (const id of ['side-label-per-all', 'side-label-per-line']) on(id, 'change', e => { if (e.target.checked) setSideLabelOption('labelPer', e.target.value); });
  on('labels-add', 'click', () => addSideLabels());
  onBeforeHistoryStep(refreshSideLabels);
}
