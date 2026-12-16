// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Cropping, and cropping to a shape.
import { fitPage, dismissMessages, screenBox, select, newFigure, importFiles, api, place, summary } from '../lib/app.mjs';
import { COLOURS } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await newFigure(studio, { name: 'Crop', width: 14, height: 9 });
  const [img] = await importFiles(studio, files.stackB);
  for (const [i, color] of COLOURS) await api(page, 'setChannel', img.id, i, { color });
  await place(studio, img.id, { left: 200, top: 120, width: 820 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const clip = [0, 44, studio.width, studio.height - 44];
  let b = await screenBox(page, img.id);

  const rec = await studio.record('crop.gif', clip);
  rec.captionAt = 'bottom-left';
  await rec.hold(400);
  await rec.caption('Crop tool (C)');
  await rec.click('#tool-crop', { after: 600 });
  await rec.caption('Drag the handles');
  await rec.drag([b.x + b.w, b.y + b.h], [b.x + b.w * 0.72, b.y + b.h * 0.78], { steps: 12, ms: 50, after: 300 });
  await rec.drag([b.x, b.y], [b.x + b.w * 0.18, b.y + b.h * 0.12], { steps: 12, ms: 50, after: 300 });
  await rec.caption('Apply Crop');
  await rec.click('#crop-apply', { after: 1500 });
  await rec.save();

  // crop-to-shape.gif: a circle drawn over the image, both selected, Crop to shape.
  await newFigure(studio, { name: 'Crop to shape', width: 14, height: 9 });
  const [img2] = await importFiles(studio, files.stackB);
  for (const [i, color] of COLOURS) await api(page, 'setChannel', img2.id, i, { color });
  await place(studio, img2.id, { left: 200, top: 120, width: 820 });
  await select(studio, img2.id);
  await fitPage(studio);
  await dismissMessages(studio);
  b = await screenBox(page, img2.id);
  const s = await studio.record('crop-to-shape.gif', clip);
  s.captionAt = 'bottom-left';
  await s.hold(400);
  await s.caption('Shape tool: an ellipse, Shift for a circle');
  await s.click('#tool-shape', { after: 400 });
  await s.click('#shape-kinds [data-shape-kind="ellipse"]', { after: 300 });
  const cx = b.x + b.w * 0.5, cy = b.y + b.h * 0.5, r = b.h * 0.4;
  await s.drag([cx - r, cy - r], [cx + r, cy + r], { steps: 14, ms: 50, after: 400, modifiers: ['Shift'] });
  const shapes = (await summary(page)).objects.filter(o => o.kind !== 'image' && o.kind !== 'text');
  await s.caption('Select the image and the circle');
  await s.click('#tool-select', { after: 200 });
  await s.move([b.x + b.w * 0.06, b.y + b.h * 0.06]);
  await page.mouse.click(s.pos[0], s.pos[1]); await s.ring(s.pos[0], s.pos[1]);
  await page.keyboard.down('Shift');
  await s.move([cx + r * 0.707, cy - r * 0.707]);
  await page.keyboard.up('Shift');
  await select(studio, [img2.id, shapes[shapes.length - 1].id]);
  await s.ring(s.pos[0], s.pos[1]);
  await s.settle(400);
  await s.caption('Crop to shape');
  await s.click('#btn-crop-shape', { after: 900 });
  await dismissMessages(studio);
  await s.settle(1400);
  await s.save();
}
