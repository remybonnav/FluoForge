// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T10: the Freehand tool. Headless step, in Chromium and Firefox, with the mouse and keyboard of the browser:
   - the tool is on the rail after the Pen, with the B key, and shows Smoothing and Close the path in the Pen / Path panel;
   - a zigzag dragged with the mouse becomes one path of far fewer curves, every point drawn (as Fabric saw it)
     within the Smoothing tolerance of the curve; one History step; the Select tool comes back with it selected;
   - the tolerance is in screen pixels: at 200 % the same stroke on screen keeps the same number of points;
   - Smoothing 0 (set with the keyboard) keeps every point drawn;
   - a pen draws too (pointer events of type "pen", then the mouse events, as a browser sends them; in Chromium also
     a real pen of the browser), and in Chromium one real finger (after the short wait of P4-T8);
   - Close the path joins the end to the start; coming back near the start highlights it and closes the line when
     released, joining it smoothly, as with the Pen; going away again cancels it; an arrowhead chosen in the panel is drawn;
   - the result is an ordinary path: Modify points, Smooth path (fewer points, one step, undone by Undo), saved and
     reopened as it was, and a vector path in SVG and PDF (no image in either).
   Run alone: node tests/run-headless.mjs --suite=freehand [--browser=chromium] */

export async function runFreehand({ browserType, origin, log, openPage }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const chromium = browserType.name() === 'chromium';
  const browser = await browserType.launch();
  try {
    const { context, page } = await openPage(browser, origin, '/?test=freehand', log);
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_PROJECT === 'object');
    await page.evaluate(async () => {
      await MFC_PROJECT.createProject({ name: 'Freehand', width: 1200, height: 800, unit: 'px', dpi: 300, pages: 1 });
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
      MFC.setZoom(1); MFC.scrollToPage(0);
      // What Fabric saw: the page points of each drag (mouse:down, then mouse:move while the button is held).
      const c = MFC.getCanvas(); window.__drawn = []; let down = false;
      c.on('mouse:down', o => { down = true; window.__drawn = [c.getPointer(o.e)]; });
      c.on('mouse:move', o => { if (down) window.__drawn.push(c.getPointer(o.e)); });
      c.on('mouse:up', () => { down = false; });
      // The distance from each point drawn to a path's curve (each segment sampled 100 times), in page px.
      window.__farthest = (path, pts) => {
        const n = path.mfcPathNodes, m = path.calcTransformMatrix(), line = [];
        const at = (a, b, t) => { const p1 = a.handleOut || a, p2 = b.handleIn || b, u = 1 - t;
          return { x: u * u * u * a.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * b.y }; };
        const count = path.mfcPathClosed ? n.length : n.length - 1;
        for (let j = 0; j < count; j++) for (let s = 0; s <= 100; s++) {
          const q = at(n[j], n[(j + 1) % n.length], s / 100);
          line.push(fabric.util.transformPoint({ x: q.x - path.pathOffset.x, y: q.y - path.pathOffset.y }, m));
        }
        const seg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
        return Math.max(...pts.map(p => { let best = Infinity; for (let i = 1; i < line.length; i++) best = Math.min(best, seg(p, line[i - 1], line[i])); return best; }));
      };
    });
    const $eval = (fn, arg) => page.evaluate(fn, arg);
    // A page point on screen (client px).
    const screen = (x, y) => $eval(([x, y]) => { const c = MFC.getCanvas(), v = c.viewportTransform, r = c.upperCanvasEl.getBoundingClientRect(); return { x: r.left + x * v[0] + v[4], y: r.top + y * v[3] + v[5] }; }, [x, y]);
    // A zigzag of n steps from a screen point: 3 px right per step, 6 teeth of 60 px.
    const zig = (o, n = 150) => Array.from({ length: n + 1 }, (_, i) => ({ x: o.x + i * 3, y: o.y + Math.abs(((i % 25) - 12.5)) * 5 }));
    const drawMouse = async pts => { await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y); await page.mouse.up(); await page.waitForTimeout(50); };
    const result = () => $eval(() => { const c = MFC.getCanvas(), a = c.getActiveObject();
      return { tool: MFC.currentTool, kind: a && a.mfcShapeKind, type: a && a.type, nodes: a && a.mfcPathNodes && a.mfcPathNodes.length, closed: a && a.mfcPathClosed,
        drawn: window.__drawn.length, far: a && a.mfcPathNodes ? window.__farthest(a, window.__drawn) : null, zoom: c.viewportTransform[0],
        index: MFC.getHistory().index, label: MFC.getHistory().labels.at(-1), paths: c.getObjects().filter(o => o.mfcShapeKind === 'path').length,
        curves: a && a.path ? a.path.filter(cmd => cmd[0] === 'C').length : 0, status: document.getElementById('path-status').textContent }; });
    const useTool = async () => { await $eval(() => document.activeElement && document.activeElement.blur()); await page.keyboard.press('b'); await page.waitForTimeout(30); };

    // ---- the tool ----
    const button = await $eval(() => { const b = document.getElementById('tool-freehand'), pen = document.getElementById('tool-path');
      return { after: pen.nextElementSibling === b, key: b.getAttribute('aria-keyshortcuts'), title: b.title, label: b.getAttribute('aria-label'), icon: !!b.querySelector('use[href="#i-freehand"]') }; });
    assert('A Freehand button on the rail, after the Pen, with the B key, a name and a title', button.after && button.key === 'B' && button.label === 'Freehand' && /Freehand tool \(B\)/.test(button.title) && button.icon, JSON.stringify(button));
    await page.click('#tool-freehand');
    let panel = await $eval(() => ({ tool: MFC.currentTool, pressed: document.getElementById('tool-freehand').getAttribute('aria-pressed'), shown: !document.getElementById('panel-path').classList.contains('hidden'),
      smoothing: !document.getElementById('path-freehand-options').classList.contains('hidden'), close: !document.getElementById('freehand-close-label').classList.contains('hidden'),
      modes: document.getElementById('path-mode-row').classList.contains('hidden'), hint: !document.getElementById('freehand-hint').classList.contains('hidden'),
      title: document.querySelector('.freehand-smoothing-row').title, value: document.getElementById('freehand-smoothing-value').textContent }));
    assert('Clicking it chooses the tool; the Pen / Path panel shows Smoothing (3 px) and Close the path, not Straight / Bézier', panel.tool === 'freehand' && panel.pressed === 'true' && panel.shown &&
      panel.smoothing && panel.close && panel.modes && panel.hint && /screen pixels/.test(panel.title) && panel.value === '3 px', JSON.stringify(panel));
    await $eval(() => MFC.setTool('select')); await useTool();
    assert('The B key chooses it too', (await $eval(() => MFC.currentTool)) === 'freehand');

    // ---- a zigzag with the mouse ----
    let n0 = (await result()).index;
    await drawMouse(zig(await screen(120, 120)));
    let r = await result();
    assert('A zigzag dragged with the mouse becomes one path (the Pen\'s kind), selected, with the Select tool back', r.kind === 'path' && r.type === 'path' && r.paths === 1 && r.tool === 'select', JSON.stringify(r));
    assert('…of far fewer curves than the points drawn', r.drawn >= 140 && r.nodes <= r.drawn / 5 && r.curves >= 2, `${r.drawn} points drawn, ${r.nodes} kept, ${r.curves} curves`);
    assert('…every point drawn within the 3 px tolerance of the curve', r.far <= 3 + 1e-6, r.far);
    assert('…in one History step ("Added path")', r.index === n0 + 1 && r.label === 'Added path', JSON.stringify([r.index, n0, r.label]));
    const keptAt100 = r.nodes;

    // ---- the tolerance is on screen ----
    await $eval(() => { MFC.setZoom(2); MFC.scrollToPage(0); });
    await useTool();
    // The middle of the canvas area on screen (the page fills it at 200 %), 200 px to the left.
    const middle = await $eval(() => { const r = document.getElementById('canvas-wrap').getBoundingClientRect(); return { x: r.left + r.width / 2 - 200, y: r.top + r.height / 2 - 40 }; });
    await drawMouse(zig(middle));
    r = await result();
    assert('At 200 %, the same stroke on screen keeps about as many points (±25 %), every point within 3 screen px (1.5 page px)', r.zoom === 2 && Math.abs(r.nodes - keptAt100) <= keptAt100 / 4 && r.far <= 1.5 + 1e-6, JSON.stringify({ keptAt100, nodes: r.nodes, far: r.far }));
    await $eval(() => { MFC.setZoom(1); MFC.scrollToPage(0); });

    // ---- Smoothing 0, set with the keyboard ----
    await useTool();
    await page.focus('#freehand-smoothing'); await page.keyboard.press('Home');
    const zero = await $eval(() => [document.getElementById('freehand-smoothing').value, document.getElementById('freehand-smoothing-value').textContent]);
    assert('Smoothing set to 0 from the keyboard (Home on the slider); the panel says it keeps every point', zero[0] === '0' && /every point/.test(zero[1]), zero.join());
    await drawMouse(zig(await screen(120, 420), 80));
    r = await result();
    assert('Smoothing 0 keeps every point drawn, joined by straight lines', r.nodes === r.drawn && r.curves === 0 && r.far < 1e-6, JSON.stringify(r));
    const rawId = await $eval(() => MFC.getCanvas().getActiveObject().mfcId);

    // ---- Smooth path ----
    await page.focus('#freehand-smoothing'); for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight'); // 4 px
    const before = await result();
    const smooth = await $eval(() => { const b = document.getElementById('path-smooth'); return { disabled: b.disabled, title: b.title, text: b.textContent }; });
    assert('With the raw path selected, Smooth path is enabled and says what it does', !smooth.disabled && smooth.text === 'Smooth path' && /4 screen px/.test(smooth.title), JSON.stringify(smooth));
    await page.click('#path-smooth'); await page.waitForTimeout(30);
    r = await result();
    const raw = await $eval(() => MFC.getCanvas().getActiveObject().mfcId);
    assert('Smooth path smooths it from its points: far fewer, every point drawn within 4 px, one History step', raw === rawId && r.nodes < before.nodes / 4 && r.far <= 4 + 1e-6 && r.index === before.index + 1, JSON.stringify({ before: before.nodes, after: r.nodes, far: r.far }));
    await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
    const undone = await $eval(id => MFC.getCanvas().getObjects().find(o => o.mfcId === id).mfcPathNodes.length, rawId);
    assert('Undo restores every point', undone === before.nodes, undone);

    // ---- a pen ----
    // Pointer events of type "pen", then the mouse events, as a browser sends them for a pen.
    await useTool(); await $eval(() => { document.getElementById('freehand-smoothing').value = 3; document.getElementById('freehand-smoothing').dispatchEvent(new Event('input')); });
    n0 = (await result()).index;
    const penPts = zig(await screen(520, 120), 100);
    await $eval(pts => {
      const el = MFC.getCanvas().upperCanvasEl;
      const send = (target, kind, type, p, buttons) => target.dispatchEvent(new (kind === 'pointer' ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, composed: true,
        clientX: p.x, clientY: p.y, button: 0, buttons, pointerType: 'pen', pointerId: 7, isPrimary: true, pressure: 0.5, view: window }));
      send(el, 'pointer', 'pointerdown', pts[0], 1); send(el, 'mouse', 'mousedown', pts[0], 1);
      for (const p of pts.slice(1)) { send(el, 'pointer', 'pointermove', p, 1); send(el, 'mouse', 'mousemove', p, 1); }
      const end = pts[pts.length - 1]; send(el, 'pointer', 'pointerup', end, 0); send(el, 'mouse', 'mouseup', end, 0);
    }, penPts);
    await page.waitForTimeout(50);
    r = await result();
    assert('A pen (pointer events of type "pen") draws a smoothed path, in one History step', r.kind === 'path' && r.drawn >= 90 && r.nodes < r.drawn / 4 && r.far <= 3 + 1e-6 && r.index === n0 + 1, JSON.stringify(r));
    if (chromium) {
      // A real pen of the browser (Chromium's input pipeline), at once: no wait.
      await useTool(); n0 = (await result()).index;
      const cdp = await context.newCDPSession(page), pts = zig(await screen(520, 300), 100);
      const pen = (type, p) => cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' });
      await pen('mousePressed', pts[0]); for (const p of pts.slice(1)) await pen('mouseMoved', p); await pen('mouseReleased', pts.at(-1));
      await page.waitForTimeout(50);
      r = await result();
      assert('Chromium, a real pen: a smoothed path within 3 px, one History step', r.kind === 'path' && r.drawn >= 90 && r.nodes < r.drawn / 4 && r.far <= 3 + 1e-6 && r.index === n0 + 1, JSON.stringify(r));
    }

    // ---- Close the path, and an arrowhead ----
    await useTool(); await page.check('#freehand-close');
    const loop = await screen(800, 200), loopPts = Array.from({ length: 121 }, (_, i) => ({ x: loop.x + 70 * Math.cos(i / 120 * 2 * Math.PI), y: loop.y + 70 * Math.sin(i / 120 * 2 * Math.PI) }));
    await drawMouse(loopPts);
    r = await result();
    const closedPath = await $eval(() => { const a = MFC.getCanvas().getActiveObject(); return { z: a.path.at(-1)[0], closed: a.mfcPathClosed }; });
    assert('Close the path: a loop drawn is a closed path (its end joined to its start)', r.kind === 'path' && closedPath.closed && closedPath.z === 'Z' && r.nodes >= 3 && r.far <= 3 + 1e-6, JSON.stringify({ r, closedPath }));
    await useTool(); await page.uncheck('#freehand-close'); await page.selectOption('#path-arrow-end', 'arrow');
    await drawMouse(zig(await screen(820, 420), 60));
    const arrow = await $eval(() => { const a = MFC.getCanvas().getActiveObject(); return { end: a.mfcArrowEnd, closed: a.mfcPathClosed }; });
    assert('An end arrow chosen in the panel is on the freehand path', arrow.end === 'arrow' && !arrow.closed, JSON.stringify(arrow));

    // ---- coming back to the start snaps and closes, as with the Pen (Close the path unticked) ----
    await useTool(); await page.selectOption('#path-arrow-end', 'none'); // nothing selected: only the next line's arrow
    const hint = () => $eval(() => ({ ring: MFC.getCanvas().getObjects().filter(o => o.mfcPathCloseHint).length,
      z: (MFC.getCanvas().getObjects().find(o => o.mfcIsPathDraft) || { path: [[]] }).path.at(-1)[0], status: document.getElementById('path-status').textContent }));
    const centre = await screen(800, 560);
    const around = (to, r = 60) => Array.from({ length: 101 }, (_, i) => ({ x: centre.x + r * Math.cos(i / 100 * to), y: centre.y + r * Math.sin(i / 100 * to) }));
    await useTool(); n0 = (await result()).index;
    let ring = around(2 * Math.PI - 0.08); // ends 5 px short of the start
    await page.mouse.move(ring[0].x, ring[0].y); await page.mouse.down();
    for (const q of ring.slice(1, 60)) await page.mouse.move(q.x, q.y);
    const halfway = await hint();
    for (const q of ring.slice(60)) await page.mouse.move(q.x, q.y);
    const near = await hint();
    await page.mouse.up(); await page.waitForTimeout(50);
    r = await result();
    const join = await $eval(() => { const n = MFC.getCanvas().getActiveObject().mfcPathNodes[0], a = n.handleIn, b = n.handleOut;
      return { smooth: !!(a && b), cross: a && b ? Math.abs((b.x - n.x) * (n.y - a.y) - (b.y - n.y) * (n.x - a.x)) / (Math.hypot(b.x - n.x, b.y - n.y) * Math.hypot(n.x - a.x, n.y - a.y)) : 1 }; });
    assert('Halfway round, the start is not highlighted', halfway.ring === 0 && halfway.z !== 'Z', JSON.stringify(halfway));
    assert('Back near the start (5 px), the start is highlighted, the line snaps onto it and the panel says to release', near.ring === 1 && near.z === 'Z' && /Release to close/.test(near.status), JSON.stringify(near));
    assert('Released there, the line is a closed path (Close the path unticked), in one History step', r.kind === 'path' && r.closed && r.index === n0 + 1 &&
      (await $eval(() => MFC.getCanvas().getActiveObject().path.at(-1)[0])) === 'Z', JSON.stringify(r));
    assert('…joining its start smoothly: the start is a smooth point, its handles in line', join.smooth && join.cross < 1e-6, JSON.stringify(join));
    assert('…no ring left on the page', (await hint()).ring === 0);
    // Near the start, then away again: not closed.
    await useTool();
    ring = around(2 * Math.PI - 0.08);
    await page.mouse.move(ring[0].x, ring[0].y); await page.mouse.down();
    for (const q of ring.slice(1)) await page.mouse.move(q.x, q.y);
    const nearAgain = await hint();
    for (let i = 1; i <= 15; i++) await page.mouse.move(ring.at(-1).x + i * 4, ring.at(-1).y + i * 3);
    const away = await hint();
    await page.mouse.up(); await page.waitForTimeout(50);
    r = await result();
    assert('Moving away from the start again: the ring goes, and the line stays open', nearAgain.ring === 1 && away.ring === 0 && away.z !== 'Z' && r.kind === 'path' && !r.closed, JSON.stringify({ nearAgain, away, closed: r.closed }));
    // A short scribble that never leaves its start does not close.
    await useTool();
    const s0 = await screen(1000, 560);
    await drawMouse([s0, { x: s0.x + 8, y: s0.y + 4 }, { x: s0.x + 14, y: s0.y - 3 }, { x: s0.x + 6, y: s0.y - 8 }, { x: s0.x + 2, y: s0.y + 1 }]);
    r = await result();
    assert('A short line that never goes away from its start is not closed', r.kind === 'path' && !r.closed, JSON.stringify(r));

    // ---- one finger (Chromium: real touches of the browser, after the short wait of P4-T8) ----
    if (chromium) {
      const touchContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
      await touchContext.route('**/*', route => { const t = route.request().url(); if (t.startsWith(origin) || /^(data|blob):/.test(t)) return route.continue(); log.external.push(t); return route.abort('internetdisconnected'); });
      const tp = await touchContext.newPage();
      await tp.goto(origin + '/?test=freehand-touch'); await tp.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_PROJECT === 'object');
      await tp.evaluate(async () => { await MFC_PROJECT.createProject({ name: 'Touch', width: 1200, height: 800, unit: 'px', dpi: 300, pages: 1 }); document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); MFC.setZoom(1); MFC.scrollToPage(0); MFC.setTool('freehand'); });
      const o = await tp.evaluate(() => { const r = document.getElementById('canvas-wrap').getBoundingClientRect(); return { x: r.left + r.width / 2 - 200, y: r.top + r.height / 2 - 40 }; });
      const cdp = await touchContext.newCDPSession(tp), pts = zig(o, 100);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0].x, y: pts[0].y, id: 1 }] });
      await tp.waitForTimeout(200); // longer than the wait for a second finger
      for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await tp.waitForTimeout(100);
      const t = await tp.evaluate(() => { const a = MFC.getCanvas().getActiveObject(); return { kind: a && a.mfcShapeKind, nodes: a && a.mfcPathNodes.length, w: a && a.width, h: a && a.height, label: MFC.getHistory().labels.at(-1) }; });
      assert('Chromium, one real finger draws a smoothed path the size of the stroke', t.kind === 'path' && t.nodes >= 3 && t.nodes < 60 && t.w > 250 && t.h > 50 && t.label === 'Added path', JSON.stringify(t));
      await touchContext.close();
    }

    // ---- an ordinary path: Modify points ----
    const edit = await $eval(id => { const c = MFC.getCanvas(), p = c.getObjects().find(o => o.mfcId === id);
      c.setActiveObject(p); const ok = MFC.enterPathEdit(p); const controls = Object.keys(p.controls).filter(k => /^a\d+$/.test(k)).length; MFC.exitPathEdit(p); return { ok, controls, nodes: p.mfcPathNodes.length }; }, rawId);
    assert('Modify points works on it: one point control per point', edit.ok && edit.controls === edit.nodes, JSON.stringify(edit));

    // ---- exports: vector paths ----
    const exported = await $eval(async () => {
      const paths = MFC.getCanvas().getObjects().filter(o => o.mfcShapeKind === 'path');
      const svg = (await MFC_EXPORT.buildSVG()).svg, pdfSvg = (await MFC_EXPORT.buildSVG({ pdf: true })).svg;
      const pdf = await MFC_EXPORT.buildPDF(), text = new TextDecoder('latin1').decode(new Uint8Array(await pdf.blob.arrayBuffer()));
      const curved = s => (s.match(/<path [^>]*d="[^"]*C[^"]*"/g) || []).length;
      return { paths: paths.length, svgPaths: (svg.match(/<path /g) || []).length, svgCurved: curved(svg), pdfCurved: curved(pdfSvg), svgImages: (svg.match(/<image /g) || []).length,
        polygon: /<polygon /.test(svg), pdfImages: (text.match(/\/Subtype\s*\/Image/g) || []).length, pdfSize: pdf.blob.size };
    });
    assert('SVG: each freehand path is a vector <path> with its curves (C), no image', exported.svgPaths >= exported.paths && exported.svgCurved >= exported.paths - 1 && exported.svgImages === 0 && exported.polygon, JSON.stringify(exported));
    assert('PDF: drawn from the same vector paths (svg2pdf), with no image in the file', exported.pdfCurved >= exported.paths - 1 && exported.pdfImages === 0 && exported.pdfSize > 1000, JSON.stringify(exported));

    // ---- saved and reopened ----
    const reopened = await $eval(async () => {
      const shape = () => MFC.getCanvas().getObjects().filter(o => o.mfcShapeKind === 'path').map(o => JSON.stringify([o.mfcId, o.mfcPathNodes, o.mfcPathClosed, o.mfcArrowEnd, Math.round(o.left * 1000), Math.round(o.top * 1000)])).join('|');
      const was = shape();
      const handle = { name: 'freehand.fluoforge', blob: null, async isSameEntry(o) { return this === o; },
        async createWritable() { const self = this; return { async write(b) { self.pending = b; }, async close() { self.blob = self.pending; }, async abort() {} }; } };
      const picker = window.showSaveFilePicker; window.showSaveFilePicker = async () => handle;
      try { await MFC_PROJECT.saveProject(true); } finally { window.showSaveFilePicker = picker; }
      await MFC_PROJECT.loadProject(new File([handle.blob], 'freehand.fluoforge'));
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
      const now = shape(), first = MFC.getCanvas().getObjects().find(o => o.mfcShapeKind === 'path');
      return { same: was === now && was.length > 0, editable: MFC.enterPathEdit(first) && MFC.exitPathEdit(first) };
    });
    assert('Saved and reopened, every freehand path is as it was (points, closed, arrow, place) and can be edited', reopened.same && reopened.editable, JSON.stringify(reopened));

    // ---- leaving the tool in the middle of a line draws nothing ----
    await useTool(); n0 = (await result()).index;
    const mid = await screen(300, 650); await page.mouse.move(mid.x, mid.y); await page.mouse.down(); await page.mouse.move(mid.x + 40, mid.y + 10); await page.mouse.move(mid.x + 80, mid.y);
    await $eval(() => MFC.setTool('select')); await page.mouse.up();
    const left = await $eval(() => ({ index: MFC.getHistory().index, helpers: MFC.getCanvas().getObjects().filter(o => o.mfcIsPathDraft).length }));
    assert('Changing tool in the middle of a line drops it: no path, no step, no preview left', left.index === n0 && left.helpers === 0, JSON.stringify(left));
    await context.close();
  } finally { await browser.close(); }
  return checks;
}
