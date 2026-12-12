// Text: a caption with a superscript; panel labels.
import { select, fitPage, dismissMessages, screenBox, place, api, newFigure, importFiles } from '../lib/app.mjs';
import { COLOURS } from '../lib/stack.mjs';
import { threeImages } from '../lib/three.mjs';

export default async function (studio, files) {
  const page = await studio.open();
  // text.gif, on a small page so the text reads at the zoom that fits it
  await newFigure(studio, { name: 'Text', width: 7, height: 3.6 });
  const [one] = await importFiles(studio, files.stackB);
  for (const [i, color] of COLOURS) await api(page, 'setChannel', one.id, i, { color });
  await place(studio, one.id, { left: 40, top: 40, width: 340 });
  await select(studio, []);
  await fitPage(studio);
  await dismissMessages(studio);
  const ob = await screenBox(page, one.id);
  const clip = [0, 44, studio.width, studio.height - 44];
  const rec = await studio.record('text.gif', clip);
  rec.captionAt = 'bottom-left';
  await rec.hold(300);
  await rec.caption('Text (T): click, then type over "Text"');
  await rec.click('#tool-text', { after: 200 });
  const at = [ob.x + ob.w + 30, ob.y + 20];
  await rec.click(at, { after: 300 });
  await rec.key('Control+a', { label: 'Ctrl+A', after: 200 });
  await rec.type('Control, 37 °C', { per: 1, ms: 80 });
  await page.keyboard.press('Escape'); await rec.settle(300);
  await rec.caption('Its options are in the Text panel');
  await rec.move('#text-size', { steps: 14 });
  await rec.hold(1800);
  await rec.save();
  await studio.still('text-panel.png', { clip: '#panel-text', pad: 8 });

  // panel-labels.gif: channel labels above, a condition label on the left
  const imgs = await threeImages(studio, files, { name: 'Panel labels', width: 12, height: 6, spots: [[60, 60, 420], [500, 60, 420], [940, 60, 420]] });
  await fitPage(studio);
  await dismissMessages(studio);
  const l = await studio.record('panel-labels.gif', clip);
  l.captionAt = 'bottom-left';
  await l.caption('Select the panels, Panel label (L)');
  await select(studio, imgs.map(i => i.id));
  await l.settle(300);
  await l.click('#tool-legend', { after: 400 });
  await l.caption('A layout, the condition text');
  await l.click('[data-side-layout="row-top-left"]', { after: 300 });
  await l.click('#side-label-text', { after: 0 });
  await page.fill('#side-label-text', '');
  await l.type('Control', { per: 2 });
  await l.caption('Add labels');
  await l.click('#labels-add', { after: 1600 });
  await l.save();
  await studio.still('panel-labels-panel.png', { clip: '#panel-legend', pad: 8 });
}
