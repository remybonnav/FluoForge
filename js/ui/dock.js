/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Panels you place yourself (P4-T1). Every Inspector panel has one of three places:
     home   where it was: Properties shows it when the tool or the selection needs it (Layers and History
            are tabs);
     left   kept open on the left, next to the tool rail, whatever is selected: the left side appears and
            widens to fit it (it can also be shown as a column of icons, each opening its panel beside it);
     right  kept open at the top of Properties, whatever is selected.
   A panel moves by dragging its title bar (or a tool from the rail, or the Layers or History tab), with
   the buttons on its title bar, with Alt+← / Alt+→ / Alt+↑ / Alt+↓ / Alt+Backspace on its title, or from
   View ▸ Panels kept open. The places, the order and the widths are remembered in this browser
   (localStorage "fluoforge-panel-layout"); View ▸ Reset panel layout puts every panel back. Named layouts
   (View ▸ Workspace, P7-T9) are js/ui/workspaces.js's.
   Whether a panel is open or reduced to its title stays main.js's (its title button). */

import { icon } from './icons.js';

const STORE = 'fluoforge-panel-layout';
const WIDTHS = { leftWidth: [220, 520], rightWidth: [260, 560] };
const ICONS_WIDTH = 48;
const NAMES = {
  'panel-plot': 'Plot', 'panel-channels': 'Channels', 'panel-crop': 'Crop', 'panel-letters': 'Panel letters', 'panel-grid': 'Grid',
  'panel-scalebar': 'Scale bar', 'panel-legend': 'Panel label', 'panel-annotate': 'Annotate', 'panel-shape': 'Shape', 'panel-path': 'Pen / Path',
  'panel-inset': 'Inset', 'panel-text': 'Text', 'panel-check': 'Check figure', 'panel-layers': 'Layers', 'panel-history': 'History'
};
const PANEL_ICONS = {
  'panel-plot': 'i-plot', 'panel-channels': 'i-channels', 'panel-crop': 'i-crop', 'panel-letters': 'i-letters', 'panel-grid': 'i-grid',
  'panel-scalebar': 'i-scalebar', 'panel-legend': 'i-legend', 'panel-annotate': 'i-arrow', 'panel-shape': 'i-shape', 'panel-path': 'i-pen',
  'panel-inset': 'i-inset', 'panel-text': 'i-text', 'panel-check': 'i-checkfig', 'panel-layers': 'i-layers', 'panel-history': 'i-history'
};
/** The panel of each tool of the rail (dragging the tool moves its panel). */
export const TOOL_PANELS = { crop: 'panel-crop', inset: 'panel-inset', text: 'panel-text', scalebar: 'panel-scalebar', legend: 'panel-legend',
  annotate: 'panel-annotate', shape: 'panel-shape', path: 'panel-path', freehand: 'panel-path' };
const TABS = { 'panel-layers': ['tab-layers', 'inspector-layers'], 'panel-history': ['tab-history', 'inspector-history'] };

const $ = id => document.getElementById(id);
const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));
const name = id => NAMES[id] || id;
/** Every panel that can be kept open, and its name (P4-T2: the command palette lists them). */
export const PANEL_IDS = Object.keys(NAMES);
export const panelName = name;

let layout = defaults(), order = [], installed = false, flyout = null, focusedId = null;

function defaults() { return { left: [], right: [], icons: false, leftWidth: 300, rightWidth: 330 }; }
/** A layout with only what this version knows: known panels, each once, and widths within their limits. */
export function cleanLayout(saved) {
  const out = defaults();
  if (!saved || typeof saved !== 'object') return out;
  const seen = new Set();
  for (const side of ['left', 'right']) out[side] = (Array.isArray(saved[side]) ? saved[side] : []).filter(id => Object.hasOwn(NAMES, id) && !seen.has(id) && seen.add(id));
  out.icons = saved.icons === true;
  for (const [key, range] of Object.entries(WIDTHS)) if (Number.isFinite(saved[key])) out[key] = clamp(saved[key], range);
  return out;
}
function load() {
  try { return cleanLayout(JSON.parse(localStorage.getItem(STORE) || 'null')); }
  catch (_) { return defaults(); } // a damaged layout is replaced by the default one
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(layout)); } catch (_) { /* Preferences are optional. */ } }

/** Where a panel is: 'home', 'left' or 'right'. */
export function panelPlace(id) { return layout.left.includes(id) ? 'left' : layout.right.includes(id) ? 'right' : 'home'; }
/** A copy of the current layout (for the tests and the manual's examples). */
export function panelLayout() { return JSON.parse(JSON.stringify(layout)); }

// ---------------- placing the panels ----------------
/** Puts the panels `ids` in `container`, in that order, moving only those not already in place. */
function placeAll(container, ids) {
  ids.forEach((id, i) => { const el = $(id), at = container.children[i]; if (el && at !== el) container.insertBefore(el, at || null); });
}
function selectTab(tabId, focus = false) {
  for (const tab of document.querySelectorAll('.inspector-tab')) {
    const on = tab.id === tabId;
    tab.setAttribute('aria-selected', String(on)); tab.tabIndex = on ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !on;
  }
  if (focus) $(tabId).focus();
}
const selectedTab = () => document.querySelector('.inspector-tab[aria-selected=true]');

function setAction(button, show, iconName, label) {
  button.hidden = !show;
  button.querySelector('use').setAttribute('href', '#' + iconName);
  button.title = label; button.setAttribute('aria-label', label);
}

function applyWidths() {
  const shown = layout.left.length > 0;
  const root = document.documentElement.style;
  root.setProperty('--left-dock-width', shown ? (layout.icons ? ICONS_WIDTH : layout.leftWidth) + 'px' : '0px');
  root.setProperty('--dock-panel-width', layout.leftWidth + 'px');
  root.setProperty('--inspector-width', layout.rightWidth + 'px');
  $('left-dock-splitter').setAttribute('aria-valuenow', String(layout.leftWidth));
  $('side-panel-splitter').setAttribute('aria-valuenow', String(layout.rightWidth));
}

function render() {
  const active = document.activeElement;
  if (flyout && !(layout.icons && layout.left.includes(flyout))) flyout = null;
  const dock = $('left-dock'), fly = $('dock-flyout');
  placeAll($('left-dock-list'), layout.left.filter(id => id !== flyout));
  placeAll(fly, flyout ? [flyout] : []);
  placeAll($('inspector-pinned'), layout.right);
  placeAll($('inspector-sections'), order.filter(id => panelPlace(id) === 'home' && !TABS[id]));
  for (const [id, [tabId, panelId]] of Object.entries(TABS)) {
    const home = panelPlace(id) === 'home';
    $(tabId).hidden = !home;
    if (home) placeAll($(panelId), [id]);
  }
  if (selectedTab().hidden) selectTab('tab-properties');
  dock.hidden = !layout.left.length;
  dock.classList.toggle('dock-icons-mode', layout.icons);
  document.body.classList.toggle('left-dock-empty', !layout.left.length);
  applyWidths();
  for (const id of order) {
    const panel = $(id), place = panelPlace(id), n = name(id);
    panel.dataset.place = place;
    panel.classList.toggle('panel-kept', place !== 'home');
    panel.classList.toggle('panel-in-tab', place === 'home' && !!TABS[id]);
    const [side, pin, home] = ['side', 'pin', 'home'].map(a => panel.querySelector(`[data-panel-action="${a}"]`));
    setAction(side, true, place === 'left' ? 'i-dock-right' : 'i-dock-left', place === 'left' ? `Move ${n} to the top of Properties (Alt+→)` : `Keep ${n} open on the left (Alt+←)`);
    setAction(pin, place === 'home', 'i-pin', `Keep ${n} open at the top of Properties (Alt+→)`);
    setAction(home, place !== 'home', 'i-close', TABS[id] ? `Put ${n} back in its tab (Alt+Backspace)` : `Put ${n} back: Properties shows it when it is needed (Alt+Backspace)`);
  }
  renderIcons();
  if (flyout) {
    fly.hidden = false; fly.setAttribute('aria-label', name(flyout));
    const at = $('left-dock-icons').querySelector(`[data-panel="${flyout}"]`).getBoundingClientRect(), d = dock.getBoundingClientRect();
    fly.style.left = Math.round(d.right + 6) + 'px';
    fly.style.top = Math.round(Math.max(d.top, Math.min(at.top - 6, innerHeight - fly.offsetHeight - 10))) + 'px';
  } else fly.hidden = true;
  const iconsToggle = $('left-dock-icons-toggle'), iconsLabel = layout.icons ? 'Show the panels kept open on the left in full' : 'Show this side as icons (the canvas gets the room)';
  iconsToggle.setAttribute('aria-pressed', String(layout.icons)); iconsToggle.title = iconsLabel; iconsToggle.setAttribute('aria-label', iconsLabel);
  iconsToggle.querySelector('use').setAttribute('href', layout.icons ? '#i-expand' : '#i-reduce');
  for (const button of document.querySelectorAll('.tool-btn[data-tool]')) {
    const id = TOOL_PANELS[button.dataset.tool];
    button.classList.toggle('tool-kept', !!id && panelPlace(id) !== 'home');
  }
  renderViewMenu();
  refreshKeptNote();
  if (active && active !== document.activeElement && active.isConnected && active.getClientRects().length) active.focus({ preventScroll: true });
}

function renderIcons() {
  const box = $('left-dock-icons');
  box.replaceChildren(...(layout.icons ? layout.left : []).map(id => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'icon-btn dock-icon'; b.dataset.panel = id;
    b.title = `${name(id)}, kept open on the left: click to open it, drag it to move it`;
    b.setAttribute('aria-label', name(id)); b.setAttribute('aria-expanded', String(flyout === id)); b.setAttribute('aria-controls', 'dock-flyout');
    b.classList.toggle('panel-focused-icon', focusedId === id);
    b.append(icon(PANEL_ICONS[id]));
    b.addEventListener('click', () => {
      flyout = flyout === id ? null : id; render();
      if (flyout) { MFC_UI.setPanelExpanded($(id), true, false); $(id).querySelector('.panel-toggle').focus(); } // opened beside its icon: shown in full
    });
    b.addEventListener('pointerdown', e => pointerStart(e, id));
    b.addEventListener('keydown', e => keyMove(e, id));
    return b;
  }));
}

function renderViewMenu() {
  const box = $('view-panels'), heading = $('menu-panels-heading');
  box.replaceChildren(heading, ...order.map(id => {
    const place = panelPlace(id), item = document.createElement('button');
    item.type = 'button'; item.setAttribute('role', 'menuitemcheckbox'); item.setAttribute('aria-checked', String(place !== 'home'));
    item.dataset.panel = id;
    item.title = place === 'home' ? `Keep ${name(id)} open on the left` : `Put ${name(id)} back`;
    const suffix = document.createElement('span'); suffix.className = 'menu-suffix';
    suffix.textContent = place === 'left' ? 'left' : place === 'right' ? 'Properties' : '';
    item.append(icon('i-check', 'icon menu-check'), document.createTextNode(name(id)), suffix);
    item.addEventListener('click', () => movePanel(id, place === 'home' ? 'left' : 'home'));
    return item;
  }));
  const icons = $('view-dock-icons');
  icons.setAttribute('aria-checked', String(layout.icons));
}

// ---------------- moving ----------------
/** Moves panel `id` to `place` ('home', 'left' or 'right'), at `index` in that side's list (default: last). */
export function movePanel(id, place, index = null) {
  if (!$(id) || !NAMES[id] || !['home', 'left', 'right'].includes(place)) return;
  const before = panelPlace(id);
  layout.left = layout.left.filter(x => x !== id); layout.right = layout.right.filter(x => x !== id);
  if (place !== 'home') { const list = layout[place]; list.splice(index == null ? list.length : Math.max(0, Math.min(index, list.length)), 0, id); }
  save(); render();
  if (place !== before && typeof MFC_UI !== 'undefined') {
    const n = name(id);
    MFC_UI.toast(place === 'left' ? `${n} is kept open on the left.` : place === 'right' ? `${n} is kept open at the top of Properties.` :
      TABS[id] ? `${n} is back in its tab.` : `${n} is back in Properties, shown when it is needed.`);
  }
  if ($(id).getClientRects().length) flash(id);
  if (MFC.hasDocument) MFC.refreshSelectionBar(); // its hint says where the tool's options are
}
function flash(id) { const el = $(id); el.classList.remove('panel-flash'); void el.offsetWidth; el.classList.add('panel-flash'); }

/** Alt+← left, Alt+→ top of Properties, Alt+↑/↓ one place up or down, Alt+Backspace back where it was. */
function keyMove(event, id) {
  if (!event.altKey || event.ctrlKey || event.metaKey) return;
  const place = panelPlace(id);
  if (event.key === 'ArrowLeft') { if (place !== 'left') movePanel(id, 'left'); }
  else if (event.key === 'ArrowRight') { if (place !== 'right') movePanel(id, 'right'); }
  else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { if (place !== 'home') movePanel(id, place, layout[place].indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)); }
  else if (event.key === 'Backspace') { if (place !== 'home') movePanel(id, 'home'); }
  else return;
  event.preventDefault();
  focusPanelTitle(id);
}
/** Keyboard focus after a move: the panel's title, or its tab, or its icon on the left. */
function focusPanelTitle(id) {
  const place = panelPlace(id), panel = $(id);
  if (place === 'home' && TABS[id]) $(TABS[id][0]).focus();
  else if (place === 'left' && layout.icons && flyout !== id) $('left-dock-icons').querySelector(`[data-panel="${id}"]`)?.focus();
  else if (panel.getClientRects().length) panel.querySelector('.panel-toggle').focus();
  else $('tab-properties').focus();
}

/** Shows where panel `id` is (its tab, or its flyout when the left side shows icons), for an explicit request. */
export function showPanel(id) {
  const place = panelPlace(id);
  if (place === 'left') { if (layout.icons && flyout !== id) { flyout = id; render(); } return; }
  selectTab(place === 'home' && TABS[id] ? TABS[id][0] : 'tab-properties');
}

/** The section that has the focus changed (main.js): Properties says so when it is kept open on the left. */
export function dockFocusChanged(id) {
  focusedId = id;
  refreshKeptNote();
  for (const b of $('left-dock-icons').children) b.classList.toggle('panel-focused-icon', b.dataset.panel === id);
}
function refreshKeptNote() {
  const note = $('inspector-kept-note'), left = focusedId && panelPlace(focusedId) === 'left';
  note.classList.toggle('hidden', !left);
  if (left) $('inspector-kept-text').textContent = `${name(focusedId)} is kept open on the left.`;
}

// ---------------- drag and drop (pointer events: mouse, pen or touch) ----------------
let drag = null, ghost = null, line = null, swallowClick = false;
function pointerStart(event, id, fromRail = false) {
  if (event.button !== 0 || !MFC.hasDocument) return;
  drag = { id, fromRail, x: event.clientX, y: event.clientY, started: false, target: null };
}
const within = (el, x, y) => { const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
/** Whether (x, y) is on `el` where it can be seen: a zone scrolled out of its scrolling parent does not count. */
const inside = (el, x, y) => {
  if (!el || el.hidden || !el.getClientRects().length || !within(el, x, y)) return false;
  const scroller = el.parentElement && el.parentElement.closest('.inspector-tabpanel, .dock-list');
  return !scroller || within(scroller, x, y);
};
function clearMarks() { document.querySelectorAll('.drop-over').forEach(el => el.classList.remove('drop-over')); line?.remove(); line = null; }
function findTarget(x, y) {
  clearMarks();
  let target = null;
  const rail = $('tool-rail'), dock = $('left-dock'), drop = $('left-dock-drop');
  if (!(drag.fromRail && inside(rail, x, y))) {
    const leftArea = layout.left.length ? dock : drop;
    if (inside(leftArea, x, y) || inside(rail, x, y))
      target = { place: 'left', list: layout.left.length && !layout.icons ? $('left-dock-list') : null, mark: inside(rail, x, y) ? rail : leftArea };
  }
  if (!target && inside($('inspector-pinned'), x, y)) target = { place: 'right', list: $('inspector-pinned'), mark: $('inspector-pinned') };
  else if (!target && inside($('side-panel'), x, y)) target = { place: 'home', mark: $('inspector-sections') };
  if (!target) return null;
  target.mark.classList.add('drop-over');
  if (target.list) {
    const kids = [...target.list.children].filter(c => c.classList.contains('panel') && c.id !== drag.id);
    let i = kids.findIndex(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
    if (i < 0) i = kids.length;
    target.index = i;
    const box = target.list.getBoundingClientRect();
    const top = !kids.length ? box.top + 8 : i < kids.length ? kids[i].getBoundingClientRect().top - 6 : kids[kids.length - 1].getBoundingClientRect().bottom + 3;
    line = document.createElement('div'); line.className = 'drop-line';
    line.style.left = Math.round(box.left + 8) + 'px'; line.style.width = Math.round(box.width - 16) + 'px'; line.style.top = Math.round(top) + 'px';
    document.body.append(line);
  }
  return target;
}
function onPointerMove(event) {
  if (!drag) return;
  if (!drag.started) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.started = true;
    flyout = null;
    selectTab('tab-properties'); // its top is where a panel is kept open in the Inspector
    document.body.classList.add('panel-dragging');
    $(drag.id).classList.add('drag-source');
    ghost = document.createElement('div'); ghost.className = 'drag-ghost'; ghost.setAttribute('aria-hidden', 'true');
    ghost.append(icon(PANEL_ICONS[drag.id], 'icon icon-small'), document.createTextNode(name(drag.id)));
    document.body.append(ghost);
    render();
  }
  ghost.style.left = (event.clientX + 14) + 'px'; ghost.style.top = (event.clientY + 10) + 'px';
  // Near the top or the bottom of Properties or of the left side, the list scrolls (to reach its top, for example).
  for (const scroller of [$('inspector-properties'), $('left-dock-list')]) {
    if (!scroller.getClientRects().length) continue;
    const r = scroller.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right) continue;
    if (event.clientY < r.top + 28 && event.clientY > r.top - 60) scroller.scrollTop -= 16;
    else if (event.clientY > r.bottom - 28 && event.clientY < r.bottom + 60) scroller.scrollTop += 16;
  }
  drag.target = findTarget(event.clientX, event.clientY);
}
function endDrag(drop) {
  const d = drag; drag = null;
  if (!d || !d.started) return;
  // The click that ends a drag is not a click on the title (which would reduce the panel) or on the tool;
  // a tool barely moved and dropped back on the rail stays a click on the tool.
  swallowClick = !(d.fromRail && !d.target);
  setTimeout(() => { swallowClick = false; });
  document.body.classList.remove('panel-dragging');
  ghost?.remove(); ghost = null; clearMarks();
  $(d.id).classList.remove('drag-source');
  if (drop && d.target) movePanel(d.id, d.target.place, d.target.index); else render();
}

// ---------------- the widths ----------------
function splitter(el, key, sign) {
  el.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    try { el.setPointerCapture(event.pointerId); } catch (_) { /* A synthetic event has no pointer to capture. */ }
    document.body.classList.add('panel-resizing');
    const x0 = event.clientX, w0 = layout[key];
    const move = e => { layout[key] = clamp(w0 + sign * (e.clientX - x0), WIDTHS[key]); applyWidths(); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); document.body.classList.remove('panel-resizing'); save(); render(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  el.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    layout[key] = clamp(layout[key] + sign * (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 64 : 16), WIDTHS[key]);
    applyWidths(); save();
  });
  el.setAttribute('aria-valuemin', String(WIDTHS[key][0])); el.setAttribute('aria-valuemax', String(WIDTHS[key][1]));
}

// ---------------- set-up ----------------
/** Adds the title-bar buttons, the drag handles, the tabs and the left side. Called once by main.js after the panels are built. */
export function installDock() {
  if (installed) return;
  installed = true;
  layout = load();
  order = [...$('inspector-sections').querySelectorAll(':scope > .panel'), $('panel-layers'), $('panel-history')].map(p => p.id).filter(id => NAMES[id]);
  for (const id of order) {
    const panel = $(id), head = panel.querySelector('.panel-head'), toggle = panel.querySelector('.panel-toggle');
    head.prepend(icon('i-grip', 'icon panel-grip'));
    toggle.prepend(icon(PANEL_ICONS[id], 'icon icon-small panel-icon'));
    const actions = document.createElement('span'); actions.className = 'panel-actions';
    for (const action of ['side', 'pin', 'home']) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'icon-btn panel-act'; b.dataset.panelAction = action;
      b.append(icon('i-dock-left'));
      b.addEventListener('click', () => {
        const place = panelPlace(id);
        if (action === 'side') movePanel(id, place === 'left' ? 'right' : 'left');
        else if (action === 'pin') movePanel(id, 'right', 0);
        else movePanel(id, 'home');
        focusPanelTitle(id);
      });
      actions.append(b);
    }
    head.append(actions);
    head.addEventListener('pointerdown', e => { if (!e.target.closest('.panel-actions')) pointerStart(e, id); });
    toggle.addEventListener('keydown', e => keyMove(e, id));
  }
  // Tabs: click or ← → (Home, End); Layers and History can be dragged away like a title bar.
  const tabs = () => [...document.querySelectorAll('.inspector-tab')].filter(t => !t.hidden);
  for (const tab of document.querySelectorAll('.inspector-tab')) {
    tab.addEventListener('click', () => selectTab(tab.id));
    tab.addEventListener('keydown', e => {
      const list = tabs(), i = list.indexOf(tab);
      if (tab.dataset.panel && e.altKey) { keyMove(e, tab.dataset.panel); return; }
      const next = e.key === 'ArrowRight' ? list[(i + 1) % list.length] : e.key === 'ArrowLeft' ? list[(i - 1 + list.length) % list.length] :
        e.key === 'Home' ? list[0] : e.key === 'End' ? list[list.length - 1] : null;
      if (next) { e.preventDefault(); selectTab(next.id, true); }
    });
    if (tab.dataset.panel) tab.addEventListener('pointerdown', e => pointerStart(e, tab.dataset.panel));
  }
  // The rail: drag a tool to move its panel; a keyboard tooltip (the mouse gets each tool's title).
  for (const button of document.querySelectorAll('.tool-btn[data-tool]')) {
    const tip = document.createElement('span'); tip.className = 'tool-tip'; tip.setAttribute('aria-hidden', 'true'); tip.textContent = button.title;
    button.append(tip);
    const id = TOOL_PANELS[button.dataset.tool];
    if (id) button.addEventListener('pointerdown', e => pointerStart(e, id, true));
  }
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', () => endDrag(true));
  document.addEventListener('pointercancel', () => endDrag(false));
  document.addEventListener('click', e => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (drag?.started) { e.preventDefault(); endDrag(false); return; }
    if (flyout && $('dock-flyout').contains(document.activeElement)) { e.preventDefault(); const id = flyout; flyout = null; render(); $('left-dock-icons').querySelector(`[data-panel="${id}"]`)?.focus(); }
  });
  document.addEventListener('pointerdown', e => {
    if (flyout && !e.target.closest('#dock-flyout, #left-dock-icons, .menu-list, .modal-backdrop, .lut-popover, .color-palette')) { flyout = null; render(); }
  }, true);
  // The left side's buttons, the View menu's, the note in Properties.
  $('left-dock-collapse').addEventListener('click', () => {
    const panels = layout.left.map($), open = panels.some(p => !p.querySelector('.panel-body').hidden);
    panels.forEach(p => MFC_UI.setPanelExpanded(p, !open));
  });
  const toggleIcons = () => { layout.icons = !layout.icons; flyout = null; save(); render(); };
  $('left-dock-icons-toggle').addEventListener('click', () => { toggleIcons(); $('left-dock-icons-toggle').focus(); });
  $('view-dock-icons').addEventListener('click', toggleIcons);
  $('view-reset-panels').addEventListener('click', resetPanelLayout);
  $('inspector-kept-show').addEventListener('click', () => {
    const id = focusedId; if (!id) return;
    showPanel(id);
    MFC_UI.setPanelExpanded($(id), true);
    $(id).scrollIntoView({ block: 'nearest' }); flash(id);
    $(id).querySelector('.panel-toggle').focus();
  });
  splitter($('left-dock-splitter'), 'leftWidth', 1);
  splitter($('side-panel-splitter'), 'rightWidth', -1);
  // Rulers and badges follow the canvas area when the sides change width.
  let pending = false;
  new ResizeObserver(() => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; window.dispatchEvent(new Event('resize')); }); }).observe($('canvas-wrap'));
  render();
}

/** Puts every panel where `saved` says (a workspace). */
export function applyPanelLayout(saved) { layout = cleanLayout(saved); flyout = null; save(); render(); }

/** View ▸ Reset panel layout, and the Default workspace: every panel back where it was, unfolded, the default widths. */
export function resetPanelLayout() {
  applyPanelLayout(null);
  if (typeof MFC_UI !== 'undefined') {
    for (const id of order) MFC_UI.setPanelExpanded($(id), true);
    MFC_UI.toast('Default workspace: every panel is back where it was, unfolded.');
  }
  document.dispatchEvent(new CustomEvent('mfc:panels-reset')); // js/ui/workspaces.js: Default is the workspace in use
}

// main.js builds the panels, then asks for them to be placed; it also says which one has the focus and
// which one was asked for (Grid, Letters, Review…, or a tool chosen). Page events keep MFC's API as it was (P1-T3).
document.addEventListener('mfc:panels-built', installDock);
document.addEventListener('mfc:panel-focus', event => dockFocusChanged(event.detail));
document.addEventListener('mfc:show-panel', event => showPanel(event.detail));
document.addEventListener('mfc:show-tool-panel', event => showPanel(event.detail)); // a tool was chosen (P7-T1)
