/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P4-T1: the interface restructure.
   - Every control of the former top bar, selection bar and Document Properties is still there, under its
     id, and can be reached: in the menu bar (a menu, or the controls that stay in view), the tool rail, the
     options bar (or one of its two menus), the Inspector, or the Document settings dialog.
   - The menus work with the mouse and the keyboard (WAI-ARIA menu bar), items standing for another
     control are available only when it is, and choosing an item does what that control does.
   - The tool rail: icons, the key on each button and in its title, a keyboard tooltip, the Hand tool.
   - The options bar shows the active tool's name and how to use it while nothing is selected.
   - The Inspector's tabs, and panels kept open on the left or at the top of Properties: by the title-bar
     buttons, by drag and drop (a title bar, a tool from the rail, a tab), from the keyboard and from the
     View menu; the left side widens to fit them, can show icons, is remembered and can be reset.
   - Document settings is a dialog (focus, Esc, Apply, shortcuts wait).
   - One SVG sprite for the icons, no Unicode glyph as an icon, no inline style in index.html, spacing,
     radius and type tokens, and the four themes pass a contrast check. */
async function runInterfaceRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const key = (target, k, extra = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
  const pointer = (target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, pointerId: 7, isPrimary: true }));
  const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  /** Drags from the middle of `from` by a few pixels (the drag starts), then to `to()` (read after the drag started) and drops. */
  const dragTo = async (from, to) => {
    const [x, y] = centre(from);
    pointer(from, 'pointerdown', x, y); pointer(document, 'pointermove', x + 12, y + 4); await frame();
    const [tx, ty] = typeof to === 'function' ? to() : to;
    pointer(document, 'pointermove', tx, ty); await frame();
    pointer(document, 'pointerup', tx, ty); await frame();
  };
  const D = await import(new URL('js/ui/dock.js', document.baseURI).href); // the panels' places (js/ui/dock.js)
  const savedLayout = localStorage.getItem('fluoforge-panel-layout'), savedCollapsed = localStorage.getItem('fluoforge-collapsed-panels');
  const toasts = [], toast = MFC_UI.toast;
  MFC_UI.toast = message => toasts.push(String(message));
  try {
    D.resetPanelLayout(); localStorage.removeItem('fluoforge-collapsed-panels');
    await MFC_PROJECT.createProject({ name: 'Interface', width: 1200, height: 800, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    const png = (color, name) => new Promise(r => { const c = document.createElement('canvas'); c.width = 160; c.height = 120; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 160, 120); c.toBlob(b => r(new File([b], name, { type: 'image/png' })), 'image/png'); });
    await MFC.importFiles([await png('#c33', 'left.png'), await png('#3c3', 'right.png')]);
    await MFC_TIFF.whenIdle(); await frame();
    const canvas = MFC.getCanvas(), images = canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
    images[0].set({ left: 60, top: 60 }); images[1].set({ left: 400, top: 200 }); images.forEach(o => o.setCoords());
    canvas.discardActiveObject(); canvas.renderAll(); MFC.setTool('select'); await frame();

    // ================= Every control is still there and can be reached =================
    const before = {
      menus: ['btn-new-document', 'btn-new-from-template', 'btn-load-project', 'btn-save-project', 'btn-save-project-as', 'btn-versions', 'btn-save-template', 'btn-import',
        'btn-docprops', 'btn-duplicate', 'btn-rulers', 'btn-snap', 'btn-guides', 'btn-grid', 'btn-letters', 'btn-quick-figure', 'btn-series', 'export-check-review'],
      inView: ['brand-about', 'btn-undo', 'btn-redo', 'zoom-out', 'zoom-in', 'zoom-reset', 'zoom-selection', 'btn-add-page', 'btn-copy-external', 'btn-preferences', 'btn-export'],
      rail: ['tool-select', 'tool-crop', 'tool-text', 'tool-scalebar', 'tool-legend', 'tool-annotate', 'tool-shape', 'tool-path', 'tool-inset'],
      bar: ['obj-x', 'obj-y', 'obj-width', 'obj-height', 'obj-lock-aspect', 'obj-angle', 'obj-rotate-ccw', 'obj-rotate-cw', 'obj-position-lock', 'obj-adjust-crop',
        'obj-uncrop', 'obj-replace-image', 'obj-release-clip', 'btn-group', 'btn-crop-shape', 'obj-copy-display', 'obj-paste-display', 'obj-link-compare', 'obj-unlink-compare'],
      dialog: ['doc-name', 'doc-width', 'doc-height', 'doc-unit', 'doc-dpi', 'doc-apply', 'doc-add-page', 'doc-remove-page', 'version-name', 'autosave-status', 'storage-status', 'doc-pixel-preview', 'doc-version-info', 'doc-pages-count'],
      inspector: ['inspector-collapse-all', 'inspector-context', 'panel-layers', 'panel-check', 'panel-history', 'panel-plot', 'panel-channels', 'panel-crop', 'panel-letters', 'panel-grid',
        'panel-scalebar', 'panel-legend', 'panel-annotate', 'panel-shape', 'panel-path', 'panel-inset', 'panel-text', 'layers-show-all', 'layers-hide-all', 'btn-ungroup', 'check-run']
    };
    const missing = Object.values(before).flat().filter(id => !$(id));
    assert('Every control of the former top bar, selection bar, Document Properties and Inspector keeps its id', !missing.length, missing.join());
    assert('…the eight exports, the eight alignments and the page list too', document.querySelectorAll('#export-menu [data-export]').length === 8 &&
      document.querySelectorAll('#selection-bar [data-align]').length === 8 && $('page-nav') && $('project-status') && $('zoom-display'));
    const barMenus = [...document.querySelectorAll('[role=menubar] > .menu > .menu-button')];
    assert('The menu bar has File, Edit, View, Arrange, Image and Export', barMenus.map(b => b.textContent.trim()).join() === 'File,Edit,View,Arrange,Image,Export');
    const menuOf = el => el.closest('.menu-list')?.closest('.menu')?.querySelector(':scope > .menu-button');
    let unreachable = [];
    for (const id of before.menus) {
      const button = menuOf($(id));
      if (!button || !visible(button)) { unreachable.push(id + ' (no menu)'); continue; }
      button.click(); await frame();
      if (!visible($(id))) unreachable.push(id);
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    }
    assert('Each control moved into a menu shows when its menu opens', !unreachable.length, unreachable.join());
    assert('Undo, redo, zoom, pages, Copy out, Preferences and Export stay in view in the menu bar', before.inView.every(id => visible($(id)) && $(id).closest('#topbar')),
      before.inView.filter(id => !visible($(id))).join());
    assert('Every tool is a button of the rail on the left, with the Hand tool', [...before.rail, 'tool-hand'].every(id => visible($(id)) && $(id).closest('#tool-rail')));
    canvas.setActiveObject(new fabric.ActiveSelection(images, { canvas })); canvas.fire('selection:created', { selected: images }); MFC.refreshSelectionBar(); await frame();
    assert('With objects selected, the options bar shows position, size, angle, lock, Align, Group and Display',
      ['obj-x', 'obj-y', 'obj-width', 'obj-height', 'obj-angle', 'obj-position-lock', 'sel-align-button', 'btn-group'].every(id => visible($(id)) && $(id).closest('#selection-bar')));
    $('sel-align-button').click(); await frame();
    assert('Align opens a menu of the eight alignments', !$('sel-align-menu').classList.contains('hidden') && [...document.querySelectorAll('#sel-align-menu [data-align]')].every(visible));
    const leftBefore = images[1].left;
    document.querySelector('#sel-align-menu [data-align="left"]').click(); await frame();
    assert('…choosing one aligns the objects and closes the menu', $('sel-align-menu').classList.contains('hidden') && Math.abs(images[1].left - leftBefore) > 1);
    canvas.setActiveObject(images[0]); canvas.fire('selection:created', { selected: [images[0]] }); MFC.refreshSelectionBar(); await frame();
    $('sel-display-button').click(); await frame();
    assert('With an image selected, Display opens Copy, Paste, Link and Unlink', ['obj-copy-display', 'obj-paste-display', 'obj-link-compare', 'obj-unlink-compare'].every(id => visible($(id))));
    key($('obj-copy-display'), 'Escape');
    assert('Esc closes it and gives the focus back to Display', $('sel-display-menu').classList.contains('hidden') && document.activeElement === $('sel-display-button'));
    const A = await import(new URL('js/core/actions.js', document.baseURI).href);
    const items = [...document.querySelectorAll('.menu-list [data-action]')], bad = items.filter(i => { const a = A.actionById(i.dataset.action); return !a || (a.control && !$(a.control)); });
    assert('Every menu item names an action of the registry (P4-T2), and the control it stands for exists', items.length >= 80 && !bad.length, bad.map(i => i.dataset.action).join());

    // ================= Menus with the mouse =================
    $('menu-arrange').click(); await frame();
    const groupItem = document.querySelector('#menu-arrange-list [data-action="arrange.group"]');
    assert('Arrange ▸ Group is unavailable with one object selected (as the Group button is hidden)', !$('menu-arrange-list').classList.contains('hidden') && groupItem.disabled);
    $('menu-image').dispatchEvent(new PointerEvent('pointerenter'));
    assert('With a menu open, pointing at another opens that one instead', $('menu-arrange-list').classList.contains('hidden') && !$('menu-image-list').classList.contains('hidden') &&
      $('menu-image').getAttribute('aria-expanded') === 'true' && $('menu-arrange').getAttribute('aria-expanded') === 'false');
    assert('…where Copy display settings is available for the selected image', !document.querySelector('#menu-image-list [data-action="image.copy-display"]').disabled);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    assert('A click elsewhere closes it', $('menu-image-list').classList.contains('hidden') && $('menu-image').getAttribute('aria-expanded') === 'false');
    const zoom = MFC.getZoomLevel();
    $('menu-view').click(); $('menu-zoom-in').click(); await frame();
    assert('View ▸ Zoom in does what the zoom button does, and the menu closes', MFC.getZoomLevel() > zoom && $('menu-view-list').classList.contains('hidden'));
    MFC.zoomReset();
    const step = MFC.getHistory().index;
    $('menu-edit').click(); document.querySelector('#menu-edit-list [data-action="edit.undo"]').click();
    for (let i = 0; i < 100 && MFC.getHistory().index === step; i++) await frame(); // a step is restored asynchronously
    assert('Edit ▸ Undo goes back one step, as the Undo button does', MFC.getHistory().index === step - 1 && $('menu-edit-list').classList.contains('hidden'), MFC.getHistory().index + ' ' + step);
    MFC.redo();
    for (let i = 0; i < 100 && MFC.getHistory().index !== step; i++) await frame();
    await MFC_TIFF.whenIdle(); await frame();
    images.splice(0, 2, ...canvas.getObjects().filter(o => o.mfcType === 'mfcImage')); // undo and redo rebuild the objects

    // ================= Menus from the keyboard =================
    const stops = () => barMenus.filter(b => b.tabIndex === 0);
    assert('The menu bar is one tab stop', stops().length === 1);
    $('menu-file').focus(); key($('menu-file'), 'ArrowRight');
    assert('→ moves along the menu bar', document.activeElement === $('menu-edit') && stops()[0] === $('menu-edit'));
    key($('menu-edit'), 'ArrowDown');
    assert('↓ opens the menu on its first item', !$('menu-edit-list').classList.contains('hidden') && document.activeElement.id === 'menu-undo');
    key(document.activeElement, 'ArrowDown');
    const enabled = [...document.querySelectorAll('#menu-edit-list [role=menuitem]')].filter(b => !b.disabled);
    assert('↓ moves to the next available item', document.activeElement === enabled[1], document.activeElement.textContent);
    key(document.activeElement, 'End');
    assert('End goes to the last item', document.activeElement.id === 'menu-copy-external');
    key(document.activeElement, 'ArrowRight');
    assert('→ inside a menu opens the next one (View) on its first item', $('menu-edit-list').classList.contains('hidden') && !$('menu-view-list').classList.contains('hidden') && document.activeElement.id === 'menu-zoom-in');
    key(document.activeElement, 'Escape');
    assert('Esc closes it and gives the focus back to View', $('menu-view-list').classList.contains('hidden') && document.activeElement === $('menu-view'));
    key($('menu-view'), 'ArrowUp');
    assert('↑ on a menu button opens it on its last item', !$('menu-view-list').classList.contains('hidden') && document.activeElement.id === 'menu-shortcuts');
    key(document.activeElement, 'Tab');
    assert('Tab closes it', $('menu-view-list').classList.contains('hidden'));
    key($('menu-view'), 'Home');
    assert('Home goes to File', document.activeElement === $('menu-file'));
    const rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).map(r => r.cssText).join('\n');
    assert('Menu items, tabs, panel buttons and the splitters show where the keyboard focus is', /\.menu-list \[role\^="?menuitem"?\]:focus-visible/.test(rules) && /button:focus-visible/.test(rules) &&
      /\.splitter:focus-visible/.test(rules) && /\.tool-btn:focus-visible \.tool-tip/.test(rules));
    const untitled = [...document.querySelectorAll('#topbar button, #tool-rail button, #left-dock button, .inspector-tabs button, .panel-head button, #selection-bar button, #docprops-dialog button')]
      .filter(b => !(b.title || '').trim() && !b.closest('[title]')?.title);
    assert('Every button of the menu bar, the rail, the options bar, the Inspector and the dialog has a title', !untitled.length, untitled.map(b => b.id || b.textContent.trim()).join());

    // ================= The tool rail and the options bar =================
    const railButtons = [...document.querySelectorAll('#tool-rail .tool-btn')];
    assert('Each tool is an icon from the sprite, with its key on the button and in its title', railButtons.length === 11 && railButtons.every(b => { // 11 with Freehand (P5-T10)
      const k = b.querySelector('.tool-key')?.textContent; return b.querySelector('svg use')?.getAttribute('href').startsWith('#i-') && k && b.title.includes(`(${k})`) && b.getAttribute('aria-label') && b.getAttribute('aria-keyshortcuts') === k;
    }), railButtons.map(b => b.id).join());
    assert('…with a tooltip shown when it has the keyboard focus', railButtons.every(b => b.querySelector('.tool-tip')?.textContent === b.title));
    canvas.discardActiveObject(); MFC.setTool('shape'); await frame();
    assert('The active tool is pressed', $('tool-shape').getAttribute('aria-pressed') === 'true' && $('tool-select').getAttribute('aria-pressed') === 'false' && $('tool-shape').classList.contains('active'));
    assert('With nothing selected, the options bar names the tool and says how to use it and where its options are', $('sel-label').textContent === 'Shape tool' && $('sel-label').classList.contains('sel-tool') &&
      /Drag on the page/.test($('sel-tool-hint').textContent) && /in Properties/.test($('sel-tool-hint').textContent) && visible($('sel-tool-hint')));
    canvas.setActiveObject(images[0]); canvas.fire('selection:created', { selected: [images[0]] }); MFC.refreshSelectionBar();
    assert('…and with something selected, its name and fields again', !$('sel-label').classList.contains('sel-tool') && $('sel-tool-hint').classList.contains('hidden') && /left\.png/.test($('sel-label').textContent));
    canvas.discardActiveObject(); MFC.setTool('select');
    key(window, 'h');
    assert('H picks the Hand tool: nothing can be selected or dragged', MFC.currentTool === 'hand' && $('tool-hand').getAttribute('aria-pressed') === 'true' && canvas.skipTargetFind && !canvas.selection);
    MFC.setZoom(4); await frame();
    const wrap = $('canvas-wrap'), upper = canvas.upperCanvasEl, steps = MFC.getHistory().index, place = [images[0].left, images[0].top];
    wrap.scrollLeft = 300; wrap.scrollTop = 300;
    const [hx, hy] = centre(wrap);
    pointer(upper, 'pointerdown', hx, hy); pointer(upper, 'pointermove', hx - 120, hy - 80); pointer(upper, 'pointerup', hx - 120, hy - 80); await frame();
    assert('Dragging with the Hand scrolls the page the other way, by the drag', wrap.scrollLeft === 420 && wrap.scrollTop === 380, wrap.scrollLeft + ',' + wrap.scrollTop);
    assert('…without selecting or moving anything, or a History step', !canvas.getActiveObject() && images[0].left === place[0] && images[0].top === place[1] && MFC.getHistory().index === steps);
    key(window, 'v');
    assert('V gives back the Select tool, objects selectable again', MFC.currentTool === 'select' && !canvas.skipTargetFind && images[0].selectable);
    MFC.zoomReset(); await frame();

    // ================= The Inspector's tabs =================
    const tabs = [...document.querySelectorAll('#side-panel [role=tab]')];
    assert('The Inspector has three tabs: Properties, Layers and History', tabs.map(t => t.textContent.trim()).join() === 'Properties,Layers,History' &&
      $('tab-properties').getAttribute('aria-selected') === 'true' && !$('inspector-properties').hidden && $('inspector-layers').hidden);
    assert('Properties holds the tool and selection panels and Check figure; Layers and History hold theirs',
      ['panel-channels', 'panel-shape', 'panel-text', 'panel-check'].every(id => $(id).closest('#inspector-properties')) && $('panel-layers').closest('#inspector-layers') && $('panel-history').closest('#inspector-history'));
    $('tab-properties').focus(); key($('tab-properties'), 'ArrowRight');
    assert('→ selects the next tab (one tab stop)', $('tab-layers').getAttribute('aria-selected') === 'true' && !$('inspector-layers').hidden && $('inspector-properties').hidden &&
      document.activeElement === $('tab-layers') && tabs.filter(t => t.tabIndex === 0).length === 1);
    $('tab-history').click();
    assert('A click selects a tab', !$('inspector-history').hidden && $('inspector-layers').hidden);
    MFC_UI.focusPanel('panel-check', true); await frame();
    assert('Asking for a panel (Review in the Export menu) shows its tab', !$('inspector-properties').hidden && visible($('panel-check')));

    // ================= Panels kept open =================
    const width = id => Math.round($(id).getBoundingClientRect().width);
    const canvasWidth = width('canvas-area');
    assert('Nothing is kept open at first: no left side', $('left-dock').hidden && width('left-dock') === 0);
    MFC.setTool('shape'); await frame();
    const shape = $('panel-shape'), side = a => shape.querySelector(`[data-panel-action="${a}"]`);
    assert('Each panel\'s title bar has a grip and buttons to keep it open on the left or at the top of Properties, with titles giving the keys',
      shape.querySelector('.panel-grip') && /on the left \(Alt\+←\)/.test(side('side').title) && /top of Properties \(Alt\+→\)/.test(side('pin').title) && side('home').hidden);
    side('side').click(); await frame();
    assert('Keep open on the left: the left side appears, as wide as a panel, and the canvas gets the rest', shape.closest('#left-dock-list') && !$('left-dock').hidden &&
      width('left-dock') === 300 && Math.abs(width('canvas-area') - (canvasWidth - 300)) <= 2, `${width('left-dock')} ${width('canvas-area')} ${canvasWidth}`);
    assert('…the panel says so on its buttons, its tool in the rail has a dot, the options bar says where its options are', D.panelPlace('panel-shape') === 'left' &&
      /Put Shape back/.test(side('home').title) && $('tool-shape').classList.contains('tool-kept') && /kept open on the left/.test($('sel-tool-hint').textContent) && /kept open on the left/.test(toasts.at(-1)));
    MFC.setTool('select'); canvas.setActiveObject(images[0]); canvas.fire('selection:created', { selected: [images[0]] }); await frame();
    assert('It stays open whatever is selected', visible(shape) && !shape.querySelector('.panel-body').hidden);
    canvas.discardActiveObject(); MFC.setTool('shape'); await frame();
    assert('When its tool is active, Properties says it is kept open on the left, with a Show button', visible($('inspector-kept-note')) && /Shape is kept open on the left/.test($('inspector-kept-text').textContent));
    MFC_UI.setPanelExpanded(shape, false); $('inspector-kept-show').click(); await frame();
    assert('…which opens it and gives it the focus', !shape.querySelector('.panel-body').hidden && document.activeElement === shape.querySelector('.panel-toggle'));
    key(shape.querySelector('.panel-toggle'), 'ArrowRight', { altKey: true }); await frame();
    assert('Alt+→ on its title keeps it at the top of Properties instead; the left side goes', shape.closest('#inspector-pinned') && $('left-dock').hidden && D.panelPlace('panel-shape') === 'right' &&
      document.activeElement === shape.querySelector('.panel-toggle'));
    MFC.setTool('select'); await frame();
    assert('…where it stays open with nothing selected and the Select tool', visible(shape));
    key(shape.querySelector('.panel-toggle'), 'Backspace', { altKey: true }); await frame();
    assert('Alt+Backspace puts it back: Properties shows it only for its tool', D.panelPlace('panel-shape') === 'home' && shape.classList.contains('hidden') && !visible(shape) && /back in Properties/.test(toasts.at(-1)));
    // Drag and drop.
    MFC.setTool('text'); await frame();
    const text = $('panel-text');
    await dragTo(text.querySelector('.panel-head'), () => centre($('left-dock-drop')));
    assert('Dragging a title bar onto the left keeps the panel open there', D.panelPlace('panel-text') === 'left' && text.closest('#left-dock-list') && !document.body.classList.contains('panel-dragging') && !document.querySelector('.drag-ghost, .drop-line'));
    await dragTo($('tool-scalebar'), () => { const r = text.getBoundingClientRect(); return [r.left + 20, r.top + 4]; });
    assert('Dragging a tool from the rail onto the left keeps its panel open there, above the panel it was dropped on', JSON.stringify(D.panelLayout().left) === '["panel-scalebar","panel-text"]', JSON.stringify(D.panelLayout().left));
    const tool = MFC.currentTool;
    const [cx, cy] = centre($('tool-crop'));
    pointer($('tool-crop'), 'pointerdown', cx, cy); pointer(document, 'pointermove', cx + 7, cy + 1); pointer(document, 'pointerup', cx + 7, cy + 1); await frame();
    assert('A tool barely moved and released on the rail is not moved', D.panelPlace('panel-crop') === 'home' && MFC.currentTool === tool);
    await dragTo($('tab-layers'), () => centre($('left-dock-list')));
    assert('Dragging the Layers tab to the left keeps the Layers panel open there; its tab goes', D.panelPlace('panel-layers') === 'left' && $('panel-layers').closest('#left-dock') && $('tab-layers').hidden);
    await dragTo($('panel-check').querySelector('.panel-head'), () => { $('inspector-properties').scrollTop = 0; const r = $('inspector-pinned').getBoundingClientRect(); return [r.left + 20, r.top + 10]; }); // scrolled to the top, as near its edge
    assert('Dragging a title bar to the top of Properties keeps it open there', D.panelPlace('panel-check') === 'right' && $('panel-check').closest('#inspector-pinned'));
    await dragTo($('panel-check').querySelector('.panel-head'), () => centre($('inspector-context')));
    assert('…and dropping it anywhere else in the Inspector puts it back', D.panelPlace('panel-check') === 'home' && $('panel-check').closest('#inspector-sections'));
    $('panel-text').querySelector('.panel-toggle').focus();
    const order = D.panelLayout().left, at = order.indexOf('panel-text'), expected = [...order]; expected.splice(at, 1); expected.splice(at - 1, 0, 'panel-text');
    key(document.activeElement, 'ArrowUp', { altKey: true }); await frame();
    assert('Alt+↑ moves a panel up its side', at > 0 && JSON.stringify(D.panelLayout().left) === JSON.stringify(expected) && document.activeElement === $('panel-text').querySelector('.panel-toggle'),
      JSON.stringify(D.panelLayout().left));
    $('panel-layers').querySelector('.panel-toggle').focus();
    key(document.activeElement, 'Backspace', { altKey: true }); await frame();
    assert('Alt+Backspace on Layers puts it back in its tab, which takes the focus', $('panel-layers').closest('#inspector-layers') && !$('tab-layers').hidden && document.activeElement === $('tab-layers'));
    key($('tab-layers'), 'ArrowLeft', { altKey: true }); await frame();
    assert('Alt+← on the Layers tab keeps it open on the left', D.panelPlace('panel-layers') === 'left');
    // The View menu.
    $('menu-view').click(); await frame();
    const viewItem = id => document.querySelector(`#view-panels [data-panel="${id}"]`);
    assert('View ▸ Panels kept open lists every panel, checked when kept open and saying where', document.querySelectorAll('#view-panels [role=menuitemcheckbox]').length === 15 &&
      viewItem('panel-text').getAttribute('aria-checked') === 'true' && /left/.test(viewItem('panel-text').textContent) && viewItem('panel-shape').getAttribute('aria-checked') === 'false');
    viewItem('panel-inset').click(); await frame();
    assert('…and choosing one keeps it open on the left', D.panelPlace('panel-inset') === 'left' && $('menu-view-list').classList.contains('hidden'));
    // Widths, icons, the flyout.
    $('left-dock-splitter').focus(); key($('left-dock-splitter'), 'ArrowRight'); await frame();
    assert('The left side\'s width changes from the keyboard on its splitter (a separator with its value)', width('left-dock') === 316 && $('left-dock-splitter').getAttribute('aria-valuenow') === '316' &&
      $('left-dock-splitter').getAttribute('role') === 'separator');
    key($('side-panel-splitter'), 'ArrowLeft', { shiftKey: true }); await frame();
    assert('…and the Inspector\'s on its own', width('side-panel') === 394, width('side-panel'));
    $('left-dock-icons-toggle').click(); await frame();
    const icons = [...document.querySelectorAll('#left-dock-icons .dock-icon')];
    assert('The left side can show its panels as a column of icons, each with a title', width('left-dock') === 48 && icons.length === 4 && icons.every(i => i.title && i.querySelector('svg')) &&
      !visible($('left-dock-list')) && $('left-dock-icons-toggle').getAttribute('aria-pressed') === 'true' && $('view-dock-icons').getAttribute('aria-checked') === 'true');
    const textIcon = icons.find(i => i.dataset.panel === 'panel-text');
    MFC_UI.setPanelExpanded(text, false);
    textIcon.click(); await frame();
    assert('An icon opens its panel beside it, in full, with the focus', !$('dock-flyout').hidden && text.closest('#dock-flyout') && !text.querySelector('.panel-body').hidden &&
      document.activeElement === text.querySelector('.panel-toggle') && document.querySelector('#left-dock-icons [data-panel="panel-text"]').getAttribute('aria-expanded') === 'true');
    key(document.activeElement, 'Escape'); await frame();
    assert('Esc closes it and gives the focus back to its icon', $('dock-flyout').hidden && document.activeElement?.dataset.panel === 'panel-text');
    // Remembered, then reset.
    const stored = JSON.parse(localStorage.getItem('fluoforge-panel-layout'));
    assert('The layout is remembered in this browser', JSON.stringify(stored) === JSON.stringify(D.panelLayout()) && stored.icons === true && stored.leftWidth === 316 && stored.left.length === 4);
    const reopened = document.createElement('iframe'); reopened.src = '?test=layout-' + Date.now(); reopened.width = 1200; reopened.height = 700;
    document.body.append(reopened);
    await new Promise(resolve => reopened.onload = resolve);
    for (let i = 0; i < 100 && !reopened.contentDocument.getElementById('app-version')?.textContent; i++) await new Promise(r => setTimeout(r, 50));
    const other = reopened.contentWindow;
    assert('…and a new page opens with the same panels in the same places', JSON.stringify([...other.document.querySelectorAll('#left-dock-list > .panel')].map(p => p.id)) === JSON.stringify(D.panelLayout().left) &&
      other.document.getElementById('left-dock-splitter').getAttribute('aria-valuenow') === '316' && other.document.documentElement.style.getPropertyValue('--left-dock-width') === '48px' &&
      other.document.getElementById('panel-text').closest('#left-dock-list') && other.document.getElementById('tab-layers').hidden && other.document.querySelectorAll('#left-dock-icons .dock-icon').length === 4);
    reopened.remove();
    $('menu-view').click(); $('view-reset-panels').click(); await frame();
    assert('View ▸ Reset panel layout puts every panel back', !D.panelLayout().left.length && !D.panelLayout().right.length && $('left-dock').hidden && !$('tab-layers').hidden &&
      $('panel-layers').closest('#inspector-layers') && $('panel-text').closest('#inspector-sections') && width('side-panel') === 330);
    MFC.setTool('select'); await frame();

    // ================= Document settings =================
    const props = MFC.getDocProps();
    $('menu-file').click(); $('btn-docprops').click(); await frame();
    const dialog = $('docprops-dialog');
    assert('File ▸ Document settings… opens a modal dialog with the figure\'s name, size, unit and resolution, focused on the name',
      !dialog.hidden && dialog.classList.contains('modal-backdrop') && dialog.querySelector('[role=dialog][aria-modal=true]') && document.activeElement === $('doc-name') &&
      $('doc-name').value === props.name && +$('doc-width').value === props.width && $('doc-unit').value === props.unit && +$('doc-dpi').value === props.dpi);
    $('docprops-close').focus(); key($('docprops-close'), 'r');
    assert('Shortcuts wait while it is open', MFC.currentTool === 'select');
    $('doc-width').focus();
    $('doc-width').value = '999';
    key($('doc-width'), 'Escape'); await frame();
    assert('Esc closes it without applying, and the focus goes back to the File menu', dialog.hidden && !dialog.classList.contains('modal-backdrop') && MFC.getDocProps().width === props.width &&
      document.activeElement === $('menu-file'));
    $('btn-docprops').click(); await frame();
    assert('Opening it again shows the figure\'s values, not the ones typed before', +$('doc-width').value === props.width);
    $('doc-width').value = '1500'; $('doc-name').value = 'Interface 2'; $('doc-name').dispatchEvent(new Event('input'));
    $('doc-apply').click(); await frame();
    assert('Apply applies the size and closes it; the menu bar shows the new name', dialog.hidden && MFC.getDocProps().width === 1500 && $('doc-title-name').textContent === 'Interface 2' &&
      /1500 × 800 px/.test($('doc-title').title));
    assert('The save state is in the menu bar, next to the name', $('project-status').closest('#doc-title') && $('project-status').textContent.length > 3);

    // ================= Icons, styles and tokens =================
    const source = await (await fetch('index.html', { cache: 'no-store' })).text();
    const css = await (await fetch('style.css', { cache: 'no-store' })).text();
    const main = await (await fetch('js/main.js', { cache: 'no-store' })).text();
    assert('index.html and main.js\'s dialogs have no inline style attribute', !/\sstyle="/.test(source) && !/\sstyle="/.test(main));
    const glyph = /[←-⇿⌀-⏿■-➿⤀-⥿⬀-⯿\u{1F300}-\u{1FAFF}]/u;
    const glyphButtons = [...document.querySelectorAll('button, [role^=menuitem], .tool-key')].filter(b => !b.closest('#text-special-grid') && glyph.test(b.textContent));
    assert('No Unicode symbol is used as an icon: in buttons, menu items, numeric entities or CSS content', !glyphButtons.length && !/&#\d+;/.test(source) && !/content:\s*['"][^'"]+['"]/.test(css),
      glyphButtons.map(b => b.id || b.textContent.trim()).join());
    const sprite = $('icon-sprite'), uses = [...document.querySelectorAll('use')].map(u => u.getAttribute('href'));
    assert('One inline SVG sprite: every icon used is one of its symbols, none fetched from elsewhere', sprite && sprite.querySelectorAll('symbol').length >= 40 &&
      uses.every(h => h.startsWith('#') && sprite.querySelector(h)) && !/<link[^>]+(icon-font|fonts\.googleapis|cdn)/i.test(source), uses.filter(h => !sprite.querySelector(h)).join());
    const root = getComputedStyle(document.documentElement);
    assert('Spacing, radius and type scale are CSS variables next to the colour tokens', ['--space-1', '--space-5', '--radius-s', '--radius-l', '--font-xs', '--font-xl'].every(v => root.getPropertyValue(v).trim()));

    // ================= Contrast in the four themes =================
    const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const probe = document.createElement('span'); document.body.append(probe);
    const colour = token => { probe.style.color = `var(${token})`; return getComputedStyle(probe).color; };
    const pairs = [
      ['--text', ['--bg', '--bg2', '--panel', '--accent-dim', '--focus'], 4.5], ['--text-dim', ['--bg', '--bg2', '--panel', '--accent-dim', '--focus'], 4.5],
      ['--danger', ['--bg', '--bg2', '--panel', '--accent-dim'], 4.5], ['--accent', ['--bg2', '--panel', '--focus'], 4.5], ['--bg2', ['--accent', '--text'], 4.5],
      ['--accent', ['--bg', '--bg2', '--panel', '--accent-dim'], 3]];
    const savedTheme = document.documentElement.dataset.theme, failures = [];
    for (const theme of ['light', 'sage', 'dark', 'slate']) {
      document.querySelector(`[data-theme-value="${theme}"]`).click();
      for (const [fg, bgs, min] of pairs) for (const bg of bgs) { const r = ratio(colour(fg), colour(bg)); if (r < min) failures.push(`${theme}: ${fg} on ${bg} ${r.toFixed(2)} < ${min}`); }
      for (const el of [$('menu-file'), $('tab-layers'), document.querySelector('.tool-key'), $('inspector-context'), $('sel-label')]) {
        const cs = getComputedStyle(el); let bg = cs.backgroundColor, node = el;
        while (/rgba\(.*,\s*0\)|transparent/.test(bg) && node.parentElement) { node = node.parentElement; bg = getComputedStyle(node).backgroundColor; }
        const r = ratio(cs.color, bg); if (r < 4.5) failures.push(`${theme}: #${el.id || el.className} ${r.toFixed(2)}`);
      }
    }
    probe.remove();
    MFC_UI.applyTheme(savedTheme || 'light');
    assert('All four themes pass the contrast check: text and dim text 4.5:1 on every surface, the accent 3:1 for borders and the focus ring (4.5:1 as text)', !failures.length, failures.join(' | '));
  } finally {
    MFC_UI.toast = toast;
    D.resetPanelLayout();
    if (savedLayout === null) localStorage.removeItem('fluoforge-panel-layout'); else localStorage.setItem('fluoforge-panel-layout', savedLayout);
    if (savedCollapsed === null) localStorage.removeItem('fluoforge-collapsed-panels'); else localStorage.setItem('fluoforge-collapsed-panels', savedCollapsed);
    MFC_UI.closeDocumentSettings();
  }
  return checks;
}
