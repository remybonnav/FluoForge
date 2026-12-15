/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T10: seeing which images are linked. On the reference figure (a quick figure, and img1 with its
   inset img3), plus a comparison group of three images (the raster image and two pasted copies):
   - selecting any panel of a group highlights exactly its group: an amber dashed outline drawn over the
     canvas around the other members, and a chain badge on every member whose tooltip names the group;
   - the Layers panel names each group; an unlinked object highlights nothing;
   - Link and Unlink say what they will do in their tooltips; unlinking one panel removes only it;
   - the badge passes the mouse on to the canvas, follows the four themes, and nothing is added to the
     figure or its export.
   P5-T8: telling groups apart. The colours are colour-blind-safe, seen on white and dark pages and unlike the
   selection's blue; two groups shown get two colours (outlines and badges) and numbers, whatever the order of
   selection; a group keeps its colour while shown; one group alone looks as before (amber, no number); the Layers
   panel shows the same number and colour; an image in two groups gets two badges and two outlines; four themes. */
async function runLinkedPanelsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = () => MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const LP = await import(new URL('js/ui/linked-panels.js', document.baseURI).href);
  const LY = await import(new URL('js/ui/layers.js', document.baseURI).href);
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const byId = id => canvas().getObjects().find(o => o.mfcId === id);
  const images = () => canvas().getObjects().filter(o => o.mfcType === 'mfcImage');
  const select = async (...objs) => {
    canvas().discardActiveObject();
    if (objs.length === 1) canvas().setActiveObject(objs[0]);
    else if (objs.length) canvas().setActiveObject(new fabric.ActiveSelection(objs, { canvas: canvas() }));
    canvas().fire('selection:created', { selected: objs }); canvas().renderAll(); await frame();
  };
  const ids = set => [...set].map(o => o.mfcId).sort().join();
  const badges = () => [...document.querySelectorAll('.link-badges .link-badge')];
  const theme = async name => { document.querySelector(`[data-theme-value="${name}"]`).click(); await frame(); }; // View ▸ Theme
  const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const savedTheme = document.documentElement.dataset.theme;

  try {
    const bytes = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([bytes], 'reference.mfcproj.zip'));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC_TIFF.whenIdle();
    MFC.setTool('select');
    // A quick figure of img1 (which keeps its inset img3).
    const M = await import(new URL('js/image/montage.js', document.baseURI).href);
    await select(byId('img1')); M.quickFigure([byId('img1')]); await MFC_TIFF.whenIdle(); await frame();

    // ---- a comparison group of three ----
    const raster = images().find(o => /raster/.test(o.mfcFileName || '') && !o.mfcMontageGroup && !o.mfcIsInset);
    assert('Setting up: the reference figure has a raster image', !!raster);
    await select(raster); MFC.copySelection(); await MFC.pasteSelection(); const c1 = canvas().getActiveObject();
    await select(raster); MFC.copySelection(); await MFC.pasteSelection(); const c2 = canvas().getActiveObject();
    c1.set({ left: raster.left + 30, top: raster.top + 260 }); c2.set({ left: raster.left + 330, top: raster.top + 260 }); c1.setCoords(); c2.setCoords();
    await select(raster, c1, c2); MFC.refreshSelectionBar();
    assert('Before linking, Link says which images it will link and whose settings they take', /^Link reference-raster\.png, reference-raster\.png, reference-raster\.png as Comparison group \d+: they take the range, LUT and gamma of reference-raster\.png/.test($('obj-link-compare').title), $('obj-link-compare').title);
    const objectsBefore = canvas().getObjects().length;
    $('obj-link-compare').click(); await frame();
    const group = raster.mfcCompareGroup;
    assert('Setting up: Link makes them a comparison group', Number.isInteger(group) && c1.mfcCompareGroup === group && c2.mfcCompareGroup === group);

    // ---- selecting a member highlights exactly its group ----
    await select(c1);
    let h = LP.linkedHighlight();
    assert('Selecting one member of a comparison group highlights exactly its three images', ids(h.members) === ids(new Set([raster, c1, c2])) && h.groups.length === 1 && h.groups[0].name === 'Comparison group ' + group, ids(h.members));
    assert('…each with a chain badge whose tooltip names the group', badges().length === 3 && badges().every(b => b.title.includes(`Comparison group ${group} (3 images)`) && b.getAttribute('role') === 'img' && b.getAttribute('aria-label') === b.title), badges().map(b => b.title).join(' | '));
    const inside = (b, o) => { const r = b.getBoundingClientRect(), u = canvas().upperCanvasEl.getBoundingClientRect(), k = u.width / canvas().getWidth(), v = canvas().viewportTransform, x = o.getBoundingRect(true, true);
      const L = u.left + (x.left * v[0] + v[4]) * k, T = u.top + (x.top * v[3] + v[5]) * k, R = L + x.width * v[0] * k, B = T + x.height * v[3] * k; return r.left >= L - 1 && r.right <= R + 1 && r.top >= T - 1 && r.bottom <= B + 1; };
    assert('…placed in its top-right corner', badges().every(b => inside(b, byId(b.dataset.id))) && badges().every(b => { const o = byId(b.dataset.id), r = b.getBoundingClientRect(), u = canvas().upperCanvasEl.getBoundingClientRect(); return r.left > u.left + (o.getBoundingRect().left + o.getBoundingRect().width / 2); }));
    // The outline: amber pixels just outside c2's top edge on the canvas (it is not selected), brought into view.
    { const b = c2.getBoundingRect(true, true); Z.scrollToAnchor({ doc: { x: b.left + b.width / 2, y: b.top }, view: { x: canvas().getWidth() / 2, y: canvas().getHeight() / 2 } }); canvas().renderAll(); }
    const ctx = canvas().getContext(), v = canvas().viewportTransform, bb = c2.getBoundingRect(true, true), ratio = canvas().lowerCanvasEl.width / canvas().getWidth();
    // An amber hue (red high, blue well below it) on the line just above the edge; it is anti-aliased, so a few rows are read.
    const amber = [...Array(20).keys()].some(i => [-1, 0, 1].some(dy => { const x = (bb.left + bb.width * (i + 0.5) / 20) * v[0] + v[4], y = (bb.top - 3 / v[0]) * v[3] + v[5] + dy;
      const p = ctx.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data; return p[0] > 220 && p[0] - p[2] > 90 && p[1] < 215; }));

    const probe = (() => { const x = (bb.left + bb.width / 2) * v[0] + v[4], y = (bb.top - 3 / v[0]) * v[3] + v[5]; return { x, y, w: canvas().getWidth(), h: canvas().getHeight(), ratio, vpt: v.slice(), bb, px: [...ctx.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data] }; })();
    assert('…and the other members get an amber dashed outline on the canvas', amber, JSON.stringify(probe));

    // PI-T10b: several linked images selected together keep their badges in their own corners (inside a
    // selection of several, an image's own bounding box is relative to the selection, not the page).
    const pageBoxes = new Map([raster, c1, c2].map(o => [o.mfcId, o.getBoundingRect(true, true)])); // taken while none is in a selection
    const insideBox = (b, x) => { const r = b.getBoundingClientRect(), u = canvas().upperCanvasEl.getBoundingClientRect(), k = u.width / canvas().getWidth(), vt = canvas().viewportTransform;
      const L = u.left + (x.left * vt[0] + vt[4]) * k, T = u.top + (x.top * vt[3] + vt[5]) * k, R = L + x.width * vt[0] * k, B = T + x.height * vt[3] * k;
      return r.left >= L - 1 && r.right <= R + 1 && r.top >= T - 1 && r.bottom <= B + 1 && r.left > (L + R) / 2 && r.top < (T + B) / 2; };
    for (const chosen of [[c1, c2], [raster, c1, c2]]) {
      await select(...chosen);
      assert(`${chosen.length} linked images selected together: every badge is in the top-right corner of its own image`,
        badges().length === 3 && badges().every(b => insideBox(b, pageBoxes.get(b.dataset.id))),
        badges().map(b => `${b.dataset.id} at ${b.style.left},${b.style.top}`).join(' | '));
    }
    await select(raster, c1);
    const outlined = (() => { const bb2 = pageBoxes.get(c2.mfcId), vt = canvas().viewportTransform, r2 = canvas().lowerCanvasEl.width / canvas().getWidth();
      return [...Array(20).keys()].some(i => [-1, 0, 1].some(dy => { const x = (bb2.left + bb2.width * (i + 0.5) / 20) * vt[0] + vt[4], y = (bb2.top - 3 / vt[0]) * vt[3] + vt[5] + dy;
        const p = ctx.getImageData(Math.round(x * r2), Math.round(y * r2), 1, 1).data; return p[0] > 220 && p[0] - p[2] > 90 && p[1] < 215; })); })();
    assert('…and the member left out of the selection is still outlined at its place', outlined);

    // ---- a quick figure and insets ----
    // The quick figure (a series montage is linked the same way: views of one image).
    const montage = images().find(o => o.mfcMontageGroup);
    assert('Setting up: a quick figure of img1', !!montage);
    const row = images().filter(o => o.mfcMontageGroup === montage.mfcMontageGroup);
    const kindName = row.some(o => o.mfcSeries && typeof o.mfcSeries === 'object') ? 'Series montage of ' : 'Quick figure of ';
    await select(row[row.length - 1]);
    h = LP.linkedHighlight();
    assert('Selecting a montage panel highlights exactly its row', row.length >= 2 && ids(h.members) === ids(new Set(row)) && h.groups.some(g => g.name.startsWith(kindName)), `${ids(h.members)} / ${h.groups.map(g => g.name)}`);
    assert('…its badges name the montage', badges().length === row.length && badges().every(b => b.title.includes(kindName)), badges().map(b => b.title).join(' | '));
    const inset = byId('img3'), source = byId('img1'), contour = byId(inset.mfcInsetContourId);
    await select(inset);
    h = LP.linkedHighlight();
    assert('Selecting an inset highlights exactly its source image and itself', ids(h.members) === ids(new Set([source, inset])) && h.groups.length === 1 && h.groups[0].name === 'Insets of ' + MFC.getRegistry().img1.rawImage.fileName, `${ids(h.members)} ${h.groups.map(g => g.name)}`);
    await select(contour);
    assert('…and so does its outline on the source image', ids(LP.linkedHighlight().members) === ids(new Set([source, inset])));
    await select(source);
    assert('Selecting the source image highlights its insets too', LP.linkedHighlight().members.has(inset) && LP.linkedHighlight().groups.some(g => g.kind === 'insets'));
    const text = canvas().getObjects().find(o => o.type === 'textbox' && !o.mfcMontageGroup);
    await select(text);
    assert('An unlinked object highlights nothing and shows no badge', LP.linkedHighlight().members.size === 0 && badges().length === 0);
    canvas().discardActiveObject(); canvas().renderAll(); await frame();
    assert('Nothing selected: no badge', badges().length === 0);

    // ---- Layers names the groups ----
    MFC.refreshLayersPanel(); await frame();
    const rowOf = o => [...document.querySelectorAll('#layers-list .layer-row')].find(r => r.querySelector('.layer-name').textContent === LY.layerLabel(o) && r.dataset.id === o.mfcId) ||
      [...document.querySelectorAll('#layers-list .layer-row')].find(r => r.querySelector('.layer-name').textContent === LY.layerLabel(o));
    const chainTitles = o => [...(rowOf(o)?.querySelectorAll('.layer-chain') || [])].map(c => c.title).join(' | ');
    assert('The Layers panel names the comparison group, the montage and the insets', /Comparison group \d+ \(3 images\)/.test(chainTitles(c2)) && chainTitles(row[1]).includes(kindName) && /Insets of .+ \(2 images\)/.test(chainTitles(inset)),
      [chainTitles(c2), chainTitles(row[1]), chainTitles(inset)].join(' // '));

    // ---- Unlink says what it will do, and removes only that panel ----
    await select(c1); MFC.refreshSelectionBar();
    assert('Unlink says which image leaves which group, and which stay linked', $('obj-unlink-compare').title === `Unlink: take reference-raster.png out of Comparison group ${group} (reference-raster.png, reference-raster.png stay linked).`, $('obj-unlink-compare').title);
    await select(row[0]); MFC.refreshSelectionBar();
    assert('On a montage panel it says those links stay', /none of the selected images is in a comparison group\. Quick-figure and series panels stay linked/.test($('obj-unlink-compare').title), $('obj-unlink-compare').title);
    await select(c1); MFC.refreshSelectionBar();
    $('obj-unlink-compare').click(); await frame();
    await select(raster);
    assert('After unlinking one panel, its former group highlights only the two left', ids(LP.linkedHighlight().members) === ids(new Set([raster, c2])) && badges().length === 2, ids(LP.linkedHighlight().members));
    await select(c1);
    assert('…and the unlinked panel highlights nothing', LP.linkedHighlight().members.size === 0 && badges().length === 0);
    await select(c2); MFC.refreshSelectionBar();
    assert('Unlinking the last pair says the group ends', /\(the group ends\)/.test($('obj-unlink-compare').title), $('obj-unlink-compare').title);

    // ---- the badge passes the mouse on to the canvas ----
    await select(raster);
    let downs = 0; const count = () => downs++; canvas().on('mouse:down', count);
    const badge = badges().find(b => b.dataset.id === c2.mfcId), r = badge.getBoundingClientRect();
    badge.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: r.left + 10, clientY: r.top + 10 }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: r.left + 10, clientY: r.top + 10 })); await frame();
    canvas().off('mouse:down', count);
    assert('A click on a badge reaches the canvas (it selects the image under it)', downs === 1 && canvas().getActiveObject() === c2, `${downs} ${canvas().getActiveObject() && canvas().getActiveObject().mfcId}`);

    // ---- four themes ----
    for (const name of ['light', 'sage', 'dark', 'slate']) {
      await theme(name); await select(raster);
      const cs = getComputedStyle(badges()[0]);
      assert(`Theme ${name}: the badge is drawn in the theme's colours, readable`, cs.display !== 'none' && contrast(cs.color, cs.backgroundColor) >= 4.5 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)', `${cs.color} on ${cs.backgroundColor}`);
    }

    // ================= P5-T8: a colour (and, with several groups, a number) per group =================
    const PALETTE = LP.LINK_COLOURS.map(c => c.value);
    const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const css = hex => `rgb(${hexRgb(hex).join(', ')})`;
    // The palette: amber first; seen on white and dark pages; apart from each other and from the selection's blues
    // in normal vision and with deuteranopia, protanopia and tritanopia (Machado 2009, severity 1; CIELAB ΔE).
    const linear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const MACHADO = { normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
      protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
      tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]] };
    const lab = ([r, g, b]) => { const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089;
      const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]; };
    const seen = (hex, m) => lab(MACHADO[m].map(row => Math.min(1, Math.max(0, row.reduce((sum, k, j) => sum + k * linear(hexRgb(hex)[j]), 0)))));
    const SELECTION = ['#5b8cff', '#b2ccff']; // the contained-selection border and Fabric's selection border
    let closest = Infinity, pair = '';
    for (const m of Object.keys(MACHADO)) { const all = [...PALETTE, ...SELECTION];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { if (j >= PALETTE.length && i >= PALETTE.length) continue;
        const d = Math.hypot(...seen(all[i], m).map((x, k) => x - seen(all[j], m)[k])); if (d < closest) { closest = d; pair = `${all[i]}/${all[j]} ${m}`; } } }
    const lumHex = hex => contrast(css(hex), 'rgb(0, 0, 0)');
    assert('The group colours: amber first, four colours, seen on white and dark pages (contrast at least 2:1 with white and with black)',
      PALETTE[0] === LP.LINK_OUTLINE && PALETTE.length === 4 && PALETTE.every(hex => contrast(css(hex), 'rgb(255, 255, 255)') >= 2 && lumHex(hex) >= 2), PALETTE.join());
    assert('…told apart from each other and from the selection\'s blue, also with deuteranopia, protanopia and tritanopia (ΔE at least 15)', closest >= 15, `${closest.toFixed(1)} ${pair}`);

    const badgeInfo = () => badges().map(b => ({ id: b.dataset.id, group: b.dataset.group || '', colour: b.style.borderColor, tag: b.querySelector('.link-tag')?.textContent || '', title: b.title, box: b.getBoundingClientRect() }));
    /** Whether a dashed outline `pad` screen px outside o's box is drawn in the colour `hex`. The outlines' drawing calls
        are recorded during one render (the canvas paints only the part in view, P4-T5, so its pixels are not read). */
    const outlineAt = (o, pad, hex) => {
      const drawn = [], own = ctx.strokeRect;
      ctx.strokeRect = function (x, y, w, h) { drawn.push({ c: String(this.strokeStyle).toLowerCase(), x, y, w, h }); return own.call(this, x, y, w, h); };
      try { canvas().renderAll(); } finally { delete ctx.strokeRect; if (ctx.strokeRect !== own) ctx.strokeRect = own; }
      const b = o.getBoundingRect(true, true), p = pad / canvas().viewportTransform[0], near = (a, z) => Math.abs(a - z) < 0.5;
      return drawn.some(d => d.c === hex && near(d.x, b.left - p) && near(d.y, b.top - p) && near(d.w, b.width + 2 * p) && near(d.h, b.height + 2 * p));
    };
    const fresh = async () => { canvas().discardActiveObject(); canvas().renderAll(); await frame(); };
    const [AMBER, GREEN] = PALETTE;
    // A quick-figure panel other than img1 (img1 also has its inset) and another one of the row, to see its outline.
    const panel = row.find(o => o !== source), other = row.find(o => o !== source && o !== panel) || source;
    await theme('light');
    const twoGroups = async (...chosen) => {
      await fresh(); await select(...chosen);
      const info = badgeInfo(), cmp = info.filter(b => b.group === 'comparison:' + group), mtg = info.filter(b => b.group === 'montage:' + montage.mfcMontageGroup);
      return { info, ok: cmp.length === 2 && mtg.length === row.length && cmp.length + mtg.length === info.length &&
        cmp.every(b => b.colour === css(AMBER) && b.tag === '1' && b.title.endsWith(', group 1, outlined in amber')) &&
        mtg.every(b => b.colour === css(GREEN) && b.tag === '2' && b.title.endsWith(', group 2, outlined in green')) };
    };
    let two = await twoGroups(c2, panel);
    assert('Two images of two groups selected (a comparison group and a quick figure): each group\'s badges in its own colour with its number (1 amber, 2 green), named in the tooltip',
      two.ok, JSON.stringify(two.info.map(b => [b.group, b.colour, b.tag, b.title.slice(-30)])));
    assert('…and each group\'s other images outlined in its colour (the raster image amber, a quick-figure panel green)',
      outlineAt(raster, 3, AMBER) && !outlineAt(raster, 3, GREEN) && outlineAt(other, 3, GREEN) && !outlineAt(other, 3, AMBER));
    two = await twoGroups(panel, c2);
    assert('…the same colours and numbers when selected in the other order (by group, not by the order of selection)', two.ok, JSON.stringify(two.info.map(b => [b.group, b.colour, b.tag])));
    // c2 leaves the selection (as a Shift+click takes it out: the selection is updated, never cleared); the quick figure stays shown.
    canvas().setActiveObject(panel); canvas().renderAll(); await frame();
    let info = badgeInfo();
    assert('A group keeps its colour while it is shown; alone, its badges carry no number', info.length === row.length && info.every(b => b.colour === css(GREEN) && !b.tag && !/group \d, outlined/.test(b.title)), JSON.stringify(info.map(b => [b.colour, b.tag])));
    await fresh(); await select(panel);
    info = badgeInfo();
    assert('One group selected looks as before: amber badges without a number, an amber outline, the tooltip as before',
      info.length === row.length && info.every(b => b.colour === css(AMBER) && !b.tag && b.title.endsWith(`(${row.length} images)`)) && outlineAt(other, 3, AMBER), JSON.stringify(info.map(b => [b.colour, b.tag, b.title])));

    // The Layers panel: the same number in the same colour, while two groups are shown.
    await twoGroups(c2, panel); MFC.refreshLayersPanel(); await frame();
    const tagsOf = o => [...(rowOf(o)?.querySelectorAll('.link-tag') || [])].map(t => t.textContent + ':' + t.style.backgroundColor + ':' + (t.previousElementSibling?.title || ''));
    const layerCmp = tagsOf(raster), layerMtg = tagsOf(other);
    assert('The Layers panel shows each group\'s number in its colour after its chain, and names it',
      layerCmp.length === 1 && layerCmp[0].startsWith('1:' + css(AMBER) + ':') && /Comparison group \d+ .*, group 1, outlined in amber$/.test(layerCmp[0]) &&
      layerMtg.length === 1 && layerMtg[0].startsWith('2:' + css(GREEN) + ':') && /, group 2, outlined in green$/.test(layerMtg[0]), JSON.stringify({ layerCmp, layerMtg }));
    await fresh(); MFC.refreshLayersPanel(); await frame();
    assert('…and no number with nothing selected (the Layers panel as before)', !document.querySelector('#layers-list .link-tag'));

    // An image in two groups: img1 (with its inset img3) linked to c1 in a new comparison group.
    await select(source, c1); MFC.refreshSelectionBar(); $('obj-link-compare').click(); await frame();
    const both = source.mfcCompareGroup;
    assert('Setting up: img1 is in a comparison group and has an inset', Number.isInteger(both) && both !== group && c1.mfcCompareGroup === both);
    await fresh(); await select(c1, inset);
    const mine = badgeInfo().filter(b => b.id === source.mfcId).sort((a, b) => b.box.left - a.box.left);
    const apart = mine.length === 2 && (mine[0].box.left >= mine[1].box.right || mine[1].box.left >= mine[0].box.right);
    assert('An image in two groups gets two badges, one per group, side by side in its top-right corner, in two colours with their numbers',
      apart && mine[0].group === 'comparison:' + both && mine[0].colour === css(AMBER) && mine[0].tag === '1' && mine[1].group === 'insets:' + source.mfcId && mine[1].colour === css(GREEN) && mine[1].tag === '2' &&
      mine.every(b => inside(badges().find(x => x.dataset.group === b.group && x.dataset.id === b.id), source)), JSON.stringify(mine.map(b => [b.group, b.colour, b.tag, Math.round(b.box.left), Math.round(b.box.right)])));
    assert('…and two outlines, one in each colour (amber inside, green outside)', outlineAt(source, 3, AMBER) && outlineAt(source, 7, GREEN) && !outlineAt(source, 7, AMBER));

    // Four themes: the number reads on its colour (black text), and the badge keeps its group's ring.
    for (const name of ['light', 'sage', 'dark', 'slate']) {
      await theme(name); await twoGroups(c2, panel);
      const tags = [...document.querySelectorAll('.link-badges .link-tag')].map(t => { const cs = getComputedStyle(t); return { c: cs.color, bg: cs.backgroundColor, size: t.getBoundingClientRect().height, ratio: contrast(cs.color, cs.backgroundColor) }; });
      const rings = badges().map(b => getComputedStyle(b).borderTopColor);
      assert(`Theme ${name}: every group number reads on its colour (at least 4.5:1) and each badge keeps its group's ring`,
        tags.length === badges().length && tags.every(t => t.ratio >= 4.5 && t.size >= 12) && rings.every(c => [css(AMBER), css(GREEN)].includes(c)), JSON.stringify({ tags: tags.slice(0, 3), rings }));
    }

    // ---- not part of the figure ----
    assert('Nothing is added to the figure: the same objects, none saved with a badge or outline', canvas().getObjects().length === objectsBefore && !MFC_PROJECT.captureState().objects.some(o => /link-badge|linked/i.test(o.type || '')));
    const svg = (await MFC_EXPORT.buildSVG()).svg;
    assert('…nor to the SVG export', LP.LINK_COLOURS.every(c => !svg.toLowerCase().includes(c.value)) && !/link-badge|link-tag/.test(svg));
  } finally {
    await theme(savedTheme);
    canvas().discardActiveObject(); canvas().requestRenderAll();
  }
  return checks;
}
