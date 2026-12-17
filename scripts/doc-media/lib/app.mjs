// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
/* Shortcuts for the manual's scenes (scripts/doc-media): set a figure up through the app's own automation API
   (window.FluoForge, docs/AGENTS.md) and the file input, so what the pictures show is what the interface makes.
   Development tool only. */

/** Imports files through File ▸ Import (the file input); returns the new image objects of the summary. */
export async function importFiles(studio, paths) {
  const page = studio.page;
  const before = new Set((await summary(page)).objects.map(o => o.id));
  await page.setInputFiles('#file-input', [].concat(paths));
  for (let i = 0; i < 200; i++) {
    const s = await summary(page);
    const added = s.objects.filter(o => !before.has(o.id) && o.kind === 'image');
    if (added.length >= [].concat(paths).length) { await studio.idle(300); return added; }
    await page.waitForTimeout(100);
  }
  throw new Error('import did not finish: ' + paths);
}

export const summary = (page) => page.evaluate(() => FluoForge.summary());
export const api = (page, name, ...args) => page.evaluate(([n, a]) => FluoForge[n](...a), [name, args]);

/** A new empty figure. */
export async function newFigure(studio, opts) {
  await api(studio.page, 'newFigure', { unit: 'cm', dpi: 300, pages: 1, ...opts });
  await studio.idle(200);
}

export async function select(studio, ids) { await api(studio.page, 'select', [].concat(ids)); await studio.idle(150); }
export async function deselect(studio) { await api(studio.page, 'select', []); await studio.idle(100); }

/** Fits the page in the view (Ctrl+0). */
export async function fitPage(studio) {
  await studio.page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await studio.page.keyboard.press('Control+0');
  await studio.idle(250);
}

/** An object's box on screen ({ x, y, w, h }, in the page's CSS px). Runs in the page: `absoluteBox` is the app's own
   measure (js/core/zoom.js), from the object's absolute transform (`calcTransformMatrix`, which includes an active
   selection or group holding it), so the box is the same whether the object is selected alone or with others. The
   viewport then takes it to the screen. Plain function, no imports: tests/doc-media-box-regression.js calls it in the app. */
export function boxOnScreen(canvas, o, absoluteBox) {
  const b = absoluteBox(o), v = canvas.viewportTransform, el = canvas.upperCanvasEl.getBoundingClientRect();
  return { x: el.left + b.left * v[0] + v[4], y: el.top + b.top * v[3] + v[5], w: b.width * v[0], h: b.height * v[3] };
}

/** An object's box on screen ({ x, y, w, h }), by its summary id (see boxOnScreen). */
export async function screenBox(page, id) {
  return page.evaluate(`(async () => {
    const { absoluteBox } = await import(new URL('js/core/zoom.js', document.baseURI).href);
    const c = MFC.getCanvas(), id = ${JSON.stringify(id)}, o = c.getObjects().find(x => x.mfcId === id || x.mfcKey === id || x.id === id);
    if (!o) throw new Error('no object ' + id);
    return (${boxOnScreen.toString()})(c, o, absoluteBox);
  })()`);
}

/** The nth channel row (from 0) of the Channels panel. */
export const channelRow = (n) => `#channel-list .channel-row:nth-of-type(${n + 1})`;

/** Closes the messages in the middle of the window (as a click on them does). */
export async function dismissMessages(studio) {
  await studio.page.evaluate(() => document.querySelectorAll('#toast-box:not(.hidden), #message-stack .message-kept').forEach(b => b.click()));
  await studio.idle(250);
}

/** The example figure of the manual: two stacks as a quick figure (two rows), recoloured, with scale bars and letters.
    `channels` (from 0) are the channel panels and the merge's channels; all four when left out. `colors` are the
    four channels' LUTs. */
export async function exampleFigure(studio, files, { name = 'Example figure', bars = true, letters = true, height = 8.4, channels = null,
  colors = ['blue', 'green', 'magenta', 'yellow'] } = {}) {
  const page = studio.page;
  await newFigure(studio, { name, width: 18, height });
  const [a, b] = await importFiles(studio, [files.stackA, files.stackB]);
  for (const id of [a.id, b.id]) {
    for (const [i, color] of colors.entries()) await api(page, 'setChannel', id, i, { color });
  }
  const qf = await api(page, 'quickFigure', [a.id, b.id], channels ? { gapMm: 1, channels, merges: [channels] } : { gapMm: 1 });
  await studio.idle(600);
  const row = qf.panels.length / 2, merges = [qf.panels[row - 1], qf.panels[2 * row - 1]]; // each row ends with its merge
  if (bars) for (const m of merges) await api(page, 'scaleBar', { image: m, lengthUm: 20, corner: 'bottom-right', labelSizePt: 7 });
  if (letters) await api(page, 'letters', qf.panels);
  await studio.idle(600);
  await dismissMessages(studio);
  return { a, b, qf, merges };
}

/** Moves an object to (left, top) in document px and, with `width`, scales it to that width. */
export async function place(studio, id, { left, top, width = null }) {
  await studio.page.evaluate(async ([id, left, top, width]) => {
    const o = MFC.getCanvas().getObjects().find(x => x.mfcId === id);
    const props = { left, top };
    if (width) { const s = width / (o.width || o.getScaledWidth()); props.scaleX = s; props.scaleY = s; }
    await FluoForge.set(id, props);
  }, [id, left, top, width]);
  await studio.idle(200);
}

/** The ids of the objects added by `action` (an async function). */
export async function added(studio, action, kind = null) {
  const before = new Set((await summary(studio.page)).objects.map(o => o.id));
  await action();
  await studio.idle(400);
  return (await summary(studio.page)).objects.filter(o => !before.has(o.id) && (!kind || o.kind === kind));
}

/** Clicks a control of the interface (selector) and waits for the app. */
export async function press(studio, selector, ms = 300) { await studio.page.click(selector); await studio.idle(ms); }

/** A page's box on screen ([x, y, w, h]), `pad` screen px around it. */
export async function pageRect(studio, index = 0, pad = 0) {
  return studio.page.evaluate(([i, pad]) => {
    const c = MFC.getCanvas(), b = MFC.pageBounds(i), v = c.viewportTransform, el = c.upperCanvasEl.getBoundingClientRect();
    return [el.left + b.left * v[0] + v[4] - pad, el.top + b.top * v[3] + v[5] - pad, b.width * v[0] + 2 * pad, b.height * v[3] + 2 * pad];
  }, [index, pad]);
}
