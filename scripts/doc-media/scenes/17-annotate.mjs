// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Annotate: arrowheads, markers, an ROI and labels linked to the image.
import { select, fitPage, dismissMessages, screenBox } from '../lib/app.mjs';
import { stackFigure } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const img = await stackFigure(studio, files.stackB, { name: 'Annotate', width: 14, height: 9, left: 150, top: 80, size: 900 });
  await select(studio, img.id);
  await fitPage(studio);
  await dismissMessages(studio);
  const b = await screenBox(page, img.id);
  const P = (x, y) => [b.x + b.w * x, b.y + b.h * y];
  const rec = await studio.record('annotate.gif', [0, 44, studio.width, studio.height - 44]);
  rec.captionAt = 'bottom-left';
  await rec.hold(300);
  await rec.caption('Annotate (A), with the image selected');
  await rec.click('#tool-annotate', { after: 300 });
  await rec.caption('Arrowhead only: click where it points');
  await rec.click('#annotate-place', { after: 0 }); await page.selectOption('#annotate-place', 'arrowhead'); await rec.settle(200);
  await rec.click(P(0.62, 0.3), { after: 250 });
  await rec.click(P(0.38, 0.55), { after: 250 });
  await rec.caption('Asterisk marker');
  await rec.click('#annotate-place', { after: 0 }); await page.selectOption('#annotate-place', 'asterisk'); await rec.settle(200);
  await rec.click(P(0.8, 0.7), { after: 300 });
  await rec.caption('ROI box: drag; it is numbered');
  await rec.click('#annotate-place', { after: 0 }); await page.selectOption('#annotate-place', 'roi-rect'); await rec.settle(200);
  await rec.drag(P(0.12, 0.68), P(0.32, 0.9), { steps: 10, ms: 50, after: 400 });
  await rec.caption('Labels linked to the image: Channels, Z position');
  await rec.click('.annotate-labels [data-auto-label="channels"]', { after: 500 });
  await rec.click('.annotate-labels [data-auto-label="z"]', { after: 1500 });
  await rec.save();
}
