// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Channels, contrast and calibration.
import { newFigure, importFiles, api, select, fitPage, dismissMessages, screenBox, channelRow } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await newFigure(studio, { name: 'Channels', width: 20, height: 9 });
  const [img] = await importFiles(studio, files.cells);
  await api(page, 'set', img.id, { left: 1250, top: 20 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const box = await screenBox(page, img.id);
  const side = await studio.rect('#side-panel');

  // channels-adjust.gif: a channel off and on, a new LUT, a narrower display range, Auto.
  const rec = await studio.record('channels-adjust.gif', [box.x - 24, side.y, side.x + side.w - (box.x - 24), side.h]);
  await rec.hold(700);
  await rec.caption('Turn a channel off and on');
  await rec.click(`${channelRow(0)} .ch-toggle`, { after: 500 });
  await rec.click(`${channelRow(0)} .ch-toggle`, { after: 500 });
  await rec.caption('Choose its colour (LUT)');
  await rec.click(`${channelRow(1)} .ch-lut`, { after: 500 });
  await rec.click('.lut-popover .lut-option[data-lut="magenta"]', { after: 700 });
  await rec.caption('Drag max to brighten it');
  const slider = await studio.rect(`${channelRow(1)} .ch-max`);
  const val = await page.$eval(`${channelRow(1)} .ch-max`, s => ({ v: +s.value, lo: +s.min, hi: +s.max }));
  const at = (v) => slider.x + 8 + (slider.w - 16) * (v - val.lo) / (val.hi - val.lo);
  await rec.drag([at(val.v), slider.y + slider.h / 2], [at(val.v * 0.45), slider.y + slider.h / 2], { steps: 10, ms: 90, after: 600 });
  await rec.caption('Auto: as ImageJ’s Auto contrast');
  await rec.click(`${channelRow(0)} .ch-auto`, { after: 900 });
  await rec.caption(null);
  await rec.hold(1200);
  await rec.save();

  // channel-row.png: one channel's controls, numbered as in the manual
  const row = channelRow(1);
  await page.$eval(row, el => el.scrollIntoView({ block: 'center' }));
  await studio.idle(200);
  // numbers in the margins: left of the row for the controls on the left, right of it for those on the right
  const R = await studio.rect(row);
  const marks = [[1, '.ch-toggle', 'L'], [2, '.ch-lut', 'T'], [3, '.ch-calbar', 'R'], [4, '.ch-max', 'L'], [5, '.ch-max-val', 'R'],
    [6, '.ch-auto', 'L'], [7, '.ch-gamma', 'L'], [8, '.ch-invert', 'R'], [9, '.ch-despeckle', 'L']];
  for (const [n, sel, side] of marks) {
    const r = await studio.rect(`${row} ${sel}`), cy = r.y + r.h / 2;
    const at = side === 'L' ? [R.x - 16, cy] : side === 'R' ? [R.x + R.w + 16, cy] : [r.x + r.w / 2, R.y - 14];
    await studio.doc('badge', n, at, { r: 11 });
  }
  await studio.still('channel-row.png', { clip: row, pad: 30 });
}
