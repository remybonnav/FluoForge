// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// The 3D view of a Z stack: adding it, turning it, its section.
import { select, fitPage, dismissMessages, screenBox, place, press, added } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackA, { size: 900 });
  await select(studio, img.id);
  const [view] = await added(studio, () => press(studio, '#ch-add-view3d', 2500), 'image');
  await place(studio, view.id, { left: 1050, top: 40, width: 900 });
  await select(studio, view.id);
  await fitPage(studio);
  await dismissMessages(studio);
  await studio.idle(1500);
  const box = await screenBox(page, view.id), side = await studio.rect('#side-panel');

  // view3d.gif: Turn, zoom and pan; drag to turn, wheel to zoom, Front, Done.
  const x0 = box.x - 30;
  const rec = await studio.record('view3d.gif', [x0, side.y, side.x + side.w - x0, Math.min(studio.height - side.y, box.y + box.h + 16 - side.y)]);
  await rec.caption('Turn, zoom and pan', 600);
  await rec.click('#ch-view3d-navigate', { after: 600 });
  await rec.caption('Drag to turn the stack');
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  await rec.drag([cx - 60, cy], [cx + 70, cy + 25], { steps: 10, ms: 90, after: 300 });
  await rec.drag([cx, cy + 40], [cx - 20, cy - 50], { steps: 9, ms: 90, after: 300 });
  await rec.caption('Wheel to zoom');
  await rec.move([cx, cy]);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -150); await rec.settle(150); }
  await rec.caption('Front: the maximum projection');
  await rec.click('.view3d-nav-bar button:has-text("Front")', { after: 900 });
  await rec.caption('Reset, then Done keeps the view');
  await rec.click('.view3d-nav-bar button:has-text("Reset")', { after: 700 });
  await rec.click('.view3d-nav-bar button:has-text("Done")', { after: 1800 });
  await rec.save();

  // view3d-section.png: the 3D view section of the Channels panel
  await studio.idle(800);
  await studio.still('view3d-section.png', { clip: '#channel-view3d', pad: 8 });
}
