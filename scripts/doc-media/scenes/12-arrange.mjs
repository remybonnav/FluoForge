// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Selecting, aligning, the right-click menu, rulers and guides.
import { fitPage, dismissMessages, screenBox, select } from '../lib/app.mjs';
import { threeImages } from '../lib/three.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const imgs = await threeImages(studio, files);
  await fitPage(studio);
  await dismissMessages(studio);
  const canvasClip = [0, 44, 950, studio.height - 44];

  // align.gif: select three panels by dragging a rectangle, align their tops, distribute them.
  const boxes = []; for (const im of imgs) boxes.push(await screenBox(page, im.id));
  const rec = await studio.record('align.gif', canvasClip);
  rec.captionAt = 'bottom-left';
  await rec.hold(500);
  await rec.caption('Drag a rectangle to select');
  const x0 = Math.min(...boxes.map(b => b.x)) - 20, y0 = Math.min(...boxes.map(b => b.y)) - 20;
  const x1 = Math.max(...boxes.map(b => b.x + b.w)) + 20, y1 = Math.max(...boxes.map(b => b.y + b.h)) + 20;
  await rec.drag([x0, y0], [x1, y1], { steps: 14, ms: 50, after: 500 });
  await rec.caption('Align ▸ Top');
  await rec.click('#sel-align-button', { after: 500 });
  await rec.click('#align-top', { after: 800 });
  await rec.caption('Align ▸ Distribute horizontally');
  await rec.click('#sel-align-button', { after: 500 });
  await rec.click('#align-distH', { after: 1500 });
  await rec.save();

  // align-menu.png: the options bar with two images selected and the Align menu open
  await select(studio, [imgs[0].id, imgs[1].id]);
  await page.click('#sel-align-button'); await studio.idle(300);
  const bar = await studio.rect('#selection-bar'), menu = await studio.rect('#sel-align-menu');
  await studio.still('align-menu.png', { clip: [0, bar.y, studio.width - 300, menu.y + menu.h + 12 - bar.y] });
  await page.keyboard.press('Escape'); await studio.idle(200);

  // context-menu.png: right-click on a panel
  await select(studio, []);
  await page.mouse.move(5, 300);
  const b = await screenBox(page, imgs[1].id);
  await page.mouse.click(b.x + b.w * 0.5, b.y + b.h * 0.4, { button: 'right' });
  await page.waitForTimeout(150);
  const m = await page.locator('.context-menu').last().boundingBox({ timeout: 5000 });
  await studio.doc('pointer', b.x + b.w * 0.5, b.y + b.h * 0.4);
  await studio.still('context-menu.png', { clip: [b.x - 20, Math.min(b.y, m.y) - 20, Math.max(m.x + m.width, b.x + b.w) - b.x + 40, Math.max(m.y + m.height, b.y + b.h) - Math.min(b.y, m.y) + 40] });
  await page.keyboard.press('Escape'); await studio.idle(200);
  await studio.doc('pointer', 0, 0, { hidden: true });

  // guides.gif: drag a guide from each ruler
  await select(studio, []);
  const top = await studio.rect('#ruler-top'), left = await studio.rect('#ruler-left');
  const g = await studio.record('guides.gif', canvasClip);
  g.captionAt = 'bottom-left';
  await g.hold(400);
  await g.caption('Drag from the top ruler: a horizontal guide');
  await g.drag([top.x + top.w * 0.45, top.y + top.h / 2], [top.x + top.w * 0.45, boxes[1].y + boxes[1].h + 30], { steps: 14, ms: 50, after: 500 });
  await g.caption('From the left ruler: a vertical guide');
  await g.drag([left.x + left.w / 2, left.y + left.h * 0.4], [boxes[0].x - 12, left.y + left.h * 0.4], { steps: 14, ms: 50, after: 500 });
  await g.caption('Panels snap to it');
  await g.drag([boxes[2].x + boxes[2].w / 2, boxes[2].y + boxes[2].h / 2], [boxes[2].x + boxes[2].w / 2 + 10, boxes[1].y + boxes[1].h + 30 + boxes[2].h / 2 + 4], { steps: 16, ms: 50, after: 1500 });
  await g.save();
}
