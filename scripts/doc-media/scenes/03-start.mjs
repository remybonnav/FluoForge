// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Starting FluoForge: the start screen, Create figure, templates, and importing the first images.
import { dismissMessages, fitPage } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await studio.idle(400);
  // start-screen.png
  for (const [n, sel] of [[1, '#empty-create-document'], [2, '#empty-open-project'], [3, '#empty-open-sample']]) {
    await studio.doc('box', sel, { pad: 4 });
    await studio.doc('badge', n, sel, { side: 'top-left', gap: 0 });
  }
  if (await page.isVisible('#tour-invite')) { await studio.doc('box', '#tour-start', { pad: 4 }); await studio.doc('badge', 4, '#tour-start', { side: 'top-left', gap: 0 }); }
  await studio.still('start-screen.png', { clip: [60, 300, 1040, 400] });
  await studio.doc('clear');

  // create-figure.png: a figure for a journal column
  await page.click('#empty-create-document');
  await studio.idle(300);
  const dialog = '.modal:visible, [role="dialog"][aria-modal="true"]:visible';
  await page.getByLabel('Journal').selectOption({ label: 'Nature' }).catch(() => {});
  await studio.idle(300);
  const box = await page.locator('[role="dialog"]:visible').first().boundingBox();
  await studio.still('create-figure.png', { clip: [box.x, box.y, box.width, box.height], pad: 8 });
  await page.keyboard.press('Escape');
  await studio.idle(300);

  // templates.png: File ▸ New from template…, with one of My templates
  await page.evaluate(async () => {
    const at = path => import(new URL(path, document.baseURI).href);
    const [store, model] = [await at('js/ui/template-store.js'), await at('js/layout/template-model.js')];
    await store.storeTemplate({ ...model.builtInTemplate('split-channels', 300), name: 'Four channels' });
  });
  await page.click('#menu-file'); await page.click('#btn-new-from-template'); await studio.idle(600);
  const t = await page.locator('[role="dialog"]:visible').first().boundingBox();
  await studio.still('templates.png', { clip: [t.x, t.y, t.width, t.height], pad: 8 });
  await page.keyboard.press('Escape');
  await studio.idle(300);

  // import.gif: File ▸ Import images and plots… on the empty workspace; the figure fits the files.
  const rec = await studio.record('import.gif', [0, 0, studio.width, studio.height]);
  rec.captionAt = 'bottom-left';
  await rec.hold(600);
  await rec.caption('File ▸ Import images and plots…');
  await rec.click('#menu-file', { after: 400 });
  await rec.move('#btn-import');
  await rec.hold(300);
  const chooser = page.waitForEvent('filechooser');
  await rec.click('#btn-import', { after: 0 });
  await (await chooser).setFiles([files.stackA, files.cells]);
  await page.waitForFunction(() => FluoForge.summary().objects.length >= 2);
  await studio.idle(800);
  await dismissMessages(studio);
  await rec.caption('A page that fits the files');
  await rec.move([700, 560], { steps: 8 });
  await rec.hold(2200);
  await rec.save();
}
