/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T11: side labels, called channel labels and condition labels since P6-T4.
   - The four layouts of the example, each made from the Panel label panel (its Layout buttons and its "Add
     labels" button, both labels ticked): two quick-figure rows of 4 channels and two grid columns of 2;
     each label's side, length, gap, angle (−90° bottom to top, +90° top to bottom), band, fill, border
     and colours (yellow and cyan keep their colour on the page, a white channel turns black); names written "Ch1", "Ch2-GFP" (P5-T3);
   - they follow their panels: a drag, a resize, arrow keys, a typed position, a quick-figure crop (the
     row laid out again), a grid swap; names update (renamed channel, new colour) until edited;
   - one History step; undo; a deleted panel takes its name, the condition label shrinks; adding again
     replaces; copy and paste; a damaged link stays plain text;
   - SVG (rotated text in its colours), PDF (rotated text, pixels) and TIFF (pixels) exports; save and reopen;
   - the controls: titles, keyboard, the layout buttons and Custom, four themes;
   - PI-T11a, P6-T4: the wording (channel label, condition label), the layout buttons and the example each shows
     when pointed at or focused (3 channels × 2 conditions of placeholder panels, labels as the layout). */
async function runSideLabelsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const bytes = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([bytes], 'reference.mfcproj.zip'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await document.fonts.ready;
  const SL = await import(new URL('js/tools/side-labels.js', document.baseURI).href);
  const M = await import(new URL('js/image/montage.js', document.baseURI).href);
  const GR = await import(new URL('js/layout/grid.js', document.baseURI).href);
  const GM = await import(new URL('js/layout/grid-model.js', document.baseURI).href);
  assert('The side labels module is there', typeof SL.addSideLabels === 'function' && typeof SL.followSideLabels === 'function');
  const reg = MFC.getRegistry(), rawOf = o => reg[o.mfcId].rawImage;
  const steps = () => MFC.getHistory().labels.length;

  // An ImageJ hyperstack of `n` 16-bit channels, w × h px, written here (big-endian, uncompressed).
  const tiff = (name, n, w = 120, h = 90) => {
    const desc = new TextEncoder().encode(`ImageJ=1.54p\nimages=${n}\nchannels=${n}\nmode=composite\n\0`);
    const tags = 10, planeBytes = w * h * 2;
    let size = 8 + desc.length;
    const layout = Array.from({ length: n }, () => { const ifd = size; size += 2 + tags * 12 + 4; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x4d, 0x4d]); dv.setUint16(2, 42); dv.setUint32(4, layout[0].ifd); u8.set(desc, 8);
    layout.forEach(({ ifd, data }, c) => {
      let p = ifd; dv.setUint16(p, tags); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id); dv.setUint16(p + 2, type); dv.setUint32(p + 4, count); if (type === 3 && count === 1) dv.setUint16(p + 8, value); else dv.setUint32(p + 8, value); p += 12; };
      tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, h); tag(279, 4, 1, planeBytes);
      dv.setUint32(p, c < n - 1 ? layout[c + 1].ifd : 0);
      for (let k = 0; k < w * h; k++) dv.setUint16(data + k * 2, ((k % w) * (c + 1) * 97 + ((k / w) | 0) * 31 * (4 - c)) & 0x0fff);
    });
    return new File([buf], name, { type: 'image/tiff' });
  };
  const COLOURS = ['yellow', 'cyan', 'grey', 'magenta'];
  const importOne = async (name, n, left, top) => {
    const before = new Set(canvas.getObjects());
    await MFC.importFiles([tiff(name, n)]); await MFC_TIFF.whenIdle();
    const img = canvas.getObjects().find(o => !before.has(o) && o.mfcType === 'mfcImage');
    rawOf(img).channels.forEach((c, i) => Object.assign(c, { color: COLOURS[i], name: 'Ch ' + (i + 1), enabled: true, gamma: 1, invert: false, min: 0, max: 4095 }));
    img.set({ left, top, scaleX: 1, scaleY: 1 }); img.setCoords(); MFC.recomposite(img);
    return img;
  };
  // A quick-figure row of single channels (no merge, no headers: the side labels name them).
  const row = async (name, n, left, top) => {
    const img = await importOne(name, n, left, top);
    const id = M.quickFigure([img], { grey: false, mergeFirst: false, gapMm: 0.5, channels: null, merges: [] })[0];
    await MFC_TIFF.whenIdle();
    M.groupParts(id).headers.forEach(t => canvas.remove(t));
    return { id, panels: () => M.groupParts(id).panels.sort((a, b) => a.mfcMontageColumn - b.mfcMontageColumn) };
  };

  // The figure: only the panels made here, on page 1.
  canvas.getObjects().filter(o => !o.mfcIsPageBounds).forEach(o => canvas.remove(o));
  const rowA = await row('row-a.tif', 4, 120, 70), rowB = await row('row-b.tif', 4, 120, 280);
  const colC = await row('col-c.tif', 2, 150, 470), colD = await row('col-d.tif', 2, 620, 470);
  const toColumn = (panels, left) => GR.createGrid(panels, { rows: 2, cols: 1, gutter: 0.5, margin: 0, left, top: 480 });
  const gridC = toColumn(colC.panels(), 150), gridD = toColumn(colD.panels(), 620);
  MFC.pushHistory();
  assert('Setting up: two rows of 4 panels and two grid columns of 2, all on page 1', rowA.panels().length === 4 && rowB.panels().length === 4 && gridC && gridD &&
    GR.gridOfPanel(colC.panels()[0]) === gridC && colC.panels()[1].top > colC.panels()[0].top + 80);

  // ---- helpers ----
  const sideLabels = () => canvas.getObjects().filter(SL.isSideLabel);
  // A panel's box on the page, also inside a selection.
  const panelBox = o => { const m = o.calcTransformMatrix(), w = o.width / 2, h = o.height / 2;
    const b = fabric.util.makeBoundingBoxFromPoints([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), m)));
    return { left: b.left, top: b.top, width: b.width, height: b.height }; };
  const union = list => { const bs = list.map(panelBox), l = Math.min(...bs.map(b => b.left)), t = Math.min(...bs.map(b => b.top));
    return { left: l, top: t, width: Math.max(...bs.map(b => b.left + b.width)) - l, height: Math.max(...bs.map(b => b.top + b.height)) - t }; };
  // A text box's own box on the page, also when turned 90°.
  const labelBox = o => { const c = fabric.util.transformPoint(new fabric.Point(0, 0), o.calcTransformMatrix()), turned = Math.abs(Math.round(o.angle) % 180) === 90, w = turned ? o.height : o.width, h = turned ? o.width : o.height;
    return { left: c.x - w / 2, top: c.y - h / 2, width: w, height: h }; };
  const byId = id => canvas.getObjects().find(o => o.mfcId === id);
  const nameOf = panel => sideLabels().find(l => l.mfcSideLabel.kind === 'name' && l.mfcSideLabel.for === panel.mfcId);
  const conditionOf = panel => sideLabels().find(l => l.mfcSideLabel.kind === 'condition' && l.mfcSideLabel.for.includes(panel.mfcId));
  // Where a label should be now, worked out from its panels' boxes: null when it is there, else why not.
  const misplaced = label => {
    const link = label.mfcSideLabel, ids = link.kind === 'name' ? [link.for] : link.for, panels = ids.map(byId);
    if (panels.some(p => !p)) return 'a panel is missing';
    const P = union(panels), b = labelBox(label);
    let off = link.gap;
    if (link.kind === 'condition') off += Math.max(0, ...sideLabels().filter(n => n.mfcSideLabel.kind === 'name' && n.mfcSideLabel.side === link.side && ids.includes(n.mfcSideLabel.for)).map(n => n.mfcSideLabel.gap + n.mfcSideLabel.size));
    const turned = link.side === 'left' || link.side === 'right';
    const angle = turned ? (link.turn === 'down' ? 90 : -90) : 0;
    const want = { top: { left: P.left, width: P.width, bottom: P.top - off }, bottom: { left: P.left, width: P.width, top: P.top + P.height + off },
      left: { top: P.top, height: P.height, right: P.left - off }, right: { top: P.top, height: P.height, left: P.left + P.width + off } }[link.side];
    const got = { left: b.left, top: b.top, width: b.width, height: b.height, right: b.left + b.width, bottom: b.top + b.height };
    const wrong = Object.keys(want).filter(k => !near(got[k], want[k]));
    if (wrong.length) return `${label.text} ${link.side}: ${wrong.map(k => `${k} ${got[k].toFixed(1)} ≠ ${want[k].toFixed(1)}`).join(', ')}`;
    if (!near(((label.angle % 360) + 540) % 360 - 180, angle, 0.01)) return `${label.text}: angle ${label.angle} ≠ ${angle}`;
    if (!near(turned ? b.width : b.height, link.size, 0.6)) return `${label.text}: thickness ${(turned ? b.width : b.height).toFixed(1)} ≠ ${link.size}`;
    return null;
  };
  const allPlaced = () => sideLabels().map(misplaced).filter(Boolean);
  // A label's text in runs of one colour: "Ch1:#ffff00".
  const runs = t => {
    const out = [];
    [...t.text].forEach((ch, k) => {
      const fill = (t.styles && t.styles[0] && t.styles[0][k] && t.styles[0][k].fill) || t.fill;
      if (out.length && out[out.length - 1][1] === fill) out[out.length - 1][0] += ch; else out.push([ch, fill]);
    });
    return out.map(r => r.join(':')).join('|');
  };
  const select = list => { canvas.discardActiveObject(); canvas.setActiveObject(list.length > 1 ? new fabric.ActiveSelection(list, { canvas }) : list[0]); canvas.fire('selection:created', { selected: list }); };
  const choose = (id, value) => { const el = $(id); if (el.type === 'checkbox') el.checked = value; else el.value = String(value); el.dispatchEvent(new Event(el.type === 'text' ? 'input' : 'change', { bubbles: true })); };
  const mm = MFC.getDocProps().dpi / 25.4;

  // ---- The Panel label panel ----
  const panel = $('panel-legend'), add = $('labels-add'), layoutButtons = [...document.querySelectorAll('.side-layout-btn')];
  // The layout chosen: the pressed button's, or "custom" when none is.
  const layout = { get value() { const b = layoutButtons.find(x => x.getAttribute('aria-pressed') === 'true'); return b ? b.dataset.sideLayout : 'custom'; } };
  const pickLayout = name => layoutButtons.find(b => b.dataset.sideLayout === name).click();
  const labelText = id => $(id).closest('label').textContent.trim();
  MFC.setTool('select'); canvas.discardActiveObject(); MFC.setTool('legend');
  assert('The Panel label panel: Add labels at the top, five layout buttons with their full names (P6-T6\'s Rows first), then the Channel label and Condition label parts',
    !panel.classList.contains('hidden') && panel.querySelector('h3').textContent === 'Panel label' && layoutButtons.map(b => b.dataset.sideLayout).join() === 'rows-top-left,row-top-left,row-bottom-right,column-left-top,column-right-bottom' &&
    layoutButtons.map(b => b.textContent).join('|') === 'Rows: channel labels above the top row, a condition label on the left of each row|Row: channel labels above, condition label on the left|Row: channel labels below, condition label on the right|Column: channel labels on the left, condition label on top|Column: channel labels on the right, condition label below' &&
    add.textContent === 'Add labels' && !!(add.compareDocumentPosition(layoutButtons[0]) & Node.DOCUMENT_POSITION_FOLLOWING) &&
    [...panel.querySelectorAll('.label-part-head')].map(l => l.textContent.trim()).join('|') === 'Channel label|Condition label', layoutButtons.map(b => b.textContent).join('|'));
  assert('The two kinds of labels are called channel label and condition label; each part\'s settings are under its heading',
    /A channel label names a panel's channels .*; a condition label names a group of panels/.test(panel.textContent.replace(/\s+/g, ' ')) &&
    ['side-name-side', 'side-name-band', 'side-name-turn'].every(id => $(id).closest('.label-part').dataset.part === 'nameOn') &&
    ['side-label-side', 'side-label-text', 'side-label-fill', 'side-label-border', 'side-label-border-color', 'side-label-turn'].every(id => $(id).closest('.label-part').dataset.part === 'labelOn') &&
    ['side-name-side', 'side-label-side'].every(id => labelText(id).startsWith('Side')) && labelText('side-label-text').startsWith('Text'),
    ['side-name-side', 'side-label-side', 'side-label-text', 'side-label-border'].map(labelText).join('|'));
  assert('With no panel selected, the button is off and the status says what to do', add.disabled && /Select the panels to label/.test($('labels-status').textContent));
  assert('The first layout is chosen: names above on a black band, the label on the left, white with a border, "Condition", 1 mm',
    layout.value === 'row-top-left' && $('side-name-side').value === 'top' && $('side-name-band').value === 'black' && $('side-label-side').value === 'left' &&
    $('side-label-fill').value === 'white' && $('side-label-border').checked && $('side-label-text').value === 'Condition' && $('side-gap').value === '1');
  assert('Reading direction only applies on the left or right', $('side-name-turn').disabled && !$('side-label-turn').disabled);

  // ---- Layout 1: row, names above on black, label on the left ----
  select(rowA.panels());
  assert('With panels selected, the button is on and the status counts them', !add.disabled && /4 selected panels/.test($('labels-status').textContent), $('labels-status').textContent);
  let before = steps(), objects = canvas.getObjects().length;
  add.click();
  assert('Row, names above: one click adds 4 names and 1 condition label, in one History step', canvas.getObjects().length === objects + 5 && steps() === before + 1 && sideLabels().length === 5, `${canvas.getObjects().length - objects} objects, ${steps() - before} steps`);
  let A = rowA.panels(), names = A.map(nameOf), cond = conditionOf(A[0]);
  assert('Each name is above its panel, as wide as it, 1 mm away, not turned', names.every((n, i) => n && n.mfcSideLabel.side === 'top' && !misplaced(n) && near(labelBox(n).width, panelBox(A[i]).width) && n.angle === 0 &&
    near(panelBox(A[i]).top - (labelBox(n).top + labelBox(n).height), mm)), allPlaced().join('; '));
  assert('…in its channel colour on a black band: yellow, cyan, white, magenta', names.map(runs).join() === 'Ch1:#ffff00,Ch2:#00ffff,Ch3:#ffffff,Ch4:#ff00ff', names.map(runs).join());
  assert('…the bands are black, with no border, all one text size', names.every(n => n.backgroundColor === '#000000' && !n.mfcBorderWidth && n.fontSize === names[0].fontSize));
  assert('The condition label is on the left, as tall as the row, turned to read from bottom to top (−90°)',
    cond && cond.mfcSideLabel.for.length === 4 && cond.mfcSideLabel.side === 'left' && cond.angle === -90 && !misplaced(cond) && near(labelBox(cond).height, union(A).height) &&
    near(union(A).left - (labelBox(cond).left + labelBox(cond).width), mm), misplaced(cond));
  assert('…a white box with a black border and black text, "Condition"', cond.text === 'Condition' && cond.backgroundColor === '#ffffff' && cond.mfcBorderWidth > 0 && cond.mfcBorderColor === '#000000' && cond.fill === '#000000');
  assert('They are ordinary text boxes (Text panel); after adding, the panels stay selected, not the labels (P6-T6a)', names.concat(cond).every(t => t.type === 'textbox' && t.mfcType === 'text') &&
    canvas.getActiveObjects().length === A.length && A.every(p => canvas.getActiveObjects().includes(p)), canvas.getActiveObjects().length);

  // ---- Layout 2: row, names below on the page, label on the right ----
  pickLayout('row-bottom-right');
  assert('Choosing a layout sets its options: names below, no band, label on the right reading top to bottom',
    $('side-name-side').value === 'bottom' && $('side-name-band').value === 'none' && $('side-label-side').value === 'right' && $('side-label-turn').value === 'down' && $('side-name-turn').disabled);
  choose('side-label-text', 'x');
  select(rowB.panels()); add.click();
  const B = rowB.panels(), namesB = B.map(nameOf), condB = conditionOf(B[0]);
  assert('Row, names below: each name below its panel, as wide as it, on the page (no band)', namesB.every((n, i) => n && n.mfcSideLabel.side === 'bottom' && !misplaced(n) && n.backgroundColor === '' &&
    near(labelBox(n).top - (panelBox(B[i]).top + panelBox(B[i]).height), mm)), allPlaced().join('; '));
  assert('…yellow and cyan keep their colour on the page, the white channel turns black', namesB.map(runs).join() === 'Ch1:#ffff00,Ch2:#00ffff,Ch3:#000000,Ch4:#ff00ff', namesB.map(runs).join());
  assert('The condition label "x" is on the right, as tall as the row, turned to read from top to bottom (+90°)',
    condB && condB.text === 'x' && condB.mfcSideLabel.side === 'right' && condB.angle === 90 && !misplaced(condB) && near(labelBox(condB).height, union(B).height), misplaced(condB));

  // ---- Layout 3: column, names on the left, label on top ----
  pickLayout('column-left-top');
  select(colC.panels()); add.click();
  const C = colC.panels(), namesC = C.map(nameOf), condC = conditionOf(C[0]);
  assert('Column, names on the left: each on a black band as tall as its panel, turned to read bottom to top', namesC.every((n, i) => n && n.mfcSideLabel.side === 'left' && n.angle === -90 && !misplaced(n) &&
    n.backgroundColor === '#000000' && near(labelBox(n).height, panelBox(C[i]).height)) && namesC.map(runs).join() === 'Ch1:#ffff00,Ch2:#00ffff', allPlaced().join('; ') + namesC.map(runs).join());
  assert('The condition label is on top, horizontal, as wide as the column', condC && condC.mfcSideLabel.side === 'top' && condC.angle === 0 && !misplaced(condC) && near(labelBox(condC).width, union(C).width), misplaced(condC));

  // ---- Layout 4: column, names on the right, label below ----
  pickLayout('column-right-bottom');
  select(colD.panels()); add.click();
  const D = colD.panels(), namesD = D.map(nameOf), condD = conditionOf(D[0]);
  assert('Column, names on the right: each on a black band as tall as its panel, turned to read top to bottom', namesD.every((n, i) => n && n.mfcSideLabel.side === 'right' && n.angle === 90 && !misplaced(n) &&
    near(labelBox(n).height, panelBox(D[i]).height)), allPlaced().join('; '));
  assert('The condition label is below, horizontal, as wide as the column', condD && condD.mfcSideLabel.side === 'bottom' && condD.angle === 0 && !misplaced(condD) && near(labelBox(condD).width, union(D).width), misplaced(condD));
  assert('All 16 labels are against their panels', sideLabels().length === 16 && !allPlaced().length, allPlaced().join('; '));

  // ---- Custom, same side, replacing ----
  choose('side-name-band', 'white');
  assert('Changing an option makes the layout Custom: no layout button is pressed and a line says so', layout.value === 'custom' && /Custom/.test($('side-layout-custom').textContent));
  pickLayout('column-left-top');
  assert('…choosing a layout again presses its button and clears the line', layout.value === 'column-left-top' && $('side-layout-custom').textContent === ''); choose('side-label-side', 'left'); choose('side-label-text', 'WT');
  const count = sideLabels().length;
  select(colC.panels()); add.click();
  const condC2 = conditionOf(C[0]);
  assert('Adding again to the same panels replaces their labels (no doubles)', sideLabels().length === count && !canvas.getObjects().includes(condC) && condC2.text === 'WT');
  assert('A condition label on the names\' side goes outside them, past their band and gap', condC2.mfcSideLabel.side === 'left' && !misplaced(condC2) &&
    near(labelBox(nameOf(C[0])).left - (labelBox(condC2).left + labelBox(condC2).width), mm), misplaced(condC2));

  // ---- Following the panels ----
  canvas.discardActiveObject();
  const moveBy = (o, dx, dy) => { o.set({ left: o.left + dx, top: o.top + dy }); o.setCoords(); canvas.fire('object:moving', { target: o }); };
  // A drag: the whole quick-figure row is selected and moved.
  select(A); const sel = canvas.getActiveObject(); moveBy(sel, 25, 12);
  assert('While a row is dragged, its labels follow', !allPlaced().length, allPlaced().join('; '));
  canvas.fire('object:modified', { target: sel, action: 'drag' }); canvas.discardActiveObject();
  assert('…and stay against it after the drag', !allPlaced().length, allPlaced().join('; '));
  // One panel moved alone (the condition label grows with the row).
  const a3 = rowA.panels()[3]; moveBy(a3, 0, 30); canvas.fire('object:modified', { target: a3, action: 'drag' });
  assert('One panel moved alone: its name follows it and the condition label covers the panels again', !misplaced(nameOf(a3)) && !misplaced(cond) && near(labelBox(cond).height, union(rowA.panels()).height), allPlaced().join('; '));
  moveBy(a3, 0, -30); canvas.fire('object:modified', { target: a3, action: 'drag' });
  // Resized with a corner handle.
  const a0 = rowA.panels()[0];
  a0.set({ scaleX: a0.scaleX * 1.25, scaleY: a0.scaleY * 1.25 }); a0.setCoords(); canvas.fire('object:scaling', { target: a0, transform: { target: a0, corner: 'br' } }); canvas.fire('object:modified', { target: a0, action: 'scale' });
  assert('A resized panel: its name is as wide as it again, the condition label as tall as the row', !misplaced(nameOf(a0)) && near(labelBox(nameOf(a0)).width, panelBox(a0).width) && !misplaced(cond), allPlaced().join('; '));
  // Arrow keys and a typed position.
  select([B[1]]); MFC.nudgeSelection(10, 0, false);
  assert('Arrow keys: the name follows its panel', !misplaced(nameOf(B[1])) && !misplaced(condB), allPlaced().join('; '));
  canvas.discardActiveObject();
  B[2].set({ top: B[2].top + 7 }); B[2].setCoords(); MFC.pushHistory();
  assert('Any other change (a typed position): the labels are placed again with the History step', !allPlaced().length, allPlaced().join('; '));
  B[2].set({ top: B[2].top - 7 }); B[1].set({ left: B[1].left - 10 }); B[1].setCoords(); B[2].setCoords(); MFC.pushHistory();
  // A quick-figure crop: the whole row is cropped and laid out again.
  const b1 = rowB.panels()[1];
  canvas.setActiveObject(b1); MFC.setTool('crop');
  const CR = await import(new URL('js/tools/crop.js', document.baseURI).href);
  CR.cropRect.set({ left: b1.left + 10, top: b1.top + 10 }); CR.cropRect.setCoords();
  $('crop-width').value = String(Math.round(b1.getScaledWidth() - 40)); $('crop-height').value = String(Math.round(b1.getScaledHeight() - 30));
  $('crop-width').focus(); MFC.applyCropFieldsToRect(); MFC.applyCrop(); MFC.setTool('select'); await frame();
  const B2 = rowB.panels();
  assert('Cropping one quick-figure panel crops and lays out the row; its names and condition label follow, as long as the new panels',
    near(B2[0].getScaledWidth(), B2[1].getScaledWidth()) && B2[1].getScaledWidth() < 100 && !allPlaced().length && near(labelBox(nameOf(B2[2])).width, panelBox(B2[2]).width) && near(labelBox(condB).height, union(B2).height),
    allPlaced().join('; ') + ` w ${B2[1].getScaledWidth()}`);
  // A grid swap: the two panels of column D change places.
  const [d0, d1] = colD.panels(), d0Top = panelBox(d0).top, d1Top = panelBox(d1).top;
  gridD.mfcGrid = GM.dropOn(gridD.mfcGrid, d0.mfcId, 1, 0); GR.relayout(gridD); MFC.pushHistory();
  assert('A grid swap: the panels change places and each name goes with its panel', near(panelBox(d0).top, d1Top, 1) && near(panelBox(d1).top, d0Top, 1) && !misplaced(nameOf(d0)) && !misplaced(nameOf(d1)) &&
    nameOf(d0).text === 'Ch1' && labelBox(nameOf(d0)).top > labelBox(nameOf(d1)).top, allPlaced().join('; '));
  assert('After all these changes, every label is against its panels', !allPlaced().length, allPlaced().join('; '));

  // ---- Names update; an edited name is kept ----
  rawOf(A[1]).channels[1].name = 'GFP'; rawOf(A[2]).channels[2].color = 'red'; MFC.pushHistory();
  assert('A renamed channel and a new colour show in the names at the next step', nameOf(A[1]).text === 'Ch2-GFP' && runs(nameOf(A[2])) === 'Ch3:#ff0000' && !misplaced(nameOf(A[1])), runs(nameOf(A[2])));
  nameOf(A[1]).set({ text: 'eGFP' }); MFC.pushHistory(); rawOf(A[1]).channels[1].name = 'Ch 2'; MFC.pushHistory();
  assert('A name whose text was edited keeps the user\'s text, and still follows its panel', nameOf(A[1]).text === 'eGFP' && nameOf(A[1]).mfcSideLabel.custom === true && !misplaced(nameOf(A[1])));

  // ---- Delete, undo ----
  const nBefore = sideLabels().length, a2Name = nameOf(A[2]);
  select([A[2]]); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  const left3 = rowA.panels();
  assert('Deleting a panel takes its name with it; the condition label keeps the other panels', !canvas.getObjects().includes(A[2]) && !canvas.getObjects().includes(a2Name) &&
    sideLabels().length === nBefore - 1 && cond.mfcSideLabel.for.length === 3 && !misplaced(cond) && near(labelBox(cond).height, union(left3).height), `${sideLabels().length} ${cond.mfcSideLabel.for.length}`);
  await MFC.undo(); await MFC_TIFF.whenIdle();
  assert('Undo brings the panel and its name back', sideLabels().length === nBefore && canvas.getObjects().some(o => o.mfcId === A[2].mfcId) && sideLabels().some(l => l.mfcSideLabel.for === A[2].mfcId));
  const restored = sideLabels().find(l => l.mfcSideLabel.kind === 'condition' && l.mfcSideLabel.for.includes(A[0].mfcId));
  assert('…and the condition label covers the 4 panels again', restored && restored.mfcSideLabel.for.length === 4 && !allPlaced().length, allPlaced().join('; '));
  // Deleting every panel of column C takes its labels.
  select(colC.panels()); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  assert('Deleting all the panels of a column takes their names and condition label', !sideLabels().some(l => [].concat(l.mfcSideLabel.for).some(id => C.some(p => p.mfcId === id))));
  await MFC.undo(); await MFC_TIFF.whenIdle();
  const at = () => MFC.getHistory().index, ids0 = sideLabels().map(l => l.mfcId).sort().join(), at0 = at();
  select(colC.panels()); add.click();
  const atAdded = at(), changed = sideLabels().map(l => l.mfcId).sort().join() !== ids0;
  await MFC.undo(); await MFC_TIFF.whenIdle();
  assert('Undo takes back "Add side labels" in one step', atAdded === at0 + 1 && changed && at() === at0 && sideLabels().map(l => l.mfcId).sort().join() === ids0 && !allPlaced().length,
    `${at0} ${atAdded} ${at()} ${sideLabels().length}`);

  // ---- Copy and paste, a damaged link ----
  const pa = rowA.panels()[0], pn = nameOf(pa);
  const pasted = async list => { const seen = new Set(canvas.getObjects()); select(list); MFC.copySelection(); canvas.discardActiveObject(); await MFC.pasteSelection(); await MFC_TIFF.whenIdle(); canvas.discardActiveObject(); return canvas.getObjects().filter(o => !seen.has(o)); };
  let made = await pasted([pa, pn]);
  const newPanel = made.find(o => o.mfcType === 'mfcImage'), newName = made.find(o => o.type === 'textbox');
  assert('A panel pasted with its name: the pasted name belongs to the pasted panel', newPanel && newName && newName.mfcSideLabel.for === newPanel.mfcId && pn.mfcSideLabel.for === pa.mfcId);
  moveBy(newPanel, 0, 200); canvas.fire('object:modified', { target: newPanel, action: 'drag' });
  assert('…and follows it', !misplaced(newName) && !misplaced(pn), misplaced(newName));
  made.forEach(o => canvas.remove(o));
  made = await pasted([pn]);
  assert('A name pasted alone is plain text', made.length === 1 && !made[0].mfcSideLabel && made[0].text === pn.text);
  made.forEach(o => canvas.remove(o));
  const damaged = await pasted([cond]); damaged[0].mfcSideLabel = { kind: 'condition', for: 'nothing', side: 'middle' };
  const dLeft = damaged[0].left; MFC.pushHistory();
  assert('A damaged link is left alone: the text box stays, where it is', canvas.getObjects().includes(damaged[0]) && damaged[0].left === dLeft);
  canvas.remove(damaged[0]); MFC.pushHistory();
  assert('Setting up: 16 labels, all in place', sideLabels().length === 16 && !allPlaced().length, allPlaced().join('; '));

  // ---- Exports ----
  canvas.discardActiveObject(); MFC.setTool('select');
  const page = MFC.pageBounds(0);
  const svg = (await MFC_EXPORT.buildSVG()).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  // Each exported text: its words, colours and the rotation of its group.
  const svgTexts = [...doc.querySelectorAll('text')].map(t => { const m = (t.parentNode.getAttribute('transform') || '').match(/matrix\(([^)]+)\)/), v = m ? m[1].trim().split(/[\s,]+/).map(Number) : [1, 0, 0, 1];
    return { text: t.textContent, fills: [...t.querySelectorAll('tspan')].map(s => (s.getAttribute('style') || '').match(/fill:\s*([^;]+)/)?.[1]?.trim()).filter(Boolean).join(' '), angle: Math.round(Math.atan2(v[1], v[0]) * 180 / Math.PI) }; });
  const svgOf = text => svgTexts.filter(t => t.text.trim() === text);
  assert('SVG export: the names are text in their colours (yellow, cyan, magenta)', svgOf('Ch1').some(t => /rgb\(255,255,0\)/.test(t.fills)) && svgOf('Ch2').some(t => /rgb\(0,255,255\)/.test(t.fills)) && svgOf('Ch4').some(t => /rgb\(255,0,255\)/.test(t.fills)),
    JSON.stringify(svgTexts.slice(0, 6)));
  assert('…turned text stays turned: names at 0°, −90° and +90°, condition labels at −90° and +90°', [0, -90, 90].every(a => svgOf('Ch1').some(t => t.angle === a)) && svgOf('WT').some(t => t.angle === -90) && svgOf('x').some(t => t.angle === 90),
    JSON.stringify(svgOf('Ch1').map(t => t.angle)) + JSON.stringify(svgOf('x')));
  assert('…the black bands and the white box are drawn', /fill:\s*rgb\(0,0,0\)|fill="rgb\(0,0,0\)"|fill="#000000"/.test(svg) && /rgb\(255,255,255\)|#ffffff/.test(svg));

  // Pixels: a raster (rgba, width) of page 1 at 1 page px per figure px; `x`, `y` in figure px.
  const pixelChecks = (name, rgba, width, s = 1) => {
    const px = (x, y) => { const i = (Math.round((y - page.top) * s) * width + Math.round((x - page.left) * s)) * 4; return [rgba[i], rgba[i + 1], rgba[i + 2]]; };
    const isBlack = p => p.every(v => v < 40), isWhite = p => p.every(v => v > 215);
    // The pixels of a colour inside a label's box: their count and how wide and tall they spread.
    const spread = (label, match) => { const b = labelBox(label); let n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let y = Math.ceil(b.top + 2); y < b.top + b.height - 2; y++) for (let x = Math.ceil(b.left + 2); x < b.left + b.width - 2; x++) if (match(px(x, y))) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return { n, w: x1 - x0, h: y1 - y0 }; };
    const yellow = p => p[0] > 180 && p[1] > 180 && p[2] < 90, cyan = p => p[0] < 90 && p[1] > 180 && p[2] > 180, dark = p => p.every(v => v < 110);
    const bandA = labelBox(nameOf(rowA.panels()[0])), bandC = labelBox(nameOf(colC.panels()[0])), boxA = labelBox(cond), belowB = labelBox(nameOf(rowB.panels()[0]));
    assert(`${name}: the black band above a panel is black at its ends, the white condition box is white inside`,
      isBlack(px(bandA.left + 3, bandA.top + bandA.height / 2)) && isBlack(px(bandA.left + bandA.width - 3, bandA.top + bandA.height / 2)) &&
      isWhite(px(boxA.left + boxA.width / 2, boxA.top + 4)) && isWhite(px(boxA.left + boxA.width / 2, boxA.top + boxA.height - 4)),
      [px(bandA.left + 3, bandA.top + bandA.height / 2), px(boxA.left + boxA.width / 2, boxA.top + 4)].join(' / '));
    const edge = [-1, 0, 1].map(d => px(boxA.left + d, boxA.top + boxA.height / 2));
    assert(`${name}: the condition box has its black border`, edge.some(dark), edge.join(' / '));
    const h = spread(nameOf(rowA.panels()[0]), yellow), v = spread(nameOf(colC.panels()[0]), yellow), d = spread(nameOf(colD.panels()[1]), cyan);
    assert(`${name}: "Ch1" is yellow, written across above a panel and turned beside the columns`, h.n > 20 && h.w > h.h * 1.5 && v.n > 20 && v.h > v.w * 1.5 && d.n > 20 && d.h > d.w * 1.5, JSON.stringify([h, v, d]));
    const page2 = spread(nameOf(rowB.panels()[0]), yellow);
    assert(`${name}: below the row, "Ch1" is yellow on the page (white, no band)`, page2.n > 20 && isWhite(px(belowB.left + 3, belowB.top + belowB.height / 2)), JSON.stringify(page2));
  };
  const tiffOut = await MFC_EXPORT.buildTIFF({ page: 0 }), tbuf = await tiffOut.blob.arrayBuffer(), ifds = UTIF.decode(tbuf);
  UTIF.decodeImage(tbuf, ifds[0]);
  assert('TIFF export: the page at 1 px per figure px', ifds[0].width === Math.round(page.width), ifds[0].width);
  pixelChecks('TIFF', UTIF.toRGBA8(ifds[0]), ifds[0].width);
  const pdfjs = await import(new URL('assets/vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
  const pdfBytes = new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: pdfBytes.slice(), isEvalSupported: false, standardFontDataUrl: new URL('assets/vendor/pdfjs/standard_fonts/', document.baseURI).href }).promise;
  const pdfPage = await pdf.getPage(1), items = (await pdfPage.getTextContent()).items;
  // PDF y goes up: text read bottom to top has matrix [0, s, −s, 0], top to bottom [0, −s, s, 0].
  const turnOf = i => (Math.abs(i.transform[1]) < 1e-6 ? 0 : i.transform[1] > 0 ? -90 : 90);
  const ch1 = items.filter(i => i.str.trim() === 'Ch1').map(turnOf);
  assert('PDF export: the names and labels are text, turned as on the page (0°, −90°, +90°)', [0, -90, 90].every(a => ch1.includes(a)) && items.some(i => i.str.trim() === 'WT' && turnOf(i) === -90) && items.some(i => i.str.trim() === 'x' && turnOf(i) === 90),
    JSON.stringify(items.map(i => [i.str, turnOf(i)])));
  const vp = pdfPage.getViewport({ scale: MFC.getDocProps().dpi / 72 });
  const rc = document.createElement('canvas'); rc.width = Math.round(vp.width); rc.height = Math.round(vp.height);
  const rctx = rc.getContext('2d'); await pdfPage.render({ canvas: rc, canvasContext: rctx, viewport: vp }).promise;
  assert('PDF export: the page at 1 px per figure px', rc.width === Math.round(page.width), rc.width);
  pixelChecks('PDF', rctx.getImageData(0, 0, rc.width, rc.height).data, rc.width);

  // ---- Save and reopen ----
  const snap = () => JSON.stringify(sideLabels().map(l => ({ id: l.mfcId, link: l.mfcSideLabel, text: l.text, styles: l.styles, fill: l.fill, bg: l.backgroundColor, border: l.mfcBorderWidth,
    angle: l.angle, box: Object.values(labelBox(l)).map(v => Math.round(v * 100) / 100), size: l.fontSize })).sort((x, y) => (x.id < y.id ? -1 : 1)));
  const saved = snap();
  const next = MFC_PROJECT.prepareSave(true, 'side-labels'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC.closeDocument();
  await MFC_PROJECT.loadProject(new File([archive], 'side-labels.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle();
  assert('Save and reopen: the 16 labels come back identical (links, text, colours, bands, boxes, angles)', snap() === saved && sideLabels().length === 16);
  const again = canvas.getObjects().find(o => o.mfcType === 'mfcImage' && o.mfcId === colD.panels()[0].mfcId);
  moveBy(again, 40, 0); canvas.fire('object:modified', { target: again, action: 'drag' });
  assert('…and they still follow their panels', !allPlaced().length, allPlaced().join('; '));
  // A template keeps them: its frames have the panels' ids, its text boxes their links.
  const TM = await import(new URL('js/layout/template-model.js', document.baseURI).href);
  const tpl = TM.templateFromState(MFC_PROJECT.captureState(), 'Side labels', 'test'), frameIds = new Set(tpl.objects.filter(o => o.mfcType === 'imageFrame').map(o => o.mfcId));
  const tplLabels = tpl.objects.filter(o => o.mfcSideLabel);
  assert('Save as template keeps the 16 labels, each linked to the empty frames of its panels', tplLabels.length === 16 && tplLabels.every(o => [].concat(o.mfcSideLabel.for).every(id => frameIds.has(id))));

  // ---- The layout examples (PI-T11a) ----
  MFC.setTool('legend');
  const preview = $('side-layout-preview'), SM = await import(new URL('js/layout/side-labels-model.js', document.baseURI).href);
  assert('No example is shown until a layout button is pointed at', preview.hidden);
  const rotation = g => { const m = (g.getAttribute('transform') || '').match(/rotate\((-?[\d.]+)/); return m ? Number(m[1]) : 0; };
  const examples = [];
  for (const button of layoutButtons) {
    const name = button.dataset.sideLayout, p = SM.PRESETS[name];
    button.dispatchEvent(new MouseEvent('mouseenter'));
    const svg = preview.querySelector('svg'), groups = kind => [...preview.querySelectorAll(`g[data-kind="${kind}"]`)];
    const names = groups('name'), conds = groups('condition'), r = preview.getBoundingClientRect(), br = button.getBoundingClientRect();
    const nameAngle = p.nameSide === 'left' || p.nameSide === 'right' ? (p.nameTurn === 'down' ? 90 : -90) : 0, condAngle = p.labelSide === 'left' || p.labelSide === 'right' ? (p.labelTurn === 'down' ? 90 : -90) : 0;
    const bands = names.map(g => g.querySelector('rect')?.getAttribute('fill') || 'none');
    examples.push({ name, ok: !preview.hidden && preview.dataset.layout === name && svg && preview.querySelectorAll('rect[data-kind="panel"]').length === 6 &&
      names.map(g => g.textContent).join() === (p.nameScope === 'outer' ? 'Ch 1,Ch 2,Ch 3' : 'Ch 1,Ch 2,Ch 3,Ch 1,Ch 2,Ch 3') && conds.map(g => g.textContent).join() === 'Control,Treated' &&
      names.every(g => rotation(g) === nameAngle) && conds.every(g => rotation(g) === condAngle) &&
      bands.every(f => f === (p.nameBand === 'black' ? '#000000' : 'none')) && conds.every(g => g.querySelector('rect').getAttribute('fill') === '#ffffff' && g.querySelector('rect').getAttribute('stroke') === '#000000') &&
      names.slice(0, 3).map(g => g.querySelector('text').getAttribute('fill')).join() === '#ffff00,#00ffff,#ff00ff' &&
      preview.querySelector('.side-layout-caption').textContent === SM.describeLayout(name) && button.getAttribute('aria-describedby') === 'side-layout-preview' &&
      r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && (r.right <= br.left || r.top >= br.bottom),
      detail: `${!preview.hidden} ${names.map(g => g.textContent + '@' + rotation(g)).join(' ')} ${conds.map(g => g.textContent + '@' + rotation(g)).join(' ')} ${bands.join()} ${Math.round(r.left)},${Math.round(r.top)} vs button ${Math.round(br.left)},${Math.round(br.top)}` });
    button.dispatchEvent(new MouseEvent('mouseleave'));
    examples.push({ name: name + ' (left)', ok: preview.hidden && !button.hasAttribute('aria-describedby'), detail: 'still shown' });
  }
  assert('Pointing at a layout button shows its example next to it, on screen: 6 placeholder panels, Ch 1 to Ch 3 and Control and Treated, bands, boxes and turns as the layout; it goes when the pointer leaves',
    examples.every(e => e.ok), examples.filter(e => !e.ok).map(e => e.name + ': ' + e.detail).join(' | '));
  assert('The examples are drawn with text only: the panels are empty placeholders, no image', !preview.querySelector('image') && layoutButtons.every(b => { b.dispatchEvent(new MouseEvent('mouseenter')); const none = !preview.querySelector('image, foreignObject'); b.dispatchEvent(new MouseEvent('mouseleave')); return none; }));
  const columnButton = layoutButtons.find(b => b.dataset.sideLayout === 'column-left-top');
  columnButton.focus(); await frame();
  const byKeyboard = !preview.hidden && preview.dataset.layout === 'column-left-top';
  columnButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const escaped = preview.hidden;
  columnButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); columnButton.click(); columnButton.blur();
  assert('From the keyboard: Tab to a layout button shows its example, Esc hides it, Enter chooses the layout', byKeyboard && escaped && preview.hidden && layout.value === 'column-left-top', `${byKeyboard} ${escaped} ${layout.value}`);
  assert('Each layout button says what its layout does in its title', layoutButtons.every(b => /channel labels .*; condition labels /.test(b.title)), layoutButtons[0].title);

  // ---- Controls: titles, keyboard, themes ----
  const ids = ['side-name-side', 'side-name-band', 'side-name-turn', 'side-label-side', 'side-label-text', 'side-label-fill', 'side-label-border', 'side-label-border-color', 'side-label-turn', 'side-gap', 'labels-add', 'label-channel', 'label-condition', 'side-name-scope-every', 'side-name-scope-outer'];
  const own = [...layoutButtons, ...ids.map($)];
  assert('Every side label control has a title (its own or its label\'s)', own.every(c => (c.title || c.closest('[title]')?.title || '').length > 10));
  pickLayout('row-bottom-right'); select(canvas.getObjects().filter(o => o.mfcType === 'mfcImage').slice(0, 1));
  const focusable = async el => { el.focus(); if (document.activeElement !== el) { await frame(); el.focus(); await frame(); } return document.activeElement === el; };
  const focused = []; for (const el of own.filter(e => !e.disabled)) focused.push(await focusable(el));
  assert('The controls take keyboard focus and are in the Tab order', focused.length >= 10 && focused.every(Boolean) && own.every(c => c.tabIndex >= 0), focused.join());
  const luminance = rgb => { const [r2, g, b2] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r2 + 0.7152 * g + 0.0722 * b2; };
  const ratio = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*,\s*0\)$|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
  const heading = $('label-channel-title');
  const savedTheme = document.documentElement.dataset.theme, ratios = [];
  for (const theme of ['light', 'sage', 'dark', 'slate']) {
    document.documentElement.dataset.theme = theme;
    layoutButtons[0].dispatchEvent(new MouseEvent('mouseenter'));
    for (const el of [...layoutButtons, $('side-label-text'), add, heading, $('side-layouts-title'), $('side-label-text').closest('label'), $('labels-status'), preview.querySelector('.side-layout-caption')]) ratios.push(ratio(getComputedStyle(el).color, opaque(el)));
    layoutButtons[0].dispatchEvent(new MouseEvent('mouseleave'));
  }
  if (savedTheme) document.documentElement.dataset.theme = savedTheme; else delete document.documentElement.dataset.theme;
  assert('The section, the pressed layout button and the example\'s description are readable in all four themes (contrast ≥ 4.5)', ratios.every(x => x >= 4.5), ratios.map(x => x.toFixed(1)).join());
  MFC.setTool('select');
  return checks;
}
