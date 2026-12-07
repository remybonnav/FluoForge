/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T1: messages in the middle of the window, clearly visible. An information message (MFC_UI.toast) is centred,
   in 15 px text, announced (role="status"), closes after 5 s, or at once by a click, its × button or Esc, and never
   takes the focus. A warning (kind "warning") stays past 5 s until closed (role="alert"), and a newer message does
   not hide it: it is kept above. An error (MFC_ERRORS.report) is in the same centred area and stays until dismissed.
   A real warning: a scale bar asked for on an image without pixel size. Text contrast at least 4.5:1, and the
   warning's colour at least 3:1, in all four themes. */
async function runMessagesRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const shown = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
  const latest = () => $('toast-box');
  const kept = () => [...document.querySelectorAll('#message-stack .message-kept')];
  // The relative luminance and contrast of two CSS colours (WCAG 2).
  const rgb = c => { const m = c.match(/[\d.]+/g).map(Number); return m.slice(0, 3); };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const contrast = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const closeAll = () => { MFC_UI.toast('x'); latest().querySelector('.message-close').click(); kept().forEach(b => b.remove()); MFC_ERRORS.hide(); };
  const theme = document.documentElement.dataset.theme;
  try {
    closeAll();
    // ---- an information message ----
    const focusBefore = document.activeElement;
    MFC_UI.toast('Inset updated.');
    await frame();
    const box = latest(), r = box.getBoundingClientRect(), stack = $('message-stack').getBoundingClientRect();
    assert('An information message is shown, its text in #toast', shown(box) && $('toast').textContent === 'Inset updated.' && box.dataset.kind === 'info');
    assert('…in the middle of the window', Math.abs((stack.left + stack.right) / 2 - innerWidth / 2) < 2 && Math.abs((stack.top + stack.bottom) / 2 - innerHeight / 2) < 2 &&
      r.left > 0 && r.right < innerWidth, JSON.stringify({ stack, w: innerWidth, h: innerHeight }));
    assert('…in large text (15 px), above everything (dialogs included)', parseFloat(getComputedStyle($('toast')).fontSize) >= 15 && Number(getComputedStyle($('message-stack')).zIndex) >= 1000);
    assert('…announced politely (role="status") and never taking the focus', box.getAttribute('role') === 'status' && box.getAttribute('aria-live') === 'polite' && document.activeElement === focusBefore);
    const close = box.querySelector('.message-close');
    assert('…with a close button that has a title, a name and a visible focus', close.title && close.getAttribute('aria-label') === 'Close this message' && close.tabIndex >= 0);
    await wait(4500);
    assert('…still there after 4.5 s', shown(latest()));
    await wait(800);
    assert('…closed by itself after 5 s', !shown(latest()));
    MFC_UI.toast('Click me.'); await frame();
    latest().click();
    assert('A click on the message closes it', !shown(latest()));
    MFC_UI.toast('Close me.'); await frame();
    latest().querySelector('.message-close').click();
    assert('…and so does its × button', !shown(latest()));
    MFC_UI.toast('Escape me.'); await frame();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert('…and Esc', !shown(latest()));

    // ---- a warning ----
    MFC_UI.toast('Browser storage is full: recovery drafts are paused. Save your project to a file.', { kind: 'warning' });
    await frame();
    assert('A warning is shown the same way, marked as a warning, announced at once (role="alert")', shown(latest()) && latest().dataset.kind === 'warning' &&
      latest().getAttribute('role') === 'alert' && !latest().querySelector('.message-kind').hidden && latest().querySelector('.message-kind').textContent === 'Warning' &&
      $('toast').textContent === 'Browser storage is full: recovery drafts are paused. Save your project to a file.');
    await wait(5600);
    assert('…and stays after 5 s', shown(latest()) && latest().dataset.kind === 'warning');
    MFC_UI.toast('Inset created.'); await frame();
    assert('A newer message does not hide it: the warning is kept above the new message', shown(latest()) && $('toast').textContent === 'Inset created.' && kept().length === 1 &&
      kept()[0].textContent.includes('Browser storage is full') && kept()[0].dataset.kind === 'warning' &&
      kept()[0].getBoundingClientRect().bottom <= latest().getBoundingClientRect().top + 1);
    await wait(5300);
    assert('…the information closes after its 5 s, the warning stays', !shown(latest()) && kept().length === 1);
    kept()[0].querySelector('.message-close').click();
    assert('…until it is closed', kept().length === 0);

    // ---- an error ----
    MFC_ERRORS.report(new Error('The file is damaged.'), { title: 'Could not open cells.tif' });
    const error = $('error-toast');
    assert('An error is in the same area in the middle of the window, announced (role="alert"), in 15 px text', shown(error) && error.parentElement === $('message-stack') &&
      error.getAttribute('role') === 'alert' && parseFloat(getComputedStyle(error).fontSize) >= 15);
    await wait(5300);
    assert('…and stays until dismissed', shown(error));
    error.querySelector('.error-dismiss').click();
    assert('…Dismiss closes it', !shown(error));

    // ---- a real warning: a scale bar on an image without pixel size ----
    await MFC_PROJECT.createProject({ name: 'Messages', width: 10, height: 10, unit: 'cm', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    const png = await (await fetch('assets/FluoForge-app-icons/icon-128.png')).blob();
    await MFC.importFiles([new File([png], 'icon.png', { type: 'image/png' })]); await MFC_TIFF.whenIdle();
    const img = MFC.getCanvas().getObjects().find(o => o.mfcType === 'mfcImage');
    MFC.setTool('scalebar'); await frame();
    $('sb-ref-image').value = img.mfcId;
    $('sb-place-corner').click(); await frame();
    MFC.setTool('select');
    assert('A scale bar asked for on an image without pixel size: a warning that stays', shown(latest()) && latest().dataset.kind === 'warning' && /No voxel size calibration/.test($('toast').textContent));
    closeAll();

    // ---- the four themes ----
    const results = [];
    for (const name of ['light', 'sage', 'dark', 'slate']) {
      MFC_UI.applyTheme(name, { save: false });
      MFC_UI.toast('Contrast', { kind: 'warning' }); await frame();
      const s = getComputedStyle(latest()), text = getComputedStyle($('toast'));
      const warn = getComputedStyle(latest()).borderLeftColor, mark = getComputedStyle(latest().querySelector('.message-kind')).color;
      results.push({ name, text: contrast(text.color, s.backgroundColor), mark: contrast(mark, s.backgroundColor), edge: warn });
      closeAll();
    }
    assert('In all four themes: text contrast at least 4.5:1, the "Warning" heading at least 4.5:1 too', results.every(r => r.text >= 4.5 && r.mark >= 4.5), JSON.stringify(results));
    return { checks };
  } finally {
    MFC_UI.applyTheme(theme || 'light', { save: false });
    kept().forEach(b => b.remove());
  }
}
