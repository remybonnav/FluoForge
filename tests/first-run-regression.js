/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P4-T3: the first run.
   - Image files dropped on the empty workspace (or chosen with File ▸ Import… with no figure open) make a
     figure whose page fits them: the images keep their size, in a row or a grid, with a 0.5 cm margin. A
     file that cannot be read leaves the workspace empty. With a figure open, a drop imports into it as before.
   - Open sample figure: the bundled sample image (assets/sample/), as a quick figure with a scale bar and a
     caption, on a page that fits, with no figure-check finding.
   - Recent projects: files opened or saved with a handle, kept in IndexedDB, newest first, at most 8, each
     reopened or removed from the empty screen. Only where the File System Access API exists (Chromium here:
     handles from the origin-private file system stand in for files chosen in the picker).
   - The tour: five steps (import, channels, quick figure, scale bar, export) beside their controls, on the
     sample figure when no figure is open; Back, Next, Skip and Esc; offered on the empty screen until finished
     or dismissed, and from View and the palette. */
async function runFirstRunRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const until = async (test, what, ms = 15000) => { const end = Date.now() + ms; while (!(await test())) { if (Date.now() > end) throw new Error('Timed out waiting for ' + what); await new Promise(r => setTimeout(r, 30)); } };
  const $ = id => document.getElementById(id);
  const A = await import(new URL('js/core/actions.js', document.baseURI).href);
  const F = await import(new URL('js/ui/first-run.js', document.baseURI).href);
  const R = await import(new URL('js/ui/recent.js', document.baseURI).href);
  const T = await import(new URL('js/ui/tour.js', document.baseURI).href);
  const C = await import(new URL('js/ui/figure-check.js', document.baseURI).href);
  const canvas = MFC.getCanvas(), wrap = $('canvas-wrap'), CM = 300 / 2.54, MARGIN = 0.5 * CM, GAP = 0.2 * CM;
  const pagePx = () => MFC.docPropsToPixels(MFC.getDocProps());
  const panels = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage' || o.mfcType === 'mfcVector');
  const box = o => o.getBoundingRect(true, true);
  const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
  /** A PNG file of w × h pixels. */
  const png = async (name, w, h, colour = '#3060c0') => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w / 4, h / 4, w / 2, h / 2);
    return new File([await new Promise(r => c.toBlob(r, 'image/png'))], name, { type: 'image/png' });
  };
  /** Drops files on the workspace as the browser does. */
  const drop = files => {
    const data = new DataTransfer(); files.forEach(f => data.items.add(f));
    for (const type of ['dragenter', 'dragover', 'drop']) wrap.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
  };
  const close = async () => { if (MFC.hasDocument) MFC.closeDocument(); canvas.getObjects().slice().forEach(o => canvas.remove(o)); await frame(); };
  const errorBox = () => document.querySelector('#error-toast:not(.hidden)');
  const savedPicker = window.showSaveFilePicker;
  try { localStorage.removeItem(T.TOUR_KEY); } catch (_) { /* storage blocked */ }
  try {
    await close();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());

    // ---- The empty screen ----
    T.refreshTourInvite();
    assert('The empty screen offers Create figure, Open project and Open sample figure, each with a title',
      ['empty-create-document', 'empty-open-project', 'empty-open-sample'].every(id => $(id) && !$(id).hidden && $(id).title));
    assert('…and the tour, until it is finished or dismissed', !$('tour-invite').hidden && $('tour-start').title && $('tour-dismiss').title);
    assert('Import is available with no figure open (menu, palette and its command)', !$('btn-import').disabled && A.actionAvailable(A.actionById('file.import'), {}));
    assert('File ▸ Open sample figure and View ▸ Take the tour are menu items of the registry',
      $('menu-open-sample').dataset.action === 'file.open-sample' && $('menu-open-sample').textContent.includes('Open sample figure') &&
      $('menu-tour').dataset.action === 'view.tour' && $('menu-tour').textContent.includes('Take the tour'));

    // ---- Dropping files on the empty workspace ----
    drop([await png('cells-a.png', 240, 180)]);
    await until(() => MFC.hasDocument && panels().length === 1, 'a figure from one dropped file');
    await MFC_TIFF.whenIdle(); await frame();
    let page = pagePx(), p = panels()[0], b = box(p);
    assert('One dropped image: a new figure named after the file, in cm at 300 dpi, one page',
      MFC.getDocProps().name === 'cells-a' && MFC.getDocProps().unit === 'cm' && MFC.getDocProps().dpi === 300 && MFC.pageCount() === 1, JSON.stringify(MFC.getDocProps()));
    assert('…the image at its own size, 0.5 cm from the top-left corner', near(b.width, 240) && near(b.height, 180) && near(b.left, MARGIN) && near(b.top, MARGIN), JSON.stringify(b));
    assert('…on a page that fits it with the same margin on every side', near(page.width, 240 + 2 * MARGIN, 2.5) && near(page.height, 180 + 2 * MARGIN, 2.5) &&
      page.width >= b.left + b.width + MARGIN - 0.5 && page.height >= b.top + b.height + MARGIN - 0.5, JSON.stringify(page));
    assert('…shown whole, its first History step being the finished figure, not saved yet',
      MFC.getHistory().index === 0 && MFC.getHistory().labels.length === 1 && $('workspace-empty').hidden && /not saved/i.test($('project-status').textContent));
    assert('…with the image selected, so its Channels panel is the next thing to see', canvas.getActiveObject() === p);

    // With a figure open, a drop imports into it and leaves the page alone.
    const before = JSON.stringify(MFC.getDocProps());
    drop([await png('extra.png', 60, 40)]);
    await until(() => panels().length === 2, 'the import into the open figure');
    assert('With a figure open, a drop imports into it and does not change the page', JSON.stringify(MFC.getDocProps()) === before && MFC.getDocProps().name === 'cells-a');
    await close();

    // Four files: a 2 × 2 grid, columns as wide as their widest image, rows as tall as their tallest.
    const sizes = [[200, 100], [120, 160], [80, 60], [150, 90]];
    drop(await Promise.all(sizes.map(([w, h], i) => png(`p${i + 1}.png`, w, h))));
    await until(() => MFC.hasDocument && panels().length === 4, 'a figure from four dropped files');
    await MFC_TIFF.whenIdle(); await frame();
    const byName = n => box(panels().find(o => o.mfcFileName === n));
    const [b1, b2, b3, b4] = ['p1.png', 'p2.png', 'p3.png', 'p4.png'].map(byName);
    page = pagePx();
    assert('Four dropped images: named after the first, "and 3 more"', MFC.getDocProps().name === 'p1 and 3 more');
    assert('…in a 2 × 2 grid in the order dropped, 0.2 cm apart, at their own sizes',
      near(b1.left, MARGIN) && near(b1.top, MARGIN) && near(b2.left, MARGIN + 200 + GAP) && near(b2.top, MARGIN) &&
      near(b3.left, MARGIN) && near(b3.top, MARGIN + 160 + GAP) && near(b4.left, MARGIN + 200 + GAP) && near(b4.top, b3.top) && near(b2.width, 120) && near(b4.height, 90),
      JSON.stringify([b1, b2, b3, b4]));
    assert('…and the page fits the grid with the margin', near(page.width, 2 * MARGIN + 200 + GAP + 150, 2.5) && near(page.height, 2 * MARGIN + 160 + GAP + 90, 2.5), JSON.stringify(page));
    const overlap = (a, c) => a.left < c.left + c.width - 0.5 && c.left < a.left + a.width - 0.5 && a.top < c.top + c.height - 0.5 && c.top < a.top + a.height - 0.5;
    assert('…without any two images overlapping', [b1, b2, b3, b4].every((a, i, all) => all.every((c, k) => k === i || !overlap(a, c))));
    await close();

    // Three files: one row.
    drop(await Promise.all([[100, 80], [100, 50], [70, 80]].map(([w, h], i) => png(`r${i}.png`, w, h))));
    await until(() => MFC.hasDocument && panels().length === 3, 'a figure from three dropped files');
    const tops = panels().map(o => box(o).top);
    assert('Up to three images are laid out in one row', tops.every(t => near(t, MARGIN)) && near(pagePx().width, 2 * MARGIN + 270 + 2 * GAP, 2.5));
    await close();

    // File ▸ Import… with no figure open does the same.
    const input = $('file-input'), data = new DataTransfer(); data.items.add(await png('picked.png', 90, 70));
    input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => MFC.hasDocument && panels().length === 1, 'a figure from the file input');
    assert('Import… with no figure open makes a figure that fits the chosen files', MFC.getDocProps().name === 'picked' && near(pagePx().width, 90 + 2 * MARGIN, 2.5));
    await close();

    // A file that cannot be read: its error, and the workspace stays empty.
    drop([new File([new Uint8Array([1, 2, 3, 4, 5, 6])], 'broken.tif', { type: 'image/tiff' })]);
    await until(() => errorBox(), 'the error for an unreadable file');
    await frame();
    assert('A dropped file that cannot be read: its error is shown and no figure is left open',
      !MFC.hasDocument && !$('workspace-empty').hidden && /broken\.tif/.test(errorBox().textContent), errorBox().textContent.slice(0, 200));
    errorBox().classList.add('hidden'); // as its close button does

    // ---- The sample figure ----
    $('empty-open-sample').click();
    await until(() => MFC.hasDocument && canvas.getObjects().some(o => o.mfcType === 'scalebar') && MFC.getHistory().labels.length === 1, 'the sample figure');
    await MFC_TIFF.whenIdle(); await frame();
    const images = canvas.getObjects().filter(o => o.mfcType === 'mfcImage'), registry = MFC.getRegistry();
    const raw = registry[images[0].mfcId].rawImage;
    assert('Open sample figure: a new figure, "Sample figure", not saved yet, one History step',
      MFC.getDocProps().name === 'Sample figure' && MFC.getHistory().index === 0 && /not saved/i.test($('project-status').textContent));
    assert('…from the bundled three-channel 12-bit image: names, colours, display ranges and pixel size from the file',
      raw.channels.map(c => `${c.name}/${c.color}/${c.min}-${c.max}`).join() === 'Nuclei/blue/15-2150,Actin/green/25-3000,Spots/magenta/15-1500' && raw.voxelSizeUm === 0.2 &&
      raw.width === 384 && raw.height === 288, raw.channels.map(c => `${c.name}/${c.color}/${c.min}-${c.max}`).join() + ' ' + raw.voxelSizeUm);
    const group = images[0].mfcMontageGroup;
    assert('…as a quick figure: four linked panels in a row (the three channels and the merge), with their headers',
      images.length === 4 && images.every(o => o.mfcMontageGroup === group) && images.filter(o => o.mfcMontageChannel === -1).length === 1 &&
      canvas.getObjects().filter(o => o.type === 'textbox' && o.mfcMontageGroup === group).length === 4);
    const merge = images.find(o => o.mfcMontageChannel === -1), bar = canvas.getObjects().find(o => o.mfcType === 'scalebar');
    assert('…a 20 µm scale bar attached to the merge, and a caption that gives its length',
      bar.mfcAttachedTo === merge.mfcId && bar.mfcLengthUm === 20 && canvas.getObjects().some(o => o.type === 'textbox' && !o.mfcMontageGroup && /Scale bar: 20 µm/.test(o.text)));
    page = pagePx();
    const content = canvas.getObjects().filter(o => !o.mfcIsPageBounds).map(box);
    assert('…on a page that holds everything, with a margin', content.every(c => c.left >= MARGIN - 1 && c.top >= MARGIN - 1 && c.left + c.width <= page.width - MARGIN + 1 && c.top + c.height <= page.height - MARGIN + 1),
      JSON.stringify({ page, content }));
    const findings = C.checkFigure();
    assert('…which the figure check finds nothing to say about', !findings.length, findings.map(f => f.message).join(' | '));
    assert('…and the Scale bar panel keeps the user\'s own settings', $('sb-length').value === '50' && $('sb-showlabel').checked);
    assert('Open sample figure is also a command (File menu and palette)', A.actionById('file.open-sample') && A.actionById('file.open-sample').category === 'File');

    // ---- Recent projects ----
    if (!R.recentSupported()) {
      assert('Without the File System Access API, no recent list is shown (a file cannot be reopened without the picker)',
        $('recent-projects').hidden && (await R.listRecent()).length === 0);
    } else {
      const root = await navigator.storage.getDirectory();
      const handleFor = name => root.getFileHandle(name, { create: true });
      for (const e of await R.listRecent()) await R.forgetRecent(e.id);
      await R.renderRecent();
      assert('No recent project yet: the list is hidden', $('recent-projects').hidden);
      const saved = await handleFor('sample-saved.fluoforge');
      window.showSaveFilePicker = async () => saved;
      await MFC_PROJECT.saveProject(true);
      await until(async () => (await R.listRecent()).length === 1 && $('recent-list').children.length === 1, 'the saved project in the list');
      const item = $('recent-list').firstElementChild;
      assert('A project saved to a file is remembered, shown on the empty screen with its name and when',
        !$('recent-projects').hidden && item.querySelector('.recent-name').textContent === 'sample-saved.fluoforge' && item.querySelector('.recent-when').textContent &&
        item.querySelector('.recent-open').title.includes('sample-saved.fluoforge') && item.querySelector('.recent-remove').title && item.querySelector('.recent-remove').getAttribute('aria-label'));
      await MFC_PROJECT.saveProject(false);
      await frame();
      await new Promise(r => setTimeout(r, 300));
    assert('Saving it again keeps one entry', (await R.listRecent()).length === 1, (await R.listRecent()).map(e => e.name + '@' + e.openedAt).join());

      await close();
      $('recent-list').querySelector('.recent-open').click();
      await until(() => MFC.hasDocument && MFC.getDocProps().name === 'Sample figure', 'the recent project to open');
      await MFC_TIFF.whenIdle(); await frame();
      assert('Clicking it opens the project again, with its four panels and scale bar',
        canvas.getObjects().filter(o => o.mfcType === 'mfcImage').length === 4 && canvas.getObjects().some(o => o.mfcType === 'scalebar'));
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove());

      // Newest first, at most eight.
      for (let i = 0; i < 9; i++) { await R.rememberRecent(await handleFor(`more-${i}.fluoforge`)); await new Promise(r => setTimeout(r, 2)); }
      let list = await R.listRecent();
      assert('Newest first, and at most eight remembered', list.length === R.RECENT_LIMIT && list[0].name === 'more-8.fluoforge' && !list.some(e => e.name === 'sample-saved.fluoforge'), list.map(e => e.name).join());
      await R.rememberRecent(await handleFor('more-3.fluoforge'));
      list = await R.listRecent();
      assert('Opening a listed file again moves it to the top, without a copy', list[0].name === 'more-3.fluoforge' && list.filter(e => e.name === 'more-3.fluoforge').length === 1 && list.length === R.RECENT_LIMIT);

      // A file that was deleted: a clear message; Remove takes it out of the list.
      await close();
      await R.renderRecent();
      await root.removeEntry('more-3.fluoforge');
      $('recent-list').querySelector('[data-recent-id] .recent-open').click();
      await until(() => /moved, renamed or deleted/.test($('toast').textContent), 'the message for a missing file');
      assert('A listed file that was moved or deleted: a message that says so, and no figure opens', !MFC.hasDocument);
      const first = $('recent-list').firstElementChild;
      first.querySelector('.recent-remove').click();
      await until(async () => !(await R.listRecent()).some(e => e.name === 'more-3.fluoforge'), 'the entry to be removed');
      await frame();
      assert('Remove takes it out of the list (the keyboard stays in the list)', $('recent-list').children.length === R.RECENT_LIMIT - 1 &&
        document.activeElement && document.activeElement.classList.contains('recent-remove'));
      for (const e of await R.listRecent()) await R.forgetRecent(e.id);
      await R.renderRecent();
      for (let i = 0; i < 9; i++) await root.removeEntry(`more-${i}.fluoforge`).catch(() => {});
      await root.removeEntry('sample-saved.fluoforge').catch(() => {});
    }

    // ---- The tour ----
    await close();
    T.refreshTourInvite();
    $('tour-start').click();
    await until(() => document.querySelector('.tour-card'), 'the tour');
    let card = document.querySelector('.tour-card');
    assert('Take the tour with no figure open: the sample figure opens first, so every control the tour points at is there',
      MFC.hasDocument && MFC.getDocProps().name === 'Sample figure' && $('workspace-empty').hidden);
    assert('…a card that is not modal, labelled by its title and described by its text', card.getAttribute('role') === 'dialog' &&
      card.getAttribute('aria-modal') === 'false' && card.getAttribute('aria-labelledby') === 'tour-title' && card.getAttribute('aria-describedby') === 'tour-text');
    assert('…step 1 of 5, Import, outlining the workspace, with the focus on Next and Back disabled',
      card.querySelector('.tour-count').textContent === 'Step 1 of 5' && card.dataset.step === 'import' && wrap.classList.contains('tour-target') &&
      document.activeElement === $('tour-next') && $('tour-back').disabled);
    const seen = [];
    const shown = node => { const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(node).visibility !== 'hidden' && !node.hidden; };
    for (let i = 0; i < T.TOUR_STEPS.length; i++) {
      const target = T.stepTarget(T.TOUR_STEPS[i]), c = card.getBoundingClientRect(), t = target.getBoundingClientRect();
      const inside = c.left >= 0 && c.top >= 0 && c.right <= innerWidth + 0.5 && c.bottom <= innerHeight + 0.5;
      const covers = t.width < innerWidth * 0.4 && c.left < t.right && t.left < c.right && c.top < t.bottom && t.top < c.bottom;
      seen.push(`${card.dataset.step}:${target.id}:${target.classList.contains('tour-target') && shown(target)}:${inside}:${!covers}`);
      if (i < T.TOUR_STEPS.length - 1) $('tour-next').click();
    }
    assert('The five steps in order, each outlining its control (on screen), the card inside the window and beside the control rather than over it',
      seen.join() === 'import:canvas-wrap:true:true:true,channels:panel-channels:true:true:true,quick-figure:menu-image:true:true:true,scale-bar:tool-scalebar:true:true:true,export:btn-export:true:true:true', seen.join());
    assert('…the last one says Done, and only one control is outlined at a time',
      $('tour-next').textContent === 'Done' && document.querySelectorAll('.tour-target').length === 1 && document.querySelector('.tour-target').id === 'btn-export');
    $('tour-next').focus();
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    assert('← goes back a step, → forward', card.dataset.step === 'scale-bar');
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    $('tour-next').click();
    assert('Done closes the tour, removes the outline and stops the empty screen from offering it',
      !document.querySelector('.tour-card') && !document.querySelector('.tour-target') && T.tourDone() && $('tour-invite').hidden);

    A.runAction(A.actionById('view.tour'), {});
    card = document.querySelector('.tour-card');
    assert('View ▸ Take the tour, with a figure open, starts it again at once, at step 1, on that figure', card && card.dataset.step === 'import' && MFC.getDocProps().name === 'Sample figure');
    $('tour-next').click(); $('tour-back').click();
    assert('Back returns to the first step and the focus moves to Next rather than to nowhere', card.dataset.step === 'import' && document.activeElement === $('tour-next'));
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert('Esc closes it', !document.querySelector('.tour-card') && !document.querySelector('.tour-target'));
    A.runAction(A.actionById('view.tour'), {});
    wrap.focus(); // Tab can leave the card: it is not modal
    wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert('Esc closes it from outside the card too (the canvas, here)', !document.querySelector('.tour-card'));
    A.runAction(A.actionById('view.tour'), {});
    const skipTitle = $('tour-skip').title;
    $('tour-skip').click();
    assert('Skip tour closes it, and its title says how to start it again', !document.querySelector('.tour-card') && /Take the tour/.test(skipTitle));

    await close();
    try { localStorage.removeItem(T.TOUR_KEY); } catch (_) { /* storage blocked */ }
    T.refreshTourInvite();
    assert('On a first visit the invitation is back', !$('tour-invite').hidden);
    $('tour-dismiss').click();
    assert('No thanks hides it for good, without starting the tour or opening a figure, and keeps the focus on the screen',
      $('tour-invite').hidden && T.tourDone() && !document.querySelector('.tour-card') && !MFC.hasDocument && document.activeElement === $('empty-create-document'));
    const P = await import(new URL('js/ui/palette.js', document.baseURI).href);
    assert('The palette lists Take the tour and Open sample figure', ['view.tour', 'file.open-sample'].every(id => P.paletteCommands().some(a => a.id === id)));
  } finally {
    window.showSaveFilePicker = savedPicker;
    T.closeTour(false);
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  }
  return checks;
}
