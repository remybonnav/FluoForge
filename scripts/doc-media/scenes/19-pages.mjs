// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Pages and document settings, Layers and History, Image info.
import { select, fitPage, dismissMessages, press, summary } from '../lib/app.mjs';
import { heroFigure } from './01-hero.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await heroFigure(studio, files);
  await fitPage(studio);
  // document-settings.png
  await page.click('#menu-file'); await press(studio, '#btn-docprops', 400);
  await studio.still('document-settings.png', { clip: '#docprops-dialog .modal, #docprops-dialog [role="dialog"], #docprops-dialog > *', pad: 6 });
  await page.keyboard.press('Escape'); await studio.idle(200);
  // layers.png and history.png
  const s = await summary(page);
  await select(studio, s.objects.find(o => o.kind === 'image').id);
  await press(studio, '#tab-layers', 400);
  await studio.still('layers.png', { clip: '#side-panel' });
  await press(studio, '#tab-history', 400);
  await studio.still('history.png', { clip: '#side-panel' });
  await press(studio, '#tab-properties', 200);
  // image-info.png: from the built-in sample figure (synthetic data), so no file of the examples shows its header
  await studio.open();
  await studio.page.click('#empty-open-sample');
  await studio.idle(1200);
  await dismissMessages(studio);
  const sample = (await summary(studio.page)).objects.find(o => o.kind === 'image');
  await select(studio, sample.id);
  await press(studio, '#btn-image-info', 600);
  const d = await studio.page.locator('[role="dialog"]:visible').last().boundingBox();
  await studio.still('image-info.png', { clip: [d.x, Math.max(0, d.y), d.width, Math.min(d.height, studio.height - Math.max(0, d.y))], pad: 6 });
}
