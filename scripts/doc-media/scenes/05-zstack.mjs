// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Z stacks and time series: Z display, slices, frames, series montage.
import { newFigure, importFiles, api, select, fitPage, dismissMessages, screenBox, place, press } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await newFigure(studio, { name: 'Z stack', width: 20, height: 9 });
  const [img] = await importFiles(studio, files.stackA);
  for (const [i, color] of [[0, 'blue'], [1, 'green'], [2, 'magenta'], [3, 'yellow']]) await api(page, 'setChannel', img.id, i, { color });
  await place(studio, img.id, { left: 1300, top: 20, width: 1020 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const box = await screenBox(page, img.id), side = await studio.rect('#side-panel');

  // zstack.gif: projection → single slice → move through the slices → mean
  const rec = await studio.record('zstack.gif', [box.x - 24, side.y, side.x + side.w - (box.x - 24), 330]);
  await rec.caption('Z display: maximum intensity projection', 1200);
  await rec.caption('Single slice');
  await rec.click('#ch-zmode', { after: 0 });
  await page.selectOption('#ch-zmode', { label: 'Single slice' });
  await rec.settle(700);
  await rec.caption('Drag the slice slider');
  const s = await studio.rect('#ch-zslice');
  const n = await page.$eval('#ch-zslice', el => +el.max);
  const at = (v) => [s.x + 8 + (s.w - 16) * (v - 1) / (n - 1), s.y + s.h / 2];
  const now = await page.$eval('#ch-zslice', el => +el.value);
  await rec.move(at(now));
  await page.mouse.down();
  for (const v of [now - 4, now - 9, now - 14, now - 18, now - 12, now - 4, now + 4, now + 10, now + 15, now + 8, now]) {
    await rec.move(at(Math.max(1, Math.min(n, v))), { steps: 2, ms: 60, down: true });
    await rec.settle(100);
  }
  await page.mouse.up();
  await rec.caption('Mean intensity projection');
  await rec.click('#ch-zmode', { after: 0 });
  await page.selectOption('#ch-zmode', { label: 'Mean intensity projection' });
  await rec.settle(1400);
  await rec.save();

  // zstack-controls.png: the stack section of the Channels panel
  await page.selectOption('#ch-zmode', { label: 'Single slice' });
  await studio.idle(500);
  await studio.still('zstack-controls.png', { clip: '#channel-stack', pad: 10 });
}
