// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Scale bars: preview, attach, edit.
import { select, fitPage, dismissMessages, summary } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackB, { name: 'Scale bar', width: 14, height: 9, left: 150, top: 80, size: 900 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const rec = await studio.record('scalebar.gif', [0, 44, studio.width, studio.height - 44]);
  rec.captionAt = 'bottom-left';
  await rec.hold(500);
  await rec.caption('Scale bar tool (S), the image selected');
  await rec.click('#tool-scalebar', { after: 600 });
  await rec.caption('Length in µm: a dashed preview');
  await rec.click('#sb-length', { after: 100 });
  await page.fill('#sb-length', '');
  await rec.type('20', { per: 1 });
  await page.keyboard.press('Tab');
  await rec.settle(700);
  await rec.caption('Attach to corner');
  await rec.click('#sb-place-corner', { after: 900 });
  await dismissMessages(studio);
  await rec.settle(1400);
  await rec.save();
  // scalebar-panel.png: the bar selected, with the Selected scale bar section
  const bar = (await summary(page)).objects.find(o => o.kind === 'scaleBar');
  await page.click('#tool-select'); await select(studio, bar.id);
  await page.$eval('#panel-scalebar', el => el.scrollIntoView({ block: 'start' }));
  await studio.still('scalebar-panel.png', { clip: '#panel-scalebar', pad: 8 });
}
