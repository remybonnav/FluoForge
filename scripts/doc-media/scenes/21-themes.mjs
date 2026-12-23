// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// Themes, the colour-vision preview, Preferences, the command palette, panels kept open.
import { select, fitPage, dismissMessages, press, exampleFigure, pageRect } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const { merges } = await exampleFigure(studio, files);
  await select(studio, merges[0]);
  await fitPage(studio);
  await dismissMessages(studio);

  // panels-kept-open.gif: drag the Channels panel to the left of the canvas
  const rec = await studio.record('panels-kept-open.gif', [0, 0, studio.width, studio.height]);
  rec.captionAt = 'bottom-left';
  await rec.hold(400);
  await rec.caption('Drag a panel by its title bar…');
  const head = await studio.rect('#panel-channels .panel-head');
  await rec.drag([head.x + 60, head.y + head.h / 2], [200, 420], { steps: 22, ms: 50, after: 900 });
  await rec.caption('…to keep it open on the left, whatever is selected');
  await select(studio, []);
  await rec.settle(1800);
  await rec.save();
  await page.click('#menu-view'); await press(studio, '#view-reset-panels', 400);
  await dismissMessages(studio);

  // workspaces.png: the View menu with two saved workspaces, one in use
  await page.evaluate(async () => {
    const at = path => import(new URL(path, document.baseURI).href);
    const [dock, ws] = [await at('js/ui/dock.js'), await at('js/ui/workspaces.js')];
    dock.movePanel('panel-check', 'right'); ws.saveWorkspace('Review'); dock.resetPanelLayout();
    dock.movePanel('panel-text', 'left'); dock.movePanel('panel-scalebar', 'left'); ws.saveWorkspace('Labels');
  });
  await dismissMessages(studio);
  await page.click('#menu-view'); await studio.idle(400);
  await studio.still('workspaces.png', { clip: '#menu-view-list', pad: 8 });
  await page.keyboard.press('Escape'); await page.click('#menu-view'); await press(studio, '#view-reset-panels', 400);
  await dismissMessages(studio);

  // command-palette.gif: Ctrl+K, type, Enter
  await select(studio, merges[0]);
  const p = await studio.record('command-palette.gif', [0, 0, studio.width, studio.height]);
  p.captionAt = 'bottom-left';
  await p.hold(300);
  await p.caption('Ctrl+K: the command palette');
  await page.focus('#canvas-wrap');
  await p.key('Control+k', { label: 'Ctrl+K', after: 500 });
  await p.caption('Type part of a command');
  await p.type('quick', { per: 1, ms: 120 });
  await p.settle(900);
  await p.caption('Enter runs it');
  await p.key('Enter', { label: 'Enter', after: 1200 });
  await page.keyboard.press('Escape');
  await p.settle(300);
  await p.save();
  await select(studio, merges[0]);

  // vision-preview.jpg: Deuteranopia
  await press(studio, '#vision-btn', 300);
  await studio.still('vision-menu.png', { clip: '#vision-menu', pad: 6 });
  await page.click('#vision-menu [role="menuitemradio"]:nth-of-type(2), #vision-menu button:nth-of-type(2)').catch(() => {});
  await studio.idle(600);
  await select(studio, []);
  await studio.still('vision-preview.jpg', { clip: await pageRect(studio, 0, 30) });
  await page.click('#vision-normal').catch(() => {}); await studio.idle(300);

  // dark-theme.jpg: View ▸ Theme ▸ Dark · Slate
  await select(studio, merges[0]);
  await page.click('#menu-view'); await press(studio, '#theme-slate', 600);
  await studio.still('dark-theme.jpg');
  await page.click('#menu-view'); await press(studio, '#theme-light', 400);

  // preferences.png
  await press(studio, '#btn-preferences', 500);
  const d = await page.locator('[role="dialog"]:visible').last().boundingBox();
  await studio.still('preferences.png', { clip: [d.x, d.y, d.width, Math.min(d.height, studio.height - d.y)], pad: 6 });
  await page.keyboard.press('Escape');
}
