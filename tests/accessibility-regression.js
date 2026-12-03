/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Accessibility (P4-T7): roles and labels on toolbars, tabs, dialogs and the layers list; focus kept in dialogs.
   - Toolbars: each is named; the tool rail is a vertical toolbar; the arrows, Home and End move between buttons
     (and do not nudge the selected object); fields inside a toolbar keep their arrows.
   - Tabs: the Inspector's tabs, their panels and the arrow keys.
   - Dialogs: About, Document properties, Preferences, Export, Versions and Saving are dialogs with a name; the focus
     goes in, Tab and Shift+Tab go round, focus put outside comes back in, and it returns to the opener on closing.
   - Layers list: a named list of items; the name is a button that selects the layer (marked current) and keeps the
     keyboard focus; every icon button names its layer and state; ↑ ↓ Home End move between names, without nudging.
   The system's dark/light and reduced-motion settings are checked by tests/system-preferences.mjs (headless step). */
async function runAccessibilityRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const key = (el, k, extra = {}) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }); el.dispatchEvent(e); return e; };
  const nameOf = el => {
    const label = el.getAttribute('aria-label');
    if (label) return label.trim();
    const ids = el.getAttribute('aria-labelledby');
    return ids ? ids.split(/\s+/).map(id => ($(id) || {}).textContent || '').join(' ').trim() : '';
  };
  const usable = root => [...root.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [tabindex]')]
    .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
  window.focus();

  await MFC_PROJECT.createProject({ name: 'Accessibility', width: 1200, height: 800, unit: 'px', dpi: 300 });
  await frame();
  const boxes = ['First', 'Second', 'Third'].map((text, i) => {
    const t = new fabric.Textbox(text, { left: 60 + i * 300, top: 100, width: 200, fontSize: 40 });
    canvas.add(t); MFC.attachTextListeners(t); return t;
  });
  canvas.discardActiveObject(); MFC.pushHistory(); MFC.refreshLayersPanel(); await frame();

  // ---- toolbars ----
  const toolbars = [...document.querySelectorAll('[role=toolbar]')];
  assert('Every toolbar has a name', toolbars.length >= 4 && toolbars.every(t => nameOf(t)), toolbars.map(t => t.id || t.className).join(', '));
  const rail = $('tool-rail');
  assert('The tool rail is a vertical toolbar named Tools, each tool a named toggle button',
    rail.getAttribute('role') === 'toolbar' && rail.getAttribute('aria-orientation') === 'vertical' && nameOf(rail) === 'Tools' &&
    [...rail.querySelectorAll('.tool-btn')].every(b => b.getAttribute('aria-label') && ['true', 'false'].includes(b.getAttribute('aria-pressed'))));
  const tools = usable(rail);
  tools[0].focus(); key(tools[0], 'ArrowDown');
  assert('↓ in the tool rail goes to the next tool', document.activeElement === tools[1]);
  key(document.activeElement, 'ArrowUp'); key(document.activeElement, 'ArrowUp');
  assert('↑ goes back, and from the first tool to the last', document.activeElement === tools[tools.length - 1]);
  key(document.activeElement, 'Home');
  assert('Home goes to the first tool', document.activeElement === tools[0]);
  const quick = document.querySelector('.quick-bar'), quickButtons = usable(quick).filter(el => el.tagName === 'BUTTON');
  quickButtons[0].focus(); key(quickButtons[0], 'ArrowRight');
  assert('→ in the quick bar goes to its next button', document.activeElement === quickButtons[1]);
  key(document.activeElement, 'End');
  assert('End goes to its last button', document.activeElement === quickButtons[quickButtons.length - 1]);
  key(document.activeElement, 'ArrowRight');
  assert('→ on the last button goes round to the first', document.activeElement === quickButtons[0]);
  canvas.setActiveObject(boxes[0]); canvas.requestRenderAll(); await frame();
  const left0 = boxes[0].left;
  tools[0].focus(); const moved = key(tools[0], 'ArrowDown'); await frame();
  assert('An arrow in a toolbar moves the focus, not the selected object', moved.defaultPrevented && boxes[0].left === left0 && document.activeElement === tools[1]);
  const field = [...document.querySelectorAll('[role=toolbar] input, [role=toolbar] select')].find(el => el.getClientRects().length && !el.disabled);
  if (field) {
    field.focus(); const kept = key(field, 'ArrowRight');
    assert('A field inside a toolbar keeps its arrow keys', !kept.defaultPrevented && document.activeElement === field);
  }
  canvas.discardActiveObject(); await frame();

  // ---- tabs ----
  const tablist = document.querySelector('[role=tablist]'), tabs = [...tablist.querySelectorAll('[role=tab]')].filter(t => !t.hidden);
  const panelOf = tab => $(tab.getAttribute('aria-controls'));
  assert('The Inspector tabs: a named tab list; each tab controls a tab panel named by it',
    nameOf(tablist) === 'Inspector' && tabs.length === 3 && tabs.every(t => panelOf(t) && panelOf(t).getAttribute('role') === 'tabpanel' && panelOf(t).getAttribute('aria-labelledby') === t.id));
  const tabState = () => tabs.map(t => `${t.getAttribute('aria-selected')}/${t.tabIndex}/${panelOf(t).hidden}`).join(' ');
  assert('One tab is selected and in the Tab order; the others are reached with the arrows', tabs.filter(t => t.getAttribute('aria-selected') === 'true').length === 1 &&
    tabs.every(t => (t.getAttribute('aria-selected') === 'true') === (t.tabIndex === 0)), tabState());
  tabs[0].click(); tabs[0].focus(); key(tabs[0], 'ArrowRight'); await frame();
  assert('→ selects the next tab and shows only its panel', tabs[1].getAttribute('aria-selected') === 'true' && document.activeElement === tabs[1] &&
    !panelOf(tabs[1]).hidden && panelOf(tabs[0]).hidden && panelOf(tabs[2]).hidden, tabState());
  key(document.activeElement, 'Home'); await frame();
  assert('Home goes back to the first tab', tabs[0].getAttribute('aria-selected') === 'true' && document.activeElement === tabs[0]);

  // ---- dialogs ----
  const opener = $('brand-about');
  const modal = () => { const all = [...document.querySelectorAll('.modal-backdrop')].filter(b => !b.hidden && b.getClientRects().length); return all[all.length - 1] || null; };
  const dialogs = [
    { name: 'About', open: () => opener.click(), close: () => $('about-close').click() },
    { name: 'Document properties', open: () => MFC_UI.openDocumentSettings(), close: () => MFC_UI.closeDocumentSettings() },
    { name: 'Preferences', open: () => $('btn-preferences').click(), close: () => key(document.activeElement, 'Escape') },
    // Opened from the Export menu, it gives the focus back to that menu.
    { name: 'Export', open: async () => (await import(new URL('js/ui/export-dialog.js', document.baseURI).href)).showExportDialog(), close: () => key(document.activeElement, 'Escape'), returnTo: () => $('btn-export') },
    { name: 'Project versions', open: () => MFC_PROJECT.showVersions(), close: () => [...modal().querySelectorAll('button')].find(b => b.textContent === 'Close').click() },
    { name: 'Saving', open: () => MFC_UI.showSavingDialog('Saving…'), close: () => MFC_UI.hideSavingDialog(), noControls: true }
  ];
  for (const d of dialogs) {
    opener.focus();
    await d.open(); await frame(); await frame();
    const backdrop = modal();
    const dialog = backdrop && (backdrop.querySelector('[role=dialog], [role=alertdialog]') || backdrop);
    assert(`${d.name}: a modal dialog with a name`, !!dialog && ['dialog', 'alertdialog'].includes(dialog.getAttribute('role')) && dialog.getAttribute('aria-modal') === 'true' && nameOf(dialog).length > 2,
      dialog && `${dialog.getAttribute('role')} ${dialog.getAttribute('aria-modal')} "${nameOf(dialog)}"`);
    assert(`${d.name}: the focus is in the dialog when it opens`, dialog.contains(document.activeElement), document.activeElement && (document.activeElement.id || document.activeElement.tagName));
    if (d.noControls) {
      key(document.activeElement, 'Tab');
      assert(`${d.name}: with no control, Tab keeps the focus on the dialog`, dialog.contains(document.activeElement));
    } else {
      const items = usable(dialog), first = items[0], last = items[items.length - 1];
      last.focus(); key(last, 'Tab');
      assert(`${d.name}: Tab on the last control goes round to the first`, document.activeElement === first, `${items.length} controls`);
      key(first, 'Tab', { shiftKey: true });
      assert(`${d.name}: Shift+Tab on the first control goes round to the last`, document.activeElement === last);
    }
    await d.close(); await frame(); await frame();
    assert(`${d.name}: closed, the focus returns to the control that opened it`, !modal() && document.activeElement === (d.returnTo ? d.returnTo() : opener),
      document.activeElement && (document.activeElement.id || document.activeElement.tagName));
  }
  // Focus moved outside an open dialog (a click on the page behind it, a script) comes back with the next Tab.
  opener.focus(); MFC_PROJECT.showVersions(); await frame(); await frame();
  $('canvas-wrap').focus();
  key(document.activeElement, 'Tab');
  assert('A Tab with the focus outside an open dialog brings it back into the dialog', modal() && modal().contains(document.activeElement));
  [...modal().querySelectorAll('button')].find(b => b.textContent === 'Close').click(); await frame();
  assert('The dialogs that had no role now have one: Versions and Saving are named by their title and message',
    checks.includes('Project versions: a modal dialog with a name') && checks.includes('Saving: a modal dialog with a name'));

  // ---- layers list ----
  $('tab-layers').click(); await frame();
  const list = $('layers-list');
  let rows = [...list.querySelectorAll('.layer-row')];
  assert('The layers list is a named list of items, front-most first', list.getAttribute('role') === 'list' && /Layers/.test(nameOf(list)) && rows.length === 3 &&
    rows.every(r => r.getAttribute('role') === 'listitem') && rows[0].querySelector('.layer-name').textContent === 'Text: "Third"');
  assert('Each layer\'s name is a button', rows.every(r => r.querySelector('.layer-name').tagName === 'BUTTON' && r.querySelector('.layer-name').type === 'button'));
  const second = rows[1], label = second.querySelector('.layer-name').textContent;
  assert('Every icon button names its layer, and its pressed state says whether the layer is hidden or locked',
    nameOf(second.querySelector('.layer-eye')) === 'Hidden: ' + label && second.querySelector('.layer-eye').getAttribute('aria-pressed') === 'false' &&
    nameOf(second.querySelector('.layer-lock')) === 'Locked: ' + label && nameOf(second.querySelector('.layer-position-lock')) === 'Position and size locked: ' + label &&
    nameOf(second.querySelector('.layer-up')) === 'Move forward: ' + label && nameOf(second.querySelector('.layer-down')) === 'Move backward: ' + label);
  const nameButton = second.querySelector('.layer-name');
  nameButton.focus(); nameButton.click(); await frame(); await frame();
  rows = [...list.querySelectorAll('.layer-row')];
  const current = rows[1].querySelector('.layer-name');
  assert('Pressing a layer\'s name selects it; the list marks it current and keeps the focus on it',
    canvas.getActiveObject() === boxes[1] && current.getAttribute('aria-current') === 'true' && document.activeElement === current &&
    rows.filter(r => r.querySelector('[aria-current=true]')).length === 1);
  const left1 = boxes[1].left;
  const down = key(current, 'ArrowDown'); await frame();
  assert('↓ moves to the next layer\'s name, without nudging the selected object', down.defaultPrevented && document.activeElement === rows[2].querySelector('.layer-name') && boxes[1].left === left1);
  key(document.activeElement, 'Home');
  assert('Home goes to the first name', document.activeElement === rows[0].querySelector('.layer-name'));
  key(document.activeElement, 'End');
  assert('End goes to the last name', document.activeElement === rows[2].querySelector('.layer-name'));
  const eye = rows[2].querySelector('.layer-eye');
  eye.focus(); eye.click(); await frame(); await frame();
  const eyeAfter = [...list.querySelectorAll('.layer-row')][2].querySelector('.layer-eye');
  assert('Hiding a layer with its eye button: pressed, and the focus stays on that button', eyeAfter.getAttribute('aria-pressed') === 'true' && document.activeElement === eyeAfter && boxes[0].visible === false);
  eyeAfter.click(); await frame();
  $('tab-properties').click(); await frame();

  // ---- reduced motion, declared for the first start ----
  const motionRules = [...document.styleSheets].flatMap(sheet => { try { return [...sheet.cssRules]; } catch (_) { return []; } })
    .filter(rule => rule.media && /prefers-reduced-motion:\s*reduce/.test(rule.media.mediaText));
  assert('The stylesheet stops animations and transitions when the system asks for less motion', motionRules.some(rule => [...rule.cssRules].some(r => /^\*/.test(r.selectorText) &&
    /0s/.test(r.style.getPropertyValue('transition-duration')) && /0s/.test(r.style.getPropertyValue('animation-duration')))));
  return checks;
}
