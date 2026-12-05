// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T7: Copy and Paste in the right-click menu. Headless step (real mouse and keyboard):
   - right-click Copy, then right-click Paste on the empty page duplicates the objects centred on the point
     clicked, on the same page and on another page, as one History step; Copy is shown only with a selection,
     Paste also in the empty page's menu; both show their shortcut (Ctrl+C, Ctrl+V) and sit just before
     "Copy for other software…", which is unchanged;
   - the keyboard path: Shift+F10 or the Menu key, the arrow keys and Enter; Paste then places the objects where
     Ctrl+V puts them (24 px from the originals);
   - with nothing copied in FluoForge, Paste reads the browser's clipboard (navigator.clipboard.read) and pastes a
     picture as Ctrl+V does; a browser that refuses gets a message saying to press Ctrl+V; a browser that cannot
     read it shows Paste disabled, its title saying why;
   - Chromium, with the real system clipboard: menu Copy leaves FluoForge's marker on the clipboard, so a later
     Ctrl+V pastes the objects and not the picture copied before; Paste reads a picture copied elsewhere;
   - a customised menu saved by an older version (without Copy and Paste) still loads, unchanged, and Preferences ▸
     Context menu offers the two new items.
   Run alone: node tests/run-headless.mjs --suite=context-copy-paste [--browser=chromium] */

const OLD_MENU = ['info', 'modify-points', 'adjust-crop', 'copy-display', 'paste-display', 'replace', 'bring-forward', 'send-backward',
  'bring-to-front', 'send-to-back', 'group', 'crop-to-shape', 'copy-external', 'delete']; // v0.1.75 defaults, Lock position removed, Delete added

export async function runContextCopyPaste({ browserType, origin, log, openPage }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const chromium = browserType.name() === 'chromium';
  const browser = await browserType.launch();
  try {
    const { context, page } = await openPage(browser, origin, '/?test=context-copy-paste', log);
    if (chromium) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    const ready = () => page.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_PROJECT === 'object' && typeof MFC === 'object');
    await ready();

    /** A new two-page figure with three boxes on page 1; red and green selected. */
    const setup = () => page.evaluate(async () => {
      await MFC_PROJECT.createProject({ name: 'Copy paste', width: 1000, height: 700, unit: 'px', dpi: 300, pages: 2 });
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
      const canvas = MFC.getCanvas();
      const box = (name, fill, left, top) => { const r = new fabric.Rect({ left, top, width: 80, height: 60, fill, mfcType: 'shape', mfcShapeKind: 'rect', mfcId: 'shape' + name, mfcName: name }); canvas.add(r); return r; };
      const red = box('red', '#e33', 100, 100), green = box('green', '#3a3', 220, 140); box('blue', '#33e', 400, 100);
      MFC.setTool('select'); MFC.pushHistory();
      MFC.scrollToPage(0); // (it clears the selection)
      canvas.setActiveObject(new fabric.ActiveSelection([red, green], { canvas })); canvas.requestRenderAll();
    });
    /** Client coordinates of a page point (scene coordinates), and whether it is in view. */
    const client = (x, y) => page.evaluate(([x, y]) => {
      const canvas = MFC.getCanvas(), v = canvas.viewportTransform, r = canvas.upperCanvasEl.getBoundingClientRect();
      const s = r.width / canvas.getWidth(), cx = r.left + (x * v[0] + v[4]) * s, cy = r.top + (y * v[3] + v[5]) * s;
      const wrap = document.getElementById('canvas-wrap').getBoundingClientRect();
      return { x: cx, y: cy, visible: cx > wrap.left && cx < wrap.right && cy > wrap.top && cy < wrap.bottom };
    }, [x, y]);
    const state = () => page.evaluate(() => {
      const canvas = MFC.getCanvas(), objs = canvas.getObjects().filter(o => o.mfcType === 'shape' || o.mfcType === 'mfcImage');
      const sel = canvas.getActiveObjects(), b = sel.length ? canvas.getActiveObject().getBoundingRect(true, true) : null;
      return { count: objs.length, images: objs.filter(o => o.mfcType === 'mfcImage').length, history: MFC.getHistory().index,
        selected: sel.map(o => { // inside a selection, left and top are from the selection's centre
          const left = o.group ? o.group.left + o.left + o.group.width / 2 : o.left, top = o.group ? o.group.top + o.top + o.group.height / 2 : o.top;
          return { name: o.mfcName || o.mfcType, left: Math.round(left), top: Math.round(top), id: o.mfcId,
            page: MFC.pageIndexForBox({ left, top, width: o.getScaledWidth(), height: o.getScaledHeight() }) }; }),
        centre: b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null };
    });
    const menu = () => page.evaluate(() => {
      const m = document.querySelector('.context-menu');
      return m ? [...m.querySelectorAll('.context-item, .context-separator')].map(e => (e.classList.contains('context-separator') ? '|' : [e.dataset.action, e.disabled ? 'off' : 'on', e.dataset.shortcut || '', e.title].join('~'))) : null;
    });
    const item = (rows, id) => (rows || []).map(r => r.split('~')).find(r => r[0] === id) || null;
    const rightClick = async (x, y) => {
      const p = await client(x, y);
      if (!p.visible) throw new Error(`point ${x},${y} is not in view`);
      await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(80);
      return menu();
    };
    const choose = async id => { await page.click(`.context-menu [data-action="${id}"]`); await page.waitForTimeout(250); };
    const toast = () => page.evaluate(() => document.getElementById('toast').textContent);
    const near = (a, b) => !!a && Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;

    // ======== right-click Copy, then Paste on the same page and on another page ========
    await setup();
    const onSelection = await rightClick(140, 130); // inside the red box, part of the selection
    const copyItem = item(onSelection, 'copy'), pasteItem = item(onSelection, 'paste');
    const ids = onSelection.map(r => r.split('~')[0]);
    assert('Right-clicking the selection shows Copy (Ctrl+C) and Paste (Ctrl+V), just before "Copy for other software…", in one group',
      copyItem && copyItem[1] === 'on' && copyItem[2] === 'Ctrl+C' && pasteItem && pasteItem[2] === 'Ctrl+V' &&
      ids.indexOf('copy') + 1 === ids.indexOf('paste') && ids.indexOf('paste') + 1 === ids.indexOf('copy-external') && ids[ids.indexOf('copy') - 1] === '|',
      JSON.stringify(onSelection));
    assert('Copy\'s title says what it copies; "Copy for other software…" is unchanged',
      /^Copy the selected objects, to paste in this figure or another/.test(copyItem[3]) && /^Copy the selection to the clipboard as an SVG picture/.test(item(onSelection, 'copy-external')[3]), JSON.stringify(onSelection));
    await choose('copy');
    const before = await state();
    const emptyMenu = await rightClick(700, 500); // the empty page 1
    const emptyPaste = item(emptyMenu, 'paste');
    assert('The empty page\'s menu has Paste, enabled, with its title; Copy is not there (nothing selected)',
      !item(emptyMenu, 'copy') && emptyPaste && emptyPaste[1] === 'on' && /^Paste the 2 objects copied in FluoForge, centred where you right-clicked/.test(emptyPaste[3]), JSON.stringify(emptyMenu));
    await choose('paste');
    const same = await state();
    assert('Paste duplicates the two objects, centred on the point right-clicked on the same page',
      same.count === before.count + 2 && same.selected.length === 2 && same.selected.every(o => o.page === 0 && /^shape/.test(o.id) && !['shapered', 'shapegreen'].includes(o.id)) &&
      near(same.centre, { x: 700, y: 500 }), JSON.stringify({ before, same }));
    assert('The paste is one History step', same.history === before.history + 1, JSON.stringify({ before: before.history, after: same.history }));
    await page.evaluate(() => MFC.undo()); await page.waitForTimeout(150);
    const undone = await state();
    assert('One Undo removes both pasted objects', undone.count === before.count, JSON.stringify(undone));

    // Page 2: 700 px tall pages, 120 px apart: page 2 starts at y = 820.
    await page.evaluate(() => MFC.scrollToPage(1)); await page.waitForTimeout(150);
    const second = await rightClick(500, 1100);
    assert('On another page, the empty page\'s menu has Paste too', item(second, 'paste')?.[1] === 'on', JSON.stringify(second));
    await choose('paste');
    const other = await state();
    assert('Paste on another page puts the objects on that page, centred on the point right-clicked',
      other.count === before.count + 2 && other.selected.every(o => o.page === 1) && near(other.centre, { x: 500, y: 1100 }), JSON.stringify(other));

    // On an object: Paste centres the copy where that object was right-clicked.
    await page.evaluate(() => MFC.scrollToPage(0)); await page.waitForTimeout(150);
    const onBlue = await rightClick(420, 120);
    assert('Right-clicking one object shows Copy and Paste for it', item(onBlue, 'copy')?.[1] === 'on' && /^Copy this object/.test(item(onBlue, 'copy')[3]) && item(onBlue, 'paste')?.[1] === 'on', JSON.stringify(onBlue));
    await choose('paste');
    const onObject = await state();
    assert('Paste from an object\'s menu centres the objects on the point right-clicked', near(onObject.centre, { x: 420, y: 120 }) && onObject.selected.length === 2, JSON.stringify(onObject));

    // ======== the keyboard path ========
    await page.evaluate(() => { const c = MFC.getCanvas(), blue = c.getObjects().find(o => o.mfcId === 'shapeblue'); c.setActiveObject(blue); c.requestRenderAll(); document.activeElement?.blur(); });
    const keyItem = async (id, open = 'Shift+F10') => {
      await page.keyboard.press(open); await page.waitForTimeout(80);
      const rows = await menu();
      const enabled = rows.filter(r => r !== '|' && r.split('~')[1] === 'on').map(r => r.split('~')[0]);
      const at = enabled.indexOf(id), focused = await page.evaluate(() => document.activeElement.dataset.action);
      for (let i = enabled.indexOf(focused); i < at; i++) await page.keyboard.press('ArrowDown');
      const reached = await page.evaluate(() => document.activeElement.dataset.action);
      await page.keyboard.press('Enter'); await page.waitForTimeout(250);
      return { rows, reached };
    };
    const copied = await keyItem('copy');
    const blueAt = await page.evaluate(() => { const o = MFC.getCanvas().getObjects().find(o => o.mfcId === 'shapeblue'); return { left: o.left, top: o.top }; });
    const keyMenu = await keyItem('paste');
    const keyed = await state();
    assert('From the keyboard (Shift+F10, arrow keys, Enter) Copy and Paste are reached and run',
      copied.reached === 'copy' && keyMenu.reached === 'paste' && keyed.selected.length === 1 && keyed.selected[0].name === 'blue' && keyed.selected[0].id !== 'shapeblue', JSON.stringify({ copied: copied.reached, keyMenu: keyMenu.reached, keyed }));
    assert('From the keyboard, Paste places the object where Ctrl+V does (24 px from the original), and its title does not mention a click point',
      keyed.selected[0].left === Math.round(blueAt.left + 24) && keyed.selected[0].top === Math.round(blueAt.top + 24) && !/right-clicked/.test(item(keyMenu.rows, 'paste')[3]),
      JSON.stringify({ blueAt, pasted: keyed.selected[0] }));
    await page.evaluate(() => { const c = MFC.getCanvas(); c.discardActiveObject(); c.requestRenderAll(); document.activeElement?.blur(); });
    const viaMenuKey = await keyItem('paste', 'ContextMenu');
    const menuKeyed = await state();
    assert('The Menu key with nothing selected opens the page\'s menu: Paste is there and pastes the copy where Ctrl+V does',
      viaMenuKey.reached === 'paste' && !item(viaMenuKey.rows, 'copy') && menuKeyed.count === keyed.count + 1 && menuKeyed.selected[0].left === Math.round(blueAt.left + 24), JSON.stringify(menuKeyed));

    // ======== Chromium, the real system clipboard ========
    if (chromium) {
      const png = await page.evaluate(async () => {
        const c = document.createElement('canvas'); c.width = 40; c.height = 30; const x = c.getContext('2d'); x.fillStyle = '#c3c'; x.fillRect(0, 0, 40, 30);
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return (await navigator.clipboard.read())[0].types.join();
      });
      await page.evaluate(() => { const c = MFC.getCanvas(); c.setActiveObject(c.getObjects().find(o => o.mfcId === 'shapered')); c.requestRenderAll(); });
      await rightClick(140, 130); await choose('copy');
      const text = await page.evaluate(() => navigator.clipboard.readText());
      assert('Chromium: menu Copy leaves FluoForge\'s marker on the system clipboard (it held a picture before)', png === 'image/png' && /^FluoForge: 1 object copied, to paste in FluoForge/.test(text), JSON.stringify({ png, text }));
      const beforeKeys = await state();
      await page.mouse.click((await client(800, 600)).x, (await client(800, 600)).y); // the canvas has the focus
      await page.evaluate(() => { const c = MFC.getCanvas(); c.setActiveObject(c.getObjects().find(o => o.mfcId === 'shapered')); c.requestRenderAll(); });
      await page.keyboard.press('Control+V'); await page.waitForTimeout(400);
      const afterKeys = await state();
      assert('Chromium: Ctrl+V after menu Copy pastes the copied object, not the picture copied before', afterKeys.count === beforeKeys.count + 1 && afterKeys.images === beforeKeys.images && afterKeys.selected[0]?.name === 'red', JSON.stringify({ beforeKeys, afterKeys }));
    }

    // ======== nothing copied in FluoForge: the browser's clipboard ========
    await page.reload(); await ready(); await setup();
    const fakeRead = mode => page.evaluate(mode => {
      const clip = navigator.clipboard;
      if (mode === 'none') { Object.defineProperty(clip, 'read', { value: undefined, configurable: true }); return; }
      if (mode === 'refuse') { Object.defineProperty(clip, 'read', { value: () => Promise.reject(new DOMException('Read permission denied.', 'NotAllowedError')), configurable: true }); return; }
      Object.defineProperty(clip, 'read', { configurable: true, value: async () => {
        const c = document.createElement('canvas'); c.width = 48; c.height = 32; const x = c.getContext('2d'); x.fillStyle = '#2b8'; x.fillRect(0, 0, 48, 32);
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        return [{ types: ['text/html', 'image/png'], getType: async t => (t === 'image/png' ? blob : new Blob(['<img src="x.png">'], { type: 'text/html' })) }];
      } });
    }, mode);
    await fakeRead('none');
    const nothing = item(await rightClick(700, 500), 'paste');
    assert('With nothing copied and a browser that cannot read the clipboard, Paste is disabled and its title says why',
      nothing && nothing[1] === 'off' && /^Nothing to paste: copy objects in FluoForge first\. To paste from another application, press Ctrl\+V/.test(nothing[3]), JSON.stringify(nothing));
    await page.keyboard.press('Escape');
    await fakeRead('picture');
    const readable = item(await rightClick(700, 500), 'paste');
    assert('With nothing copied and a browser that can read the clipboard, Paste is enabled for what another application copied',
      readable && readable[1] === 'on' && /another application/.test(readable[3]), JSON.stringify(readable));
    const beforeRead = await state();
    await choose('paste'); await page.waitForFunction(n => MFC.getCanvas().getObjects().filter(o => o.mfcType === 'mfcImage').length > n, beforeRead.images, { timeout: 8000 });
    await page.waitForTimeout(200);
    const read = await state();
    assert('Paste reads the browser\'s clipboard and pastes the picture as an image panel, as Ctrl+V does, in one History step',
      read.images === beforeRead.images + 1 && read.history === beforeRead.history + 1 && /Pasted image\.png as an image panel/.test(await toast()), JSON.stringify({ beforeRead, read, toast: await toast() }));
    await fakeRead('refuse');
    await rightClick(700, 500); await choose('paste');
    const refused = await toast(), afterRefuse = await state();
    assert('A browser that refuses gets a message saying to press Ctrl+V; nothing is added',
      /does not let FluoForge read the clipboard from this menu\. Press (Ctrl|Cmd)\+V/.test(refused) && afterRefuse.count === read.count && afterRefuse.history === read.history, refused);

    if (chromium) {
      await page.evaluate(async () => {
        delete navigator.clipboard.read; // the browser's own read again
        const c = document.createElement('canvas'); c.width = 30; c.height = 20; const x = c.getContext('2d'); x.fillStyle = '#fa0'; x.fillRect(0, 0, 30, 20);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': await new Promise(r => c.toBlob(r, 'image/png')) })]);
      });
      const beforeReal = await state();
      await rightClick(700, 500); await choose('paste');
      await page.waitForFunction(n => MFC.getCanvas().getObjects().filter(o => o.mfcType === 'mfcImage').length > n, beforeReal.images, { timeout: 8000 });
      assert('Chromium: Paste reads a picture really on the system clipboard', (await state()).images === beforeReal.images + 1);
    }

    // ======== an older customised menu ========
    await page.evaluate(ids => localStorage.setItem('fluoforge-preferences', JSON.stringify({ version: 1, values: { 'menu.items': ids } })), OLD_MENU);
    await page.reload(); await ready(); await setup();
    const oldRows = await rightClick(140, 130);
    const oldIds = oldRows.filter(r => r !== '|').map(r => r.split('~')[0]);
    assert('A customised menu saved by an older version (no Copy or Paste) still loads, unchanged: Delete is there, Lock position is not',
      oldIds.includes('delete') && !oldIds.includes('lock-position') && !oldIds.includes('copy') && !oldIds.includes('paste') && oldIds.includes('copy-external') && oldIds.at(-1) === 'customise', oldIds.join());
    await choose('customise'); await page.waitForTimeout(200);
    const prefs = await page.evaluate(() => [...document.querySelectorAll('#pref-menu-items input[type=checkbox]')].map(b => b.value + ':' + (b.checked ? 1 : 0) + ':' + b.parentElement.textContent.trim()));
    assert('Preferences ▸ Context menu offers Copy and Paste, unticked for that menu; the old choices stay ticked',
      prefs.includes('copy:0:Copy') && prefs.includes('paste:0:Paste') && prefs.includes('delete:1:Delete') && prefs.includes('lock-position:0:Lock position'), prefs.join());
    await page.evaluate(() => localStorage.removeItem('fluoforge-preferences'));
    await context.close();
  } finally { await browser.close(); }
  return checks;
}
