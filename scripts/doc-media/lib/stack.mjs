// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* A figure holding one stack of the examples, recoloured, for the Z stack scenes (scripts/doc-media). Development tool only. */
import { newFigure, importFiles, api, place } from './app.mjs';

export const COLOURS = [[0, 'blue'], [1, 'green'], [2, 'magenta'], [3, 'yellow']];

export async function stackFigure(studio, file, { name = 'Z stack', width = 20, height = 9, left = 80, top = 40, size = 900 } = {}) {
  await newFigure(studio, { name, width, height });
  const [img] = await importFiles(studio, file);
  for (const [i, color] of COLOURS) await api(studio.page, 'setChannel', img.id, i, { color });
  await place(studio, img.id, { left, top, width: size });
  return img;
}
