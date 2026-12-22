// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
/* P5-T6: Grid, Quick figure and Series montage on the tool rail. Headless step (real mouse and keyboard):
   - without a figure the three buttons are disabled, their title saying why;
   - with a Z stack selected, each button, clicked, does what its menu item does (Arrange ▸ Grid… shows and
     focuses the Grid panel; Image ▸ Quick figure… and Image ▸ Series montage… open their dialogs), and the
     active tool does not change; the buttons are never pressed;
   - the rail's arrow keys reach them from the last tool (Freehand since P5-T10), Enter and Space run them, and the keyboard focus shows
     their title;
   - the menus are unchanged: the same three items, labels, actions and titles;
   - P5-T5: the Scale bar ("10 µm" above the bar), Shape (a rectangle and a filled circle) and Annotate (an arrow, an
     arrowhead alone, "z=2 t=5") icons: their text inside the icon and at least 4 px tall, drawn in the button's
     colour in all four themes; the three tools keep their names, titles and shortcuts.
   Run alone: node tests/run-headless.mjs --suite=rail-commands [--browser=chromium] */

export async function runRailCommands({ browserType, origin, log, openPage }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const browser = await browserType.launch();
  try {
    const { context, page } = await openPage(browser, origin, '/?test=rail-commands', log);
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_PROJECT === 'object' && document.getElementById('rail-grid')?.dataset.railReady);
    const IDS = ['rail-grid', 'rail-quick-figure', 'rail-series'];
    const state = () => page.evaluate(ids => ids.map(id => { const b = document.getElementById(id); return { id, disabled: b.disabled, title: b.title, pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('active') }; }), IDS);

    // ---- no figure ----
    const closed = await page.evaluate(() => { if (MFC.hasDocument) MFC.closeDocument(); return !MFC.hasDocument; });
    const before = await state();
    assert('Without a figure the three rail buttons are disabled, their title saying why', closed && before.every(b => b.disabled && /Open or create a figure first\.$/.test(b.title)), JSON.stringify(before));

    // ---- a figure with a Z stack, selected ----
    await page.evaluate(async () => {
      await MFC_PROJECT.createProject({ name: 'Rail', width: 20, height: 15, unit: 'cm', dpi: 300, pages: 1 });
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
      const W = 64, H = 48, C = 2, Z = 3, pages = [];
      for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) { const p = new Uint16Array(W * H); for (let i = 0; i < W * H; i++) p[i] = (i * (c + 3) + z * 97) % 4096; pages.push(p); }
      const header = `ImageJ=1.54p\nimages=${C * Z}\nchannels=${C}\nslices=${Z}\nhyperstack=true\nmode=composite\nmin=0\nmax=4095\n`;
      const desc = new TextEncoder().encode(header + '\0'), tags = 10, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
      let size = 8 + desc.length;
      const layout = pages.map(() => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
      const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
      u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
      pages.forEach((pg, i) => {
        const { ifd, data } = layout[i]; let p = ifd; dv.setUint16(p, tags, true); p += 2;
        const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
        tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
        tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes);
        dv.setUint32(p, i + 1 < pages.length ? layout[i + 1].ifd : 0, true);
        new Uint8Array(buf, data, planeBytes).set(new Uint8Array(pg.buffer));
      });
      await MFC.importFiles([new File([buf], 'stack.tif', { type: 'image/tiff' })]); await MFC_TIFF.whenIdle();
      const canvas = MFC.getCanvas(), img = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
      canvas.setActiveObject(img); canvas.requestRenderAll();
    });
    const open = await state();
    const menuTitles = await page.evaluate(() => ['btn-grid', 'btn-quick-figure', 'btn-series'].map(id => document.getElementById(id).title));
    assert('With a figure open they are enabled, each with its menu item\'s title', open.every((b, i) => !b.disabled && b.title === menuTitles[i] && b.title.length > 20), JSON.stringify({ open, menuTitles }));

    // What each command did: the Grid panel shown and focused, or the dialog opened (its title).
    const result = () => page.evaluate(() => {
      const grid = document.getElementById('panel-grid'), dialog = document.querySelector('.quick-figure-backdrop, .series-backdrop');
      return { grid: !grid.classList.contains('hidden') && grid.classList.contains('panel-focused'),
        dialog: dialog ? dialog.className.split(' ').find(c => c !== 'modal-backdrop') + ': ' + (dialog.querySelector('h2, h3')?.textContent || '') : null, tool: MFC.currentTool };
    });
    const reset = async () => {
      if (await page.evaluate(() => !!document.querySelector('.quick-figure-backdrop, .series-backdrop'))) await page.keyboard.press('Escape');
      await page.evaluate(() => {
        document.getElementById('panel-grid').classList.add('hidden');
        document.querySelectorAll('.panel-focused').forEach(p => p.classList.remove('panel-focused'));
        const canvas = MFC.getCanvas(), img = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
        canvas.setActiveObject(img); canvas.requestRenderAll();
      });
      await page.waitForTimeout(50);
    };
    const viaMenu = async (menu, item) => { await page.click('#' + menu); await page.click('#' + item); await page.waitForTimeout(150); return result(); };
    const viaRail = async id => { await page.click('#' + id); await page.waitForTimeout(150); return result(); };

    await reset();
    const toolBefore = await page.evaluate(() => MFC.currentTool);
    const pairs = [['Grid', 'menu-arrange', 'btn-grid', 'rail-grid', r => r.grid], ['Quick figure', 'menu-image', 'btn-quick-figure', 'rail-quick-figure', r => /^quick-figure-backdrop/.test(r.dialog || '')],
      ['Series montage', 'menu-image', 'btn-series', 'rail-series', r => /^series-backdrop/.test(r.dialog || '')]];
    for (const [name, menu, item, rail, did] of pairs) {
      const fromMenu = await viaMenu(menu, item); await reset();
      const fromRail = await viaRail(rail);
      const after = await state();
      assert(`${name}: the rail button does what its menu item does, and the active tool stays (${toolBefore})`,
        did(fromMenu) && JSON.stringify(fromRail) === JSON.stringify(fromMenu) && fromRail.tool === toolBefore, JSON.stringify({ fromMenu, fromRail }));
      assert(`${name}: the button is a command, never pressed`, after.every(b => b.pressed === null && !b.active), JSON.stringify(after));
      await reset();
    }

    // ---- the keyboard: arrows from the last tool (Freehand, P5-T10), Enter and Space ----
    await page.focus('#tool-freehand');
    await page.keyboard.press('ArrowDown');
    const first = await page.evaluate(() => document.activeElement.id);
    await page.keyboard.press('ArrowDown');
    const second = await page.evaluate(() => ({ id: document.activeElement.id, tip: getComputedStyle(document.activeElement.querySelector('.tool-tip')).opacity,
      tipText: document.activeElement.querySelector('.tool-tip').textContent, outline: getComputedStyle(document.activeElement).outlineStyle }));
    await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    const entered = await result();
    assert('The rail\'s arrow keys go from the last tool (Freehand) to Grid, then Quick figure; focused from the keyboard, the button shows its title and a focus ring',
      first === 'rail-grid' && second.id === 'rail-quick-figure' && second.tip === '1' && /Quick figure/.test(second.tipText) && second.outline !== 'none', JSON.stringify({ first, second }));
    assert('Enter runs the focused button (Quick figure opens its dialog)', /^quick-figure-backdrop/.test(entered.dialog || ''), JSON.stringify(entered));
    await reset();
    await page.focus('#rail-series');
    await page.keyboard.press('Space'); await page.waitForTimeout(150);
    const spaced = await result();
    assert('Space runs it too (Series montage opens its dialog)', /^series-backdrop/.test(spaced.dialog || ''), JSON.stringify(spaced));
    await reset();

    // ---- P5-T5: the Scale bar, Shape and Annotate icons (chosen from a mock-up), in all four themes ----
    const icons = await page.evaluate(() => {
      const out = { themes: [] };
      const sym = id => document.getElementById(id);
      out.scalebar = { text: [...sym('i-scalebar').querySelectorAll('text')].map(t => t.textContent).join('|'), bar: !!sym('i-scalebar').querySelector('rect[fill=currentColor]') };
      out.shape = { rect: !!sym('i-shape').querySelector('rect'), circle: !!sym('i-shape').querySelector('circle[fill=currentColor]') };
      out.arrow = { text: [...sym('i-arrow').querySelectorAll('text')].map(t => t.textContent).join('|'), head: !!sym('i-arrow').querySelector('path[fill=currentColor]'), paths: sym('i-arrow').querySelectorAll('path').length };
      const tools = ['tool-scalebar', 'tool-shape', 'tool-annotate'].map(id => document.getElementById(id));
      out.labels = tools.map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-keyshortcuts'), b.title, b.querySelector('use').getAttribute('href'), b.querySelector('.tool-key')?.textContent].join(' / '));
      const saved = document.documentElement.dataset.theme;
      for (const theme of ['light', 'sage', 'dark', 'slate']) {
        document.documentElement.dataset.theme = theme;
        // The icon's text and marks, drawn: inside the 20 × 20 icon, at least 4 px tall on screen, in the button's colour.
        const b = document.getElementById('tool-scalebar'), use = b.querySelector('svg'), r = use.getBoundingClientRect();
        const box = new DOMRect(r.x, r.y, r.width, r.height);
        out.themes.push({ theme, colour: getComputedStyle(use).color === getComputedStyle(b).color, size: Math.round(box.width) });
      }
      if (saved) document.documentElement.dataset.theme = saved; else delete document.documentElement.dataset.theme;
      // The text fits the icon (its 20 × 20 box), measured in a sample of the symbol drawn alone.
      const probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); probe.setAttribute('viewBox', '0 0 20 20');
      probe.setAttribute('width', '18'); probe.setAttribute('height', '18'); probe.style.position = 'absolute'; document.body.append(probe);
      out.fits = ['i-scalebar', 'i-arrow'].map(id => { probe.replaceChildren(...[...sym(id).childNodes].map(n => n.cloneNode(true)));
        return [...probe.querySelectorAll('text')].every(t => { const bb = t.getBBox(); return bb.x >= -0.3 && bb.y >= -0.3 && bb.x + bb.width <= 20.3 && bb.height * 18 / 20 >= 4; }); });
      probe.remove();
      return out;
    });
    assert('P5-T5: the Scale bar icon is "10 µm" above the bar; Shape a rectangle and a filled circle; Annotate an arrow, an arrowhead alone and "z=2" "t=5"',
      icons.scalebar.text === '10 µm' && icons.scalebar.bar && icons.shape.rect && icons.shape.circle && icons.arrow.text === 'z=2|t=5' && icons.arrow.head && icons.arrow.paths === 2, JSON.stringify(icons));
    assert('P5-T5: the icons\' text fits inside the icon and is at least 4 px tall at the rail\'s size', icons.fits.every(Boolean), JSON.stringify(icons.fits));
    assert('P5-T5: in all four themes the icons are drawn in the button\'s colour (18 px)', icons.themes.every(t => t.colour && t.size === 18), JSON.stringify(icons.themes));
    assert('P5-T5: the three tools keep their names, titles and shortcuts', icons.labels.join(' # ') === [
      'Scale bar / S / Scale bar tool (S) / #i-scalebar / S', 'Shape / R / Shape tool (R): box, rounded box, ellipse, line, arrows, triangle or star / #i-shape / R',
      'Arrows and markers / A / Annotate tool (A): arrows and markers. Select an image first, then click to place arrows, arrowheads, asterisks and markers, or drag for a dashed ROI, linked to the image; also its channel, Z, time or magnification label / #i-arrow / A'].join(' # '), icons.labels.join(' # '));

    // ---- the menus are unchanged ----
    const menus = await page.evaluate(() => ['btn-grid', 'btn-quick-figure', 'btn-series'].map(id => { const b = document.getElementById(id);
      return [b.dataset.action, b.getAttribute('role'), b.closest('[role=menu]')?.id, b.querySelector('.menu-label')?.textContent].join('|'); }));
    assert('The menus are unchanged: Arrange ▸ Grid…, Image ▸ Quick figure… and Image ▸ Series montage… are still there, with their actions',
      menus.join() === 'arrange.grid|menuitem|menu-arrange-list|Grid…,image.quick-figure|menuitem|menu-image-list|Quick figure…,image.series|menuitem|menu-image-list|Series montage…', menus.join());
    await context.close();
  } finally { await browser.close(); }
  return checks;
}
