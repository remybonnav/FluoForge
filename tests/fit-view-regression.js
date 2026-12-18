/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The work area no longer grows with a stretched line; Fit page in the top bar and Fit all (P7-T2, 1.0.5).
   Before, absoluteBox (js/core/zoom.js), which sizes the scroll range, scaled the line width of objects drawn with
   strokeUniform by the object's scale. A flat line (height 0) dragged by its top handle takes a huge vertical scale
   (1716 for 40 px) while its line keeps its width: it counted as thousands of px tall and the scroll range grew
   with each drag, losing the page. Now the line width is added around the transformed outline, as Fabric's own
   bounding box does. Fit page gets a button next to Fit selection; View ▸ Fit all (Shift+1) shows the pages and
   every object; both are in the right-click menu of an empty spot of the page. */
async function runFitViewRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const settle = async () => { canvas.requestRenderAll(); await frame(); await new Promise(r => setTimeout(r, 300)); await frame(); }; // the scroll range follows after 250 ms
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const A = await import(new URL('js/core/actions.js', document.baseURI).href);
  const P = await import(new URL('js/core/preferences.js', document.baseURI).href);
  const snap = P.getPreference('snap.enabled');
  P.setGlobalPreference('snap.enabled', false);
  const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
  const client = (x, y) => { const r = canvas.upperCanvasEl.getBoundingClientRect(), v = canvas.viewportTransform, k = r.width / canvas.getWidth(); return { clientX: r.left + (x * v[0] + v[4]) * k, clientY: r.top + (y * v[3] + v[5]) * k }; };
  const mouse = (type, at, buttons = 1) => (type === 'mousedown' ? canvas.upperCanvasEl : document).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, ...at }));
  /** The view shows the document box b whole, with b's centre in the middle of the view. */
  const showsCentred = b => {
    const v = Z.viewRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    return b.left >= v.left - 1 && b.top >= v.top - 1 && b.left + b.width <= v.left + v.width + 1 && b.top + b.height <= v.top + v.height + 1 &&
      near(cx, v.left + v.width / 2, 2 / Z.zoomLevel) && near(cy, v.top + v.height / 2, 2 / Z.zoomLevel);
  };
  const pageBox = () => ({ left: 0, top: 0, width: MFC.docPropsToPixels(MFC.getDocProps()).width, height: MFC.docPropsToPixels(MFC.getDocProps()).height });
  const away = async () => { MFC.setZoom(3, { doc: { x: -2000, y: -1500 }, view: { x: 0, y: 0 } }); await frame(); };
  const keydown = (key, opts = {}) => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts })); return frame(); };
  const saveDescriptor = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker');
  let download = null;
  try {
    await MFC_PROJECT.createProject({ name: 'Fit view', width: 1000, height: 700, unit: 'px', dpi: 300 });
    await frame(); document.activeElement?.blur();
    Z.zoomToPage(); await settle();

    // 1. A flat line stretched by its top handle, with the real mouse: the scroll range does not grow.
    MFC.setTool('shape'); MFC.setShapeKind('line'); await frame();
    mouse('mousedown', client(200, 300)); mouse('mousemove', client(400, 300)); mouse('mousemove', client(600, 300)); mouse('mouseup', client(600, 300), 0);
    await frame(); MFC.setTool('select'); await frame();
    const line = canvas.getObjects().filter(o => o.mfcShapeKind === 'line').pop();
    assert('A flat line is drawn with the Shape tool (height 0, its line kept at its width)', line && line.height === 0 && line.strokeUniform, line && line.height);
    await settle();
    const before = Z.scrollRange(), content = Z.contentBounds();
    canvas.setActiveObject(line); canvas.renderAll(); line.setCoords();
    const mt = line.oCoords.mt, rect = canvas.upperCanvasEl.getBoundingClientRect(), z = canvas.viewportTransform[0];
    const at = f => ({ clientX: rect.left + mt.x, clientY: rect.top + mt.y - 40 * z * f });
    mouse('mousedown', at(0)); mouse('mousemove', at(0.5)); mouse('mousemove', at(1)); mouse('mouseup', at(1), 0);
    await settle();
    assert('Its top handle dragged up 40 px gives it a huge vertical scale (lines become two end points in P7-T4)', line.scaleY > 100, line.scaleY);
    const box = Z.absoluteBox(line), fabricBox = line.getBoundingRect(true, true), after = Z.scrollRange();
    assert('The line is measured as drawn: as tall as its line width, as Fabric\'s own box says',
      near(box.height, line.strokeWidth, 0.5) && near(box.width, fabricBox.width, 0.5) && near(box.top, fabricBox.top, 0.5), JSON.stringify(box));
    assert('The pages and objects, and the scroll range, are the same as before the drag',
      JSON.stringify(Z.contentBounds()) === JSON.stringify(content) && after.h === before.h && after.w === before.w && after.y0 === before.y0, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

    // 2. Other objects drawn with strokeUniform, scaled: measured as Fabric measures them; others unchanged.
    const box2 = new fabric.Rect({ left: 100, top: 100, width: 50, height: 40, stroke: '#000', strokeWidth: 6, strokeUniform: true, fill: 'transparent', scaleX: 4, scaleY: 0.5, angle: 30 });
    const plain = new fabric.Rect({ left: 300, top: 100, width: 50, height: 40, stroke: '#000', strokeWidth: 6, fill: 'transparent', scaleX: 2, scaleY: 3 });
    canvas.add(box2, plain); box2.setCoords(); plain.setCoords();
    const fb = box2.getBoundingRect(true, true), ab = Z.absoluteBox(box2);
    assert('A rotated, stretched box with strokeUniform: the same box as Fabric\'s',
      near(ab.width, fb.width, 0.01) && near(ab.height, fb.height, 0.01) && near(ab.left, fb.left, 0.01) && near(ab.top, fb.top, 0.01), `${JSON.stringify(ab)} vs ${JSON.stringify(fb)}`);
    const pb = Z.absoluteBox(plain);
    assert('A box whose line scales with it is measured as before: (50 + 6) × 2 by (40 + 6) × 3', near(pb.width, 112, 0.01) && near(pb.height, 138, 0.01), JSON.stringify(pb));
    canvas.remove(box2, plain);

    // 3. Saved and opened again: still measured as drawn.
    delete window.showSaveFilePicker; if (window.showSaveFilePicker) window.showSaveFilePicker = undefined; // saved as a download
    download = MFC_EXPORT.download; let saved = null;
    MFC_EXPORT.download = (blob, name) => { saved = { blob, name }; };
    await MFC_PROJECT.saveProject(false);
    await MFC_PROJECT.loadProject(new File([saved.blob], saved.name));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await settle();
    const reopened = canvas.getObjects().filter(o => o.mfcShapeKind === 'line').pop();
    assert('Saved and opened again, the stretched line keeps its scale and is measured as drawn; the scroll range stays near the page',
      reopened && reopened.scaleY > 100 && near(Z.absoluteBox(reopened).height, reopened.strokeWidth, 0.5) && Z.contentBounds().top === 0 && Z.contentBounds().bottom === 700,
      JSON.stringify(Z.contentBounds()));

    // 4. Fit page: the button next to Fit selection, Ctrl+0, the View menu.
    const button = $('zoom-page');
    assert('A Fit page button sits next to Fit selection in the top bar, with a title, a name and its own icon',
      button && button.nextElementSibling === $('zoom-selection') && button.title.includes('Ctrl+0') && button.getAttribute('aria-label') === 'Fit page' &&
      button.querySelector('use').getAttribute('href') === '#i-fit-page' && $('i-fit-page') && !button.disabled);
    await away();
    assert('(the page is out of view)', !showsCentred(pageBox()));
    button.click(); await frame();
    assert('Fit page shows the whole page, centred', showsCentred(pageBox()), JSON.stringify(Z.viewRect()));
    await away(); await keydown('0', { ctrlKey: true, code: 'Digit0' });
    assert('Ctrl+0 still does it', showsCentred(pageBox()), JSON.stringify(Z.viewRect()));
    const fitMenuItem = document.querySelector('[data-action="view.fit-page"]');
    await away(); fitMenuItem.click(); await frame();
    assert('View ▸ Fit page does it, its title and shortcut shown', showsCentred(pageBox()) && fitMenuItem.title && fitMenuItem.textContent.includes('Fit page'), fitMenuItem.textContent);

    // 5. Fit all: View menu, Shift+1, the command palette's list.
    const far = new fabric.Rect({ left: 6000, top: 3000, width: 200, height: 100, fill: '#c33' });
    far.mfcId = 'far'; far.mfcType = 'shape'; canvas.add(far); far.setCoords(); MFC.pushHistory(); await settle();
    const all = () => { const c = Z.contentBounds(); return { left: c.left, top: c.top, width: c.right - c.left, height: c.bottom - c.top }; };
    const fitAll = $('menu-fit-all');
    assert('View ▸ Fit all is in the menu, after Fit page, with its title and Shift+1', fitAll && fitAll.previousElementSibling === fitMenuItem && fitAll.title.length > 20 &&
      fitAll.textContent.includes('Fit all') && fitAll.dataset.shortcut === 'Shift+1' && fitAll.title.includes('Shift+1'), fitAll && fitAll.title);
    await away(); fitAll.click(); await frame();
    assert('Fit all shows the page and an object far from it, both whole', showsCentred(all()) && all().width > 6000, JSON.stringify(Z.viewRect()));
    await away(); await keydown('!', { shiftKey: true, code: 'Digit1' });
    assert('Shift+1 does it', showsCentred(all()), JSON.stringify(Z.viewRect()));
    const command = A.actionById('view.fit-all');
    assert('The command palette lists it in View', command && command.category === 'View' && command.label === 'Fit all' && command.palette !== false);

    // 6. The right-click menu on an empty spot of the page.
    Z.zoomToPage(); await frame(); canvas.discardActiveObject(); await frame();
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2, ...client(950, 650) }));
    await frame();
    const items = [...document.querySelectorAll('.context-menu .context-item')];
    const fitPageItem = items.find(b => b.dataset.action === 'fit-page'), fitAllItem = items.find(b => b.dataset.action === 'fit-all');
    assert('Right-click on an empty spot of the page: Fit page and Fit all, each with a title, before Paste', fitPageItem && fitAllItem && fitPageItem.title && fitAllItem.title &&
      items.indexOf(fitAllItem) < items.findIndex(b => b.dataset.action === 'paste'), items.map(b => b.textContent).join(','));
    fitAllItem.click(); await frame();
    assert('Its Fit all shows everything', showsCentred(all()) && !document.querySelector('.context-menu'));
    const onPasteboard = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2, ...client(-100, -100) });
    canvas.upperCanvasEl.dispatchEvent(onPasteboard); await frame();
    assert('On the pasteboard the browser keeps its own menu, as before', !document.querySelector('.context-menu') && !onPasteboard.defaultPrevented);
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2, ...client(50, 50) }));
    await frame();
    document.querySelector('.context-menu [data-action="fit-page"]').click(); await frame();
    assert('Its Fit page shows the page', showsCentred(pageBox()));
    canvas.setActiveObject(far); await frame();
    const c = far.getCenterPoint();
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2, ...client(c.x, c.y) }));
    await frame();
    assert('On an object, the menu has neither (they are about the empty page)', document.querySelector('.context-menu') && !document.querySelector('.context-menu [data-action^="fit-"]'));
    document.querySelector('.context-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  } finally {
    P.setGlobalPreference('snap.enabled', snap);
    if (download) MFC_EXPORT.download = download;
    if (saveDescriptor) Object.defineProperty(window, 'showSaveFilePicker', saveDescriptor); else delete window.showSaveFilePicker;
    document.querySelectorAll('.context-menu, .recovery-modal').forEach(m => m.remove());
    MFC.setTool('select');
  }
  return checks;
}
