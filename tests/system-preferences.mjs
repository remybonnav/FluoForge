// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* The system's settings on first run (P4-T7), a step of `npm test` in Chromium and Firefox. Run alone with
   node tests/run-headless.mjs --suite=system-preferences [--browser=chromium].

   Each check opens FluoForge in a fresh browser profile (nothing stored), with the system's light or dark setting
   and its reduced-motion setting emulated, as on a first start:
   - dark system → the dark theme (Slate), light system → the light theme; nothing is stored until a theme is chosen,
     so a change of the system's setting is followed; a chosen theme is kept, whatever the system says, after a reload;
   - reduced motion → nothing turns, fades or spins (the panel chevrons, the message toast, the saving spinner);
     without it, they move as before. */

export async function runSystemPreferences({ browserType, origin, log }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const browser = await browserType.launch();
  const open = async options => {
    const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, ...options });
    await context.route('**/*', route => {
      const target = route.request().url();
      if (target.startsWith(origin) || /^(data|blob):/.test(target)) return route.continue();
      log.external.push(target); return route.abort('internetdisconnected');
    });
    const page = await context.newPage();
    page.on('pageerror', error => log.errors.push('system-preferences page error: ' + error.message));
    page.on('console', message => { if (message.type() === 'error') log.errors.push('system-preferences console error: ' + message.text().slice(0, 300)); });
    await page.goto(origin + '/?test=system-preferences');
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_UI === 'object');
    return { context, page };
  };
  const theme = page => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, stored: localStorage.getItem('fluoforge-theme') }));
  const motion = page => page.evaluate(async () => {
    const chevron = document.querySelector('.panel-toggle .panel-chevron');
    MFC_UI.showSavingDialog('Saving…');
    const spinner = getComputedStyle(document.querySelector('.spinner'));
    const result = { chevron: getComputedStyle(chevron).transitionDuration, toast: getComputedStyle(document.getElementById('toast-box')).transitionDuration,
      spinner: spinner.animationName, spinnerDuration: spinner.animationDuration };
    MFC_UI.hideSavingDialog();
    return result;
  });
  try {
    // ---- a dark system, reduced motion ----
    let { context, page } = await open({ colorScheme: 'dark', reducedMotion: 'reduce' });
    let t = await theme(page);
    assert('First start on a dark system: the dark theme (Slate), and nothing stored', t.theme === 'slate' && t.stored === null, JSON.stringify(t));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 5000 }).catch(() => {});
    t = await theme(page);
    assert('…the system turns light: FluoForge follows, as no theme was chosen', t.theme === 'light' && t.stored === null, JSON.stringify(t));
    let m = await motion(page);
    assert('Reduced motion from the first start: the chevrons and the toast do not animate, the spinner does not spin',
      parseFloat(m.chevron) === 0 && parseFloat(m.toast) === 0 && m.spinner === 'none', JSON.stringify(m));
    await page.evaluate(() => document.querySelector('[data-theme-value="sage"]').click());
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(200);
    t = await theme(page);
    assert('A theme chosen in the View menu is stored and kept when the system changes', t.theme === 'sage' && t.stored === 'sage', JSON.stringify(t));
    await page.reload();
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent);
    t = await theme(page);
    assert('…and after a restart, on a dark system', t.theme === 'sage', JSON.stringify(t));
    await context.close();

    // ---- a light system, no motion setting ----
    ({ context, page } = await open({ colorScheme: 'light', reducedMotion: 'no-preference' }));
    t = await theme(page);
    assert('First start on a light system: the light theme, and nothing stored', t.theme === 'light' && t.stored === null, JSON.stringify(t));
    m = await motion(page);
    assert('Without the reduced-motion setting, the chevrons turn, the toast fades and the spinner spins as before',
      parseFloat(m.chevron) > 0 && parseFloat(m.toast) > 0 && m.spinner === 'mfc-spin' && parseFloat(m.spinnerDuration) > 0, JSON.stringify(m));
    await context.close();
  } finally { await browser.close(); }
  return checks;
}
