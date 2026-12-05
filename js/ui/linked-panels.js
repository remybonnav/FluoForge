/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Seeing which images are linked (PI-T10). An image can be linked to others in three ways:
   - a comparison group (`mfcCompareGroup`, js/image/comparison.js): range, LUT and gamma shared;
   - a quick figure or a series montage (`mfcMontageGroup`, js/image/montage.js, series.js): views of one image;
   - insets (`mfcIsInset`, `mfcInsetSourceId`, js/tools/inset.js): a source image and its inset views.
   While a panel is selected, every image of its groups gets a dashed outline (drawn over the canvas, like
   snap guides: never part of the figure or of an export) and a small chain badge whose tooltip names the group.
   The Layers panel names them too (js/ui/layers.js).
   P5-T8: each group shown has its own colour (LINK_COLOURS: amber first, so one group looks as before), kept
   while it is shown; with two or more groups shown, each badge (and the group's chain in Layers) also carries
   the group's number, so colour is never the only cue. An image in two groups gets two outlines and two badges. */

import { canvas, registry } from '../core/state.js';
import { allImages, groupLabel, groupMembers, groupOf, montageMembers, montageOf, onComparisonChange } from '../image/comparison.js';
import { LAYER_ICONS } from './layers.js';

/** The groups' colours, in the order they are given out (P5-T8). From the Okabe–Ito colour-blind-safe set (amber
    for its orange): told apart with deuteranopia, protanopia and tritanopia, and from the selection's blue; seen on
    white and dark pages (tests/linked-panels-regression.js). Black text reads on each. */
export const LINK_COLOURS = [
  { value: '#f0a020', name: 'amber' }, { value: '#009e73', name: 'green' }, { value: '#cc79a7', name: 'pink' }, { value: '#d55e00', name: 'vermilion' }
];
export const LINK_OUTLINE = LINK_COLOURS[0].value; // amber: unlike the selection's accent blue, seen on white and dark pages
const KIND_ORDER = ['comparison', 'montage', 'series', 'insets'];
const slots = new Map(); // group key → its slot (colour and number), kept while the group is shown

/**
 * The look of each group shown now: Map key → { number (1, 2…), colour, colourName, several }. A group keeps its
 * slot while it stays shown; groups newly shown take the lowest free slots in a fixed order (by kind, then id),
 * not in the order of selection. `several`: two or more groups are shown, so badges carry their number.
 */
export function groupStyles(groups = linkedHighlight().groups) {
  const shown = new Set(groups.map(g => g.key));
  for (const key of [...slots.keys()]) if (!shown.has(key)) slots.delete(key);
  const used = new Set(slots.values());
  const fresh = groups.filter(g => !slots.has(g.key))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.key.localeCompare(b.key, undefined, { numeric: true }));
  for (const g of fresh) { let slot = 0; while (used.has(slot)) slot++; slots.set(g.key, slot); used.add(slot); }
  const several = groups.length > 1;
  return new Map(groups.map(g => {
    const slot = slots.get(g.key), c = LINK_COLOURS[slot % LINK_COLOURS.length];
    return [g.key, { number: slot + 1, colour: c.value, colourName: c.name, several }];
  }));
}
/** How a group is named with its colour, for tooltips: ", group 2, outlined in green" (nothing for a lone group). */
export const styleText = style => (style && style.several ? `, group ${style.number}, outlined in ${style.colourName}` : '');
/** A number tag in the group's colour (badges and the Layers panel), or null for a lone group. */
export function groupTag(style) {
  if (!style || !style.several) return null;
  const tag = document.createElement('span');
  tag.className = 'link-tag'; tag.textContent = String(style.number);
  tag.style.backgroundColor = style.colour; tag.setAttribute('aria-hidden', 'true');
  return tag;
}
/** An image's box on the page. Its full transform includes the selection or group it is in: inside a selection
    of several, getBoundingRect gives coordinates relative to the selection (PI-T10b: the badges went to the corner). */
function pageBox(o) {
  const m = o.calcTransformMatrix(), d = o._getNonTransformedDimensions(), w = d.x / 2, h = d.y / 2;
  return fabric.util.makeBoundingBoxFromPoints([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), m)));
}
const fileOf = img => (img && registry[img.mfcId] && registry[img.mfcId].rawImage.fileName) || (img && img.mfcFileName) || 'an image';

/** The link groups of `obj`: [{ key, kind: 'comparison' | 'montage' | 'series' | 'insets', name, members: [images] }]. */
export function linkedGroupsOf(obj) {
  if (!obj) return [];
  const groups = [];
  const images = allImages();
  const byId = id => images.find(o => o.mfcId === id) || null;
  if (obj.mfcType === 'mfcImage') {
    const compare = groupOf(obj);
    if (compare != null) groups.push({ key: 'comparison:' + compare, kind: 'comparison', name: groupLabel(compare), members: groupMembers(compare) });
    const montage = montageOf(obj);
    if (montage) {
      const members = montageMembers(montage), series = members.some(m => m.mfcSeries && typeof m.mfcSeries === 'object');
      groups.push({ key: 'montage:' + montage, kind: series ? 'series' : 'montage', name: (series ? 'Series montage of ' : 'Quick figure of ') + fileOf(members[0] || obj), members });
    }
  }
  // Insets: from the inset view, its outline or its source image.
  const source = obj.mfcIsInset || obj.mfcType === 'insetContour' ? byId(obj.mfcInsetSourceId) : obj.mfcType === 'mfcImage' ? obj : null;
  if (source) {
    const insets = images.filter(o => o.mfcIsInset && o.mfcInsetSourceId === source.mfcId);
    if (insets.length) groups.push({ key: 'insets:' + source.mfcId, kind: 'insets', name: 'Insets of ' + fileOf(source), members: [source, ...insets] });
  }
  return groups;
}

/** What the current selection highlights: { groups, members (a Set of images), selected (a Set) }. */
export function linkedHighlight() {
  const active = canvas && canvas.getActiveObject();
  const selected = !active ? [] : active.type === 'activeSelection' ? active.getObjects() : [active];
  const groups = new Map();
  selected.forEach(o => linkedGroupsOf(o).forEach(g => groups.set(g.key, g)));
  const members = new Set();
  groups.forEach(g => g.members.forEach(m => members.add(m)));
  return { groups: [...groups.values()], members, selected: new Set(selected) };
}

/** The groups of `m` among those shown, by slot: [{ group, style }]. */
const groupsOfMember = (m, groups, styles) => groups.filter(g => g.members.includes(m)).map(g => ({ group: g, style: styles.get(g.key) }))
  .sort((a, b) => a.style.number - b.style.number);

/** Draws the outlines (canvas 'after:render'), and places the badges. */
export function drawLinkHighlight(ctx) {
  const { groups, members, selected } = linkedHighlight();
  const styles = groupStyles(groups);
  placeBadges(groups, members, styles);
  if (!members.size) return;
  // Document → canvas pixels: the zoom and pan, then the screen's pixel ratio (Windows display scaling,
  // browser zoom), by which Fabric sizes the canvas (PI-T10a: without it the outlines shrank by that ratio).
  const vpt = canvas.viewportTransform, r = canvas.getRetinaScaling();
  ctx.save();
  ctx.setTransform(vpt[0] * r, vpt[1] * r, vpt[2] * r, vpt[3] * r, vpt[4] * r, vpt[5] * r);
  ctx.lineWidth = 2 / vpt[0]; ctx.setLineDash([6 / vpt[0], 4 / vpt[0]]);
  members.forEach(m => {
    if (selected.has(m) || !m.visible || !m.canvas) return; // the selection has its own border
    const b = pageBox(m);
    groupsOfMember(m, groups, styles).forEach(({ style }, i) => { // an image in two groups: one outline in each colour, nested
      const pad = (3 + 4 * i) / vpt[0];
      ctx.strokeStyle = style.colour;
      ctx.strokeRect(b.left - pad, b.top - pad, b.width + 2 * pad, b.height + 2 * pad);
    });
  });
  ctx.restore();
}

// ---- badges: small DOM elements over the canvas, so they have a tooltip and follow the theme ----
let layer = null;
function badgeLayer() {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'link-badges';
  layer.setAttribute('aria-hidden', 'false');
  canvas.wrapperEl.append(layer);
  return layer;
}
/** A badge passes the mouse on to the canvas: it only shows its tooltip. */
function passThrough(badge) {
  for (const type of ['mousedown', 'dblclick', 'contextmenu', 'wheel']) badge.addEventListener(type, event => {
    event.preventDefault(); event.stopPropagation();
    const Copy = type === 'wheel' ? WheelEvent : MouseEvent;
    canvas.upperCanvasEl.dispatchEvent(new Copy(type, event));
  });
}
/** One badge per image and group shown (P5-T8: an image in two groups has two, side by side), in the group's colour. */
function placeBadges(groups, members, styles) {
  const host = badgeLayer();
  const k = canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth() || 1, vpt = canvas.viewportTransform;
  const wanted = [...members].filter(m => m.visible !== false && m.canvas)
    .flatMap(m => groupsOfMember(m, groups, styles).map((entry, j) => ({ m, j, ...entry })));
  while (host.children.length > wanted.length) host.lastChild.remove();
  wanted.forEach(({ m, j, group: g, style }, i) => {
    let badge = host.children[i];
    if (!badge) { badge = document.createElement('span'); badge.className = 'link-badge'; badge.setAttribute('role', 'img'); badge.innerHTML = LAYER_ICONS.chain; passThrough(badge); host.append(badge); }
    const title = `${m.mfcFileName || 'Image'}: linked in ${g.name} (${g.members.length} images)${styleText(style)}`;
    if (badge.title !== title) { badge.title = title; badge.setAttribute('aria-label', title); }
    badge.dataset.id = m.mfcId; badge.dataset.group = g.key;
    badge.style.borderColor = style.colour;
    const number = style.several ? String(style.number) : '', tag = badge.querySelector('.link-tag');
    if ((tag ? tag.textContent : '') !== number || (tag && tag.style.backgroundColor !== badge.style.borderColor)) {
      if (tag) tag.remove();
      const fresh = groupTag(style); if (fresh) badge.append(fresh);
    }
    const b = pageBox(m);
    const right = (b.left + b.width) * vpt[0] + vpt[4], top = b.top * vpt[3] + vpt[5];
    badge.style.left = Math.round((right - 30 - 26 * j) * k) + 'px'; // inside the top-right corner, clear of the resize handle
    badge.style.top = Math.round((top + 10) * k) + 'px';
  });
}
onComparisonChange(() => { if (canvas) canvas.requestRenderAll(); }); // linked or unlinked: the highlight changes

/** Removes every badge (a new or closed document). */
export function clearLinkBadges() { if (layer) layer.replaceChildren(); }
