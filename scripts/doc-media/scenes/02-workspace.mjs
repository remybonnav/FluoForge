// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// The workspace overview (manual: The workspace).
import { exampleFigure, select, fitPage, dismissMessages } from '../lib/app.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  const { merges } = await exampleFigure(studio, files);
  await select(studio, merges[0]);
  await fitPage(studio);
  await dismissMessages(studio);
  const r = {};
  for (const [k, sel] of Object.entries({ menus: '#topbar .menus', quick: '#topbar .quick-bar', bar: '#selection-bar', rail: '#tool-rail', canvas: '#canvas-area', side: '#side-panel' })) r[k] = await studio.rect(sel);
  await studio.doc('box', '#topbar .menus', { pad: 3 });
  await studio.doc('badge', 1, [r.menus.x + r.menus.w / 2, r.menus.y + r.menus.h + 4]);
  await studio.doc('box', '#topbar .quick-bar', { pad: 3 });
  await studio.doc('badge', 2, [r.quick.x + r.quick.w / 2, r.quick.y + r.quick.h + 4]);
  await studio.doc('box', '#selection-bar', { pad: -2 });
  await studio.doc('badge', 3, [r.bar.x + r.bar.w * 0.55, r.bar.y + r.bar.h / 2]);
  await studio.doc('box', '#tool-rail', { pad: -2 });
  await studio.doc('badge', 4, [r.rail.x + r.rail.w / 2, r.rail.y + r.rail.h - 24]);
  await studio.doc('box', '#canvas-area', { pad: -3 });
  await studio.doc('badge', 5, [r.canvas.x + 28, r.canvas.y + r.canvas.h - 28]);
  await studio.doc('box', '#side-panel', { pad: -3 });
  await studio.doc('badge', 6, [r.side.x + r.side.w - 28, r.side.y + r.side.h - 28]);
  await studio.still('workspace.jpg');
}
