/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T6a: channel labels and condition labels are not linked, and a label's band can be made thicker or thinner.
   - After Add labels the panels stay selected, not the labels: a label clicked next is selected on its own,
     and a text size typed then is its own (the channel labels keep theirs).
   - A band's thickness (a label's width on the left or right, its height on top or below) follows the
     handles across it or the H field of the selection bar; the labels of the same kind made by the same
     Add labels take it too (the other rows' condition labels, the other channel labels), never the other
     kind. The length handles, corners and rotation are hidden. One History step, Undo, save and reopen,
     exports, paste, and labels saved before (resized one by one). */
async function runLabelResizeRegressions() {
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

  const T = await import(new URL('js/tools/text.js', document.baseURI).href);
  const el = canvas.upperCanvasEl, scale = () => el.getBoundingClientRect().width / canvas.getWidth();
  const client = (x, y) => { const r = el.getBoundingClientRect(), v = canvas.viewportTransform, k = scale(); return { clientX: r.left + (x * v[0] + v[4]) * k, clientY: r.top + (y * v[3] + v[5]) * k }; };
  const fromScreen = (sx, sy) => { const r = el.getBoundingClientRect(), k = scale(); return { clientX: r.left + sx * k, clientY: r.top + sy * k }; };
  const mouse = (kind, at, target = el) => target.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, button: 0, buttons: kind === 'mouseup' ? 0 : 1, ...at }));
  const click = async o => { const c = o.getCenterPoint(); mouse('mousedown', client(c.x, c.y)); mouse('mouseup', client(c.x, c.y), document); await frame(); };
  /** Drags the handle of a label across its band farthest from its panels by (dx, dy) page px. */
  const dragOuterHandle = async (label, dx, dy) => {
    if (canvas.getActiveObject() !== label) { canvas.discardActiveObject(); await click(label); }
    label.setCoords();
    const P = union(label.mfcSideLabel.kind === 'name' ? [byId(label.mfcSideLabel.for)] : label.mfcSideLabel.for.map(byId)), pc = { x: P.left + P.width / 2, y: P.top + P.height / 2 };
    const v = canvas.viewportTransform, far = ['mt', 'mb'].map(k => ({ k, c: label.oCoords[k] })).map(h => ({ ...h, d: Math.hypot((h.c.x - v[4]) / v[0] - pc.x, (h.c.y - v[5]) / v[3] - pc.y) })).sort((a, b) => b.d - a.d)[0];
    const from = fromScreen(far.c.x, far.c.y), start = { x: (far.c.x - v[4]) / v[0], y: (far.c.y - v[5]) / v[3] }, to = client(start.x + dx, start.y + dy);
    mouse('mousedown', from);
    mouse('mousemove', { clientX: (from.clientX + to.clientX) / 2, clientY: (from.clientY + to.clientY) / 2 }, document);
    mouse('mousemove', to, document); mouse('mouseup', to, document); await frame();
  };
  const setField = (id, value) => { const f = $(id); f.value = String(value); f.dispatchEvent(new Event('change', { bubbles: true })); };
  const thick = l => (l.mfcSideLabel.side === 'left' || l.mfcSideLabel.side === 'right' ? labelBox(l).width : labelBox(l).height);
  const conditionNamed = text => conditions().find(c => c.text === text);
  const fonts = () => sideLabels().map(l => `${l.text}:${Math.round(l.fontSize * 100) / 100}`).join(' ');
  const thicknesses = () => sideLabels().map(l => `${l.text}:${Math.round(thick(l))}/${l.mfcSideLabel.size}`).join(' ');

  await MFC_PROJECT.createProject({ name: 'Label resize', width: 16, height: 16, unit: 'cm', dpi: 300 });
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC.importFiles(['c1.tif', 'c2.tif', 'c3.tif', 'k1.tif', 'k2.tif', 'k3.tif'].map(n => tiff(n))); await MFC_TIFF.whenIdle(); await document.fonts.ready;
  const spots = [[300, 150], [480, 158], [662, 146], [304, 360], [486, 352], [660, 365]];
  images().forEach((img, i) => { const k = 170 / img.width; img.set({ left: spots[i][0], top: spots[i][1], scaleX: k, scaleY: k }); img.setCoords();
    const ch = reg[img.mfcId].rawImage.channels; Object.assign(ch[0], { name: 'DAPI', color: 'blue', enabled: true }); Object.assign(ch[1], { name: 'GFP', color: 'green', enabled: true }); MFC.recomposite(img); });
  await MFC_TIFF.whenIdle(); MFC.pushHistory();
  const ids0 = images().map(p => p.mfcId), live = i => images().find(p => p.mfcId === ids0[i]);
  const C = () => [0, 1, 2].map(live), K = () => [3, 4, 5].map(live);

  // ---- After Add labels: the panels stay selected ----
  MFC.setTool('legend'); await frame();
  document.querySelector('[data-side-layout="rows-top-left"]').click();
  select([...C(), ...K()]); MFC.setTool('legend'); await frame();
  type(lineFields()[0], 'Control'); type(lineFields()[1], 'KO');
  $('labels-add').click(); await frame();
  const active = canvas.getActiveObjects();
  assert('After Add labels the six panels stay selected, not the new labels; the row fields stay with their texts',
    sideLabels().length === 5 && active.length === 6 && active.every(o => ids0.includes(o.mfcId)) && lineFields().map(f => f.value).join() === 'Control,KO', active.map(o => o.mfcType).join());
  const nameSet = names()[0].mfcSideLabel.set, condSet = conditionNamed('Control').mfcSideLabel.set;
  assert('The labels made together are marked as a set per kind: the 3 channel labels one, the 2 condition labels another',
    typeof nameSet === 'string' && typeof condSet === 'string' && nameSet !== condSet && names().every(n => n.mfcSideLabel.set === nameSet) && conditions().every(c => c.mfcSideLabel.set === condSet));

  // ---- Text sizes are not linked ----
  canvas.discardActiveObject(); MFC.setTool('select'); await frame();
  await click(conditionNamed('KO'));
  assert('Clicking the KO label selects it on its own', canvas.getActiveObjects().length === 1 && canvas.getActiveObject() === conditionNamed('KO'), canvas.getActiveObjects().map(o => o.text).join());
  const nameFont = names()[0].fontSize, controlFont = conditionNamed('Control').fontSize;
  MFC.refreshTextPanel(); setField('text-size', 30); await frame();
  assert('A text size typed for it changes the KO label only: the channel labels and Control keep theirs',
    conditionNamed('KO').fontSize !== controlFont && names().every(n => n.fontSize === nameFont) && conditionNamed('Control').fontSize === controlFont, fonts());
  await click(names()[1]);
  assert('Clicking a channel label selects it on its own', canvas.getActiveObjects().length === 1 && canvas.getActiveObject() === names()[1]);
  MFC.refreshTextPanel(); setField('text-size', 9); await frame();
  assert('…and its text size is its own: the other channel labels and the condition labels keep theirs',
    names()[1].fontSize !== nameFont && [0, 2].every(i => names()[i].fontSize === nameFont) && conditionNamed('Control').fontSize === controlFont, fonts());
  await MFC.undo(); await MFC.undo(); await frame();
  assert('…Undo takes both sizes back', names().every(n => n.fontSize === nameFont) && conditions().every(c => c.fontSize === controlFont), fonts());

  // ---- Handles ----
  const ko = conditionNamed('KO'), plain = new fabric.Textbox('plain');
  /** The handles Fabric draws for an object when it is selected. */
  const drawnHandles = o => {
    const drawn = [], render = fabric.Control.prototype.render;
    fabric.Control.prototype.render = function (...args) { const key = Object.keys(o.controls).find(k => o.controls[k] === this); if (key) drawn.push(key); return render.apply(this, args); };
    try { canvas.discardActiveObject(); canvas.setActiveObject(o); canvas.renderAll(); } finally { fabric.Control.prototype.render = render; }
    return drawn.sort().join();
  };
  assert('A label shows only the handles across its band (drawn and grabbed): no length handles, corners or rotation',
    drawnHandles(ko) === 'mb,mt' && ['mt', 'mb'].every(k => ko.isControlVisible(k)) && ['ml', 'mr', 'tl', 'tr', 'bl', 'br', 'mtr'].every(k => !ko.isControlVisible(k)), drawnHandles(ko));
  canvas.add(plain);
  assert('…a plain text box keeps all its handles', drawnHandles(plain) === 'bl,br,mb,ml,mr,mt,mtr,tl,tr', drawnHandles(plain));
  canvas.remove(plain); canvas.discardActiveObject();

  // ---- Dragging a condition label's band ----
  canvas.discardActiveObject(); await click(conditionNamed('KO'));
  const condThick = thick(conditionNamed('KO')), nameThick = thick(names()[0]);
  let before = steps();
  await dragOuterHandle(conditionNamed('KO'), -60, 0);
  const wider = thick(conditionNamed('KO'));
  assert('Dragging the KO label\'s outer handle makes its band wider, in one History step', wider > condThick + 40 && steps() === before + 1, `${condThick} → ${wider}`);
  assert('…the Control label (the other row\'s) takes the same width; the channel labels keep their height',
    near(thick(conditionNamed('Control')), wider, 1) && conditionNamed('Control').mfcSideLabel.size === conditionNamed('KO').mfcSideLabel.size && names().every(n => near(thick(n), nameThick, 1)), thicknesses());
  assert('…both stay against their rows, as long as them', !allPlaced().length, allPlaced().join('; '));
  // Thinner, down to the text: never thinner than its text.
  await dragOuterHandle(conditionNamed('Control'), wider - 4, 0);
  const textThick = conditionNamed('Control')._mfcTextHeight;
  assert('Dragged thinner than its text: the band stops at the text, for both rows', near(thick(conditionNamed('Control')), Math.round(textThick), 1.5) && near(thick(conditionNamed('KO')), thick(conditionNamed('Control')), 1) && !allPlaced().length, thicknesses());
  await MFC.undo(); await frame();
  assert('Undo gives both rows the wider band again', near(thick(conditionNamed('KO')), wider, 1) && near(thick(conditionNamed('Control')), wider, 1), thicknesses());

  // ---- Dragging a channel label's band ----
  canvas.discardActiveObject(); await click(names()[0]);
  before = steps();
  await dragOuterHandle(names()[0], 0, -30);
  const taller = thick(names()[0]);
  assert('Dragging a channel label\'s top handle makes it taller; the other channel labels take the same height, in one History step',
    taller > nameThick + 20 && names().every(n => near(thick(n), taller, 1)) && steps() === before + 1, thicknesses());
  assert('…the condition labels keep their width, and every label stays in place', conditions().every(c => near(thick(c), wider, 1)) && !allPlaced().length, `${thicknesses()} | ${allPlaced().join('; ')}`);

  // ---- The H field ----
  canvas.discardActiveObject(); await click(conditionNamed('Control')); await frame();
  assert('With a label selected, W (its length, set by its panels) is greyed out; H (its thickness) can be typed', $('obj-width').disabled && !$('obj-height').disabled && near(parseFloat($('obj-height').value), wider, 1), `${$('obj-width').disabled} ${$('obj-height').value}`);
  before = steps();
  setField('obj-height', 150); await frame();
  assert('Typing 150 in H gives both condition labels a 150 px band, in one History step; the channel labels keep theirs',
    near(thick(conditionNamed('Control')), 150, 1) && near(thick(conditionNamed('KO')), 150, 1) && names().every(n => near(thick(n), taller, 1)) && steps() === before + 1 && !allPlaced().length, thicknesses());
  await click(images()[0]); await frame();
  assert('…a panel selected: W is back', !$('obj-width').disabled);

  // ---- Labels made by another Add labels are not linked ----
  select(K()); MFC.setTool('legend'); await frame();
  $('label-condition').click(); await frame(); // channel labels only, for the KO row
  choose('side-name-scope-every'); $('labels-add').click(); await frame();
  const koNames = names().filter(n => K().some(p => p.mfcId === n.mfcSideLabel.for)), cNames = names().filter(n => C().some(p => p.mfcId === n.mfcSideLabel.for));
  assert('Channel labels added later for the KO row are a set of their own', koNames.length === 3 && koNames.every(n => n.mfcSideLabel.set && n.mfcSideLabel.set !== nameSet) && cNames.every(n => n.mfcSideLabel.set === nameSet));
  const koThick = thick(koNames[0]);
  canvas.discardActiveObject(); MFC.setTool('select'); await click(cNames[0]);
  setField('obj-height', 90); await frame();
  assert('…resizing a top-row channel label changes the top row\'s only, not the KO row\'s', cNames.every(n => near(thick(n), 90, 1)) && koNames.every(n => near(thick(n), koThick, 1)) && !allPlaced().length, thicknesses());
  $('label-condition').click(); await frame();

  // ---- Exports ----
  canvas.discardActiveObject();
  const page = MFC.pageBounds(0), control = conditionNamed('Control'), cb = labelBox(control);
  const tiffOut = await MFC_EXPORT.buildTIFF({ page: 0 }), tbuf = await tiffOut.blob.arrayBuffer(), ifds = UTIF.decode(tbuf);
  UTIF.decodeImage(tbuf, ifds[0]);
  const rgba = UTIF.toRGBA8(ifds[0]), W = ifds[0].width;
  const px = (x, y) => { const i = (Math.round(y - page.top) * W + Math.round(x - page.left)) * 4; return [rgba[i], rgba[i + 1], rgba[i + 2]]; };
  const darkAt = (x0, x1, y) => { for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) if (px(x, y).every(v => v < 110)) return true; return false; };
  assert('TIFF export: the Control label\'s box is 150 px wide: its border at its outer edge, white inside',
    darkAt(cb.left - 1, cb.left + 3, cb.top + 10) && px(cb.left + 15, cb.top + 10).every(v => v > 215), `${cb.left} ${px(cb.left + 1, cb.top + 10)}`);
  const svg = (await MFC_EXPORT.buildSVG()).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const koGroup = [...doc.querySelectorAll('text')].find(t => t.textContent.trim() === 'KO').closest('g');
  const bg = koGroup && [...koGroup.querySelectorAll('rect')].map(r => parseFloat(r.getAttribute('height'))).filter(Number.isFinite);
  assert('SVG export: the KO label\'s background is 150 px across its band', bg && bg.some(h => near(h, 150, 1)), JSON.stringify(bg));

  // ---- Save and reopen ----
  const snap = () => JSON.stringify(sideLabels().map(l => ({ id: l.mfcId, link: l.mfcSideLabel, box: Object.values(labelBox(l)).map(v => Math.round(v * 100) / 100) })).sort((x, y) => (x.id < y.id ? -1 : 1)));
  const saved = snap();
  const next = MFC_PROJECT.prepareSave(true, 'label-resize'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC.closeDocument();
  await MFC_PROJECT.loadProject(new File([archive], 'label-resize.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); MFC.setTool('select');
  assert('Save and reopen: the labels come back with their thicknesses and sets', snap() === saved, `${snap()} vs ${saved}`);
  assert('…the reopened labels still show only the handles across their band', drawnHandles(conditionNamed('KO')) === 'mb,mt', drawnHandles(conditionNamed('KO')));
  canvas.discardActiveObject();
  await click(conditionNamed('KO')); setField('obj-height', 120); await frame();
  assert('…and resizing one still resizes the other row\'s', near(thick(conditionNamed('Control')), 120, 1) && near(thick(conditionNamed('KO')), 120, 1) && !allPlaced().length, thicknesses());

  // ---- Paste ----
  select([...C(), ...K(), ...sideLabels()]); MFC.copySelection(); await MFC.pasteSelection(); await MFC_TIFF.whenIdle(); await frame();
  const pasted = conditions().filter(c => !c.mfcSideLabel.for.some(id => ids0.includes(id)));
  assert('Pasted panels and labels: the pasted condition labels are a set of their own, apart from the originals',
    pasted.length === 2 && pasted[0].mfcSideLabel.set === pasted[1].mfcSideLabel.set && pasted[0].mfcSideLabel.set !== conditionNamed('KO').mfcSideLabel.set, report());
  canvas.discardActiveObject(); await click(pasted[0]); setField('obj-height', 70); await frame();
  assert('…resizing a pasted one resizes the other pasted one only', near(thick(pasted[1]), 70, 1) && near(thick(conditionNamed('KO')), 120, 1) && near(thick(conditionNamed('Control')), 120, 1), thicknesses());

  // ---- A project saved before: labels resized one by one ----
  await MFC.closeDocument();
  const bytes = await (await fetch('tests/compat/v0.1.88-per-row-labels/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([bytes], 'project.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); MFC.setTool('select');
  const oldKO = thick(conditionNamed('KO'));
  assert('The fixture saved by 0.1.88 opens unchanged, its labels with no set', conditions().length === 2 && sideLabels().every(l => l.mfcSideLabel.set === undefined) && !allPlaced().length);
  await click(conditionNamed('Control')); setField('obj-height', 140); await frame();
  assert('…resizing its Control label changes that label only', near(thick(conditionNamed('Control')), 140, 1) && near(thick(conditionNamed('KO')), oldKO, 1) && !allPlaced().length, thicknesses());

  // ---- The fixture saved by 0.1.89 ----
  await MFC.closeDocument();
  const setBytes = await (await fetch('tests/compat/v0.1.89-label-sets/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([setBytes], 'project.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); MFC.setTool('select');
  assert('The fixture v0.1.89-label-sets opens with both condition labels 120 px wide, in place, each label with its set',
    conditions().length === 2 && conditions().every(c => near(thick(c), 120, 1) && c.mfcSideLabel.set === conditions()[0].mfcSideLabel.set) && names().every(n => n.mfcSideLabel.set && n.mfcSideLabel.set !== conditions()[0].mfcSideLabel.set) && !allPlaced().length, thicknesses());
  await click(conditionNamed('Control')); setField('obj-height', 80); await frame();
  assert('…resizing its Control label resizes KO too, not the channel labels', conditions().every(c => near(thick(c), 80, 1)) && names().every(n => !near(thick(n), 80, 1)) && !allPlaced().length, thicknesses());
  return checks;
}
