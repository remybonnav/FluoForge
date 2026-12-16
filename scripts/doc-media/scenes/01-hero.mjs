// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// The finished example figure at the top of the manual (and of the README).
import { exampleFigure, select, deselect, fitPage, dismissMessages, added, press, place, screenBox, api } from '../lib/app.mjs';

/** Builds the full example figure; also used by other scenes. Returns the ids. */
export async function heroFigure(studio, files) {
  const page = studio.page;
  const { qf, merges } = await exampleFigure(studio, files, { letters: false, height: 13.6 });
  // A 3D view of stack A and orthogonal views of stack B, in a bottom row with an inset.
  await select(studio, merges[0]);
  const [v3] = await added(studio, () => press(studio, '#ch-add-view3d', 2500), 'image');
  await select(studio, merges[1]);
  const [ortho] = await added(studio, () => press(studio, '#ch-add-ortho', 1500), 'image');
  await fitPage(studio);
  // The inset: an outline drawn on the merge of stack A with the Inset tool, then Create inset.
  await press(studio, '#tool-inset');
  const e = await screenBox(page, merges[0]);
  await page.mouse.move(e.x + e.w * 0.40, e.y + e.h * 0.12);
  await page.mouse.down();
  await page.mouse.move(e.x + e.w * 0.78, e.y + e.h * 0.50, { steps: 8 });
  await page.mouse.up();
  await studio.idle(300);
  const [inset] = await added(studio, () => press(studio, '#inset-create', 800), 'image');
  await press(studio, '#tool-select');
  const w = 647, top = 875;
  await place(studio, inset.id, { left: 80, top, width: w });
  await place(studio, v3.id, { left: 80 + w + 12, top, width: w });
  await place(studio, ortho.id, { left: 80 + 2 * (w + 12), top, width: w });
  await api(page, 'scaleBar', { image: inset.id, lengthUm: 10, corner: 'bottom-right', labelSizePt: 7 });
  await api(page, 'letters', [...qf.panels, inset.id, v3.id, ortho.id]);
  await deselect(studio);
  await studio.idle(1500);
  await dismissMessages(studio);
  return { qf, merges, v3: v3.id, ortho: ortho.id, inset: inset.id };
}

export default async function (studio, files) {
  await studio.open();
  await heroFigure(studio, files);
  await fitPage(studio);
  await studio.figure('example-figure.jpg', { dpi: 150 });
}
