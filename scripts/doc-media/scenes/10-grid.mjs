// The layout grid: make it, then swap two panels.
import { newFigure, importFiles, api, select, fitPage, dismissMessages, screenBox, place, summary } from '../lib/app.mjs';
import { COLOURS } from '../lib/stack.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  await newFigure(studio, { name: 'Grid', width: 16, height: 14 });
  const imgs = await importFiles(studio, [files.stackA, files.stackB]);
  for (const img of imgs) for (const [i, color] of COLOURS) await api(page, 'setChannel', img.id, i, { color });
  const [tissue] = await importFiles(studio, files.cells);
  await select(studio, imgs[0].id);
  await page.keyboard.press('Control+d'); await studio.idle(600);
  const all = (await summary(page)).objects.filter(o => o.kind === 'image');
  // scatter them, as freshly imported panels often are
  const spots = [[90, 120, 560], [820, 60, 520], [140, 780, 600], [900, 860, 480]];
  for (let i = 0; i < all.length; i++) await place(studio, all[i].id, { left: spots[i][0], top: spots[i][1], width: spots[i][2] });
  await api(page, 'select', []);
  await fitPage(studio);
  await dismissMessages(studio);

  const rec = await studio.record('grid.gif', [0, 0, studio.width, studio.height]);
  rec.captionAt = 'bottom-left';
  await rec.hold(600);
  await rec.caption('Select the panels (Ctrl+A)');
  await page.focus('#canvas-wrap');
  await rec.key('Control+a', { label: 'Ctrl+A', after: 400 });
  await rec.caption('Arrange ▸ Grid…: rows, columns, labels');
  await rec.click('#rail-grid', { after: 500 });
  await rec.click('#grid-rows', { after: 100 });
  await page.fill('#grid-rows', '2');
  await rec.hold(250);
  await rec.click('#grid-cols', { after: 100 });
  await page.fill('#grid-cols', '2');
  await rec.hold(300);
  await rec.click('#grid-header-col', { after: 300 });
  await rec.caption('Make grid');
  await rec.click('#grid-arrange', { after: 900 });
  await dismissMessages(studio);
  await rec.settle(500);
  await rec.caption('Drag a panel onto another cell: they swap');
  const a = await screenBox(page, all[0].id), d = await screenBox(page, all[3].id);
  await rec.drag([a.x + a.w / 2, a.y + a.h / 2], [d.x + d.w / 2, d.y + d.h / 2], { steps: 18, ms: 50, after: 900 });
  await rec.caption(null);
  await rec.hold(1800);
  await rec.save();
  await studio.still('grid-panel.png', { clip: '#panel-grid', pad: 8 });
}
