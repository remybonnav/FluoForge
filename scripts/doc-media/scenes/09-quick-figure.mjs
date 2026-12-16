// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Quick figure: one image becomes a row of single channels and their merge.
import { select, fitPage, dismissMessages } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackA, { name: 'Quick figure', width: 18, height: 7, left: 80, top: 80, size: 520 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const rec = await studio.record('quick-figure.gif', [0, 0, studio.width, studio.height]);
  rec.captionAt = 'bottom-left';
  await rec.hold(500);
  await rec.caption('Image ▸ Quick figure…');
  await rec.click('#menu-image', { after: 300 });
  await rec.click('#btn-quick-figure', { after: 600 });
  await rec.caption('Channels, merges, grey or colour, gap');
  await rec.move('#qf-ok', { steps: 14 });
  await rec.hold(1600);
  await studio.still('quick-figure-dialog.png', { clip: '.quick-figure-modal', pad: 8 });
  await rec.caption('Create: one panel per channel, then the merge');
  await rec.click('#qf-ok', { after: 900 });
  await dismissMessages(studio);
  await rec.move([640, 620], { steps: 8 });
  await rec.hold(2400);
  await rec.save();
}
