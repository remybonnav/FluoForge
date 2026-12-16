// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Insets: draw an outline, create the inset, move the outline.
import { select, fitPage, dismissMessages, screenBox, summary, added } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackB, { name: 'Inset', width: 18, height: 9, left: 80, top: 80, size: 900 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const b = await screenBox(page, img.id);
  const rec = await studio.record('inset.gif', [0, 44, studio.width, studio.height - 44]);
  rec.captionAt = 'bottom-left';
  await rec.hold(400);
  await rec.caption('Inset tool (I): drag an outline on the image');
  await rec.click('#tool-inset', { after: 400 });
  let outline = [];
  outline = await added(studio, async () => {
    await rec.drag([b.x + b.w * 0.18, b.y + b.h * 0.2], [b.x + b.w * 0.45, b.y + b.h * 0.47], { steps: 12, ms: 50, after: 500 });
  });
  await rec.caption('Magnification, then Create inset');
  await rec.click('#inset-magnification', { after: 100 });
  await page.fill('#inset-magnification', '');
  await rec.type('2.5', { per: 1 });
  await page.keyboard.press('Tab');
  await rec.click('#inset-create', { after: 1000 });
  await dismissMessages(studio);
  await rec.caption('Move the outline: the inset follows');
  await rec.click('#tool-select', { after: 200 });
  const o = outline.length ? await screenBox(page, outline[0].id) : { x: b.x + b.w * 0.18, y: b.y + b.h * 0.2, w: b.w * 0.27, h: b.h * 0.27 };
  await rec.drag([o.x + 1, o.y + o.h / 2], [o.x + b.w * 0.33, o.y + o.h / 2 + b.h * 0.3], { steps: 7, ms: 140, after: 1500 });
  await rec.save();
  await page.click('#tool-inset'); await studio.idle(300);
  await studio.still('inset-panel.png', { clip: '#panel-inset', pad: 8 });
}
