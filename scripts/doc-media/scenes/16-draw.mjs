// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Shapes, pen paths (an arrow) and freehand drawing.
import { select, fitPage, dismissMessages, screenBox } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackB, { name: 'Drawing', width: 14, height: 9, left: 150, top: 80, size: 900 });
  await select(studio, []);
  await fitPage(studio);
  await dismissMessages(studio);
  const b = await screenBox(page, img.id);
  const clip = [0, 44, studio.width, studio.height - 44];

  // pen-arrow.gif: a curved arrow with the Pen
  const rec = await studio.record('pen-arrow.gif', clip);
  rec.captionAt = 'bottom-left';
  await rec.hold(300);
  await rec.caption('Pen / Path (P): an arrowhead at the end');
  await rec.click('#tool-path', { after: 300 });
  await rec.click('#path-arrow-end', { after: 0 });
  await page.selectOption('#path-arrow-end', { index: 1 });
  await rec.settle(200);
  await rec.click('#path-stroke-width', { after: 0 });
  await page.fill('#path-stroke-width', '2'); await page.keyboard.press('Tab');
  await rec.settle(300);
  await rec.caption('Click, then click and drag for a curve');
  await rec.click([b.x + b.w * 0.85, b.y + b.h * 0.12], { after: 200 });
  await rec.drag([b.x + b.w * 0.7, b.y + b.h * 0.42], [b.x + b.w * 0.6, b.y + b.h * 0.5], { steps: 8, ms: 60, after: 200 });
  await rec.caption('Double-click to finish');
  await rec.move([b.x + b.w * 0.45, b.y + b.h * 0.52]);
  await page.mouse.dblclick(rec.pos[0], rec.pos[1]); await rec.ring(rec.pos[0], rec.pos[1]);
  await rec.settle(1400);
  await rec.save();

  // freehand.gif: outline a cell by hand; released, it is smoothed and closed (the arrow taken back first)
  await page.evaluate(() => MFC.undo()); await studio.idle(300);
  await page.click('#tool-select'); await select(studio, []);
  const f = await studio.record('freehand.gif', clip);
  f.captionAt = 'bottom-left';
  await f.hold(300);
  await f.caption('Freehand (B): drag around a cell');
  await f.click('#tool-freehand', { after: 300 });
  const cx = b.x + b.w * 0.3, cy = b.y + b.h * 0.62, rx = b.w * 0.12, ry = b.h * 0.1;
  await f.move([cx + rx, cy]);
  await page.mouse.down();
  for (let i = 1; i <= 36; i++) { const a = i / 36 * Math.PI * 2, w = 1 + 0.08 * Math.sin(5 * a); await f.move([cx + rx * w * Math.cos(a), cy + ry * w * Math.sin(a)], { steps: 1, ms: 40, down: true }); }
  await f.caption('Back at the start: released, it closes');
  await page.mouse.up();
  await f.settle(1600);
  await f.save();

  // shapes.png: the Shape panel with a dashed ellipse selected
  await page.click('#tool-shape'); await page.click('#shape-kinds [data-shape-kind="ellipse"]');
  await page.mouse.move(b.x + b.w * 0.6, b.y + b.h * 0.6); await page.mouse.down(); await page.mouse.move(b.x + b.w * 0.85, b.y + b.h * 0.88, { steps: 6 }); await page.mouse.up();
  await studio.idle(300);
  await page.selectOption('#shape-dash', { index: 1 }).catch(() => {});
  await studio.idle(300);
  await studio.still('shape-panel.png', { clip: '#panel-shape', pad: 8 });
}
