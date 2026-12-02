/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P4-T2: keyboard, command palette and right-click menu, from one action registry.
   - The registry (js/core/actions.js, js/ui/commands.js) is what the menus show: every menu item names an
     action and shows its label and shortcut; the right-click menu shows the same shortcuts.
   - The new shortcuts: Ctrl+S, Ctrl+Shift+S, Ctrl+E, Ctrl+A (the page in view), Ctrl+] Ctrl+[ (with Shift:
     to the front, to the back), Ctrl+0 (fit page), Ctrl+1 (100 %); Space-drag and middle-button pan with any
     tool; Tab and Shift+Tab from object to object once the canvas has the focus, and out of it after the last.
     Not while typing in a field, except Ctrl+,.
   - The command palette (Ctrl+K): every command with its menu and shortcut, filtered by typing, ↑ ↓ Enter
     Esc, greyed when it cannot run. The shortcut sheet (?): every shortcut and gesture, by menu.
   - The right-click menu on objects: copy and paste display settings, replace image, lock, order, group,
     crop to shape, image info. */
async function runShortcutsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const A = await import(new URL('js/core/actions.js', document.baseURI).href);
  const P = await import(new URL('js/ui/palette.js', document.baseURI).href);
  const H = await import(new URL('js/tools/hand.js', document.baseURI).href);
  const canvas = MFC.getCanvas(), wrap = $('canvas-wrap');
  /** A keydown as the browser sends it, on the focused element (or the window); returns whether it was taken (default prevented). */
  const press = (key, mods = {}, target = document.activeElement && document.activeElement !== document.body ? document.activeElement : window) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const pointer = (target, type, x, y, button = 0) => {
    const event = new PointerEvent(type, { clientX: x, clientY: y, button, buttons: type === 'pointerup' ? 0 : button === 1 ? 4 : 1, bubbles: true, cancelable: true, pointerId: 9, isPrimary: true });
    target.dispatchEvent(event); return event;
  };
  const rect = (fill, left, top, extra = {}) => { const r = new fabric.Rect({ left, top, width: 80, height: 60, fill, mfcType: 'shape', mfcId: 'k' + Math.random().toString(36).slice(2), ...extra }); canvas.add(r); return r; };
  const index = o => canvas.getObjects().indexOf(o);
  const saved = MFC_PROJECT.saveProject;
  try {
    await MFC_PROJECT.createProject({ name: 'Shortcuts', width: 1000, height: 700, unit: 'px', dpi: 300, pages: 2 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    const png = (color, name) => new Promise(r => { const c = document.createElement('canvas'); c.width = 120; c.height = 90; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 120, 90); c.toBlob(b => r(new File([b], name, { type: 'image/png' })), 'image/png'); });
    await MFC.importFiles([await png('#c33', 'keys.png')]);
    await MFC_TIFF.whenIdle(); await frame();
    const image = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
    image.set({ left: 40, top: 40 }); image.setCoords();
    const red = rect('#e33', 300, 60), green = rect('#3a3', 420, 60), blue = rect('#33e', 540, 60);
    const locked = rect('#999', 660, 60, { mfcLocked: true, selectable: false, evented: false });
    const onPage2 = rect('#f90', 100, 700 + 120 + 50); // page 2 starts 120 px under page 1
    canvas.discardActiveObject(); canvas.requestRenderAll(); MFC.setTool('select'); MFC.pushHistory(); await frame();
    document.activeElement?.blur();

    // ================= One registry: the menus show it =================
    const items = [...document.querySelectorAll('.menu-list [data-action]')];
    const wrong = items.filter(item => {
      const a = A.actionById(item.dataset.action);
      return !a || item.querySelector('.menu-label')?.textContent !== A.labelOf(a, {}) || (item.dataset.shortcut || '') !== A.shortcutText(a) ||
        (A.shortcutText(a) && !item.getAttribute('aria-keyshortcuts'));
    });
    assert('Every item of the menus names an action of the registry and shows its label and shortcut from there', items.length >= 90 && !wrong.length, wrong.map(i => i.dataset.action).join());
    const missing = A.allActions().filter(a => a.control && a.category && !$(a.control));
    assert('Every command standing for a control names one that exists', !missing.length, missing.map(a => a.id).join());
    const shown = id => document.querySelector(`.menu-list [data-action="${id}"]`);
    assert('The new commands are in the menus with their shortcuts: Edit ▸ Select all on the page, View ▸ Fit page and Actual size, Arrange ▸ the stacking order, View ▸ Command palette and Keyboard shortcuts',
      shown('edit.select-all').dataset.shortcut === 'Ctrl+A' && shown('view.fit-page').dataset.shortcut === 'Ctrl+0' && shown('view.actual-size').dataset.shortcut === 'Ctrl+1' &&
      shown('bring-forward').dataset.shortcut === 'Ctrl+]' && shown('send-backward').dataset.shortcut === 'Ctrl+[' && shown('bring-to-front').dataset.shortcut === 'Ctrl+Shift+]' &&
      shown('send-to-back').dataset.shortcut === 'Ctrl+Shift+[' && shown('file.save-as').dataset.shortcut === 'Ctrl+Shift+S' && shown('export.dialog').dataset.shortcut === 'Ctrl+E' &&
      shown('view.palette').dataset.shortcut === 'Ctrl+K' && shown('view.shortcuts').dataset.shortcut === '?');
    const dupKeys = new Map(), clash = [];
    for (const a of A.allActions().filter(x => x.keys && !x.gesture && x.dispatch !== false))
      for (const k of a.keys) { if (dupKeys.has(k) && dupKeys.get(k) !== a.id && A.actionById(dupKeys.get(k)).category && a.category) clash.push(`${k}: ${dupKeys.get(k)} / ${a.id}`); dupKeys.set(k, a.id); }
    assert('No two commands share a shortcut', !clash.length, clash.join(' | '));

    // ================= The new shortcuts =================
    const calls = [];
    MFC_PROJECT.saveProject = as => { calls.push(as); };
    const ctrlS = press('s', { ctrlKey: true }), ctrlShiftS = press('S', { ctrlKey: true, shiftKey: true });
    assert('Ctrl+S saves, Ctrl+Shift+S saves as (the browser does not get them)', ctrlS && ctrlShiftS && calls.join() === 'false,true', calls.join());
    MFC_PROJECT.saveProject = saved;
    press('e', { ctrlKey: true });
    for (let i = 0; i < 50 && !document.querySelector('.export-modal'); i++) await new Promise(r => setTimeout(r, 10));
    assert('Ctrl+E opens the Export dialog', !!document.querySelector('.export-modal'));
    document.querySelector('.export-modal').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await frame();
    document.activeElement?.blur();
    MFC.scrollToPage(0); await frame();
    press('a', { ctrlKey: true });
    const selected = canvas.getActiveObjects();
    assert('Ctrl+A selects every object of the page in view, not the locked one nor those on another page', selected.length === 4 &&
      [image, red, green, blue].every(o => selected.includes(o)) && !selected.includes(locked) && !selected.includes(onPage2), selected.length);
    canvas.discardActiveObject(); canvas.setActiveObject(green); canvas.requestRenderAll();
    const at = index(green);
    press(']', { ctrlKey: true, code: 'BracketRight' });
    assert('Ctrl+] brings the selection one step forward', index(green) === at + 1, `${at} → ${index(green)}`);
    press('[', { ctrlKey: true, code: 'BracketLeft' });
    assert('Ctrl+[ sends it one step back', index(green) === at, index(green));
    press('}', { ctrlKey: true, shiftKey: true, code: 'BracketRight' });
    assert('Ctrl+Shift+] brings it to the front (whatever character Shift makes)', index(green) === canvas.getObjects().length - 1);
    press('{', { ctrlKey: true, shiftKey: true, code: 'BracketLeft' });
    const behind = canvas.getObjects().slice(0, index(green));
    assert('Ctrl+Shift+[ sends it to the back, the page staying behind', behind.every(o => MFC.isHelper(o)), behind.map(o => o.mfcType || o.type).join());
    MFC.setZoom(0.3); canvas.discardActiveObject();
    press('0', { ctrlKey: true });
    const z = MFC.getZoomLevel(), wr = wrap.getBoundingClientRect();
    assert('Ctrl+0 fits the page in view: as large as fits, with a margin', Math.abs(Math.min(wrap.clientWidth / 1000, wrap.clientHeight / 700) * 0.92 - z) < 0.01, z);
    const page = MFC.pageBounds(0), k = canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth(), v = canvas.viewportTransform;
    const pl = canvas.upperCanvasEl.getBoundingClientRect().left + (page.left * v[0] + v[4]) * k, pr = pl + page.width * v[0] * k;
    assert('…and centred', Math.abs((pl + pr) / 2 - (wr.left + wr.width / 2)) < 3, `${pl} ${pr} ${wr.left} ${wr.width}`);
    press('1', { ctrlKey: true });
    assert('Ctrl+1 zooms to 100 %', MFC.getZoomLevel() === 1);
    MFC.setZoom(0.5); press('0');
    assert('0 alone still zooms to 100 %', MFC.getZoomLevel() === 1);
    const field = $('obj-x'); canvas.setActiveObject(red); MFC.refreshSelectionBar(); field.focus();
    const typed = press('a', { ctrlKey: true }, field);
    assert('While typing in a field, Ctrl+A stays the field\'s (select its text)', !typed && canvas.getActiveObject() === red);
    field.blur();

    // ================= Tab from object to object =================
    canvas.discardActiveObject(); document.activeElement?.blur();
    const bodyTab = press('Tab');
    assert('Tab with the focus elsewhere moves the keyboard focus, as usual (no object selected)', !bodyTab && !canvas.getActiveObject());
    pointer(canvas.upperCanvasEl, 'pointerdown', 5, 5); pointer(canvas.upperCanvasEl, 'pointerup', 5, 5);
    assert('A click on the canvas gives it the keyboard focus', document.activeElement === wrap && wrap.tabIndex === 0 && /Tab/.test(wrap.getAttribute('aria-label')));
    const order = MFC.getCanvas().getObjects().filter(o => !MFC.isHelper(o)).reverse().filter(o => o.visible !== false && !o.mfcLocked);
    const seen = [];
    for (let i = 0; i < order.length; i++) { const took = press('Tab'); seen.push(took && canvas.getActiveObject()); }
    assert('Tab selects each object in turn, in the Layers panel\'s order (front first), skipping the locked one', seen.every((o, i) => o === order[i]), seen.length);
    assert('Shift+Tab goes back one', press('Tab', { shiftKey: true }) && canvas.getActiveObject() === order[order.length - 2]);
    press('Tab');
    const out = press('Tab');
    assert('Tab after the last object deselects and lets the focus leave the canvas (no keyboard trap)', !out && !canvas.getActiveObject());
    MFC.setTool('shape'); wrap.focus();
    assert('Tab from a drawing tool goes back to selecting', press('Tab') && MFC.currentTool === 'select' && canvas.getActiveObject() === order[0]);
    canvas.discardActiveObject();

    // ================= Panning with Space or the middle button =================
    MFC.setZoom(4); await frame();
    MFC.setTool('shape'); wrap.focus();
    const count = canvas.getObjects().length;
    wrap.scrollLeft = 400; wrap.scrollTop = 400;
    const r = wrap.getBoundingClientRect(), cx = r.left + 300, cy = r.top + 300;
    const spaceDown = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true });
    wrap.dispatchEvent(spaceDown);
    assert('Space held down with the Shape tool: the Hand, the page does not scroll by itself', spaceDown.defaultPrevented && H.spacePanning() && canvas.skipTargetFind);
    const down = pointer(canvas.upperCanvasEl, 'pointerdown', cx, cy);
    const mouse = new MouseEvent('mousedown', { clientX: cx, clientY: cy, button: 0, bubbles: true, cancelable: true }); canvas.upperCanvasEl.dispatchEvent(mouse);
    pointer(canvas.upperCanvasEl, 'pointermove', cx - 100, cy - 60); pointer(canvas.upperCanvasEl, 'pointerup', cx - 100, cy - 60);
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mouseup', { clientX: cx - 100, clientY: cy - 60, button: 0, bubbles: true, cancelable: true }));
    assert('Space-drag scrolls the page by the drag, and no shape is drawn (the press never reaches the tool)', down.defaultPrevented && mouse.defaultPrevented &&
      wrap.scrollLeft === 500 && wrap.scrollTop === 460 && canvas.getObjects().length === count, `${wrap.scrollLeft},${wrap.scrollTop}`);
    wrap.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
    assert('Letting Space go gives the Shape tool back', !H.spacePanning() && !canvas.skipTargetFind && MFC.currentTool === 'shape');
    MFC.setTool('select'); canvas.setActiveObject(red); canvas.requestRenderAll();
    const before = [red.left, red.top];
    pointer(canvas.upperCanvasEl, 'pointerdown', cx, cy, 1);
    const middle = new MouseEvent('mousedown', { clientX: cx, clientY: cy, button: 1, bubbles: true, cancelable: true }); canvas.upperCanvasEl.dispatchEvent(middle);
    pointer(canvas.upperCanvasEl, 'pointermove', cx + 80, cy + 40, 1); pointer(canvas.upperCanvasEl, 'pointerup', cx + 80, cy + 40, 1);
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mouseup', { button: 1, bubbles: true, cancelable: true }));
    const aux = new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }); canvas.upperCanvasEl.dispatchEvent(aux);
    assert('The middle button pans with any tool, without changing the selection or moving anything (no middle-click paste)', wrap.scrollLeft === 420 && wrap.scrollTop === 420 &&
      canvas.getActiveObject() === red && red.left === before[0] && red.top === before[1] && middle.defaultPrevented && aux.defaultPrevented, `${wrap.scrollLeft},${wrap.scrollTop}`);
    field.focus();
    const typedSpace = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }); field.dispatchEvent(typedSpace);
    assert('Space in a field is a space, not the Hand', !typedSpace.defaultPrevented && !H.spacePanning());
    field.blur(); MFC.zoomReset(); await frame();

    // ================= Command palette =================
    document.activeElement?.blur(); canvas.setActiveObject(red); canvas.requestRenderAll();
    assert('Ctrl+K opens the command palette', press('k', { ctrlKey: true }) && !!document.querySelector('.palette-modal'));
    const dialog = document.querySelector('.palette-modal'), input = $('palette-input'), options = () => [...dialog.querySelectorAll('[role=option]')];
    assert('It is a modal dialog with a search field (combobox) and a list of commands', dialog.getAttribute('role') === 'dialog' && dialog.getAttribute('aria-modal') === 'true' &&
      document.activeElement === input && input.getAttribute('role') === 'combobox' && $(input.getAttribute('aria-controls')).getAttribute('role') === 'listbox' && input.title.length > 10);
    const commands = P.paletteCommands();
    assert('It lists every command of the registry, each with its menu and its shortcut', options().length === commands.length && commands.length >= 100 &&
      options().every(li => { const a = A.actionById(li.dataset.action); return a && li.querySelector('.palette-category').textContent === a.category &&
        (li.querySelector('.palette-keys')?.textContent || '') === (a.keys || []).map(A.keyText).join(' · '); }), `${options().length} / ${commands.length}`);
    const firstDisabled = options().findIndex(li => li.getAttribute('aria-disabled') === 'true');
    assert('Commands that cannot run now are greyed out, after the others', firstDisabled > 0 && options().slice(firstDisabled).every(li => li.getAttribute('aria-disabled') === 'true'));
    input.value = 'fit pa'; input.dispatchEvent(new Event('input'));
    assert('Typing filters the list (words in any order, in the name, menu or shortcut)', options()[0].dataset.action === 'view.fit-page' && options()[0].getAttribute('aria-selected') === 'true' &&
      input.getAttribute('aria-activedescendant') === options()[0].id);
    input.value = 'ctrl+]'; input.dispatchEvent(new Event('input'));
    assert('…a shortcut finds its command', options()[0]?.dataset.action === 'bring-forward', options().map(o => o.dataset.action).join());
    input.value = 'zoom'; input.dispatchEvent(new Event('input'));
    press('ArrowDown', {}, input);
    assert('↓ moves to the next command', options()[1].getAttribute('aria-selected') === 'true' && input.getAttribute('aria-activedescendant') === options()[1].id);
    press('ArrowUp', {}, input); press('ArrowUp', {}, input);
    assert('↑ wraps to the last one', options().at(-1).getAttribute('aria-selected') === 'true');
    input.value = 'zoom in'; input.dispatchEvent(new Event('input'));
    const zoomBefore = MFC.getZoomLevel();
    press('Enter', {}, input); await frame();
    assert('Enter runs it and closes the palette', MFC.getZoomLevel() > zoomBefore && !document.querySelector('.palette-modal'));
    MFC.zoomReset();
    canvas.discardActiveObject(); canvas.requestRenderAll();
    $('btn-undo').focus();
    press('k', { ctrlKey: true });
    const input2 = $('palette-input'); input2.value = 'bring forward'; input2.dispatchEvent(new Event('input'));
    press('Enter', {}, input2);
    assert('A command that cannot run says so and the palette stays open', !!document.querySelector('.palette-modal') && /not available now/.test(document.querySelector('.palette-status').textContent));
    press('Escape', {}, input2);
    assert('Esc closes it and gives the focus back', !document.querySelector('.palette-modal') && document.activeElement === $('btn-undo'));
    $('btn-undo').blur();

    // ================= Shortcut sheet =================
    assert('? opens the shortcut sheet', press('?', { shiftKey: true }) && !!document.querySelector('.shortcuts-modal'));
    const sheet = document.querySelector('.shortcuts-modal'), rows = [...sheet.querySelectorAll('tr[data-action]')], entries = P.sheetEntries();
    assert('It lists every shortcut and gesture of the registry, by menu', rows.length === entries.length && rows.every((tr, i) => tr.dataset.action === entries[i].id) &&
      [...sheet.querySelectorAll('h3')].map(h => h.textContent).join() === P.CATEGORIES.filter(c => entries.some(e => e.category === c)).join());
    const keysOf = id => [...sheet.querySelectorAll(`tr[data-action="${id}"] kbd`)].map(k => k.textContent).join(' ');
    assert('…the new ones included', keysOf('file.save-as') === 'Ctrl+Shift+S' && keysOf('export.dialog') === 'Ctrl+E' && keysOf('edit.select-all') === 'Ctrl+A' &&
      keysOf('bring-forward') === 'Ctrl+]' && keysOf('view.fit-page') === 'Ctrl+0' && keysOf('view.actual-size') === 'Ctrl+1 0' && keysOf('edit.next-object') === 'Tab' &&
      keysOf('gesture.pan') === 'Space+drag Middle-button drag' && keysOf('view.palette') === 'Ctrl+K' && keysOf('view.shortcuts') === '?');
    const close = $('shortcuts-close');
    assert('It takes the focus; Tab stays inside; its Close button has a title', sheet.contains(document.activeElement) && (press('Tab', {}, document.activeElement), document.activeElement === close) &&
      (press('Tab', {}, close), sheet.contains(document.activeElement) && document.activeElement !== close) && close.title.includes('Esc'));
    press('Escape', {}, document.activeElement);
    assert('Esc closes it', !document.querySelector('.shortcuts-modal'));
    $('menu-view').click(); $('menu-shortcuts').click(); await frame();
    assert('View ▸ Keyboard shortcuts… opens it too', !!document.querySelector('.shortcuts-modal'));
    press('Escape', {}, document.activeElement);
    $('menu-view').click(); $('menu-palette').click(); await frame();
    assert('…and View ▸ Command palette… the palette', !!document.querySelector('.palette-modal'));
    press('Escape', {}, $('palette-input'));

    // ================= Right-click menu on objects =================
    const el = canvas.upperCanvasEl;
    const client = o => { const c = o.getCenterPoint(), b = el.getBoundingClientRect(), vt = canvas.viewportTransform, kk = b.width / canvas.getWidth(); return { clientX: b.left + (c.x * vt[0] + vt[4]) * kk, clientY: b.top + (c.y * vt[3] + vt[5]) * kk }; };
    const rightClick = async o => {
      canvas.discardActiveObject(); canvas.requestRenderAll(); await frame();
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2, ...client(o) })); await frame();
      return document.querySelector('.context-menu');
    };
    const menuOf = m => Object.fromEntries([...m.querySelectorAll('.context-item')].map(b => [b.dataset.action, b]));
    let menu = await rightClick(image), got = menuOf(menu);
    assert('Right-click on an image: copy and paste display settings, replace image, lock, the stacking order and image info',
      ['copy-display', 'paste-display', 'replace', 'lock-position', 'bring-forward', 'send-backward', 'bring-to-front', 'send-to-back', 'info'].every(id => got[id]), Object.keys(got).join());
    assert('…each with its shortcut from the registry, as in the menus', got['bring-forward'].dataset.shortcut === 'Ctrl+]' && got['send-to-back'].dataset.shortcut === 'Ctrl+Shift+[' &&
      got['copy-external'].dataset.shortcut === 'Ctrl+Shift+C' && !got['copy-display'].dataset.shortcut);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    menu = await rightClick(blue); got = menuOf(menu);
    assert('Right-click on a shape: lock and the stacking order', got['lock-position'] && got['bring-forward'] && !got['copy-display'], Object.keys(got).join());
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const disc = new fabric.Ellipse({ left: image.left + 10, top: image.top + 10, rx: 20, ry: 20, fill: '', stroke: '#ff0', strokeWidth: 2, mfcType: 'shape', mfcShapeKind: 'ellipse', mfcId: 'disc' });
    canvas.add(disc);
    canvas.setActiveObject(new fabric.ActiveSelection([image, disc], { canvas })); canvas.requestRenderAll(); MFC.refreshSelectionBar(); await frame();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2, ...client(canvas.getActiveObject()) })); await frame(); // inside a selection, objects' coordinates are the selection's
    got = menuOf(document.querySelector('.context-menu'));
    assert('Right-click on an image and a closed shape: group and crop to shape', got.group && got.group.dataset.shortcut === 'Ctrl+G' && got['crop-to-shape'], Object.keys(got).join());
    document.querySelector('.context-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  } finally {
    MFC_PROJECT.saveProject = saved;
    document.querySelectorAll('.palette-backdrop, .shortcuts-backdrop, .export-backdrop').forEach(b => b.remove());
    document.querySelector('.context-menu')?.remove();
  }
  return checks;
}
