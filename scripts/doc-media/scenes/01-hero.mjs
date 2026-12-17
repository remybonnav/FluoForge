// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// The finished example figure at the top of the manual (and of the README).
import { exampleFigure, select, deselect, fitPage, dismissMessages, added, press, place, screenBox, api } from '../lib/app.mjs';

/** Builds the full example figure; also used by other scenes. Returns the ids. */
export async function heroFigure(studio, files) {
  const page = studio.page;
  // Channel 2 (green, "Marker 1") shows next to nothing in these stacks: the figure leaves it out of the panels and the merges.
  // The nuclei in cyan rather than blue: brighter in the panels, and their name reads on the black band.
  const { qf, merges } = await exampleFigure(studio, files, { letters: false, height: 15.3, channels: [0, 2, 3], colors: ['cyan', 'green', 'magenta', 'yellow'] });
  // The headers on black, as the channel labels' black band: yellow does not read on the white page.
  // Text panel ▸ Box background, ticked with every header selected (its colour is black by default).
  await select(studio, qf.headers);
  await press(studio, '#text-bg-enabled');
  // On black, the merge's black " + " (and a pure blue name) would not read either: they are written in white, as
  // a channel label on a black band writes a colour that would not show (each header's characters recoloured,
  // as by highlighting them and choosing a Text color). The other names keep their channel's colour.
  await page.evaluate((ids) => {
    const dark = c => /^#(000000|0000ff)$/i.test(String(c || ''));
    for (const o of MFC.getCanvas().getObjects().filter(x => ids.includes(x.mfcId))) {
      for (let i = 0; i < o.text.length; i++) {
        const fill = o.getStyleAtPosition(i).fill ?? o.fill;
        if (dark(fill)) o.setSelectionStyles({ fill: '#ffffff' }, i, i + 1);
      }
      if (dark(o.fill)) o.set('fill', '#ffffff');
      o.dirty = true;
    }
    MFC.getCanvas().requestRenderAll();
    MFC.pushHistory();
  }, qf.headers);
  await studio.idle(300);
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
  const w = 647, top = await page.evaluate(ids => { // one gap (12 px) below the quick figure's rows
    const panels = MFC.getCanvas().getObjects().filter(o => ids.includes(o.mfcId));
    return Math.ceil(Math.max(...panels.map(o => o.top + o.getScaledHeight()))) + 12;
  }, qf.panels);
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
