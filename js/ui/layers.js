/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Layers panel: one row per object with visibility, both locks and order, plus grouping and ungrouping. */

import { pushHistory } from '../core/history.js';
import { sendPagesToBack } from '../core/pages.js';
import { canvas, isHelper, takeId } from '../core/state.js';
import { scaleBarProps } from '../tools/scalebar.js';
import { shapeName } from '../tools/shape-kinds.js';
import { settleLinesInSelection } from '../tools/line.js';
import { applyLockState, applySelectionLock, refuseLocked, setPositionLock } from './locks.js';
import { refreshSelectionBar } from './selection-bar.js';
import { divergedChannels, groupLabel, groupMembers, groupOf, matchGroup, onComparisonChange } from '../image/comparison.js';
import { groupStyles, groupTag, linkedGroupsOf, styleText } from './linked-panels.js';
import { icon } from './icons.js';

let shownStyles = new Map(); // the colour and number of each link group shown on the canvas (P5-T8)

// ---- layers panel ----
export function layerLabel(o) {
  const base = baseLayerLabel(o);
  return o.clipPath ? base + ' · cropped to shape' : base;
}
export function baseLayerLabel(o) {
  if (o.mfcType === 'mfcImage') {
    const name = o.mfcFileName || 'Image';
    return name + (o.mfcIsInset && !/\(inset\)$/.test(name) ? ' (inset)' : '');
  }
  if (o.mfcType === 'mfcVector') return (o.mfcFileName || 'Plot') + ' (vector)';
  if (o.type === 'textbox') {
    const t = (o.text || '').replace(/\n/g, ' ').trim();
    return 'Text: "' + (t.length > 18 ? t.slice(0, 18) + '…' : t || '(empty)') + '"';
  }
  if (o.mfcType === 'shape') return o.mfcShapeKind === 'path' ? 'Path' : (shapeName(o) ? shapeName(o)[0].toUpperCase() + shapeName(o).slice(1) : 'Shape');
  if (o.mfcType === 'scalebar') { const um = scaleBarProps(o).lengthUm; return 'Scale bar' + (um != null ? ' · ' + um + ' µm' : ''); }
  if (o.mfcType === 'insetContour') return 'Inset outline';
  if (o.mfcType === 'calibrationBar') return 'Calibration bar';
  if (o.mfcType === 'layoutGrid' && o.mfcGrid) return `Grid (${o.mfcGrid.rows} × ${o.mfcGrid.cols})`;
  if (o.mfcType === 'imageFrame') return 'Empty frame';
  if (o.type === 'group') return 'Group';
  return o.type ? (o.type[0].toUpperCase() + o.type.slice(1)) : 'Object';
}

export const LAYER_ICONS = {
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.9 17.9A10 10 0 0 1 12 19c-7 0-11-7-11-7a18.5 18.5 0 0 1 5.1-5.9"/><path d="M9.9 4.2A9 9 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.2 3.2"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>',
  chain: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  position: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="4"/></svg>'
};
export function layerObjects() { return canvas.getObjects().filter(o => !isHelper(o)); }

const rowObjects = new WeakMap(); // each row of the list → its object

export function refreshLayersPanel() {
  const listEl = document.getElementById('layers-list');
  if (!listEl) return;
  const objs = layerObjects();
  const activeIds = new Set((canvas.getActiveObjects ? canvas.getActiveObjects() : []).map(o => o.mfcId));
  const scrollTop = listEl.scrollTop;
  shownStyles = groupStyles();

  if (!objs.length) {
    listEl.removeAttribute('role');
    listEl.innerHTML = '<p class="hint">No objects on the canvas yet.</p>';
    return;
  }
  // A list for screen readers (P4-T7): one item per object, front-most first; ↑ and ↓ move between the names.
  listEl.setAttribute('role', 'list');
  listEl.setAttribute('aria-label', 'Layers, front-most first');

  // The list is drawn again after each change: keep the keyboard on the same button of the same layer.
  const active = document.activeElement, focusedRow = listEl.contains(active) && active.closest('.layer-row');
  const keep = focusedRow ? { object: rowObjects.get(focusedRow), cls: [...active.classList].find(c => c.startsWith('layer-') && c !== 'layer-icon') } : null;
  const selectedObjects = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
  // Top of the list = front-most (matches the usual layers-panel convention), so
  // reverse the canvas's back-to-front stacking order for display.
  listEl.innerHTML = '';
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i];
    const hidden = o.visible === false, locked = !!o.mfcLocked, fixed = !!o.mfcPositionLocked;
    const row = document.createElement('div');
    const selected = selectedObjects.includes(o), label = layerLabel(o);
    row.className = 'layer-row' + (activeIds.has(o.mfcId) ? ' active' : '') + (hidden ? ' layer-hidden' : '') + (locked ? ' layer-locked' : '');
    row.setAttribute('role', 'listitem');
    rowObjects.set(row, o);
    row.innerHTML = `
        <button type="button" class="layer-eye layer-icon ${hidden ? 'off' : ''}" data-state="${hidden ? 'hidden' : 'visible'}" aria-pressed="${hidden}" title="${hidden ? 'Hidden — click to show' : 'Visible — click to hide'}">${hidden ? LAYER_ICONS.eyeOff : LAYER_ICONS.eye}</button>
        <button type="button" class="layer-lock layer-icon ${locked ? 'on' : 'off'}" data-state="${locked ? 'locked' : 'unlocked'}" aria-pressed="${locked}" title="${locked ? 'Layer locked (nothing can be changed) — click to unlock' : 'Lock layer (blocks selecting, moving and editing)'}">${locked ? LAYER_ICONS.lock : LAYER_ICONS.unlock}</button>
        <button type="button" class="layer-position-lock layer-icon ${fixed ? 'on' : 'off'}" data-state="${fixed ? 'locked' : 'unlocked'}" aria-pressed="${fixed}" title="${fixed ? 'Position/size locked — click to unlock' : 'Lock position and size (channels and styles stay editable)'}">${LAYER_ICONS.position}</button>
        <button type="button" class="layer-name"></button>
        <button type="button" class="layer-up layer-icon" title="Move forward"><svg class="icon icon-small" aria-hidden="true"><use href="#i-up"/></svg></button>
        <button type="button" class="layer-down layer-icon" title="Move backward"><svg class="icon icon-small" aria-hidden="true"><use href="#i-chevron"/></svg></button>
      `;
    // Each button says which layer it acts on; the pressed state says whether it is hidden or locked.
    const named = (cls, text) => row.querySelector(cls).setAttribute('aria-label', text + ' ' + label);
    named('.layer-eye', 'Hidden:'); named('.layer-lock', 'Locked:'); named('.layer-position-lock', 'Position and size locked:');
    named('.layer-up', 'Move forward:'); named('.layer-down', 'Move backward:');
    const name = row.querySelector('.layer-name');
    name.textContent = label; name.title = 'Select ' + label;
    if (selected) name.setAttribute('aria-current', 'true');
    name.addEventListener('keydown', event => moveAmongNames(event, listEl, name));
    const group = groupOf(o);
    if (group != null) name.after(...comparisonMarks(o, group));
    // Quick figure, series and inset links are named too (PI-T10).
    linkedGroupsOf(o).filter(g => g.kind !== 'comparison').reverse().forEach(g => name.after(...linkMark(g)));
    name.addEventListener('click', () => selectLayer(o));
    row.querySelector('.layer-eye').addEventListener('click', (e) => { e.stopPropagation(); toggleLayerVisibility(o); });
    row.querySelector('.layer-lock').addEventListener('click', (e) => { e.stopPropagation(); toggleLayerLock(o); });
    row.querySelector('.layer-position-lock').addEventListener('click', (e) => { e.stopPropagation(); toggleLayerPositionLock(o); });
    row.querySelector('.layer-up').addEventListener('click', (e) => { e.stopPropagation(); moveLayer(o, 'up'); });
    row.querySelector('.layer-down').addEventListener('click', (e) => { e.stopPropagation(); moveLayer(o, 'down'); });
    listEl.appendChild(row);
  }
  listEl.scrollTop = scrollTop;
  if (keep && keep.cls) {
    const row = [...listEl.querySelectorAll('.layer-row')].find(r => rowObjects.get(r) === keep.object);
    const target = row && row.querySelector('.' + keep.cls);
    if (target) target.focus({ preventScroll: true });
  }
}

/** ↑ and ↓ (Home, End) move the focus from one layer's name to the next. */
function moveAmongNames(event, listEl, name) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const names = [...listEl.querySelectorAll('.layer-name')], i = names.indexOf(name);
  const next = event.key === 'ArrowDown' ? names[i + 1] : event.key === 'ArrowUp' ? names[i - 1] : event.key === 'Home' ? names[0] : event.key === 'End' ? names[names.length - 1] : undefined;
  if (next === undefined) return;
  event.preventDefault(); event.stopPropagation(); // not a nudge of the selection
  if (next) next.focus();
}

/** P5-T8: while two or more groups are shown on the canvas, a group's chain is followed by its number in its colour. */
function withGroupTag(chain, key) {
  const style = shownStyles.get(key), tag = groupTag(style);
  if (!tag) return [chain];
  chain.title += styleText(style); chain.setAttribute('aria-label', chain.title);
  chain.dataset.group = key;
  return [chain, tag];
}
/** The chain icon of a quick figure, series or inset link, naming the group. */
function linkMark(g) {
  const chain = document.createElement('span');
  chain.className = 'layer-chain layer-icon on';
  chain.setAttribute('role', 'img');
  chain.innerHTML = LAYER_ICONS.chain;
  chain.title = g.name + ' (' + g.members.length + ' images)' + (g.kind === 'insets' ? ': each inset shows part of the source image' : ': views of one image, linked in range, LUT, gamma, invert and crop');
  chain.setAttribute('aria-label', chain.title);
  chain.dataset.link = g.kind;
  return withGroupTag(chain, g.key);
}
/** The chain icon of a comparison group member, and a warning badge when the group's settings differ. */
function comparisonMarks(o, id) {
  const members = groupMembers(id), diverged = divergedChannels(id);
  const chain = document.createElement('span');
  chain.className = 'layer-chain layer-icon on';
  chain.setAttribute('role', 'img');
  chain.innerHTML = LAYER_ICONS.chain;
  chain.title = groupLabel(id) + ' (' + members.length + ' images): range, LUT and gamma are linked';
  chain.setAttribute('aria-label', chain.title);
  const marks = withGroupTag(chain, 'comparison:' + id);
  if (!diverged.length) return marks;
  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = 'layer-diverged';
  badge.append(icon('i-warning', 'icon icon-small')); // the sprite's warning sign (no Unicode glyph as an icon, P4-T1)
  badge.title = 'The images of ' + groupLabel(id) + ' have different settings on channel' + (diverged.length > 1 ? 's ' : ' ') +
    diverged.map(i => i + 1).join(', ') + '. Click to match the group to ' + (o.mfcFileName || 'this image') + '.';
  badge.setAttribute('aria-label', badge.title);
  badge.addEventListener('click', e => { e.stopPropagation(); matchGroup(o); });
  return [...marks, badge];
}
onComparisonChange(() => refreshLayersPanel());

export function selectLayer(o) {
  if (o.mfcLocked) { MFC_UI.toast('This layer is locked — unlock it first to select it.'); return; }
  if (o.visible === false) { MFC_UI.toast('This layer is hidden — show it first to select it.'); return; }
  canvas.discardActiveObject();
  canvas.setActiveObject(o);
  canvas.requestRenderAll();
}

/** Drops o from the current selection (if it is part of it) — used before hiding or locking it. */
export function releaseFromSelection(o) {
  if (o.isEditing) o.exitEditing();
  if (canvas.getActiveObjects().includes(o)) canvas.discardActiveObject();
}

export function toggleLayerVisibility(o) {
  o.visible = o.visible === false;
  if (!o.visible) releaseFromSelection(o);
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}

export function setAllLayersVisible(visible) {
  const objs = layerObjects();
  if (!objs.length) return;
  if (!visible) canvas.discardActiveObject();
  objs.forEach(o => { o.visible = visible; });
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}

export function toggleLayerLock(o) {
  o.mfcLocked = !o.mfcLocked;
  if (o.mfcLocked) releaseFromSelection(o);
  applyLockState(o);
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}

export function toggleLayerPositionLock(o) {
  setPositionLock(o, !o.mfcPositionLocked);
  applySelectionLock();
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
  refreshSelectionBar();
}

/** direction: 'up' (toward front, one step) or 'down' (toward back, one step). */
export function moveLayer(o, direction) {
  if (direction === 'up') canvas.bringForward(o);
  else canvas.sendBackwards(o);
  sendPagesToBack(); // the page backgrounds must always stay behind everything
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}

/** edge: 'front' or 'back': moves the object (or every object of a multi-selection) above or below all the others, in one History step. */
export function moveLayerToEdge(o, edge) {
  if (edge === 'front') canvas.bringToFront(o);
  else canvas.sendToBack(o);
  sendPagesToBack(); // the page backgrounds must always stay behind everything
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}

/**
 * Bundles the current multi-selection into a real, persistent fabric.Group (Ctrl+G).
 * Note: while grouped, the individual images/text/shapes inside are no longer top-level
 * canvas objects, so their type-specific panels (Channels, Text, Scale Bar reference
 * list, Inset tool) can't reach them — same as every other design tool, ungroup
 * (Ctrl+Shift+G) first to edit an object's own properties.
 */
export function groupSelection() {
  const active = canvas.getActiveObject();
  if (!active || active.type !== 'activeSelection' || active.size() < 2) {
    MFC_UI.toast('Select 2 or more objects to group.');
    return;
  }
  // A group can be moved as a whole, which would carry position-locked members with it.
  if (refuseLocked(active, 'grouped')) return;
  const group = active.toGroup(); // Fabric's own, well-tested ActiveSelection -> Group conversion
  group.mfcId = 'grp' + takeId();
  group.mfcType = 'group';
  group.set({ cornerStyle: 'circle', transparentCorners: false, cornerColor: '#5b8cff', borderColor: '#5b8cff' });
  applyLockState(group); // a group holding a scale bar is not resized by hand (P5-T9a)
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}

/** Inverse of groupSelection (Ctrl+Shift+G) — dissolves the group and re-selects its former children as a normal multi-selection. Each child's own mfcId/mfcType/channel-registry linkage is untouched by this, since Fabric's toActiveSelection() only reparents objects, never rewrites their properties. */
export function ungroupSelection() {
  const active = canvas.getActiveObject();
  if (!active || active.type !== 'group') {
    MFC_UI.toast('Select a group to ungroup.');
    return;
  }
  active.toActiveSelection();
  settleLinesInSelection(canvas.getActiveObject()); // a line the group resized is two clean points again (P7-T4)
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
}
