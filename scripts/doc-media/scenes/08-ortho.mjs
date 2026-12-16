// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Orthogonal views of a Z stack: adding them, exploring, the section.
import { select, fitPage, dismissMessages, screenBox, place, press, added } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackB, { size: 900 });
  await select(studio, img.id);
  const [view] = await added(studio, () => press(studio, '#ch-add-ortho', 2000), 'image');
  await place(studio, view.id, { left: 1050, top: 40, width: 1000 });
  await select(studio, view.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const box = await screenBox(page, view.id), side = await studio.rect('#side-panel');

  const x0 = box.x - 30;
  const rec = await studio.record('ortho.gif', [x0, side.y, side.x + side.w - x0, Math.min(studio.height - side.y, box.y + box.h + 20 - side.y)]);
  await rec.caption('Explore', 600);
  await rec.click('#ch-ortho-explore', { after: 500 });
  // the XY view is the top-left part of the panel: its share of the width is that of the stack
  const xy = { x: box.x, y: box.y, w: box.w * 0.86, h: box.h * 0.86 };
  await rec.caption('Drag in XY: the views follow');
  await rec.drag([xy.x + xy.w * 0.5, xy.y + xy.h * 0.5], [xy.x + xy.w * 0.3, xy.y + xy.h * 0.35], { steps: 12, ms: 70, after: 200 });
  await rec.drag(null, [xy.x + xy.w * 0.65, xy.y + xy.h * 0.6], { steps: 14, ms: 70, after: 400 });
  await rec.caption('Wheel: change the slice');
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 100); await rec.settle(110); }
  await rec.caption('Done keeps the position');
  await rec.click('.view3d-nav-bar button:has-text("Done")', { after: 1500 });
  await rec.save();
  await studio.still('ortho-section.png', { clip: '#channel-ortho', pad: 8 });
}
