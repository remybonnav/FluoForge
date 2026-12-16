// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Exporting: the Export menu, the Export dialog, Copy out, the figure report and Check figure.
import { select, fitPage, dismissMessages, press } from '../lib/app.mjs';
import { heroFigure } from './01-hero.mjs';

const dialogBox = async (page) => page.locator('[role="dialog"]:visible').last().boundingBox();

export default async function (studio, files) {
  const page = await studio.open();
  await heroFigure(studio, files);
  await fitPage(studio);
  await select(studio, []);
  // export-menu.png
  await press(studio, '#btn-export', 500);
  const m = await studio.rect('#export-menu');
  await studio.still('export-menu.png', { clip: [m.x - 10, 0, m.w + 20, m.y + m.h + 10] });
  await page.keyboard.press('Escape'); await studio.idle(200);
  // export-dialog.png
  await page.click('#btn-export'); await press(studio, '#export-dialog', 600);
  let d = await dialogBox(page);
  await studio.still('export-dialog.png', { clip: [d.x, d.y, d.width, d.height], pad: 6 });
  await page.keyboard.press('Escape'); await studio.idle(300);
  // copy-out.png
  await press(studio, '#btn-copy-external', 500);
  d = await dialogBox(page);
  await studio.still('copy-out.png', { clip: [d.x, d.y, d.width, d.height], pad: 6 });
  await page.keyboard.press('Escape'); await studio.idle(300);
  // figure-report.png
  await page.click('#btn-export'); await press(studio, '#export-report', 1200);
  d = await dialogBox(page);
  await studio.still('figure-report.png', { clip: [d.x, d.y, d.width, Math.min(d.height, studio.height - d.y)], pad: 6 });
  await page.keyboard.press('Escape'); await studio.idle(300);
  // check-figure.png: the Check figure panel with its findings
  await press(studio, '#check-run', 800);
  await page.$eval('#panel-check', el => el.scrollIntoView({ block: 'start' }));
  await studio.still('check-figure.png', { clip: '#side-panel' });
}
