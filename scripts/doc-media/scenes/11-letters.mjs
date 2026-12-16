// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Panel letters: the letters on a quick figure, with the Panel letters panel.
import { exampleFigure, select, fitPage, dismissMessages, press, pageRect } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const { qf } = await exampleFigure(studio, files, { letters: false });
  await select(studio, qf.panels);
  await page.click('#menu-arrange'); await press(studio, '#btn-letters', 600);
  await dismissMessages(studio);
  await fitPage(studio);
  await page.$eval('#panel-letters', el => el.scrollIntoView({ block: 'start' }));
  await studio.idle(200);
  await studio.still('letters-panel.png', { clip: '#panel-letters', pad: 8 });
  await select(studio, []);
  await studio.still('letters.jpg', { clip: await pageRect(studio, 0, 4) });
}
