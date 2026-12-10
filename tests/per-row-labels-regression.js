/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T6: condition labels per row.
   - The owner's example: two rows of three panels placed by hand (row 1 control, row 2 KO). The layout
     "Rows" and one Add labels make, in one History step, channel labels above the top row only and a
     condition label on the left of each row with its own text ("Control", "KO"), one size for both.
   - The Panel label panel: the new layout button (title, example), the choice "One for all" or "One per
     row" (greyed out for one row), one text field per row of the selected panels (top to bottom; per column
     when the label is on top or below), titles, keyboard, four themes.
   - The labels follow their row when panels move, are replaced when added again, come back identical
     after save and reopen, and export as turned text in SVG and PDF and as pixels in TIFF.
   - Also on the right, per column, with "One for all" (as before), for one row, and for quick figures
     of several images and grids. */
async function runPerRowLabelsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), reg = MFC.getRegistry(), $ = id => document.getElementById(id), near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const steps = () => MFC.getHistory().index;
  const SL = await import(new URL('js/tools/side-labels.js', document.baseURI).href);
  const S = await import(new URL('js/layout/side-labels-model.js', document.baseURI).href);
  const M = await import(new URL('js/image/montage.js', document.baseURI).href);
  const GR = await import(new URL('js/layout/grid.js', document.baseURI).href);
  /** A small 2-channel 16-bit ImageJ hyperstack, made here. */
  const tiff = (name, W = 16, H = 12) => {
    const C = 2, header = `ImageJ=1.54p\nimages=${C}\nchannels=${C}\nhyperstack=true\nunit=micron\n`;
    const desc = new TextEncoder().encode(header + '\0'), tags = 10, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    let size = 8 + desc.length;
    const layout = Array.from({ length: C }, () => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
    layout.forEach(({ ifd, data }, c) => {
      let p = ifd; dv.setUint16(p, tags, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes);
      dv.setUint32(p, c + 1 < C ? layout[c + 1].ifd : 0, true);
      for (let i = 0; i < W * H; i++) dv.setUint16(data + i * 2, (i * 37 + c * 900) % 4000, true);
    });
    return new File([buf], name, { type: 'image/tiff' });
  };
  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const sideLabels = () => canvas.getObjects().filter(SL.isSideLabel);
  const names = () => sideLabels().filter(l => l.mfcSideLabel.kind === 'name');
  const conditions = () => sideLabels().filter(l => l.mfcSideLabel.kind === 'condition');
  const select = list => { canvas.discardActiveObject(); canvas.setActiveObject(list.length > 1 ? new fabric.ActiveSelection(list, { canvas }) : list[0]); canvas.fire('selection:created', { selected: list }); };
  const panelBox = o => { const m = o.calcTransformMatrix(), w = o.width / 2, h = o.height / 2;
    const b = fabric.util.makeBoundingBoxFromPoints([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), m)));
    return { left: b.left, top: b.top, width: b.width, height: b.height }; };
  const union = list => S.unionBox(list.map(panelBox));
  const labelBox = o => { const c = fabric.util.transformPoint(new fabric.Point(0, 0), o.calcTransformMatrix()), turned = Math.abs(Math.round(o.angle) % 180) === 90, w = turned ? o.height : o.width, h = turned ? o.width : o.height;
    return { left: c.x - w / 2, top: c.y - h / 2, width: w, height: h }; };
  const byId = id => canvas.getObjects().find(o => o.mfcId === id) || canvas.getObjects().flatMap(o => (o.type === 'group' && o.getObjects ? o.getObjects() : [])).find(o => o.mfcId === id);
  // Where a label should be, from its panels' boxes: null when it is there, else why not.
  const misplaced = label => {
    const link = label.mfcSideLabel, ids = link.kind === 'name' ? [link.for] : link.for, panels = ids.map(byId);
    if (panels.some(p => !p)) return 'a panel is missing';
    const P = union(panels), b = labelBox(label);
    let off = link.gap;
    if (link.kind === 'condition') off += Math.max(0, ...names().filter(n => n.mfcSideLabel.side === link.side && ids.includes(n.mfcSideLabel.for)).map(n => n.mfcSideLabel.gap + n.mfcSideLabel.size));
    const want = { top: { left: P.left, width: P.width, bottom: P.top - off }, bottom: { left: P.left, width: P.width, top: P.top + P.height + off },
      left: { top: P.top, height: P.height, right: P.left - off }, right: { top: P.top, height: P.height, left: P.left + P.width + off } }[link.side];
    const got = { left: b.left, top: b.top, width: b.width, height: b.height, right: b.left + b.width, bottom: b.top + b.height };
    const wrong = Object.keys(want).filter(k => !near(got[k], want[k]));
    return wrong.length ? `${label.text} ${link.side}: ${wrong.map(k => `${k} ${got[k].toFixed(1)} ≠ ${want[k].toFixed(1)}`).join(', ')}` : null;
  };
  const allPlaced = () => sideLabels().map(misplaced).filter(Boolean);
  const moveBy = (o, dx, dy) => { o.set({ left: o.left + dx, top: o.top + dy }); o.setCoords(); canvas.fire('object:moving', { target: o }); canvas.fire('object:modified', { target: o, action: 'drag' }); };
  const type = (input, text) => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const choose = (id, value) => { const el = $(id); if (el.type === 'radio') el.checked = true; else el.value = String(value); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const lineFields = () => [...document.querySelectorAll('#side-label-texts input.side-line-text')];
  const fieldName = input => input.closest('label').textContent.trim();
  const report = () => sideLabels().map(l => `${l.mfcSideLabel.kind} "${l.text}" ${l.mfcSideLabel.side} for ${[].concat(l.mfcSideLabel.for).length} @${l.fontSize}`).join('; ');

  await MFC_PROJECT.createProject({ name: 'Per-row labels', width: 16, height: 16, unit: 'cm', dpi: 300 });
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC.importFiles(['c1.tif', 'c2.tif', 'c3.tif', 'k1.tif', 'k2.tif', 'k3.tif'].map(n => tiff(n))); await MFC_TIFF.whenIdle(); await document.fonts.ready;
  // Two rows of three placed by hand: control above, KO below, not quite aligned, given in no order.
  const spots = [[300, 150], [480, 158], [662, 146], [304, 360], [486, 352], [660, 365]];
  const [c1, c2, c3, k1, k2, k3] = images();
  images().forEach((img, i) => { const k = 170 / img.width; img.set({ left: spots[i][0], top: spots[i][1], scaleX: k, scaleY: k }); img.setCoords();
    const ch = reg[img.mfcId].rawImage.channels; Object.assign(ch[0], { name: 'DAPI', color: 'blue', enabled: true }); Object.assign(ch[1], { name: 'GFP', color: 'green', enabled: true }); MFC.recomposite(img); });
  await MFC_TIFF.whenIdle(); MFC.pushHistory();
  // The panels by id: Undo and reopening make new objects.
  const ids0 = [c1, c2, c3, k1, k2, k3].map(p => p.mfcId), live = i => images().find(p => p.mfcId === ids0[i]);
  const C = () => [0, 1, 2].map(live), K = () => [3, 4, 5].map(live);

  // ---- The Panel label panel ----
  MFC.setTool('select'); canvas.discardActiveObject(); MFC.setTool('legend'); await frame();
  const buttons = [...document.querySelectorAll('.side-layout-btn')], rowsButton = buttons.find(b => b.dataset.sideLayout === 'rows-top-left');
  const all = $('side-label-per-all'), per = $('side-label-per-line'), textLabel = $('side-label-text').closest('label');
  assert('A new layout, first: "Rows: channel labels above the top row, a condition label on the left of each row", with a title saying what it does',
    buttons[0] === rowsButton && rowsButton.textContent === 'Rows: channel labels above the top row, a condition label on the left of each row' &&
    /channel labels above the top row only, .*; condition labels on the left of each row, each with its own text/.test(rowsButton.title) && rowsButton.getAttribute('aria-pressed') === 'false', rowsButton && rowsButton.title);
  rowsButton.dispatchEvent(new MouseEvent('mouseenter'));
  const preview = $('side-layout-preview'), pNames = [...preview.querySelectorAll('g[data-kind="name"]')].map(g => g.textContent), pConds = [...preview.querySelectorAll('g[data-kind="condition"]')].map(g => g.textContent);
  assert('…pointing at it shows its example: channel labels on the top row only, a condition label beside each row', !preview.hidden && pNames.join() === 'Ch 1,Ch 2,Ch 3' && pConds.join() === 'Control,Treated', `${pNames} / ${pConds}`);
  rowsButton.dispatchEvent(new MouseEvent('mouseleave'));
  assert('The Condition label part has the choice "How many, when several rows are selected": one for all (chosen by default) or one per row',
    $('side-label-per-title').textContent === 'How many, when several rows are selected' && all.closest('label').textContent.trim() === 'One for all the selected panels' &&
    per.closest('label').textContent.trim() === 'One per row: each row its own text' && all.checked && !per.checked && all.closest('.label-part').dataset.part === 'labelOn' &&
    !textLabel.hidden && $('side-label-texts').hidden);
  rowsButton.click(); await frame();
  assert('Choosing the layout: channel labels above, "Only the top row"; the condition label on the left, "One per row"; the button pressed',
    rowsButton.getAttribute('aria-pressed') === 'true' && $('side-name-side').value === 'top' && $('side-name-scope-outer').checked && $('side-label-side').value === 'left' && per.checked &&
    SL.sideLabelOptions.labelPer === 'line' && SL.sideLabelOptions.nameScope === 'outer');
  assert('…with nothing selected, a hint says the text fields come with the panels; the Text field stays', !$('side-label-texts').hidden && lineFields().length === 0 && !textLabel.hidden &&
    /Select panels in two rows or more: each row then gets its own text field here/.test($('side-label-texts-hint').textContent), $('side-label-texts-hint').textContent);
  select(C()); MFC.setTool('legend'); await frame();
  assert('One row selected: the choice is greyed out, no row fields, the Text field makes the one label', per.disabled && all.disabled && lineFields().length === 0 && !textLabel.hidden);
  select([...K(), ...C()]); MFC.setTool('legend'); await frame();
  let fields = lineFields();
  assert('The six panels selected: the status counts 2 rows; one text field per row, "Row 1 (top)" and "Row 2", in place of the Text field',
    /6 selected panels \(2 rows\)/.test($('labels-status').textContent) && !per.disabled && fields.length === 2 && fields.map(fieldName).join('|') === 'Row 1 (top)|Row 2' && textLabel.hidden &&
    fields.map(f => f.value).join() === 'Condition 1,Condition 2' && /One field per row of the selected panels, from top to bottom/.test($('side-label-texts-hint').textContent),
    `${$('labels-status').textContent} ${fields.map(fieldName)}`);
  type(fields[0], 'Control'); type(fields[1], 'KO'); await frame();
  assert('Typing in the fields sets each row\'s text; the layout stays "Rows"', SL.sideLabelOptions.labelTexts.join() === 'Control,KO' && rowsButton.getAttribute('aria-pressed') === 'true' && lineFields()[0] === fields[0]);

  // ---- The example in one step ----
  let before = steps(), count = canvas.getObjects().length;
  $('labels-add').click(); await frame();
  const topNames = names(), [cControl, cKO] = conditions().sort((x, y) => labelBox(x).top - labelBox(y).top);
  assert('One click of Add labels: 3 channel labels and 2 condition labels, in one History step', canvas.getObjects().length === count + 5 && steps() === before + 1 && topNames.length === 3 && conditions().length === 2, report());
  assert('…the channel labels are above the top row only (Control), none on the KO row', topNames.every(n => C().some(p => p.mfcId === n.mfcSideLabel.for) && n.mfcSideLabel.side === 'top') &&
    !K().some(p => names().some(n => n.mfcSideLabel.for === p.mfcId)), report());
  assert('…"Control" belongs to row 1 and "KO" to row 2, each on the left of its row, turned to read from bottom to top',
    cControl.text === 'Control' && cKO.text === 'KO' && cControl.mfcSideLabel.for.slice().sort().join() === C().map(p => p.mfcId).sort().join() &&
    cKO.mfcSideLabel.for.slice().sort().join() === K().map(p => p.mfcId).sort().join() && [cControl, cKO].every(c => c.mfcSideLabel.side === 'left' && c.angle === -90), report());
  assert('…each as long as its own row, in a white box with a border', near(labelBox(cControl).height, union(C()).height) && near(labelBox(cKO).height, union(K()).height) &&
    labelBox(cControl).top + labelBox(cControl).height <= labelBox(cKO).top && [cControl, cKO].every(c => c.backgroundColor === '#ffffff' && c.mfcBorderWidth > 0), `${JSON.stringify(labelBox(cControl))} ${JSON.stringify(labelBox(cKO))}`);
  assert('…both condition labels have one size (P6-T5); every label is in place', cControl.fontSize === cKO.fontSize && cControl.mfcSideLabel.size === cKO.mfcSideLabel.size && !allPlaced().length, allPlaced().join('; '));
  await MFC.undo(); await MFC_TIFF.whenIdle();
  assert('Undo takes the five labels back in one step', !sideLabels().length && steps() === before);
  select([...C(), ...K()]); MFC.setTool('legend'); await frame();
  $('labels-add').click(); await frame();
  assert('…and Add labels makes them again (the texts were kept)', names().length === 3 && conditions().map(c => c.text).sort().join() === 'Control,KO');

  // ---- They follow ----
  canvas.discardActiveObject();
  moveBy(live(4), 0, 40);
  const koLabel = () => conditions().find(c => c.text === 'KO'), controlLabel = () => conditions().find(c => c.text === 'Control');
  assert('One KO panel moved down: the KO label covers its row again, Control does not move', !allPlaced().length && near(labelBox(koLabel()).height, union(K()).height) && near(labelBox(controlLabel()).height, union(C()).height), allPlaced().join('; '));
  select(K()); moveBy(canvas.getActiveObject(), -30, 60); canvas.discardActiveObject();
  assert('The KO row dragged: its label follows; the labels of row 1 stay', !allPlaced().length && near(labelBox(koLabel()).top, union(K()).top), allPlaced().join('; '));
  MFC.pushHistory();
  assert('…also after the next History step', !allPlaced().length, allPlaced().join('; '));
  select([...C(), ...K()]); MFC.setTool('legend'); await frame();
  type(lineFields()[0], 'WT'); $('labels-add').click(); await frame();
  assert('Adding again replaces them: still 3 channel labels and 2 condition labels, "WT" and "KO"', names().length === 3 && conditions().map(c => c.text).sort().join() === 'KO,WT' && !allPlaced().length, report());
  assert('After Add labels the panels stay selected (P6-T6a): the row fields stay, with the texts typed', lineFields().length === 2 && lineFields()[0].value === 'WT' && canvas.getActiveObjects().length === 6);
  select([...C(), ...K()]); MFC.setTool('legend'); await frame();
  type(lineFields()[0], 'Control'); $('labels-add').click(); await frame();

  // ---- Controls: titles, keyboard, themes ----
  select([...C(), ...K()]); MFC.setTool('legend'); await frame();
  const own = [all, per, ...lineFields(), rowsButton];
  assert('The new controls have a title (their own or their label\'s)', own.every(c => (c.title || c.closest('[title]')?.title || '').length > 10), own.map(c => c.id).join());
  const focusable = async el => { el.focus(); if (document.activeElement !== el) { await frame(); el.focus(); await frame(); } return document.activeElement === el; };
  const focused = []; for (const el of own) focused.push(await focusable(el));
  assert('…they take keyboard focus and are in the Tab order', focused.every(Boolean) && own.every(c => c.tabIndex >= 0), focused.join());
  rowsButton.blur(); choose('side-label-per-all'); await frame();
  assert('Choosing "One for all" brings the Text field back and hides the row fields', SL.sideLabelOptions.labelPer === 'all' && !textLabel.hidden && lineFields().length === 0);
  choose('side-label-per-line'); await frame();
  assert('…and "One per row" the row fields, with the texts typed before', lineFields().map(f => f.value).join() === 'Control,KO' && textLabel.hidden);
  const luminance = rgb => { const [r2, g, b2] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r2 + 0.7152 * g + 0.0722 * b2; };
  const ratio = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*,\s*0\)$|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
  const texts = [$('side-label-per-title'), per.closest('label'), lineFields()[0].closest('label'), $('side-label-texts-hint')];
  const savedTheme = document.documentElement.dataset.theme, ratios = [];
  for (const theme of ['light', 'sage', 'dark', 'slate']) {
    document.documentElement.dataset.theme = theme; await frame();
    for (const el of texts) ratios.push([theme, el.id || el.textContent.trim().slice(0, 12), ratio(getComputedStyle(el).color, opaque(el))]);
  }
  document.documentElement.dataset.theme = savedTheme;
  assert('The new words are readable in the four themes (contrast 4.5 or more)', ratios.every(r => r[2] >= 4.5), ratios.filter(r => r[2] < 4.5).map(r => r.join(' ')).join('; '));

  // ---- Exports ----
  canvas.discardActiveObject(); MFC.setTool('select');
  const page = MFC.pageBounds(0);
  const svg = (await MFC_EXPORT.buildSVG()).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const svgTexts = [...doc.querySelectorAll('text')].map(t => { const m = (t.parentNode.getAttribute('transform') || '').match(/matrix\(([^)]+)\)/), v = m ? m[1].trim().split(/[\s,]+/).map(Number) : [1, 0, 0, 1];
    return { text: t.textContent.trim(), angle: Math.round(Math.atan2(v[1], v[0]) * 180 / Math.PI) }; });
  assert('SVG export: "Control" and "KO" are text turned −90°, the channel names text at 0°, three times (the top row only)',
    svgTexts.filter(t => t.text === 'Control' && t.angle === -90).length === 1 && svgTexts.filter(t => t.text === 'KO' && t.angle === -90).length === 1 &&
    svgTexts.filter(t => /DAPI/.test(t.text) && t.angle === 0).length === 3, JSON.stringify(svgTexts));
  const pdfjs = await import(new URL('assets/vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
  const pdfBytes = new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: pdfBytes.slice(), isEvalSupported: false, standardFontDataUrl: new URL('assets/vendor/pdfjs/standard_fonts/', document.baseURI).href }).promise;
  const pdfPage = await pdf.getPage(1), items = (await pdfPage.getTextContent()).items;
  const turnOf = i => (Math.abs(i.transform[1]) < 1e-6 ? 0 : i.transform[1] > 0 ? -90 : 90);
  assert('PDF export: "Control" and "KO" are text, turned to read from bottom to top', ['Control', 'KO'].every(w => items.some(i => i.str.trim() === w && turnOf(i) === -90)),
    JSON.stringify(items.map(i => [i.str, turnOf(i)])));
  // Pixels: the white box of each condition label, with dark text inside; no black band above the KO row.
  const pixelChecks = (name, rgba, width) => {
    const px = (x, y) => { const i = (Math.round(y - page.top) * width + Math.round(x - page.left)) * 4; return [rgba[i], rgba[i + 1], rgba[i + 2]]; };
    const inside = label => { const b = labelBox(label); let white = 0, dark = 0;
      for (let y = Math.ceil(b.top + 3); y < b.top + b.height - 3; y++) for (let x = Math.ceil(b.left + 3); x < b.left + b.width - 3; x++) { const p = px(x, y); if (p.every(v => v > 215)) white++; else if (p.every(v => v < 110)) dark++; }
      return { white, dark }; };
    const a = inside(controlLabel()), k = inside(koLabel()), band = labelBox(names()[0]), gapAboveKO = union(K()).top - band.height / 2;
    assert(`${name}: each condition label is a white box with dark text in it`, a.white > 50 && a.dark > 10 && k.white > 50 && k.dark > 5, JSON.stringify([a, k]));
    assert(`${name}: a black channel band above the top row, none above the KO row`, px(band.left + 3, band.top + band.height / 2).every(v => v < 40) &&
      px(union(K()).left + 20, gapAboveKO).every(v => v > 215), `${px(band.left + 3, band.top + band.height / 2)} / ${px(union(K()).left + 20, gapAboveKO)}`);
  };
  const tiffOut = await MFC_EXPORT.buildTIFF({ page: 0 }), tbuf = await tiffOut.blob.arrayBuffer(), ifds = UTIF.decode(tbuf);
  UTIF.decodeImage(tbuf, ifds[0]);
  assert('TIFF export: the page at 1 px per figure px', ifds[0].width === Math.round(page.width), ifds[0].width);
  pixelChecks('TIFF', UTIF.toRGBA8(ifds[0]), ifds[0].width);
  const vp = pdfPage.getViewport({ scale: MFC.getDocProps().dpi / 72 });
  const rc = document.createElement('canvas'); rc.width = Math.round(vp.width); rc.height = Math.round(vp.height);
  const rctx = rc.getContext('2d'); await pdfPage.render({ canvas: rc, canvasContext: rctx, viewport: vp }).promise;
  pixelChecks('PDF', rctx.getImageData(0, 0, rc.width, rc.height).data, rc.width);

  // ---- Save and reopen ----
  const snap = () => JSON.stringify(sideLabels().map(l => ({ id: l.mfcId, link: l.mfcSideLabel, text: l.text, fill: l.fill, bg: l.backgroundColor, border: l.mfcBorderWidth,
    angle: l.angle, box: Object.values(labelBox(l)).map(v => Math.round(v * 100) / 100), size: l.fontSize })).sort((x, y) => (x.id < y.id ? -1 : 1)));
  const saved = snap();
  const next = MFC_PROJECT.prepareSave(true, 'per-row'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC.closeDocument();
  await MFC_PROJECT.loadProject(new File([archive], 'per-row.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle();
  assert('Save and reopen: the 5 labels come back identical (links, texts, boxes, angles, sizes)', snap() === saved && sideLabels().length === 5, `${snap()} vs ${saved}`);
  const reopenedKO = images().filter(p => K().some(q => q.mfcId === p.mfcId));
  moveBy(reopenedKO[0], 0, 30);
  assert('…and the KO label still follows its row', !allPlaced().length && near(labelBox(koLabel()).height, union(reopenedKO).height), allPlaced().join('; '));

  // ---- Other sides and choices ----
  const [r1, r2, r3, s1, s2, s3] = images().sort((x, y) => (x.top > y.top + 100 ? 1 : y.top > x.top + 100 ? -1 : x.left - y.left));
  select([r1, r2, r3, s1, s2, s3]); MFC.setTool('legend'); await frame();
  choose('side-label-side', 'right'); await frame();
  assert('Condition labels on the right: still one field per row', lineFields().map(fieldName).join('|') === 'Row 1 (top)|Row 2' && rowsButton.getAttribute('aria-pressed') === 'false');
  $('labels-add').click(); await frame();
  assert('…one per row, on the right of each, as long as its row', conditions().length === 2 && conditions().every(c => c.mfcSideLabel.side === 'right' && c.mfcSideLabel.for.length === 3) && !allPlaced().length, report());
  const six = () => { select([r1, r2, r3, s1, s2, s3]); MFC.setTool('legend'); return frame(); };
  await six(); choose('side-label-side', 'top'); choose('side-name-side', 'left'); await frame();
  fields = lineFields();
  assert('Condition labels on top: the words say columns, one field per column, "Column 1 (left)", "Column 2", "Column 3"',
    $('side-label-per-title').textContent === 'How many, when several columns are selected' && per.closest('label').textContent.trim() === 'One per column: each column its own text' &&
    fields.map(fieldName).join('|') === 'Column 1 (left)|Column 2|Column 3' && /3 columns/.test($('labels-status').textContent), fields.map(fieldName).join('|'));
  type(fields[0], '0 h'); type(fields[1], '24 h'); type(fields[2], '48 h');
  $('labels-add').click(); await frame();
  const cols = conditions().sort((x, y) => labelBox(x).left - labelBox(y).left);
  assert('…one condition label on top of each column, with its own text, as wide as its column', cols.map(c => c.text).join() === '0 h,24 h,48 h' && cols.every(c => c.mfcSideLabel.side === 'top' && c.angle === 0 && c.mfcSideLabel.for.length === 2) && !allPlaced().length,
    `${report()} | ${allPlaced().join('; ')}`);
  await six(); choose('side-label-per-all'); $('labels-add').click(); await frame();
  assert('"One for all": one condition label along all the panels, with the Text field\'s text (as before)', conditions().length === 1 && conditions()[0].mfcSideLabel.for.length === 6 && conditions()[0].text === SL.sideLabelOptions.labelText, report());
  rowsButton.click(); select([r1, r2, r3]); MFC.setTool('legend'); await frame(); $('labels-add').click(); await frame();
  const rowOnly = conditions().filter(c => c.mfcSideLabel.for.includes(r1.mfcId));
  assert('"One per row" with one row selected: one condition label with the Text field\'s text', rowOnly.length === 1 && rowOnly[0].mfcSideLabel.for.length === 3 && rowOnly[0].text === SL.sideLabelOptions.labelText, report());

  // ---- Quick figures of several images, and grids ----
  sideLabels().forEach(l => canvas.remove(l)); MFC.pushHistory();
  const ids = M.quickFigure([r1, s1], { grey: false, mergeFirst: false, gapMm: 0.5, channels: null, merges: null }); await MFC_TIFF.whenIdle(); await frame();
  const qfPanels = ids.map(id => M.groupParts(id).panels);
  select(qfPanels.flat()); MFC.setTool('legend'); await frame();
  fields = lineFields();
  assert('A quick figure of two images: two rows, one field each', ids.length === 2 && fields.length === 2, `${ids.length} rows, ${fields.length} fields`);
  type(fields[0], 'Control'); type(fields[1], 'KO'); $('labels-add').click(); await frame();
  const qfConds = conditions().sort((x, y) => labelBox(x).top - labelBox(y).top);
  assert('…channel labels on its top row only, "Control" beside the first image\'s row and "KO" beside the second\'s',
    names().length === qfPanels[0].length && names().every(n => qfPanels[0].some(p => p.mfcId === n.mfcSideLabel.for)) && qfConds.map(c => c.text).join() === 'Control,KO' &&
    qfConds[0].mfcSideLabel.for.slice().sort().join() === qfPanels[0].map(p => p.mfcId).sort().join() && qfConds[1].mfcSideLabel.for.slice().sort().join() === qfPanels[1].map(p => p.mfcId).sort().join() && !allPlaced().length,
    `${report()} | ${allPlaced().join('; ')}`);
  sideLabels().forEach(l => canvas.remove(l)); MFC.pushHistory();
  const loose = [r2, r3, s2, s3];
  const grid = GR.createGrid(loose, { rows: 2, cols: 2, gutter: 0.5, margin: 0, left: 300, top: 1100 }); MFC.pushHistory(); await frame();
  select(loose); MFC.setTool('legend'); await frame();
  const gridFields = lineFields().length;
  type(lineFields()[0], 'Control'); type(lineFields()[1], 'KO'); $('labels-add').click(); await frame();
  const gridConds = conditions().sort((x, y) => labelBox(x).top - labelBox(y).top);
  assert('A 2 × 2 grid: two rows, channel labels above the top one, a condition label beside each', grid && gridFields === 2 && names().length === 2 && gridConds.map(c => c.text).join() === 'Control,KO' &&
    gridConds.every(c => c.mfcSideLabel.for.length === 2) && !allPlaced().length, `${report()} | ${allPlaced().join('; ')}`);

  // ---- The fixture saved by 0.1.88 ----
  await MFC.closeDocument();
  const bytes = await (await fetch('tests/compat/v0.1.88-per-row-labels/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([bytes], 'project.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle();
  const fx = conditions().sort((x, y) => labelBox(x).top - labelBox(y).top), fxTop = Math.min(...images().map(p => p.top));
  assert('The fixture v0.1.88-per-row-labels opens with its 3 channel labels on the top row and "Control" and "KO" on 3 panels each, all in place',
    names().length === 3 && names().every(n => byId(n.mfcSideLabel.for).top < fxTop + 50) && fx.map(c => c.text).join() === 'Control,KO' && fx.every(c => c.mfcSideLabel.for.length === 3) &&
    fx[0].fontSize === fx[1].fontSize && !allPlaced().length, `${report()} | ${allPlaced().join('; ')}`);
  return checks;
}
