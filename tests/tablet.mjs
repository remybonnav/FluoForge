// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
/* Tablets (P4-T8), a step of `npm test` in Chromium and Firefox. Run alone with
   node tests/run-headless.mjs --suite=tablet [--browser=chromium].

   A browser with a touch screen (Playwright's hasTouch) at a tablet's size, 1024 × 768:
   - two fingers pinch: the view zooms around the point between them, which stays under the fingers; two fingers
     dragged together scroll the view; nothing on the page is selected, moved or recorded in the History;
   - one finger still works as the mouse: a tap selects, a drag moves the object, after the short wait (js/ui/tablet.js
     HOLD_MS) or at once when it moves; one finger on the pasteboard around the page scrolls; with the Hand tool a
     finger scrolls and selects nothing;
   - the fingers are sent as a browser sends them (pointer events, then touch events): built in the page, and in
     Chromium also as real touches of the browser (two at once) and a real pen;
   - the Inspector is a drawer below 1100 px: hidden at first and out of the Tab order, shown and hidden by its
     button (and Escape), and in its usual place at 1400 px;
   - a phone (390 × 844) shows the large warning, which closes; a tablet and a narrow desktop window do not. */

export async function runTablet({ browserType, origin, log }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const chromium = browserType.name() === 'chromium';
  const browser = await browserType.launch();
  const open = async (options, path = '/?test=tablet') => {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, ...options });
    await context.route('**/*', route => {
      const target = route.request().url();
      if (target.startsWith(origin) || /^(data|blob):/.test(target)) return route.continue();
      log.external.push(target); return route.abort('internetdisconnected');
    });
    const page = await context.newPage();
    page.on('pageerror', error => log.errors.push('tablet page error: ' + error.message));
    page.on('console', message => { if (message.type() === 'error') log.errors.push('tablet console error: ' + message.text().slice(0, 300)); });
    await page.goto(origin + path);
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_PROJECT === 'object');
    return { context, page };
  };

  /* A figure with one rectangle, at 100 %, scrolled so the page's top-left is in view; helpers in the page. */
  const setUp = page => page.evaluate(async () => {
    const state = await import('/js/core/state.js'), zoom = await import('/js/core/zoom.js'), hist = await import('/js/core/history.js');
    await MFC_PROJECT.createProject({ name: 'Tablet', width: 20, height: 15, unit: 'cm', dpi: 300, pages: 1 });
    const canvas = state.canvas;
    const rect = new fabric.Rect({ left: 200, top: 200, width: 300, height: 200, fill: '#3a7' });
    canvas.add(rect); canvas.discardActiveObject(); canvas.requestRenderAll();
    zoom.setZoom(1, { doc: { x: 0, y: 0 }, view: { x: 0, y: 0 } }); // the page's corner at the view's
    const wrap = document.getElementById('canvas-wrap');
    const T = window.__tablet = { canvas, rect, zoom, hist, wrap, ids: 100 };
    /** The screen point of a document point. */
    T.screen = (x, y) => { const r = canvas.lowerCanvasEl.getBoundingClientRect(), z = zoom.getZoomLevel(), o = zoom.viewOrigin();
      return { x: r.left + (x + o.x) * z, y: r.top + (y + o.y) * z }; };
    /** The document point under a screen point. */
    T.doc = (x, y) => { const r = canvas.lowerCanvasEl.getBoundingClientRect(), z = zoom.getZoomLevel(), o = zoom.viewOrigin();
      return { x: (x - r.left) / z - o.x, y: (y - r.top) / z - o.y }; };
    // Fingers as a browser sends them: pointer events first, then touch events to the element each finger landed on.
    const down = new Map();
    const touchList = () => [...down.values()].map(f => new Touch({ identifier: f.id, target: f.target, clientX: f.x, clientY: f.y }));
    const pointer = (type, f) => f.target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: f.id,
      pointerType: 'touch', isPrimary: f.primary, clientX: f.x, clientY: f.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const touch = (type, f) => f.target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true,
      touches: type === 'touchend' ? touchList().filter(t => t.identifier !== f.id) : touchList(),
      targetTouches: touchList(), changedTouches: [new Touch({ identifier: f.id, target: f.target, clientX: f.x, clientY: f.y })] }));
    T.fingerDown = (x, y) => {
      const f = { id: ++T.ids, x, y, target: document.elementFromPoint(x, y), primary: down.size === 0 };
      if (!f.target) throw new Error('No element under the finger at ' + x + ', ' + y);
      down.set(f.id, f); pointer('pointerdown', f); touch('touchstart', f); return f.id;
    };
    T.fingerMove = (id, x, y) => { const f = down.get(id); f.x = x; f.y = y; pointer('pointermove', f); touch('touchmove', f); };
    T.fingerUp = id => { const f = down.get(id); pointer('pointerup', f); touch('touchend', f); down.delete(id); };
    T.frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    T.wait = ms => new Promise(r => setTimeout(r, ms));
    T.state = () => ({ zoom: zoom.getZoomLevel(), left: Math.round(rect.left), top: Math.round(rect.top), active: !!canvas.getActiveObject(),
      steps: hist.history.stack.length, scroll: [wrap.scrollLeft, wrap.scrollTop], selecting: !!canvas._groupSelector });
    T.reset = () => { canvas.discardActiveObject(); rect.set({ left: 200, top: 200 }); rect.setCoords(); zoom.setZoom(1, { doc: { x: 0, y: 0 }, view: { x: 0, y: 0 } }); canvas.requestRenderAll(); }; // the page's corner at the view's
    return true;
  });

  try {
    // ---------------- a tablet ----------------
    let { context, page } = await open({ hasTouch: true });
    assert('A tablet (1024 × 768, touch screen) shows no phone warning', await page.evaluate(() => !document.querySelector('.phone-warning-backdrop')));
    await setUp(page);

    // Pinch out from 100 to 200 px apart: × 2, around the point between the fingers.
    let r = await page.evaluate(async () => {
      const T = window.__tablet, c = T.screen(350, 300), before = T.state(); // both fingers on the rectangle
      const anchor = T.doc(c.x, c.y);
      const a = T.fingerDown(c.x - 50, c.y), b = T.fingerDown(c.x + 50, c.y);
      for (let i = 1; i <= 10; i++) { T.fingerMove(a, c.x - 50 - 5 * i, c.y + 2 * i); T.fingerMove(b, c.x + 50 + 5 * i, c.y + 2 * i); await T.frame(); }
      const mid = { x: c.x, y: c.y + 20 }, under = T.doc(mid.x, mid.y);
      T.fingerUp(a); T.fingerUp(b); await T.frame();
      return { before, after: T.state(), anchor, under };
    });
    assert('Pinching out two fingers zooms in by the ratio of their distances (100 → 200 px: 100 % → 200 %)',
      Math.abs(r.after.zoom - 2 * r.before.zoom) < 0.02, JSON.stringify(r));
    assert('…around the point between the fingers: the document point first under them is still under them (they also moved 20 px down)',
      Math.hypot(r.under.x - r.anchor.x, r.under.y - r.anchor.y) < 1.5, JSON.stringify(r));
    assert('…and nothing is selected, moved or recorded in the History',
      !r.after.active && r.after.left === 200 && r.after.top === 200 && r.after.steps === r.before.steps && !r.after.selecting, JSON.stringify(r));

    // Pinch in, and two fingers dragged together.
    r = await page.evaluate(async () => {
      const T = window.__tablet; T.reset(); await T.frame();
      const c = T.screen(300, 250), before = T.state();
      let a = T.fingerDown(c.x - 100, c.y), b = T.fingerDown(c.x + 100, c.y);
      for (let i = 1; i <= 5; i++) { T.fingerMove(a, c.x - 100 + 10 * i, c.y); T.fingerMove(b, c.x + 100 - 10 * i, c.y); await T.frame(); }
      T.fingerUp(a); T.fingerUp(b); await T.frame();
      const pinched = T.state();
      a = T.fingerDown(c.x - 60, c.y); b = T.fingerDown(c.x + 60, c.y);
      for (let i = 1; i <= 8; i++) { T.fingerMove(a, c.x - 60 - 10 * i, c.y - 5 * i); T.fingerMove(b, c.x + 60 - 10 * i, c.y - 5 * i); await T.frame(); }
      T.fingerUp(a); T.fingerUp(b); await T.frame();
      return { before, pinched, dragged: T.state() };
    });
    assert('Pinching in zooms out (200 → 100 px apart: 100 % → 50 %)', Math.abs(r.pinched.zoom - 0.5) < 0.01, JSON.stringify(r));
    assert('Two fingers dragged together scroll the view with them (80 px left, 40 px up) and keep the zoom',
      r.dragged.zoom === r.pinched.zoom && Math.abs(r.dragged.scroll[0] - r.pinched.scroll[0] - 80) <= 1 && Math.abs(r.dragged.scroll[1] - r.pinched.scroll[1] - 40) <= 1,
      JSON.stringify(r));
    assert('…still with nothing selected or moved', !r.dragged.active && r.dragged.left === 200 && r.dragged.steps === r.before.steps, JSON.stringify(r));

    // One finger: a drag moves the object (at once when it moves), a finger held still then lifted selects.
    r = await page.evaluate(async () => {
      const T = window.__tablet; T.reset(); await T.frame();
      const c = T.screen(350, 300), before = T.state();
      const f = T.fingerDown(c.x, c.y);
      for (let i = 1; i <= 6; i++) { T.fingerMove(f, c.x + 10 * i, c.y + 5 * i); await T.frame(); }
      T.fingerUp(f); await T.frame();
      const moved = T.state();
      T.reset(); await T.frame();
      const p = T.screen(250, 250), g = T.fingerDown(p.x, p.y);
      const waiting = T.state();
      await T.wait(250);
      T.fingerUp(g); await T.frame();
      const held = T.state();
      T.canvas.discardActiveObject();
      const q = T.screen(260, 260), h = T.fingerDown(q.x, q.y); T.fingerUp(h); await T.frame();
      return { before, moved, waiting, held, tapped: T.state() };
    });
    assert('One finger dragged on an object moves it, as the mouse does (60 px right, 30 px down at 100 %)',
      r.moved.left === 260 && r.moved.top === 230 && r.moved.active, JSON.stringify(r));
    assert('A finger that lands waits before it acts (a second finger would make a pinch)…', !r.waiting.active, JSON.stringify(r));
    assert('…then acts as the mouse: held still and lifted, it selects the object', r.held.active, JSON.stringify(r));
    assert('A quick tap selects the object', r.tapped.active, JSON.stringify(r));

    // One finger on an empty spot of the pasteboard scrolls; the Hand tool scrolls with one finger.
    r = await page.evaluate(async () => {
      const T = window.__tablet; T.reset(); T.zoom.setZoom(2); T.wrap.scrollLeft = 0; T.wrap.scrollTop = 0; await T.frame();
      const w = T.wrap.getBoundingClientRect(), before = T.state();
      const f = T.fingerDown(w.left + 20, w.top + 20);
      const under = document.elementFromPoint(w.left + 20, w.top + 20), target = under === T.canvas.upperCanvasEl ? 'canvas' : under.id;
      for (let i = 1; i <= 5; i++) { T.fingerMove(f, w.left + 20 - 20 * i, w.top + 20 - 10 * i); await T.frame(); }
      T.fingerUp(f); await T.frame();
      const slid = T.state();
      MFC.setTool('hand'); await T.frame();
      const c = { x: w.left + w.width / 2, y: w.top + w.height / 2 }, g = T.fingerDown(c.x, c.y);
      const onPage = document.elementFromPoint(c.x, c.y) === T.canvas.upperCanvasEl;
      for (let i = 1; i <= 5; i++) { T.fingerMove(g, c.x - 10 * i, c.y - 10 * i); await T.frame(); }
      const during = T.state();
      T.fingerUp(g); await T.frame();
      const panned = T.state();
      MFC.setTool('select');
      return { target, onPage, before, slid, during, panned };
    });
    assert('One finger on an empty spot of the pasteboard (the canvas is the whole view) scrolls the view', r.target === 'canvas' &&
      r.slid.scroll[0] - r.before.scroll[0] === 100 && r.slid.scroll[1] - r.before.scroll[1] === 50 && !r.slid.active, JSON.stringify(r));
    assert('With the Hand tool, one finger on the page scrolls and selects nothing (no selection rectangle either)',
      r.onPage && r.panned.scroll[0] - r.slid.scroll[0] === 50 && r.panned.scroll[1] - r.slid.scroll[1] === 50 && !r.panned.active && !r.during.selecting && r.panned.left === 200, JSON.stringify(r));

    if (chromium) {
      // Real touches of the browser (DevTools protocol): two fingers at once, then one.
      const cdp = await context.newCDPSession(page);
      const touchEv = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 1, radiusY: 1, force: 1 })) });
      let c = await page.evaluate(async () => { const T = window.__tablet; T.reset(); await T.frame(); return { ...T.screen(300, 250), before: T.state() }; });
      await touchEv('touchStart', [[c.x - 40, c.y]]);
      await touchEv('touchStart', [[c.x - 40, c.y], [c.x + 40, c.y]]);
      for (let i = 1; i <= 8; i++) { await touchEv('touchMove', [[c.x - 40 - 5 * i, c.y], [c.x + 40 + 5 * i, c.y]]); await page.evaluate(() => window.__tablet.frame()); }
      await touchEv('touchEnd', []);
      r = await page.evaluate(() => window.__tablet.state());
      assert('Chromium, real touches: two fingers pinched from 80 to 160 px apart zoom to 200 %, and select or move nothing',
        Math.abs(r.zoom - 2) < 0.02 && !r.active && r.left === 200 && r.steps === c.before.steps, JSON.stringify({ c, r }));
      c = await page.evaluate(async () => { const T = window.__tablet; T.reset(); await T.frame(); return T.screen(350, 300); });
      await touchEv('touchStart', [[c.x, c.y]]);
      for (let i = 1; i <= 6; i++) { await touchEv('touchMove', [[c.x + 10 * i, c.y + 5 * i]]); await page.evaluate(() => window.__tablet.frame()); }
      await touchEv('touchEnd', []);
      r = await page.evaluate(() => window.__tablet.state());
      assert('Chromium, a real finger: dragged on the object, it moves it', r.left === 260 && r.top === 230, JSON.stringify(r));
      // Fabric listens to the mouse again 400 ms after a finger is lifted (it ignores the mouse events a browser adds to a tap).
      c = await page.evaluate(async () => { const T = window.__tablet; T.reset(); await T.wait(500); return T.screen(350, 300); });
      const pen = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' });
      await pen('mousePressed', c.x, c.y);
      const atOnce = await page.evaluate(() => window.__tablet.state());
      for (let i = 1; i <= 6; i++) await pen('mouseMoved', c.x + 10 * i, c.y + 5 * i);
      await pen('mouseReleased', c.x + 60, c.y + 30);
      r = await page.evaluate(() => window.__tablet.state());
      assert('Chromium, a pen acts at once (no wait): it selects on touching the screen, and its drag moves the object',
        atOnce.active && r.left === 260 && r.top === 230, JSON.stringify({ atOnce, r }));
    }

    // ---------------- the Inspector drawer ----------------
    r = await page.evaluate(async () => {
      const panel = document.getElementById('side-panel'), btn = document.getElementById('inspector-drawer-btn');
      const look = () => { const s = getComputedStyle(panel), b = panel.getBoundingClientRect();
        return { position: s.position, visibility: s.visibility, inView: b.left < innerWidth - 10 && b.right <= innerWidth + 1, width: Math.round(b.width),
          button: getComputedStyle(btn).display !== 'none', expanded: btn.getAttribute('aria-expanded'),
          tabbable: [...panel.querySelectorAll('button, input, select')].some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible') }; };
      // The drawer slides (0.18 s): wait for the slide to end (Firefox may start it a little late).
      const settle = async () => { await new Promise(r => setTimeout(r, 50)); await Promise.all(panel.getAnimations().map(a => a.finished.catch(() => {}))); };
      const closed = look();
      btn.focus(); btn.click(); await settle();
      const opened = { ...look(), focus: panel.contains(document.activeElement) };
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await settle();
      const escaped = { ...look(), focus: document.activeElement === btn };
      btn.click(); await settle();
      document.getElementById('inspector-drawer-close').click(); await settle();
      const closedAgain = { ...look(), focus: document.activeElement === btn };
      MFC.setTool('shape'); await settle(); // choosing a tool shows its panel inside the drawer, but leaves the canvas free (P7-T1)
      const tool = { ...look(), shape: !document.getElementById('panel-shape').querySelector('.panel-body').hidden, document: MFC.hasDocument };
      MFC.setTool('select'); await settle();
      MFC_UI.focusPanel('panel-layers', true); await settle(); // an explicit request for a panel (as Grid, Letters, Review… do)
      const requested = { ...look(), layers: document.getElementById('tab-layers').getAttribute('aria-selected') };
      document.getElementById('inspector-drawer-close').click(); await settle();
      return { closed, opened, escaped, closedAgain, tool, requested, title: btn.title, label: btn.getAttribute('aria-label') };
    });
    assert('Below 1100 px the Inspector is a drawer: hidden at first, out of the Tab order, with an Inspector button in the top bar',
      r.closed.position === 'absolute' && r.closed.visibility === 'hidden' && !r.closed.inView && !r.closed.tabbable && r.closed.button &&
      r.closed.expanded === 'false' && r.title && r.label === 'Inspector', JSON.stringify(r));
    assert('…the button opens it over the right of the canvas and takes the focus into it',
      r.opened.visibility === 'visible' && r.opened.inView && r.opened.tabbable && r.opened.expanded === 'true' && r.opened.focus, JSON.stringify(r));
    assert('…Escape closes it and gives the focus back to the button; so does its close button',
      r.escaped.visibility === 'hidden' && r.escaped.expanded === 'false' && r.escaped.focus && r.closedAgain.visibility === 'hidden' && r.closedAgain.focus, JSON.stringify(r));
    assert('…choosing a tool leaves the drawer closed (its panel is unfolded inside, for when the drawer is opened)',
      r.tool.document && r.tool.visibility === 'hidden' && r.tool.expanded === 'false' && r.tool.shape, JSON.stringify(r.tool));
    assert('…and a command that asks for a panel of the Inspector opens the drawer on it',
      r.requested.visibility === 'visible' && r.requested.inView && r.requested.layers === 'true', JSON.stringify(r));
    await page.setViewportSize({ width: 1400, height: 900 });
    r = await page.evaluate(async () => {
      await new Promise(r => setTimeout(r, 300));
      const panel = document.getElementById('side-panel'), s = getComputedStyle(panel), b = panel.getBoundingClientRect();
      return { position: s.position, visibility: s.visibility, right: Math.round(b.right), width: innerWidth,
        button: getComputedStyle(document.getElementById('inspector-drawer-btn')).display, close: getComputedStyle(document.getElementById('inspector-drawer-close')).display };
    });
    assert('At 1400 px the Inspector is in its usual place beside the canvas, without the drawer buttons',
      r.position !== 'absolute' && r.visibility === 'visible' && r.right === r.width && r.button === 'none' && r.close === 'none', JSON.stringify(r));
    await context.close();

    // ---------------- a phone, and a narrow desktop window ----------------
    ({ context, page } = await open({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true, ...(chromium ? { isMobile: true } : {}) }));
    r = await page.evaluate(async () => {
      await new Promise(r => setTimeout(r, 100));
      const box = document.querySelector('.phone-warning-backdrop [role=alertdialog]');
      if (!box) return { shown: false };
      const title = document.getElementById(box.getAttribute('aria-labelledby'));
      const ok = document.getElementById('phone-warning-continue');
      const result = { shown: true, title: title && title.textContent, text: document.getElementById(box.getAttribute('aria-describedby')).textContent,
        focus: document.activeElement === ok, big: parseFloat(getComputedStyle(title).fontSize) >= 20 && box.getBoundingClientRect().width > 300 };
      const b = box.getBoundingClientRect(), v = window.visualViewport || { width: innerWidth, height: innerHeight, offsetLeft: 0, offsetTop: 0 };
      result.onScreen = b.left >= v.offsetLeft && b.top >= v.offsetTop && b.right <= v.offsetLeft + v.width + 1 && b.bottom <= v.offsetTop + v.height + 1;
      result.box = [b.left, b.top, b.right, b.bottom].map(Math.round); result.screen = [v.offsetLeft, v.offsetTop, v.width, v.height].map(Math.round);
      ok.click();
      result.closed = !document.querySelector('.phone-warning-backdrop');
      return result;
    });
    assert('A phone (390 × 844, touch screen) shows a large warning, all on the screen, that FluoForge does not work properly on a smartphone',
      r.shown && /smartphone/.test(r.title) && /tablet or a computer/.test(r.text) && r.big && r.onScreen, JSON.stringify(r));
    assert('…with the focus on Continue anyway, which closes it', r.focus && r.closed, JSON.stringify(r));
    await context.close();
    ({ context, page } = await open({ viewport: { width: 500, height: 700 } }));
    assert('A narrow desktop window (a mouse, no touch screen) shows no phone warning',
      await page.evaluate(() => new Promise(r => setTimeout(r, 100)).then(() => !document.querySelector('.phone-warning-backdrop'))));
    await context.close();
  } finally { await browser.close(); }
  return checks;
}
