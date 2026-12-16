// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
// A vector panel: a plot imported as SVG beside an image (the plot is drawn here, made-up numbers).
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newFigure, importFiles, select, fitPage, dismissMessages, place, api, pageRect, summary } from '../lib/app.mjs';
import { COLOURS } from '../lib/stack.mjs';

function plotSVG() {
  const bars = [['Control', 12.1, '#4a7bd0'], ['Treated', 27.4, '#d04a8c'], ['Rescue', 15.8, '#3aa776']];
  const W = 240, H = 200, x0 = 46, y0 = 160, k = 4.4;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="50mm" viewBox="0 0 ${W} ${H}" font-family="Arial" font-size="11">`;
  s += `<line x1="${x0}" y1="20" x2="${x0}" y2="${y0}" stroke="#000"/><line x1="${x0}" y1="${y0}" x2="${W - 10}" y2="${y0}" stroke="#000"/>`;
  for (let v = 0; v <= 30; v += 10) s += `<line x1="${x0 - 4}" y1="${y0 - v * k}" x2="${x0}" y2="${y0 - v * k}" stroke="#000"/><text x="${x0 - 7}" y="${y0 - v * k + 4}" text-anchor="end">${v}</text>`;
  bars.forEach(([name, v, c], i) => { const x = x0 + 18 + i * 60; s += `<rect x="${x}" y="${y0 - v * k}" width="38" height="${v * k}" fill="${c}"/><text x="${x + 19}" y="${y0 + 15}" text-anchor="middle">${name}</text>`; });
  s += `<text transform="translate(14 ${y0 / 2 + 10}) rotate(-90)" text-anchor="middle">Spots per cell</text></svg>`;
  return s;
}

export default async function (studio, files) {
  const page = await studio.open();
  await newFigure(studio, { name: 'Image and plot', width: 14, height: 6.4 });
  const [img] = await importFiles(studio, files.stackB);
  for (const [i, color] of COLOURS) await api(page, 'setChannel', img.id, i, { color });
  await place(studio, img.id, { left: 60, top: 60, width: 640 });
  const dir = mkdtempSync(join(tmpdir(), 'fluoforge-plot-')), svg = join(dir, 'Spots per cell.svg');
  writeFileSync(svg, plotSVG());
  await page.setInputFiles('#file-input', svg);
  await studio.idle(1500);
  rmSync(dir, { recursive: true, force: true });
  const plot = (await summary(page)).objects.find(o => o.kind === 'vector');
  if (plot) { await place(studio, plot.id, { left: 760, top: 60 }); await select(studio, plot.id); }
  await fitPage(studio);
  await dismissMessages(studio);
  await studio.still('vector-panel.jpg');
}
