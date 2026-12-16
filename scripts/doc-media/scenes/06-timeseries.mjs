// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Time series: the frame slider, and a series montage of the time-lapse.
import { newFigure, importFiles, select, fitPage, dismissMessages, screenBox, place, press, api, pageRect } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await newFigure(studio, { name: 'Time series', width: 18, height: 9 });
  const [img] = await importFiles(studio, files.movie);
  await api(page, 'setChannel', img.id, 0, { color: 'green', min: 100, max: 420 });
  await place(studio, img.id, { left: 1100, top: 20, width: 1000 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const box = await screenBox(page, img.id), side = await studio.rect('#side-panel');
  const rec = await studio.record('timelapse.gif', [box.x - 24, side.y, side.x + side.w - (box.x - 24), 360]);
  await rec.caption('Drag the frame slider', 900);
  const s = await studio.rect('#ch-tframe');
  const n = await page.$eval('#ch-tframe', el => +el.max);
  const at = (v) => [s.x + 8 + (s.w - 16) * (v - 1) / (n - 1), s.y + s.h / 2];
  await rec.move(at(1));
  await page.mouse.down();
  for (let v = 6; v <= n; v += 6) { await rec.move(at(v), { steps: 1, ms: 50, down: true }); await rec.settle(100); }
  await page.mouse.up();
  await rec.settle(900);
  await rec.save();

  // series-dialog.png and series-montage.jpg, in a new figure: the montage starts where the image is
  await newFigure(studio, { name: 'Series montage', width: 18, height: 9 });
  const [mov] = await importFiles(studio, files.movie);
  await api(page, 'setChannel', mov.id, 0, { color: 'green', min: 100, max: 420 });
  await place(studio, mov.id, { left: 80, top: 80, width: 480 });
  await select(studio, mov.id);
  await dismissMessages(studio);
  await press(studio, '#rail-series', 600);
  await page.selectOption('#sm-layout', { index: 1 }).catch(() => {});
  await studio.idle(300);
  const d = await page.locator('[role="dialog"]:visible').first().boundingBox();
  await studio.still('series-dialog.png', { clip: [d.x, d.y, d.width, d.height], pad: 8 });
  await press(studio, '#sm-ok', 2500);
  await dismissMessages(studio);
  await select(studio, []);
  await fitPage(studio);
  await studio.still('series-montage.jpg', { clip: await pageRect(studio, 0, 6) });
}
