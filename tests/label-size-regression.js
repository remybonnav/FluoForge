/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T5: labels and headers made together have one text size.
   - The headers of one quick figure share one size, the size the longest one fits (a short name is no
     larger than a long one beside it), also when the row is laid out again (a crop).
   - The channel labels added together (one Add labels) share one size, the largest that fits all of them;
     the condition label has its own size, found the same way.
   - Labels added later, on other panels, keep their own size until matched: Match size (Text panel) gives
     the selected labels the smallest of their sizes in one History step (Undo takes it back); typing a size
     still works.
   - A project saved before (tests/compat/v0.1.86-label-sizes, 0.1.86) keeps its sizes when opened. */
async function runLabelSizeRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), reg = MFC.getRegistry(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const steps = () => MFC.getHistory().index;
  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const labels = () => canvas.getObjects().filter(o => o.type === 'textbox' && o.mfcSideLabel);
  const select = list => { canvas.discardActiveObject(); canvas.setActiveObject(list.length > 1 ? new fabric.ActiveSelection(list, { canvas }) : list[0]); canvas.fire('selection:created', { selected: list }); };
  const M = await import(new URL('js/image/montage.js', document.baseURI).href);
  const SL = await import(new URL('js/tools/side-labels.js', document.baseURI).href);
  const S = await import(new URL('js/layout/side-labels-model.js', document.baseURI).href);
  const { getPreference } = await import(new URL('js/core/preferences.js', document.baseURI).href);
  const width = (box, size) => new fabric.Text(box.text || ' ', { fontFamily: box.fontFamily, fontSize: size, fontWeight: box.fontWeight, fontStyle: box.fontStyle }).width;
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
  const options = extra => ({ ...SL.sideLabelOptions, layout: 'custom', nameOn: true, labelOn: true, nameSide: 'top', nameBand: 'none', nameTurn: false, labelSide: 'left',
    labelText: 'Control', labelFill: 'none', labelBorder: false, labelTurn: true, nameScope: 'every', gapMm: 0.5, ...extra });

  await MFC_PROJECT.createProject({ name: 'Label sizes', width: 12, height: 12, unit: 'cm', dpi: 300 });
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC.importFiles(['qf.tif', 'a.tif', 'b.tif', 'c.tif', 'e.tif', 'f.tif'].map(n => tiff(n))); await MFC_TIFF.whenIdle(); await document.fonts.ready;
  const [qf, a, b, c, e, f] = images();
  const base = Math.max(1, getPreference('text.fontSize'));
  // Where each image goes and how wide it is: a, b and c in one row (c narrow), e and f lower down.
  const spots = [[150, 120, 90], [150, 600, 160], [330, 600, 160], [510, 600, 70], [150, 1000, 200], [370, 1000, 200]];
  images().forEach((img, i) => { const k = spots[i][2] / img.width; img.set({ left: spots[i][0], top: spots[i][1], scaleX: k, scaleY: k }); img.setCoords();
    const ch = reg[img.mfcId].rawImage.channels; Object.assign(ch[0], { name: 'DAPI', color: 'blue', enabled: true }); Object.assign(ch[1], { name: img === qf ? 'Phalloidin' : 'GFP', color: img === qf ? 'magenta' : 'green', enabled: true }); });
  MFC.pushHistory();

  // ---- the headers of one quick figure ----
  const id = M.quickFigure([qf], { grey: false, mergeFirst: false, gapMm: 1, channels: null, merges: null })[0]; await MFC_TIFF.whenIdle(); await frame();
  let parts = M.groupParts(id), w = parts.panels[0].getScaledWidth();
  /** The size a header alone would get (the rule before P6-T5): the default, smaller when it does not fit. */
  const own = (h, wide) => { const m = width(h, base); return m > wide * 0.95 ? Math.max(4, Math.floor(base * wide * 0.95 / m)) : base; };
  const headerReport = () => parts.headers.map(h => `${h.text}: ${h.fontSize} (alone ${own(h, w)})`).join(', ');
  const longest = () => parts.headers.reduce((x, y) => (width(y, base) > width(x, base) ? y : x));
  assert('A quick figure with a long and a short channel name: DAPI, Phalloidin and DAPI + Phalloidin, one header each',
    parts.headers.map(h => h.text).sort().join() === 'DAPI,DAPI + Phalloidin,Phalloidin', headerReport());
  assert('…every header has the same size', parts.headers.every(h => h.fontSize === parts.headers[0].fontSize), headerReport());
  assert('…the size the longest one fits (it fits the panel\'s width)', parts.headers[0].fontSize === own(longest(), w) && width(longest(), parts.headers[0].fontSize) <= w * 0.95 + 0.5, headerReport());
  assert('…so a short name is no larger than the long one beside it (DAPI alone would be larger)', own(parts.headers.find(h => h.text === 'DAPI'), w) > parts.headers[0].fontSize, headerReport());
  // A crop lays the row out again (narrower panels): still one size, the one the longest fits.
  const panel = parts.panels.find(p => p.mfcMontageColumn === 0), before = { left: panel.left, top: panel.top, width: panel.getScaledWidth(), height: panel.getScaledHeight() };
  panel.set({ width: panel.width * 0.7 }); M.cropMontageLike(panel, before); MFC.pushHistory(); await MFC_TIFF.whenIdle(); await frame();
  parts = M.groupParts(id); w = parts.panels[0].getScaledWidth();
  assert('…and when the row is laid out again (a crop makes the panels narrower), still one size, the one the longest fits',
    w < before.width - 1 && parts.headers.every(h => h.fontSize === parts.headers[0].fontSize) && parts.headers[0].fontSize === own(longest(), w), headerReport());

  // ---- channel labels and condition labels added together ----
  const fit = (label, length) => S.fitFontSize(base, width(label, base), length);
  let step = steps();
  select([a, b, c]); SL.addSideLabels([a, b, c], options()); await frame();
  const first = labels(), names = first.filter(l => l.mfcSideLabel.kind === 'name'), condition = first.find(l => l.mfcSideLabel.kind === 'condition');
  const alone = names.map(l => fit(l, images().find(p => p.mfcId === l.mfcSideLabel.for).getScaledWidth()));
  const sizeReport = () => labels().map(l => `${l.mfcSideLabel.kind} ${l.text}: ${l.fontSize}, band ${l.mfcSideLabel.size}`).join('; ');
  assert('Channel labels added to three panels at once (one narrow) have the same size', names.length === 3 && names.every(l => l.fontSize === names[0].fontSize) && steps() === step + 1, sizeReport());
  assert('…the largest that fits all of them (the narrow panel\'s; the wide ones alone would be larger)', names[0].fontSize === Math.min(...alone) && Math.max(...alone) > names[0].fontSize, `${sizeReport()} / alone ${alone}`);
  assert('…the condition label has its own size, the one it fits (here the default size, larger than the names)',
    condition && condition.fontSize === fit(condition, S.lengthAlong(S.unionBox([a, b, c].map(p => p.getBoundingRect(true, true))), 'left')) && condition.fontSize === base && condition.fontSize > names[0].fontSize, sizeReport());
  assert('…each band is as thick as its own size needs', names.every(l => l.mfcSideLabel.size === S.thicknessFor(names[0].fontSize)) && condition.mfcSideLabel.size === S.thicknessFor(condition.fontSize), sizeReport());
  // A long condition text: smaller than the names, which keep theirs.
  const long = 'Wild type, untreated, 24 h after transfection with a control siRNA';
  SL.addSideLabels([a, b, c], options({ labelText: long })); await frame();
  const longCondition = labels().find(l => l.mfcSideLabel.kind === 'condition');
  assert('…and a long condition label is made smaller on its own: the channel labels keep their size',
    longCondition.text === long && longCondition.fontSize < labels().find(l => l.mfcSideLabel.kind === 'name').fontSize &&
    labels().filter(l => l.mfcSideLabel.kind === 'name').every(l => l.fontSize === names[0].fontSize), sizeReport());

  // ---- labels added later, on other panels ----
  const earlier = new Map(labels().map(l => [l.mfcId, l.fontSize]));
  SL.addSideLabels([e, f], options({ labelOn: false })); await frame();
  const later = labels().filter(l => !earlier.has(l.mfcId));
  assert('Channel labels added later to other (wider) panels get their own size',
    later.length === 2 && later.every(l => l.fontSize === later[0].fontSize) && later[0].fontSize > names[0].fontSize, sizeReport());
  assert('…and the labels added before keep theirs', labels().filter(l => earlier.has(l.mfcId)).every(l => l.fontSize === earlier.get(l.mfcId)), sizeReport());
  MFC.pushHistory(); await frame();
  assert('…also after the next History step (the labels are placed again, not resized)',
    labels().every(l => (earlier.has(l.mfcId) ? l.fontSize === earlier.get(l.mfcId) : l.fontSize === later[0].fontSize)), sizeReport());

  // ---- Match size ----
  const button = $('text-match-size');
  const oneEarlier = labels().find(l => earlier.has(l.mfcId) && l.mfcSideLabel.kind === 'name'), oneLater = later[0];
  assert('Match size is a button of the Text panel with a title, reached with the keyboard',
    button && button.tagName === 'BUTTON' && button.type === 'button' && /smallest/.test(button.title) && button.textContent.trim() === 'Match size' && button.tabIndex >= 0 &&
    !!button.closest('#panel-text'));
  select([oneLater]); MFC.refreshTextPanel(); await frame();
  assert('…not available for one label', button.disabled);
  select(later); MFC.refreshTextPanel(); await frame();
  assert('…nor for labels that already have the same size', button.disabled);
  select([oneEarlier, oneLater]); MFC.refreshTextPanel(); await frame();
  assert('…available for labels of different sizes, with the Text panel shown', !button.disabled && !$('panel-text').classList.contains('hidden'));
  const focusable = async el => { el.focus(); if (document.activeElement !== el) { await frame(); el.focus(); await frame(); } return document.activeElement === el; };
  assert('…it takes the keyboard focus', await focusable(button), document.activeElement && (document.activeElement.id || document.activeElement.tagName));
  const small = oneEarlier.fontSize, big = oneLater.fontSize, bigBand = oneLater.mfcSideLabel.size;
  step = steps();
  button.click(); await frame();
  assert('Match size gives the selected labels the smallest of their sizes, in one History step',
    oneEarlier.fontSize === small && oneLater.fontSize === small && steps() === step + 1, sizeReport());
  const active = canvas.getActiveObject();
  assert('…the band of a matched label takes the thickness of its new size, and the labels stay selected',
    oneLater.mfcSideLabel.size === S.thicknessFor(small) && active && active.type === 'activeSelection' && active.getObjects().length === 2 && button.disabled);
  assert('…the other labels keep their sizes', later[1].fontSize === big && labels().filter(l => l !== oneEarlier && earlier.has(l.mfcId)).every(l => l.fontSize === earlier.get(l.mfcId)), sizeReport());
  await MFC.undo(); await frame();
  const undone = labels().find(l => l.mfcId === oneLater.mfcId);
  assert('…Undo takes it back', undone && undone.fontSize === big && undone.mfcSideLabel.size === bigBand && steps() === step, sizeReport());
  // Typing the size still works for several labels.
  const typed = labels().filter(l => !earlier.has(l.mfcId));
  select(typed); MFC.refreshTextPanel(); await frame();
  $('text-size').value = '13'; $('text-size').dispatchEvent(new Event('change')); await frame();
  assert('Typing a size gives it to every selected label', typed.length === 2 && typed.every(l => l.fontSize === 13), sizeReport());

  // ---- a project saved before ----
  const old = await (await fetch('tests/compat/v0.1.86-label-sizes/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([old], 'label-sizes-0.1.86.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await document.fonts.ready; await frame();
  const sizes = () => canvas.getObjects().filter(o => o.type === 'textbox').map(t => `${t.mfcMontageGroup ? 'header' : t.mfcSideLabel.kind} ${t.text}: ${t.fontSize}`).sort().join('; ');
  const saved = 'condition Control: 9; header DAPI + Phalloidin: 10; header DAPI: 24; header Phalloidin: 19; name Ch1-DAPI Ch2-GFP: 9; name Ch1-DAPI Ch2-GFP: 9';
  assert('A project saved by 0.1.86 keeps its sizes: headers of 24, 19 and 10, labels of 9 (the new rule is for labels and headers made from now on)', sizes() === saved, sizes());
  MFC.pushHistory(); await frame();
  assert('…also after the next History step', sizes() === saved, sizes());
  return { checks };
}
