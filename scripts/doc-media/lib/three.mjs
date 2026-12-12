// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* A figure with the three example images side by side, for the arranging scenes (scripts/doc-media). Development tool only. */
import { newFigure, importFiles, api, place } from './app.mjs';
import { COLOURS } from './stack.mjs';

export async function threeImages(studio, files, { name = 'Panels', width = 18, height = 9, spots = [[90, 200, 560], [760, 90, 560], [1430, 300, 560]] } = {}) {
  await newFigure(studio, { name, width, height });
  const imgs = await importFiles(studio, [files.stackA, files.stackB]);
  for (const img of imgs) for (const [i, color] of COLOURS) await api(studio.page, 'setChannel', img.id, i, { color });
  imgs.push(...await importFiles(studio, files.cells));
  for (let i = 0; i < 3; i++) await place(studio, imgs[i].id, { left: spots[i][0], top: spots[i][1], width: spots[i][2] });
  await api(studio.page, 'select', []);
  return imgs;
}
