/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P4-T5: memory and large files.
   - A Z stack or time series decodes its planes when they are shown: at import only the first frame (all its
     slices for a projection), a single slice only its own page; the decoded pages are kept in a small cache
     (MFC_TIFF.planeCacheBytes, never less than one frame) and projections a few frames per channel. Every page
     read later from the file gives exactly the planes the file holds. The memory warning at import counts what
     the stack can keep decoded (its cache, or one frame if larger), not the whole stack.
   - Image info shows an image's memory use (and how many pages of its file are decoded now); the menu bar
     shows the total, each shared array counted once.
   - The editing canvas draws only the visible part of the scrolling area: an image on a page scrolled out of
     view is not drawn until it is scrolled to, while Copy out (toCanvasElement) still draws everything. An
     image drawn at half its preview's resolution or less is drawn from a smaller copy (createImageBitmap),
     close to the full preview drawn small; shown larger, the full preview is drawn. */
async function runMemoryRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const canvas = MFC.getCanvas();
  const I = await import(new URL('js/image/import.js', document.baseURI).href);
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const P = await import(new URL('js/core/pages.js', document.baseURI).href);
  const V = await import(new URL('js/core/view-render.js', document.baseURI).href);
  const MS = await import(new URL('js/ui/memory-status.js', document.baseURI).href);
  const II = await import(new URL('js/ui/image-info.js', document.baseURI).href);

  // Minimal uncompressed 16-bit little-endian TIFF, one IFD per page, with an ImageJ header.
  const makeTiff = (name, pages, w, h, description) => {
    const tagCount = 10, ifdSize = 2 + tagCount * 12 + 4, planeBytes = w * h * 2;
    const desc = new TextEncoder().encode(description + '\0');
    let size = 8 + desc.length;
    const layout = pages.map(() => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true);
    u8.set(desc, 8);
    pages.forEach((page, i) => {
      const { ifd, data } = layout[i]; let p = ifd; dv.setUint16(p, tagCount, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true);
        if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, h); tag(279, 4, 1, planeBytes);
      dv.setUint32(p, i + 1 < pages.length ? layout[i + 1].ifd : 0, true);
      for (let k = 0; k < w * h; k++) dv.setUint16(data + k * 2, page(k), true);
    });
    return new File([buf], name, { type: 'image/tiff' });
  };
  // 2 channels × 8 slices × 6 frames of 256 × 192 px (96 pages of 96 KB); v = 1000c + 100z + 10t + (k mod 7).
  const W = 256, H = 192, C = 2, NZ = 8, NT = 6, PAGE = W * H * 2;
  const value = (c, z, t, k) => 1000 * c + 100 * z + 10 * t + (k % 7);
  const pages = [];
  for (let t = 0; t < NT; t++) for (let z = 0; z < NZ; z++) for (let c = 0; c < C; c++) pages.push(k => value(c, z, t, k));
  const header = `ImageJ=1.54p\nimages=${C * NZ * NT}\nchannels=${C}\nslices=${NZ}\nframes=${NT}\nhyperstack=true\nmode=composite\nspacing=0.5\nunit=micron\nmin=0.0\nmax=3000.0\n`;
  const stackFile = () => makeTiff('large-stack.tif', pages, W, H, header);
  const planeIs = (plane, c, z, t) => plane && plane.length === W * H && [0, 1, 6, 777, W * H - 1].every(k => plane[k] === value(c, z, t, k));

  const savedCache = MFC_TIFF.planeCacheBytes, savedBudget = MFC_TIFF.memoryBudgetBytes, savedConfirm = window.confirm;
  try {
    // ---- At import, only the first frame is decoded ----
    let raw = await MFC_TIFF.decodeFile(stackFile());
    let store = raw.stack.store;
    assert('A projected stack decodes only its first frame at import (2 channels × 8 slices of 96 pages)',
      store.decoded === C * NZ && store.pageCount() === C * NZ && store.pageTotal === C * NZ * NT, `${store.decoded} decoded, ${store.pageCount()} kept`);
    assert('The first frame is projected from those planes', raw.zMode === 'max' && raw.channels.every((ch, c) => [0, 5, 1000].every(k => ch.data[k] === value(c, NZ - 1, 0, k))));
    assert('The whole file read at import is let go once the first frame is decoded', store.buf === null);
    raw.zMode = 'slice'; raw.zIndex = 3; raw.tIndex = 4;
    await MFC_TIFF.selectPlane(raw);
    assert('A single slice of another frame decodes only its page of each channel, read from the file',
      store.decoded === C * NZ + C && raw.channels.every((ch, c) => planeIs(ch.data, c, 3, 4)), store.decoded);
    const info = MFC_TIFF.memoryOf(raw);
    assert('Memory use counts the decoded pages kept and the planes shown', info.pagesKept === C * NZ + C && info.pageTotal === 96 &&
      info.pixels >= (C * NZ + C) * PAGE && info.pixels < (C * NZ + C) * PAGE + 4 * W * H * 4, JSON.stringify(info));
    assert('An array shared by two images is counted once', MFC_TIFF.memoryUse([{ raw }, { raw: { ...raw } }]).total === MFC_TIFF.memoryUse([{ raw }]).total);

    // ---- The cache: at most its budget, or one frame of every channel if larger ----
    MFC_TIFF.planeCacheBytes = 1;
    raw = await MFC_TIFF.decodeFile(stackFile());
    store = raw.stack.store;
    const frameBytes = C * NZ * PAGE;
    let within = true, right = true;
    for (let t = 1; t < NT; t++) {
      raw.tIndex = t; await MFC_TIFF.selectPlane(raw);
      if (store.held > Math.max(frameBytes, 1) || store.pageCount() > C * NZ) within = false;
      if (!raw.channels.every((ch, c) => [0, 3, 4000].every(k => ch.data[k] === value(c, NZ - 1, t, k)))) right = false;
    }
    assert('Going through the frames keeps one frame of decoded pages (the smallest cache allowed)', within && store.held === frameBytes, store.held);
    assert('Each frame is projected from its own planes', right);
    assert('Each frame was decoded once', store.decoded === C * NZ * NT, store.decoded);
    assert('Projections are kept a few frames per channel, not every frame', raw.stack.cache.size === 3 * C, raw.stack.cache.size);
    raw.tIndex = 5; await MFC_TIFF.selectPlane(raw);
    assert('A projection still kept costs no decoding', store.decoded === C * NZ * NT);
    raw.tIndex = 0; await MFC_TIFF.selectPlane(raw);
    assert('A frame let go is decoded again when shown, giving the same projection', store.decoded === C * NZ * (NT + 1) &&
      raw.channels.every((ch, c) => [0, 6, 9000].every(k => ch.data[k] === value(c, NZ - 1, 0, k))));
    MFC_TIFF.planeCacheBytes = savedCache;

    // ---- Every page read later from the file is exact ----
    raw = await MFC_TIFF.decodeFile(stackFile());
    let exact = true;
    for (let t = 0; t < NT; t++) for (let c = 0; c < C; c++) {
      const zs = await raw.stack.planesAt(c, t);
      for (let z = 0; z < NZ; z++) if (!planeIs(zs[z], c, z, t)) exact = false;
    }
    assert('All 96 planes, decoded page by page from the file, hold the values written', exact);
    assert('With the default cache (256 MB) they are all kept', raw.stack.store.pageCount() === 96 && raw.stack.store.decoded === 96);
    assert('planesAt gives the same array while its pages are kept', (await raw.stack.planesAt(1, 2)) === (await raw.stack.planesAt(1, 2)));

    // ---- The memory warning counts what the stack can keep decoded ----
    MFC_TIFF.planeCacheBytes = 1;
    const needed = frameBytes + W * H * 4 + PAGE * C;
    let asked = 0;
    window.confirm = () => { asked++; return true; };
    MFC_TIFF.memoryBudgetBytes = () => needed;
    await MFC_TIFF.decodeFile(stackFile());
    assert('A stack whose first frame fits opens without a warning, though the whole stack would not', asked === 0 && 96 * PAGE > needed);
    MFC_TIFF.memoryBudgetBytes = () => needed - 1;
    await MFC_TIFF.decodeFile(stackFile());
    assert('A stack whose first frame does not fit still asks first', asked === 1);
    MFC_TIFF.memoryBudgetBytes = savedBudget; window.confirm = savedConfirm; MFC_TIFF.planeCacheBytes = savedCache;

    // ---- In the editor: Image info and the total in the menu bar ----
    if (MFC.hasDocument) MFC.closeDocument();
    await MFC_PROJECT.createProject({ name: 'Memory', width: 10, height: 10, unit: 'cm', dpi: 300, pages: 3 });
    await I.importFiles([stackFile()]);
    await MFC_TIFF.whenIdle();
    const stackImg = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
    const entry = MFC.getRegistry()[stackImg.mfcId];
    const row = II.imageInfoRows(entry.rawImage, stackImg).find(r => r[0] === 'Memory');
    assert('Image info shows the image\'s memory use and how many pages of its file are decoded',
      row && /^[\d.]+ (KB|MB) \([\d.]+ MB of pixel data, [\d.]+ (KB|MB) of preview; 16 of 96 pages of the file decoded now\)$/.test(row[1]), row && row[1]);
    MS.refreshMemoryStatus();
    const status = document.getElementById('memory-status');
    assert('The menu bar shows the memory used by the figure\'s images', status.textContent === 'Images: ' + MS.formatMemory(MS.figureMemory().total) &&
      MS.figureMemory().total >= 16 * PAGE && /2 of 96|pixel data/.test(status.title), status.textContent + ' | ' + status.title);
    const before = status.textContent;
    entry.rawImage.zMode = 'slice'; entry.rawImage.tIndex = 5; await MFC_TIFF.selectPlane(entry.rawImage);
    await wait(700);
    assert('The total follows when more pages are decoded', status.textContent === 'Images: ' + MS.formatMemory(MS.figureMemory().total) && status.textContent !== before,
      before + ' → ' + status.textContent);

    // ---- Only the visible part of the canvas is drawn ----
    const blob = await (await fetch(new URL('assets/sample/fluoforge-sample-cells.tif', document.baseURI))).blob();
    await I.importFiles([new File([blob], 'page-one.tif', { type: 'image/tiff' }), new File([blob], 'page-three.tif', { type: 'image/tiff' })]);
    await MFC_TIFF.whenIdle();
    const imgs = canvas.getObjects().filter(o => o.mfcType === 'mfcImage' && o !== stackImg);
    const [onOne, onThree] = imgs;
    const p3 = P.pageBounds(2);
    onOne.set({ left: 100, top: 100 }); onOne.setCoords();
    onThree.set({ left: 100, top: p3.top + 100 }); onThree.setCoords();
    stackImg.set({ left: 700, top: 100 }); stackImg.setCoords();
    canvas.discardActiveObject();
    const drawn = new Map();
    for (const o of [onOne, onThree]) {
      drawn.set(o, 0);
      for (const name of ['drawCacheOnCanvas', 'drawObject']) {
        const base = o[name];
        o[name] = function (...args) { drawn.set(o, drawn.get(o) + 1); return base.apply(this, args); };
      }
    }
    const wrap = document.getElementById('canvas-wrap');
    Z.setZoom(1, { doc: { x: 0, y: 0 }, view: { x: 0, y: 0 } }); // page 1's corner at the view's corner
    await frame();
    drawn.set(onOne, 0); drawn.set(onThree, 0);
    canvas.renderAll();
    assert('At 100 %, an image on page 3, out of view, is not drawn; one on page 1 is (the canvas is the visible area)',
      drawn.get(onThree) === 0 && drawn.get(onOne) > 0 && canvas.lowerCanvasEl.height <= Math.ceil(wrap.clientHeight * (fabric.devicePixelRatio || 1)), `${drawn.get(onOne)} / ${drawn.get(onThree)}`);
    { const v = canvas.viewportTransform; // a copy of page 3's area, out of view: drawn whole, not culled to the view
      canvas.toCanvasElement(0.1, { left: v[4], top: p3.top * v[3] + v[5], width: p3.width * v[0], height: p3.height * v[3] }); }
    assert('Copy out (toCanvasElement) of a part out of view still draws it', drawn.get(onThree) > 0);
    drawn.set(onThree, 0);
    Z.scrollToAnchor({ doc: { x: 100, y: p3.top + 100 }, view: { x: 20, y: 20 } });
    await frame(); await frame();
    assert('Scrolled to page 3, its image is drawn', drawn.get(onThree) > 0);

    // ---- Zoomed out: images drawn from a smaller copy of their preview ----
    const element = onOne.getElement(), made = V.viewStats.reducedMade;
    Z.setZoom(0.08);
    canvas.renderAll();
    for (let i = 0; i < 100 && V.viewStats.reducedMade === made; i++) await wait(20);
    const reducedDrawn = V.viewStats.reducedDrawn;
    onOne.dirty = true; canvas.renderAll();
    const copy = element.mfcReduced && element.mfcReduced.bitmap;
    assert('Zoomed out (8 %), an image is drawn from a smaller copy of its preview, made with createImageBitmap',
      copy && V.viewStats.reducedDrawn > reducedDrawn && copy.width <= element.width / 2 && copy.width >= element.width * 0.08 * onOne.scaleX * 0.99,
      copy ? `${copy.width} of ${element.width} px` : 'no copy');
    assert('The smaller copy is counted in the image\'s memory', MFC_TIFF.memoryOf(MFC.getRegistry()[onOne.mfcId].rawImage, element).preview ===
      (element.width * element.height + copy.width * copy.height) * 4);
    // The copy is closer to the exact downscale (each screen pixel the mean of the preview pixels under it) than
    // the full preview drawn small, which skips most of its pixels.
    const k = canvas.getRetinaScaling(), r = onOne.getBoundingRect();
    const x0 = Math.ceil(r.left * k) + 1, y0 = Math.ceil(r.top * k) + 1, rw = Math.floor(r.width * k) - 2, rh = Math.floor(r.height * k) - 2;
    const region = () => canvas.lowerCanvasEl.getContext('2d').getImageData(x0, y0, rw, rh).data;
    const src = element.getContext('2d').getImageData(0, 0, element.width, element.height).data, sx = r.width * k / element.width, sy = r.height * k / element.height;
    const ideal = new Float32Array(rw * rh * 3);
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
      const a = Math.floor((x0 + i - r.left * k) / sx), b2 = Math.max(a + 1, Math.floor((x0 + i + 1 - r.left * k) / sx));
      const c0 = Math.floor((y0 + j - r.top * k) / sy), c1 = Math.max(c0 + 1, Math.floor((y0 + j + 1 - r.top * k) / sy));
      let n = 0; const sum = [0, 0, 0];
      for (let y = c0; y < Math.min(c1, element.height); y++) for (let x = a; x < Math.min(b2, element.width); x++) { const o = (y * element.width + x) * 4; sum[0] += src[o]; sum[1] += src[o + 1]; sum[2] += src[o + 2]; n++; }
      for (let q = 0; q < 3; q++) ideal[(j * rw + i) * 3 + q] = n ? sum[q] / n : 0;
    }
    const off = d => { let total = 0; for (let i = 0, p = 0; i < d.length; i += 4, p += 3) total += (Math.abs(d[i] - ideal[p]) + Math.abs(d[i + 1] - ideal[p + 1]) + Math.abs(d[i + 2] - ideal[p + 2])) / 3; return total / (d.length / 4); };
    const small = off(region());
    V.viewOptions.reduce = false; onOne.dirty = true; canvas.renderAll();
    const full = off(region());
    V.viewOptions.reduce = true; onOne.dirty = true; canvas.renderAll();
    assert('Drawn from the smaller copy, the image is closer to the exact downscale than the full preview drawn small, and close to it (under 6 of 255)',
      rw * rh > 100 && small < full && small < 6, `copy ${small.toFixed(2)}, full preview ${full.toFixed(2)}`);
    // Shown large, the full preview.
    const fullDrawn = V.viewStats.fullDrawn;
    const b = onOne.getBoundingRect(true, true);
    Z.setZoom(Math.min(20, 1.2 / onOne.scaleX), { doc: { x: b.left + b.width / 2, y: b.top + b.height / 2 }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } });
    onOne.dirty = true; canvas.renderAll();
    assert('Shown at more than half its preview\'s resolution, the image is drawn from the full preview', V.viewStats.fullDrawn > fullDrawn);
  } finally {
    MFC_TIFF.planeCacheBytes = savedCache; MFC_TIFF.memoryBudgetBytes = savedBudget; window.confirm = savedConfirm;
    V.viewOptions.reduce = true;
  }
  return checks;
}
